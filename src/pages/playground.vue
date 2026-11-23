<script setup>
/*
 * Operator Playground (P06): pilih WO → start shift → join → Shoot → finish shift.
 *
 * Playground tidak menghitung apa pun sendiri. Setiap tombol mengirim
 * kejadian ke BE, dan angka di layar diambil dari jawaban BE:
 *   - pilih WO, start shift, finish shift  REST (jarang, butuh jawaban lengkap)
 *   - Shoot                                 Socket.IO /production + ack
 *
 * Yang sengaja BELUM ada di P06 (dikerjakan P07):
 *   - antrean Shoot selama koneksi putus (pola lengkapnya di /contoh/antrean)
 *   - abnormality, break, setup, input NG (matriks tombolnya sudah ada di
 *     config/machineActions.js)
 *   - melanjutkan sesi yang masih terbuka setelah halaman dimuat ulang
 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import * as shiftSessionsApi from '../api/shiftSessions'
import * as workOrdersApi from '../api/workOrders'
import { fromAck } from '../api/errors'
import { useSocket } from '../composables/useSocket'
import { isEnabled } from '../config/machineActions'
import { formatWib } from '../utils/date'
import { formatNumber } from '../utils/format'

definePage({ meta: { layout: 'kiosk', permission: 'production:operate' } })

const toast = useToast()

const ACK_TIMEOUT_MS = 5000

// ---------------------------------------------------------------------------
// 1. Koneksi /production
// ---------------------------------------------------------------------------

const session = ref(null) // sesi shift dari BE; null = belum start shift
const output = ref(0)
const machineState = ref('IDLE')
const stateSince = ref(null)

function notify(error, title = 'Ditolak') {
  toast.add({ title, description: error.message, color: 'error', icon: 'i-lucide-circle-alert' })
}

// Room di server hilang setiap kali koneksi putus, jadi join dikirim di SETIAP
// connect (useSocket memanggil onConnect, termasuk setelah koneksi pulih).
// Listener connect/disconnect dipasang dan dilepas useSocket, jadi membuka
// halaman ini berulang kali tidak memasang listener ganda.
const { socket, connected, error: socketError } = useSocket('/production', {
  onConnect: () => {
    if (session.value) join().catch(error => notify(error, 'Gagal bergabung ke sesi'))
  }
})

async function join() {
  const res = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('join', { shiftSessionId: session.value.id })
  if (!res.ok) throw fromAck(res)
  // Angka dan keadaan terkini dari BE, misalnya setelah koneksi sempat putus
  output.value = res.output ?? output.value
  machineState.value = res.state ?? machineState.value
  stateSince.value = res.since ?? stateSince.value
}

// ---------------------------------------------------------------------------
// 2. Pilih WO dan start shift (REST)
// ---------------------------------------------------------------------------

const workOrders = ref([])
const loadingWorkOrders = ref(false)
const loadError = ref(null)
const selectedWoId = ref(null)
const starting = ref(false)

const woOptions = computed(() => workOrders.value.map(wo => ({
  label: `${wo.number} · ${wo.machineCode} · ${wo.partNumber} · ${formatNumber(wo.plannedQty)} pcs`,
  value: wo.id
})))

const selectedWo = computed(() => workOrders.value.find(wo => wo.id === selectedWoId.value) ?? null)
// WO yang sedang dikerjakan: versi dari BE (ikut di respons start shift)
const activeWo = computed(() => session.value?.workOrder ?? selectedWo.value)

// Output bisa melebihi rencana, jadi progres dibatasi 100
const progress = computed(() => {
  const planned = activeWo.value?.plannedQty
  return session.value && planned ? Math.min(100, (output.value / planned) * 100) : 0
})

async function loadWorkOrders() {
  loadingWorkOrders.value = true
  loadError.value = null
  try {
    // BE sudah menyaring WO mesin milik Operator; FE tidak menyaring sendiri
    workOrders.value = (await workOrdersApi.list({ status: 'APPROVED', limit: 100 })).rows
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
    const started = await shiftSessionsApi.start(selectedWoId.value)
    session.value = started
    output.value = started.output ?? 0
    machineState.value = started.state ?? 'RUNNING'
    stateSince.value = started.stateSince ?? started.startedAt
    // Sudah tersambung: join sekarang. Belum: join dikirim onConnect saat tersambung.
    if (socket.connected) await join().catch(error => notify(error, 'Gagal bergabung ke sesi'))
  } catch (error) {
    // Misalnya 409 MACHINE_BUSY (masih ada sesi terbuka di mesin itu)
    // atau 409 INVALID_TRANSITION (WO sudah tidak APPROVED)
    notify(error, error.code === 'MACHINE_BUSY' ? 'Mesin sedang dipakai' : 'Shift gagal dimulai')
    if (error.code === 'INVALID_TRANSITION') loadWorkOrders()
  } finally {
    starting.value = false
  }
}

// ---------------------------------------------------------------------------
// 3. Shoot (Socket.IO + ack)
// ---------------------------------------------------------------------------

const canShoot = computed(() => connected.value && isEnabled('shoot', machineState.value))

async function shoot() {
  // Auto-shoot tetap berdetak saat koneksi putus; di P06 Shoot itu dilewati.
  // P07 menggantinya dengan antrean yang menyimpan Shoot selama koneksi putus.
  if (!canShoot.value) return

  // messageId dan waktu dibuat saat tombol ditekan, bukan saat dikirim:
  // kiriman ulang (P07) memakai id yang sama sehingga BE tidak mencatatnya dua kali
  const message = {
    messageId: crypto.randomUUID(),
    shiftSessionId: session.value.id,
    occurredAt: new Date().toISOString()
  }
  try {
    const res = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('shoot', message)
    if (res.ok) output.value = res.output // angka mutlak dari BE, bukan output++
    else notify(fromAck(res))
  } catch {
    // Ack tidak datang dalam 5 detik: "belum terkonfirmasi" (bukan ditolak).
    // Bisa saja sudah tersimpan di BE; angka di layar ikut ack berikutnya.
    toast.add({ title: 'Shoot belum terkonfirmasi', color: 'warning', icon: 'i-lucide-clock-alert' })
  }
}

// Auto-shoot: satu Shoot setiap CT rencana WO. Timer WAJIB dihentikan di tiga
// tempat (tombol Hentikan, finish shift, onUnmounted); bila tertinggal, timer
// terus mengirim Shoot dari halaman yang sudah ditutup.
let timer = null // bukan ref: tampilan tidak perlu tahu id timer
const autoOn = ref(false)

function startAuto(ctSec) {
  stopAuto() // agar dua timer tidak pernah berjalan bersamaan
  autoOn.value = true
  timer = setInterval(shoot, ctSec * 1000)
}

function stopAuto() {
  clearInterval(timer) // aman walau timer null
  timer = null
  autoOn.value = false
}

// ---------------------------------------------------------------------------
// 4. Finish shift (REST, dengan konfirmasi)
// ---------------------------------------------------------------------------

const finishOpen = ref(false)
const finishing = ref(false)

function resetToSelection() {
  stopAuto()
  session.value = null
  selectedWoId.value = null
  output.value = 0
  machineState.value = 'IDLE'
  stateSince.value = null
}

async function finishShift() {
  finishing.value = true
  try {
    await shiftSessionsApi.finish(session.value.id)
    finishOpen.value = false
    toast.add({ title: 'Shift diakhiri', description: `Output tercatat ${formatNumber(output.value)} pcs`, color: 'success', icon: 'i-lucide-check' })
    resetToSelection()
    await loadWorkOrders() // WO yang selesai hilang dari daftar
  } catch (error) {
    notify(error, 'Shift gagal diakhiri')
    // Sesi sudah ditutup di tempat lain: anggap selesai juga di layar ini
    if (error.code === 'SESSION_CLOSED') {
      finishOpen.value = false
      resetToSelection()
      loadWorkOrders()
    }
  } finally {
    finishing.value = false
  }
}

onMounted(loadWorkOrders)

onUnmounted(() => {
  // Listener socket dilepas useSocket; timer harus dihentikan di sini
  stopAuto()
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
      <StatusBadge :state="machineState" size="xl" />
      <span v-if="session && stateSince" class="text-muted">sejak {{ formatWib(stateSince, 'HH:mm') }}</span>
      <ConnectionBadge :connected="connected" size="xl" />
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

  <!-- Belum ada shift: pilih WO -->
  <div v-if="!session" class="mx-auto flex w-full max-w-xl flex-1 flex-col justify-center gap-4">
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
      :disabled="!selectedWoId || !isEnabled('startShift', machineState)"
      :loading="starting"
      @click="startShift"
    />
  </div>

  <!-- Shift berjalan -->
  <div v-else class="grid flex-1 grid-cols-1 gap-6 md:grid-cols-2">
    <section class="flex flex-col justify-center gap-3 text-center">
      <span class="text-xl text-muted">Output</span>
      <span class="text-8xl font-bold text-highlighted tabular-nums">{{ formatNumber(output) }}</span>
      <span class="text-xl text-muted">dari {{ formatNumber(activeWo?.plannedQty) }} pcs</span>
      <UProgress :model-value="progress" size="xl" />
      <span class="text-muted">{{ activeWo?.partNumber }} · {{ activeWo?.partName }}</span>
    </section>

    <section class="flex flex-col justify-center gap-3">
      <UButton
        label="SHOOT"
        icon="i-lucide-circle-play"
        size="xl"
        block
        class="h-40 text-4xl"
        :ui="{ leadingIcon: 'size-10' }"
        :disabled="!canShoot"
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
      <UButton
        label="Finish shift"
        icon="i-lucide-flag"
        size="xl"
        block
        color="neutral"
        variant="outline"
        class="h-16 text-xl"
        :disabled="!isEnabled('finishShift', machineState)"
        @click="finishOpen = true"
      />
    </section>
  </div>

  <!-- Konfirmasi hanya untuk aksi yang tidak bisa dibatalkan; Shoot tanpa konfirmasi -->
  <UModal
    v-model:open="finishOpen"
    title="Akhiri shift?"
    :description="`Output tercatat ${formatNumber(output)} pcs. Shift yang diakhiri tidak bisa dilanjutkan.`"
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
          @click="finishShift"
        />
      </div>
    </template>
  </UModal>
</template>
