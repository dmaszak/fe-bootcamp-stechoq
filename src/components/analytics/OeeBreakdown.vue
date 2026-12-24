<script setup>
/*
 * Rincian perhitungan OEE satu sesi shift terkunci
 * (GET /reports/oee/sessions/:sessionId/breakdown).
 *
 * Menampilkan angka yang tersimpan saat sesi dikunci berdampingan dengan
 * hasil hitung ulang BE dari data mentah. Bila `consistent` false, ada data
 * yang berubah setelah sesi dikunci: tampil peringatan merah agar diperiksa,
 * FE tidak memilih mana yang benar.
 *
 * Contoh: <OeeBreakdown :session-id="42" />
 */
import { computed, ref, watch } from 'vue'
import { oeeBreakdown } from '../../api/reports'
import { normalizeError } from '../../api/errors'
import { formatDateOnly, formatWib } from '../../utils/date'
import { formatDuration, formatNumber, formatPcs, formatPercent } from '../../utils/format'

const props = defineProps({
  sessionId: { type: Number, required: true }
})

const data = ref(null)
const loading = ref(false)
const error = ref(null)
let seq = 0

async function load() {
  const current = ++seq
  loading.value = true
  error.value = null
  try {
    const result = await oeeBreakdown(props.sessionId)
    if (current === seq) data.value = result
  } catch (err) {
    if (current === seq) error.value = normalizeError(err)
  } finally {
    if (current === seq) loading.value = false
  }
}

watch(() => props.sessionId, load, { immediate: true })

// stored dan recomputed dari BE memakai kunci singkat { a, p, q, oee }
const METRICS = [
  { key: 'a', label: 'Availability' },
  { key: 'p', label: 'Performance' },
  { key: 'q', label: 'Quality' },
  { key: 'oee', label: 'OEE' }
]

const metricRows = computed(() => METRICS.map(metric => ({
  label: metric.label,
  stored: data.value?.stored?.[metric.key] ?? null,
  recomputed: data.value?.recomputed?.[metric.key] ?? null
})))

const metricColumns = [
  { accessorKey: 'label', header: '' },
  { accessorKey: 'stored', header: 'Tersimpan', cell: ({ row }) => formatPercent(row.original.stored) },
  { accessorKey: 'recomputed', header: 'Hitung ulang', cell: ({ row }) => formatPercent(row.original.recomputed) }
]

// Komponen waktu dan jumlah yang dipakai BE. Rumus ditulis sebagai teks
// penjelas saja; FE tidak menghitung ulang.
const components = computed(() => {
  const c = data.value?.components
  if (!c) return []
  return [
    { label: 'Durasi shift', value: formatDuration(c.shiftSec) },
    { label: 'Break terjadwal', value: formatDuration(c.scheduledBreakSec) },
    { label: 'Waktu tersedia', value: formatDuration(c.availableSec), hint: 'shift − break terjadwal' },
    { label: 'Break aktual', value: formatDuration(c.actualBreakSec) },
    { label: 'Abnormality', value: formatDuration(c.abnormalitySec) },
    { label: 'Setup (dandori)', value: formatDuration(c.setupSec) },
    { label: 'Downtime', value: formatDuration(c.downtimeSec) },
    { label: 'Waktu operasi', value: formatDuration(c.operatingSec), hint: 'Availability = operasi ÷ tersedia' },
    { label: 'CT rencana', value: `${formatNumber(c.plannedCtSec, { digits: 1 })} detik` },
    { label: 'Rencana', value: formatPcs(c.planQty) },
    { label: 'Actual', value: formatPcs(c.actual), hint: 'Performance = actual × CT ÷ operasi' },
    { label: 'NG', value: formatPcs(c.ng), hint: 'Quality = (actual − NG) ÷ actual' }
  ]
})

const downtimeColumns = [
  { accessorKey: 'type', header: 'Jenis' },
  { accessorKey: 'startedAt', header: 'Mulai', cell: ({ row }) => formatWib(row.original.startedAt, 'HH:mm') },
  { accessorKey: 'endedAt', header: 'Selesai', cell: ({ row }) => formatWib(row.original.endedAt, 'HH:mm') },
  { accessorKey: 'durationSec', header: 'Durasi', cell: ({ row }) => formatDuration(row.original.durationSec) },
  { accessorKey: 'reasonName', header: 'Alasan', cell: ({ row }) => row.original.reasonName ?? '-' }
]

const defectColumns = [
  { accessorKey: 'occurredAt', header: 'Waktu', cell: ({ row }) => formatWib(row.original.occurredAt, 'HH:mm') },
  { accessorKey: 'defectName', header: 'Defect', cell: ({ row }) => `${row.original.defectCode} · ${row.original.defectName}` },
  { accessorKey: 'qty', header: 'Qty', cell: ({ row }) => formatPcs(row.original.qty) },
  { accessorKey: 'note', header: 'Catatan', cell: ({ row }) => row.original.note || '-' }
]
</script>

<template>
  <div class="flex flex-col gap-4">
    <UAlert
      v-if="error"
      color="error"
      variant="subtle"
      icon="i-lucide-circle-alert"
      title="Rincian OEE gagal dimuat"
      :description="error.message"
      :actions="[{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: load }]"
    />

    <USkeleton v-else-if="loading && !data" class="h-64" />

    <template v-else-if="data">
      <p class="text-sm text-muted">
        {{ data.machineCode }} · {{ data.shiftName }} · {{ formatDateOnly(data.productionDate) }} · {{ data.workOrderNumber }}
      </p>

      <UAlert
        v-if="data.consistent === false"
        color="error"
        variant="subtle"
        icon="i-lucide-triangle-alert"
        title="Nilai tersimpan berbeda dengan hitung ulang"
        description="Data sesi ini berubah setelah dikunci. Laporkan ke tim BE untuk diperiksa; jangan memilih salah satu angka sendiri."
      />

      <UTable :data="metricRows" :columns="metricColumns" />

      <dl class="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <div v-for="item in components" :key="item.label" class="flex justify-between gap-4 border-b border-default py-1">
          <dt class="text-muted">
            {{ item.label }}
            <span v-if="item.hint" class="block text-xs text-dimmed">{{ item.hint }}</span>
          </dt>
          <dd class="font-medium tabular-nums text-highlighted">
            {{ item.value }}
          </dd>
        </div>
      </dl>

      <div>
        <h3 class="mb-2 text-sm font-semibold text-highlighted">
          Kejadian downtime
        </h3>
        <UTable :data="data.events.downtime" :columns="downtimeColumns">
          <template #empty>
            <p class="text-sm text-muted">
              Tidak ada downtime.
            </p>
          </template>
        </UTable>
      </div>

      <div>
        <h3 class="mb-2 text-sm font-semibold text-highlighted">
          Catatan NG
        </h3>
        <UTable :data="data.events.defects" :columns="defectColumns">
          <template #empty>
            <p class="text-sm text-muted">
              Tidak ada NG.
            </p>
          </template>
        </UTable>
      </div>
    </template>
  </div>
</template>
