<script setup>
/*
 * Layar Andon per mesin (P09), dibuka dengan alamat tetap /andon/MC-01.
 *
 * Halaman hanya MENYUSUN: semua angka (output, CT, downtime, OEE) datang dari
 * server lewat store machineLive. Satu-satunya keputusan di klien adalah
 * warna CT (ctTone). Tambahkan ?debug=1 untuk melihat latensi Shoot.
 *
 *   4.1 header (judul di bilah kiosk, jam di KioskClock)  4.5 status + abnormality
 *   4.2 identitas produk / "Mesin idle"                    4.6 grafik Planning
 *   4.3 cycle time aktual vs rencana                       4.7 tabel KPI per jam
 *   4.4 output dari rencana                                4.8 total downtime
 */
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { storeToRefs } from 'pinia'
import { useMachineLiveStore } from '../../stores/machineLive'
import { usePlanningOption } from '../../composables/usePlanningOption'
import { getMachineStatus } from '../../config/machineStatus'
import { formatDuration, formatNumber } from '../../utils/format'
import { ctTone } from '../../utils/andonView'
import StatusBadge from '../../components/StatusBadge.vue'
import ChartBase from '../../components/ChartBase.vue'
import ConnectionBadge from '../../components/ConnectionBadge.vue'
import LiveBanner from '../../components/andon/LiveBanner.vue'
import HourlyTable from '../../components/andon/HourlyTable.vue'

definePage({ meta: { permission: 'andon:read', layout: 'kiosk' } })

const route = useRoute()
const live = useMachineLiveStore()
// storeToRefs: destrukturisasi biasa (const { snapshot } = live) memutus reaktivitas
const { snapshot: s, connected, lastUpdatedAt, lastLatencyMs, alert, error } = storeToRefs(live)

// Dibaca sekali: layout kiosk memberi RouterView key per path, jadi pindah
// dari MC-01 ke MC-02 membuat halaman BARU (bukan memakai ulang yang lama).
// Jangan membaca route.params di onUnmounted: saat itu rute sudah MC-02.
const code = String(route.params.code).toUpperCase()
live.watchMachine(code)
onUnmounted(() => live.stop(code))

const wo = computed(() => s.value?.workOrder)
const status = computed(() => getMachineStatus(s.value?.state.state))
const planningOption = usePlanningOption(computed(() => s.value?.planning))
const ctColor = computed(() => ctTone(s.value?.lastCtSec, wo.value?.plannedCtSec))
// Kelas ditulis lengkap agar terdeteksi Tailwind saat build; `text-${ctColor}`
// tampil di pnpm dev tetapi tanpa warna setelah build
const CT_CLASS = { success: 'text-success', warning: 'text-warning', error: 'text-error', neutral: 'text-muted' }
const debug = computed(() => route.query.debug === '1')

// ---------------------------------------------------------------------------
// Peringatan lini (bagian 7): abnormality baru di mesin LAIN, tampil 30 detik
// ---------------------------------------------------------------------------

const shownAlert = ref(null)
let hideTimer = null

watch(alert, (a) => {
  if (!a || a.machineCode === code) return // mesin sendiri sudah tampil di panel status
  shownAlert.value = a
  // Timer lama dibatalkan, agar tidak menyembunyikan peringatan baru terlalu cepat
  clearTimeout(hideTimer)
  hideTimer = setTimeout(() => { shownAlert.value = null }, 30000)
})
onUnmounted(() => clearTimeout(hideTimer))
</script>

<template>
  <!-- 4.1 Header: nama mesin dari keadaan penuh; jam WIB di bilah kiosk -->
  <Teleport defer to="#kiosk-title">
    {{ s?.machine.name ?? code }}<span class="font-normal text-muted"> · {{ code }}</span>
  </Teleport>
  <Teleport defer to="#kiosk-status">
    <ConnectionBadge :connected="connected" size="xl" />
  </Teleport>

  <div class="flex flex-1 flex-col gap-4">
    <LiveBanner :connected="connected" :simulator-connected="s?.isConnected ?? true" :last-updated-at="lastUpdatedAt" />
    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      :title="error.message"
      :ui="{ title: 'text-xl' }"
    />
    <UAlert
      v-if="shownAlert"
      color="error"
      variant="solid"
      icon="i-lucide-siren"
      :title="`${shownAlert.machineCode}: ${shownAlert.abnormalityName}`"
      description="Abnormality baru di lini"
      :ui="{ title: 'text-2xl', description: 'text-lg' }"
    />

    <main v-if="s" class="grid flex-1 grid-cols-12 gap-4">
      <!-- 4.2 Identitas produk -->
      <UCard class="col-span-12 lg:col-span-4">
        <template v-if="wo">
          <p class="text-lg text-muted">
            {{ wo.number }}
          </p>
          <p class="text-4xl font-semibold text-highlighted">
            {{ wo.partNumber }}
          </p>
          <p class="text-2xl">
            {{ wo.partName }}
          </p>
        </template>
        <p v-else class="text-4xl text-muted">
          Mesin idle
        </p>
      </UCard>

      <!-- 4.3 Cycle time -->
      <UCard class="col-span-6 text-center lg:col-span-2">
        <p class="text-lg text-muted">
          CT aktual / rencana
        </p>
        <p class="text-5xl font-bold tabular-nums" :class="CT_CLASS[ctColor]">
          {{ formatNumber(s.lastCtSec, { digits: 1 }) }}
        </p>
        <p class="text-xl tabular-nums">
          / {{ formatNumber(wo?.plannedCtSec, { digits: 1 }) }} s
        </p>
      </UCard>

      <!-- 4.4 Output -->
      <UCard class="col-span-6 text-center lg:col-span-3">
        <p class="text-lg text-muted">
          Output
        </p>
        <p class="text-6xl font-bold tabular-nums text-highlighted">
          {{ formatNumber(s.output) }}
        </p>
        <p class="text-xl tabular-nums">
          dari {{ formatNumber(wo?.plannedQty) }} pcs
        </p>
      </UCard>

      <!-- 4.5 Status dan action progress: warna selalu disertai label teks -->
      <div class="col-span-12 flex flex-col items-center justify-center gap-2 rounded-lg p-4 ring lg:col-span-3" :class="status.panelClass">
        <StatusBadge :state="s.state.state" :since="s.state.since" size="xl" />
        <p v-if="s.state.abnormality" class="text-center text-2xl font-semibold text-error">
          {{ s.state.abnormality.name }}
        </p>
      </div>

      <!-- 4.6 Grafik Planning -->
      <UCard class="col-span-12 lg:col-span-8">
        <ChartBase :option="planningOption" height="260px" />
      </UCard>

      <!-- 4.8 Total downtime: angka paling menentukan, paling besar -->
      <UCard class="col-span-12 flex flex-col justify-center text-center lg:col-span-4">
        <p class="text-lg text-muted">
          Total downtime shift ini
        </p>
        <p class="text-7xl font-bold tabular-nums text-error">
          {{ formatDuration(s.downtimeSec) }}
        </p>
      </UCard>

      <!-- 4.7 Tabel KPI per jam -->
      <UCard class="col-span-12 overflow-auto">
        <HourlyTable :rows="s.hourly" />
      </UCard>
    </main>

    <USkeleton v-else-if="!error" class="h-96" />

    <p v-if="debug" class="fixed right-2 bottom-2 rounded-sm bg-elevated px-2 font-mono text-sm">
      latensi: {{ lastLatencyMs ?? '-' }} ms
    </p>
  </div>
</template>
