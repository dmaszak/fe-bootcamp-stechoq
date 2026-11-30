<script setup>
/*
 * Operator Playground (P06–P07): pilih WO → start shift → Shoot, abnormality,
 * break, dandori, input NG → finish shift.
 *
 * Setiap tekanan tombol tercatat TEPAT SATU KALI di basis data, termasuk saat
 * koneksi putus atau halaman dimuat ulang:
 *   - Shoot dan event `state` masuk antrean localStorage (useEventQueue),
 *     dengan messageId dan occurredAt dibuat saat tombol ditekan, dikirim satu
 *     per satu setelah `join`, dan hanya timeout yang dikirim ulang (id sama).
 *   - Input NG lewat REST, karena "NG tidak melebihi actual" harus diputuskan
 *     seketika di depan operator.
 *   - start shift dan finish shift lewat REST. Finish dikunci selama antrean
 *     belum kosong, agar event terakhir tidak ditolak SESSION_CLOSED.
 *
 * Dua keadaan:
 *   confirmed  keadaan menurut ack/join terakhir dari server
 *   shown      confirmed + event `state` yang masih di antrean (projectState).
 *              Tombol langsung berubah saat ditekan; bila server menolak,
 *              event keluar dari antrean dan layar kembali sendiri.
 *
 * Panel ringkasan adalah angka tampilan operator, bukan angka resmi OEE.
 * Panel debug: tambahkan ?debug=1 di alamat.
 */
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useNow } from '@vueuse/core'
import * as shiftSessionsApi from '../api/shiftSessions'
import * as workOrdersApi from '../api/workOrders'
import { listOptions } from '../api/lookups'
import { queueKey, useEventQueue } from '../composables/useEventQueue'
import { isEnabled, projectState } from '../config/machineActions'
import { addDuration, shiftSummary } from '../utils/shiftSummary'
import { formatDuration, formatNumber } from '../utils/format'

definePage({ meta: { layout: 'kiosk', permission: 'production:operate' } })

const toast = useToast()
const route = useRoute()

// Sesi berjalan disimpan di tablet agar muat ulang (bahkan saat BE tidak bisa
// dihubungi) tidak kehilangan shift. Dihapus setelah finish.
const SAVED_KEY = 'andon.session'

function notify(error, title = 'Ditolak') {
  toast.add({ title, description: error.message, color: 'error', icon: 'i-lucide-circle-alert' })
}

// ---------------------------------------------------------------------------
// 1. Sesi, angka layar, dan dua keadaan
// ---------------------------------------------------------------------------

const session = ref(null) // sesi shift dari BE; null = belum start shift
const output = ref(0)
const ng = ref(0)
const totals = ref({}) // detik STOP/BREAK/SETUP yang sudah selesai
const confirmed = ref({ state: 'IDLE', since: null })

function applySession(row) {
  session.value = row
  output.value = row.output ?? 0
  ng.value = row.ng ?? 0
  totals.value = row.totals ?? {}
  confirmed.value = { state: row.state ?? 'RUNNING', since: row.stateSince ?? row.startedAt }
}

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY))
  } catch {
    return null
  }
}

watch([session, output, ng, totals, confirmed], () => {
  if (!session.value) return localStorage.removeItem(SAVED_KEY)
  localStorage.setItem(SAVED_KEY, JSON.stringify({
    ...session.value,
    output: output.value,
    ng: ng.value,
    totals: totals.value,
    state: confirmed.value.state,
    stateSince: confirmed.value.since
  }))
}, { deep: true })

// ---------------------------------------------------------------------------
// 2. Antrean event /production
// ---------------------------------------------------------------------------

const {
  push,
  pendingCount,
  pendingItems,
  connected,
  socketError,
  connect,
  disconnect,
  join
} = useEventQueue({
  shiftSessionId: computed(() => session.value?.id ?? null),
  onJoin,
  onJoinError,
  onAck,
  onReject
})

// Ack Shoot biasanya datang dalam puluhan milidetik. Penanda antrean
// ("Menunggu server", "N belum terkirim", Finish terkunci) baru ditampilkan
// bila antrean bertahan lebih dari PENDING_VISIBLE_MS, atau langsung saat
// terputus. Tanpa jeda ini, setiap Shoot membuat penanda berkedip dan bilah
// atas bergeser. Penjaga finish tetap memakai pendingCount yang sebenarnya.
const PENDING_VISIBLE_MS = 1000
const pendingVisible = ref(false)
let pendingTimer = null

watch([pendingCount, connected], ([count, isConnected]) => {
  clearTimeout(pendingTimer)
  pendingTimer = null
  if (count === 0) pendingVisible.value = false
  else if (!isConnected) pendingVisible.value = true
  else if (!pendingVisible.value) pendingTimer = setTimeout(() => { pendingVisible.value = true }, PENDING_VISIBLE_MS)
}, { immediate: true })

const shown = computed(() => (session.value
  ? projectState(confirmed.value, pendingItems.value)
  : { state: 'IDLE', since: null }))

/** Ack join (setiap tersambung): angka dan keadaan terkini dari server. */
function onJoin(res) {
  output.value = res.output ?? output.value
  ng.value = res.ng ?? ng.value
  totals.value = res.totals ?? totals.value
  if (res.state) confirmed.value = { state: res.state, since: res.since }
}

function onJoinError(error) {
  if (['SESSION_CLOSED', 'NOT_FOUND'].includes(error.code)) closedElsewhere(error)
  else notify(error, 'Gagal bergabung ke sesi')
}

function onAck(event, res) {
  if (event === 'shoot') {
    // Angka mutlak dari BE, bukan output++. Ack kiriman ulang (duplicate)
    // membawa output saat pertama tersimpan, jadi jangan sampai mundur.
    output.value = res.duplicate ? Math.max(output.value, res.output) : res.output
    return
  }
  const next = { state: res.state, since: res.since }
  const prev = confirmed.value
  const prevTime = prev.since ? new Date(prev.since).getTime() : -Infinity
  const nextTime = new Date(next.since).getTime()
  // Ack lama (misalnya duplicate setelah join) tidak boleh memundurkan keadaan
  if (nextTime > prevTime || (nextTime === prevTime && next.state !== prev.state)) {
    totals.value = addDuration(totals.value, prev, next)
    confirmed.value = next
  }
}

function onReject(event, error) {
  if (error.code === 'SESSION_CLOSED') return closedElsewhere(error)
  toast.add({
    title: event === 'shoot' ? 'Shoot ditolak server' : 'Perubahan keadaan ditolak server',
    description: `${error.message} (${error.code})`,
    color: 'error',
    icon: 'i-lucide-circle-alert'
  })
  // Keadaan di server berbeda dari layar (misalnya diubah dari tablet lain):
  // ambil keadaan terkini lewat join
  if (error.code === 'INVALID_TRANSITION') join()
}

// ---------------------------------------------------------------------------
// 3. Pilih WO, start shift, lanjutkan sesi terbuka (REST)
// ---------------------------------------------------------------------------

const workOrders = ref([])
const openSessions = ref([])
const loadingWorkOrders = ref(false)
const loadError = ref(null)
const selectedWoId = ref(null)
const starting = ref(false)

const woOptions = computed(() => workOrders.value.map(wo => ({
  label: `${wo.number} · ${wo.machineCode} · ${wo.partNumber} · ${formatNumber(wo.plannedQty)} pcs`,
  value: wo.id
})))

const activeWo = computed(() => session.value?.workOrder ?? null)

// Output bisa melebihi rencana, jadi progres dibatasi 100
const progress = computed(() => {
  const planned = activeWo.value?.plannedQty
  return planned ? Math.min(100, (output.value / planned) * 100) : 0
})

async function loadWorkOrders() {
  loadingWorkOrders.value = true
  loadError.value = null
  try {
    // BE sudah menyaring WO dan sesi mesin milik Operator; FE tidak menyaring sendiri
    const [orders, open] = await Promise.all([
      workOrdersApi.list({ status: 'APPROVED', limit: 100 }),
      shiftSessionsApi.listOpen()
    ])
    workOrders.value = orders.rows
    openSessions.value = open.rows
    if (!workOrders.value.some(wo => wo.id === selectedWoId.value)) selectedWoId.value = null
  } catch (error) {
    loadError.value = error
  } finally {
    loadingWorkOrders.value = false
  }
}

async function startShift() {
  starting.value = true
  try {
    // Antrean sesi dipasang otomatis saat session terisi, lalu join dikirim
    applySession(await shiftSessionsApi.start(selectedWoId.value))
  } catch (error) {
    // 409 MACHINE_BUSY: mesin masih punya sesi terbuka → tampilkan di daftar "Lanjutkan"
    // 409 INVALID_TRANSITION: WO sudah tidak APPROVED
    notify(error, error.code === 'MACHINE_BUSY' ? 'Mesin sedang dipakai' : 'Shift gagal dimulai')
    if (['MACHINE_BUSY', 'INVALID_TRANSITION'].includes(error.code)) loadWorkOrders()
  } finally {
    starting.value = false
  }
}

function resumeSession(row) {
  applySession(row)
  toast.add({ title: 'Shift dilanjutkan', description: `${row.workOrder?.number ?? ''}`, color: 'info', icon: 'i-lucide-rotate-ccw' })
}

function resetToSelection() {
  stopAuto()
  session.value = null
  selectedWoId.value = null
  output.value = 0
  ng.value = 0
  totals.value = {}
  confirmed.value = { state: 'IDLE', since: null }
}

/** Sesi ditutup di tempat lain (finish dari tablet lain, WO dibatalkan Supervisor). */
function closedElsewhere(error) {
  if (!session.value) return
  const id = session.value.id
  toast.add({ title: 'Shift sudah diakhiri', description: error.message, color: 'warning', icon: 'i-lucide-flag' })
  resetToSelection()
  // Event yang masih tertunda untuk sesi yang sudah ditutup tidak akan diterima lagi
  localStorage.removeItem(queueKey(id))
  loadWorkOrders()
}

// ---------------------------------------------------------------------------
// 4. Shoot dan tombol keadaan (lewat antrean)
// ---------------------------------------------------------------------------

// Shoot TIDAK bergantung pada koneksi: saat terputus, Shoot menunggu di
// antrean dan terkirim setelah tersambung. Yang membatasi hanya keadaan mesin.
function shoot() {
  if (!isEnabled('shoot', shown.value.state)) return
  push('shoot')
}

function changeState(event, extra = {}) {
  if (!isEnabled(event, shown.value.state)) return
  push('state', { event, ...extra })
}

// Masterdata untuk pemilih jenis (tombol besar, bukan dropdown kecil)
const abnormalities = ref([])
const setups = ref([])
const defects = ref([])
const masterdataError = ref(null)
const picker = ref(null) // 'abnormality' | 'setup' | null

async function loadMasterdata() {
  masterdataError.value = null
  const toOption = ({ row }) => ({ id: row.id, code: row.code, name: row.name })
  try {
    const [a, s, d] = await Promise.all([
      listOptions('/abnormalities', row => row.name),
      listOptions('/production-setups', row => row.name),
      listOptions('/defects', row => row.name)
    ])
    abnormalities.value = a.map(toOption)
    setups.value = s.map(toOption)
    defects.value = d.map(toOption)
  } catch (error) {
    masterdataError.value = error.message
  }
}

// Auto-shoot: satu Shoot setiap CT rencana WO, ikut lewat antrean. Timer WAJIB
// dihentikan di tiga tempat (tombol Hentikan, finish shift, onUnmounted).
let timer = null
const autoOn = ref(false)

function startAuto(ctSec) {
  stopAuto()
  autoOn.value = true
  timer = setInterval(shoot, ctSec * 1000)
}

function stopAuto() {
  clearInterval(timer)
  timer = null
  autoOn.value = false
}

// ---------------------------------------------------------------------------
// 5. Input NG (REST) dan ringkasan shift
// ---------------------------------------------------------------------------

const ngOpen = ref(false)

function onNgSaved(saved) {
  ng.value = saved.ngTotal ?? ng.value + saved.qty
  toast.add({ title: `NG ${saved.qty} pcs tercatat`, description: saved.defect?.name, color: 'success', icon: 'i-lucide-check' })
}

const now = useNow({ interval: 1000 })

const summary = computed(() => shiftSummary({
  output: output.value,
  ng: ng.value,
  startedAt: session.value?.startedAt,
  totals: totals.value,
  current: confirmed.value,
  now: now.value
}))

const summaryCards = computed(() => [
  { label: 'Actual', value: formatNumber(summary.value.output), unit: 'pcs' },
  { label: 'Good', value: formatNumber(summary.value.good), unit: 'pcs' },
  { label: 'NG', value: formatNumber(summary.value.ng), unit: 'pcs' },
  {
    label: 'CT rata-rata',
    value: formatNumber(summary.value.actualCtSec, { digits: 1 }),
    unit: `s · rencana ${formatNumber(activeWo.value?.plannedCtSec, { digits: 1 })} s`
  },
  { label: 'Waktu kerja', value: formatDuration(summary.value.workSec) },
  { label: 'Downtime', value: formatDuration(summary.value.downtimeSec), hint: 'abnormality + dandori' },
  { label: 'Break', value: formatDuration(summary.value.breakSec), hint: 'terjadwal, bukan downtime' }
])

// ---------------------------------------------------------------------------
// 6. Finish shift (REST, dengan konfirmasi)
// ---------------------------------------------------------------------------

const finishOpen = ref(false)
const finishing = ref(false)

async function finishShift() {
  if (pendingCount.value > 0) return // tunggu antrean kosong
  finishing.value = true
  const id = session.value.id
  try {
    await shiftSessionsApi.finish(id)
    finishOpen.value = false
    toast.add({ title: 'Shift diakhiri', description: `Output tercatat ${formatNumber(output.value)} pcs`, color: 'success', icon: 'i-lucide-check' })
    resetToSelection()
    localStorage.removeItem(queueKey(id))
    await loadWorkOrders() // WO yang selesai hilang dari daftar
  } catch (error) {
    if (error.code === 'SESSION_CLOSED') {
      finishOpen.value = false
      closedElsewhere(error)
    } else {
      notify(error, 'Shift gagal diakhiri')
    }
  } finally {
    finishing.value = false
  }
}

// ---------------------------------------------------------------------------
// 7. Panel debug (?debug=1): memutus koneksi dari sisi klien dan Shoot beruntun
// ---------------------------------------------------------------------------

const debug = computed(() => route.query.debug === '1')

function burst(count) {
  for (let i = 0; i < count; i++) shoot()
}

// ---------------------------------------------------------------------------

onMounted(async () => {
  loadMasterdata()
  const saved = readSaved()
  if (!saved?.id) return loadWorkOrders()

  // Tampilkan dulu dari tablet (berjalan walau BE tidak dapat dihubungi),
  // lalu pastikan ke BE bahwa sesi itu masih terbuka. Angka terkini datang
  // dari ack join begitu tersambung.
  applySession(saved)
  try {
    const fresh = await shiftSessionsApi.get(saved.id)
    if (fresh.finishedAt) closedElsewhere({ message: 'Shift ini sudah diakhiri.' })
    else session.value = { ...session.value, workOrder: fresh.workOrder }
  } catch (error) {
    if (error.code === 'NOT_FOUND') closedElsewhere(error)
  }
})

onUnmounted(() => {
  stopAuto()
  clearTimeout(pendingTimer)
  // listener socket dilepas useSocket di dalam useEventQueue
})
</script>

<template>
  <Teleport defer to="#kiosk-title">
    <span v-if="session && activeWo">{{ activeWo.number }} · {{ activeWo.machineCode }}</span>
    <span v-else>Operator Playground</span>
  </Teleport>

  <!-- Keadaan mesin dan koneksi selalu terlihat di bilah atas, dengan teks -->
  <Teleport defer to="#kiosk-status">
    <div class="flex flex-wrap items-center gap-3">
      <StatusBadge
        :state="shown.state"
        :since="session ? shown.since : null"
        :waiting="session !== null && pendingVisible"
        size="xl"
      />
      <ConnectionBadge :connected="connected" :pending-count="session ? (pendingVisible ? pendingCount : 0) : null" size="xl" />
    </div>
  </Teleport>

  <UAlert
    v-if="socketError"
    color="error"
    variant="subtle"
    icon="i-lucide-shield-x"
    title="Koneksi produksi ditolak server"
    :description="socketError.message"
    class="mb-6"
  />

  <!-- Belum ada shift: lanjutkan sesi terbuka atau pilih WO -->
  <div v-if="!session" class="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4">
    <template v-if="openSessions.length">
      <h2 class="text-xl font-semibold text-highlighted">
        Shift yang masih berjalan
      </h2>
      <UButton
        v-for="row in openSessions"
        :key="row.id"
        size="xl"
        color="warning"
        variant="soft"
        icon="i-lucide-rotate-ccw"
        block
        class="min-h-16 text-lg"
        :label="`Lanjutkan ${row.workOrder?.number ?? `sesi #${row.id}`} · ${row.workOrder?.machineCode ?? ''} · output ${formatNumber(row.output)}`"
        @click="resumeSession(row)"
      />
      <USeparator class="my-2" />
    </template>

    <h1 class="text-3xl font-semibold text-highlighted">
      Pilih work order
    </h1>

    <UAlert
      v-if="loadError"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Daftar work order gagal dimuat"
      :description="loadError.message"
      :actions="[{ label: 'Coba lagi', size: 'xl', color: 'error', variant: 'outline', onClick: loadWorkOrders }]"
    />

    <USelectMenu
      v-model="selectedWoId"
      :items="woOptions"
      value-key="value"
      size="xl"
      :loading="loadingWorkOrders"
      placeholder="Work order disetujui"
      class="w-full"
      :ui="{ base: 'min-h-16 text-lg', item: 'min-h-14 text-lg' }"
    />
    <p v-if="!loadingWorkOrders && !loadError && !workOrders.length" class="text-muted">
      Belum ada work order disetujui untuk mesin Anda.
    </p>

    <UButton
      label="Start shift"
      icon="i-lucide-play"
      size="xl"
      block
      class="h-16 text-xl"
      :disabled="!selectedWoId || !isEnabled('startShift', shown.state)"
      :loading="starting"
      @click="startShift"
    />
  </div>

  <!-- Shift berjalan -->
  <div v-else class="grid flex-1 grid-cols-1 gap-6 lg:grid-cols-2">
    <section class="flex flex-col gap-4">
      <div class="flex flex-col gap-2 text-center">
        <span class="text-xl text-muted">Output</span>
        <span class="text-8xl font-bold text-highlighted tabular-nums">{{ formatNumber(output) }}</span>
        <span class="text-xl text-muted">dari {{ formatNumber(activeWo?.plannedQty) }} pcs</span>
        <UProgress :model-value="progress" size="xl" />
        <span class="text-muted">{{ activeWo?.partNumber }} · {{ activeWo?.partName }}</span>
      </div>

      <!-- Angka tampilan operator; angka resmi OEE dihitung BE dan tampil di Andon -->
      <div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        <div
          v-for="card in summaryCards"
          :key="card.label"
          class="rounded-lg bg-elevated/50 p-3 ring ring-default"
        >
          <p class="text-sm text-muted">
            {{ card.label }}
          </p>
          <p class="text-2xl font-semibold text-highlighted tabular-nums">
            {{ card.value }}
          </p>
          <p v-if="card.unit || card.hint" class="truncate text-xs text-muted">
            {{ card.unit ?? card.hint }}
          </p>
        </div>
      </div>
    </section>

    <section class="flex flex-col gap-3">
      <UButton
        label="SHOOT"
        icon="i-lucide-circle-play"
        size="xl"
        block
        class="h-32 text-4xl"
        :ui="{ leadingIcon: 'size-10' }"
        :disabled="!isEnabled('shoot', shown.state)"
        @click="shoot"
      />
      <UButton
        :label="autoOn ? 'Hentikan auto-shoot' : `Auto-shoot tiap ${formatNumber(activeWo?.plannedCtSec, { digits: 1 })} s`"
        :icon="autoOn ? 'i-lucide-square' : 'i-lucide-repeat'"
        size="xl"
        block
        variant="soft"
        :color="autoOn ? 'warning' : 'primary'"
        class="h-16 text-xl"
        :disabled="!autoOn && !activeWo?.plannedCtSec"
        @click="autoOn ? stopAuto() : startAuto(activeWo.plannedCtSec)"
      />

      <!-- Satu tombol berganti fungsi (Break → Selesai break); aktif atau
           tidaknya HANYA dari isEnabled (config/machineActions.js) -->
      <div class="grid grid-cols-2 gap-3">
        <UButton
          v-if="shown.state !== 'STOP'"
          label="Abnormality"
          icon="i-lucide-octagon-x"
          color="error"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled('ABNORMALITY_START', shown.state)"
          @click="picker = 'abnormality'"
        />
        <UButton
          v-else
          label="Selesai abnormality"
          icon="i-lucide-play"
          color="error"
          variant="outline"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled('ABNORMALITY_END', shown.state)"
          @click="changeState('ABNORMALITY_END')"
        />

        <UButton
          :label="shown.state === 'BREAK' ? 'Selesai break' : 'Break'"
          :icon="shown.state === 'BREAK' ? 'i-lucide-play' : 'i-lucide-coffee'"
          color="warning"
          :variant="shown.state === 'BREAK' ? 'outline' : 'solid'"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled(shown.state === 'BREAK' ? 'BREAK_END' : 'BREAK_START', shown.state)"
          @click="changeState(shown.state === 'BREAK' ? 'BREAK_END' : 'BREAK_START')"
        />

        <UButton
          v-if="shown.state !== 'SETUP'"
          label="Dandori"
          icon="i-lucide-wrench"
          color="info"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled('SETUP_START', shown.state)"
          @click="picker = 'setup'"
        />
        <UButton
          v-else
          label="Selesai dandori"
          icon="i-lucide-play"
          color="info"
          variant="outline"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled('SETUP_END', shown.state)"
          @click="changeState('SETUP_END')"
        />

        <!-- Change Part (2.9) belum punya event di BE: menunggu keputusan BE tim -->
        <UButton
          label="Change part (belum tersedia)"
          icon="i-lucide-replace"
          color="neutral"
          variant="soft"
          size="xl"
          block
          class="h-16 text-lg"
          :disabled="!isEnabled('changePart', shown.state)"
        />
      </div>

      <UButton
        label="Input NG"
        icon="i-lucide-badge-x"
        color="neutral"
        variant="soft"
        size="xl"
        block
        class="h-16 text-xl"
        :disabled="!isEnabled('reportNg', shown.state)"
        @click="ngOpen = true"
      />

      <UButton
        label="Finish shift"
        icon="i-lucide-flag"
        size="xl"
        block
        color="neutral"
        variant="outline"
        class="h-16 text-xl"
        :disabled="!isEnabled('finishShift', shown.state) || pendingVisible"
        @click="finishOpen = true"
      />
      <p v-if="pendingVisible" class="text-center text-muted">
        Menunggu {{ pendingCount }} event terkirim sebelum shift bisa diakhiri
      </p>
    </section>
  </div>

  <ReasonPicker
    :open="picker === 'abnormality'"
    title="Jenis abnormality"
    :options="abnormalities"
    :error="masterdataError"
    @update:open="(value) => !value && (picker = null)"
    @pick="(id) => changeState('ABNORMALITY_START', { abnormalityId: id })"
  />
  <ReasonPicker
    :open="picker === 'setup'"
    title="Jenis dandori"
    :options="setups"
    :error="masterdataError"
    @update:open="(value) => !value && (picker = null)"
    @pick="(id) => changeState('SETUP_START', { productionSetupId: id })"
  />

  <NgModal
    v-if="session"
    v-model:open="ngOpen"
    :session-id="session.id"
    :defects="defects"
    :actual="output"
    :ng="ng"
    @saved="onNgSaved"
  />

  <!-- Konfirmasi hanya untuk aksi yang tidak bisa dibatalkan; Shoot tanpa konfirmasi -->
  <UModal
    v-model:open="finishOpen"
    title="Akhiri shift?"
    :description="`Output tercatat ${formatNumber(output)} pcs, NG ${formatNumber(ng)} pcs. Shift yang diakhiri tidak bisa dilanjutkan.`"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-3">
        <UButton
          label="Lanjutkan produksi"
          color="neutral"
          variant="ghost"
          size="xl"
          class="h-16"
          @click="finishOpen = false"
        />
        <UButton
          label="Finish shift"
          color="error"
          size="xl"
          class="h-16"
          :loading="finishing"
          :disabled="pendingCount > 0"
          @click="finishShift"
        />
      </div>
    </template>
  </UModal>

  <!-- Panel debug: hanya dengan ?debug=1, tidak untuk operator -->
  <div
    v-if="debug"
    class="fixed right-2 bottom-2 z-50 flex items-center gap-2 rounded-lg bg-elevated p-2 text-sm shadow-lg ring ring-default"
  >
    <UButton
      label="Putuskan"
      size="sm"
      color="error"
      @click="disconnect"
    />
    <UButton label="Sambungkan" size="sm" @click="connect" />
    <UButton
      label="Shoot ×20"
      size="sm"
      variant="soft"
      :disabled="!session"
      @click="burst(20)"
    />
    <span class="tabular-nums">antrean: {{ pendingCount }} · sesi: {{ session?.id ?? '-' }}</span>
  </div>
</template>
