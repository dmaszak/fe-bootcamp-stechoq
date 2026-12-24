<script setup>
/*
 * OEE = Availability × Performance × Quality, dihitung BE dari sesi shift
 * yang sudah terkunci. Halaman ini menampilkan:
 *   - KPI dengan perubahan dibanding periode sebelumnya yang sama panjang
 *   - tren harian, klik titik OEE → daftar sesi tanggal itu
 *   - peringkat mesin (1 = terendah), klik batang → daftar sesi mesin itu
 *   - klik baris sesi → rincian perhitungan (OeeBreakdown)
 */
import { computed, ref, useTemplateRef } from 'vue'
import { oeeSessions } from '../../api/reports'
import { useReport } from '../../composables/useReport'
import { useSharedFilter } from '../../composables/useSharedFilter'
import { downloadChart, exportName, exportToXlsx } from '../../utils/export'
import { formatDateOnly } from '../../utils/date'
import { formatNumber, formatPcs, formatPercent } from '../../utils/format'
import { toParams } from '../../utils/reportFilter'

definePage({ meta: { permission: 'analytics:read' } })

const { data, loading, error, load, reload } = useReport('oee')
const { filter, error: filterError } = useSharedFilter(load)
const trendChart = useTemplateRef('trendChart')

const summary = computed(() => data.value?.summary ?? null)
const series = computed(() => data.value?.series ?? [])
// Peringkat 1 (OEE terendah) di paling atas
const machines = computed(() => [...(data.value?.machines ?? [])].sort((a, b) => a.rank - b.rank))
const insufficient = computed(() => summary.value?.insufficientData === true)

// Nilai KPI: '-' bila BE menandai datanya kurang, bukan 0%
function kpi(key) {
  return insufficient.value ? null : summary.value[key]
}

const OEE = 'OEE'
const percentAxis = { type: 'value', min: 0, max: 1, axisLabel: { formatter: value => formatPercent(value) } }

const trendOption = computed(() => ({
  tooltip: { trigger: 'axis', valueFormatter: value => formatPercent(value) },
  legend: { top: 0 },
  grid: { left: 56, right: 24, bottom: 32, top: 40 },
  xAxis: { type: 'category', data: series.value.map(row => formatDateOnly(row.productionDate, 'd MMM')) },
  yAxis: percentAxis,
  series: [
    {
      name: OEE,
      type: 'line',
      symbolSize: 8,
      lineStyle: { width: 3 },
      data: series.value.map(row => row.oee),
      markLine: summary.value?.target === null || summary.value?.target === undefined
        ? undefined
        : { symbol: 'none', data: [{ yAxis: summary.value.target }], label: { formatter: `Target ${formatPercent(summary.value.target)}` }, lineStyle: { type: 'dashed' } }
    },
    { name: 'Availability', type: 'line', data: series.value.map(row => row.availability) },
    { name: 'Performance', type: 'line', data: series.value.map(row => row.performance) },
    { name: 'Quality', type: 'line', data: series.value.map(row => row.quality) }
  ]
}))

const machineOption = computed(() => ({
  tooltip: { trigger: 'axis', valueFormatter: value => formatPercent(value) },
  grid: { left: 72, right: 24, bottom: 32, top: 16 },
  xAxis: percentAxis,
  yAxis: { type: 'category', inverse: true, data: machines.value.map(row => row.machineCode) },
  series: [{ name: OEE, type: 'bar', data: machines.value.map(row => row.oee) }]
}))

// ---------------------------------------------------------------------------
// Drill-down: sesi → rincian
// ---------------------------------------------------------------------------

const drill = ref({ open: false, title: '', fetch: null })
const breakdown = ref({ open: false, sessionId: null, title: '' })

function openSessions(title, extra) {
  const base = { ...toParams(filter.value), ...extra }
  drill.value = {
    open: true,
    title,
    fetch: ({ page, limit }) => oeeSessions({ ...base, page, limit })
  }
}

function onTrendClick(params) {
  // Hanya titik garis OEE; garis A/P/Q tidak punya rincian sendiri
  if (params.seriesName !== OEE) return
  const row = series.value[params.dataIndex]
  if (row) openSessions(`Sesi ${formatDateOnly(row.productionDate)}`, { date: row.productionDate })
}

function onMachineClick(params) {
  const row = machines.value[params.dataIndex]
  if (row) openSessions(`Sesi ${row.machineCode} · ${row.machineName}`, { machineId: row.machineId })
}

function onSessionSelect(session) {
  breakdown.value = {
    open: true,
    sessionId: session.sessionId,
    title: `Rincian OEE ${session.machineCode} · ${session.shiftName}`
  }
}

const sessionColumns = [
  { accessorKey: 'productionDate', header: 'Tanggal', cell: ({ row }) => formatDateOnly(row.original.productionDate, 'dd MMM') },
  { accessorKey: 'machineCode', header: 'Mesin' },
  { accessorKey: 'shiftName', header: 'Shift' },
  { accessorKey: 'workOrderNumber', header: 'Work order' },
  { accessorKey: 'partNumber', header: 'Part' },
  { accessorKey: 'actual', header: 'Actual', cell: ({ row }) => formatPcs(row.original.actual) },
  { accessorKey: 'ng', header: 'NG', cell: ({ row }) => formatPcs(row.original.ng) },
  { accessorKey: 'availability', header: 'A', cell: ({ row }) => formatPercent(row.original.availability) },
  { accessorKey: 'performance', header: 'P', cell: ({ row }) => formatPercent(row.original.performance) },
  { accessorKey: 'quality', header: 'Q', cell: ({ row }) => formatPercent(row.original.quality) },
  { accessorKey: 'oee', header: 'OEE', cell: ({ row }) => formatPercent(row.original.oee) }
]

const machineColumns = [
  { accessorKey: 'rank', header: 'Peringkat' },
  { accessorKey: 'machineCode', header: 'Mesin' },
  { accessorKey: 'machineName', header: 'Nama' },
  { accessorKey: 'availability', header: 'Availability', cell: ({ row }) => formatPercent(row.original.availability) },
  { accessorKey: 'performance', header: 'Performance', cell: ({ row }) => formatPercent(row.original.performance) },
  { accessorKey: 'quality', header: 'Quality', cell: ({ row }) => formatPercent(row.original.quality) },
  { accessorKey: 'oee', header: 'OEE', cell: ({ row }) => formatPercent(row.original.oee) }
]

function onExportXlsx() {
  exportToXlsx(machines.value, [
    { key: 'rank', label: 'Peringkat' },
    { key: 'machineCode', label: 'Mesin' },
    { key: 'machineName', label: 'Nama' },
    { key: 'availability', label: 'Availability', numFmt: '0.0%' },
    { key: 'performance', label: 'Performance', numFmt: '0.0%' },
    { key: 'quality', label: 'Quality', numFmt: '0.0%' },
    { key: 'oee', label: 'OEE', numFmt: '0.0%' }
  ], exportName('oee', filter.value))
}
</script>

<template>
  <ReportPanel
    id="analytics-oee"
    v-model:filter="filter"
    title="OEE"
    :filter-error="filterError"
    :loading="loading"
    :error="error"
    :has-data="Boolean(data)"
    :empty="series.length === 0 && machines.length === 0"
    @retry="reload"
  >
    <template #actions>
      <UButton
        label="PNG"
        icon="i-lucide-image-down"
        color="neutral"
        variant="outline"
        :disabled="series.length === 0"
        @click="downloadChart(trendChart, exportName('oee', filter))"
      />
      <UButton
        label="Excel"
        icon="i-lucide-file-spreadsheet"
        color="neutral"
        variant="outline"
        :disabled="machines.length === 0"
        @click="onExportXlsx"
      />
    </template>

    <UAlert
      v-if="insufficient"
      color="neutral"
      variant="subtle"
      icon="i-lucide-info"
      title="Data belum cukup"
      description="Belum ada sesi shift terkunci yang bisa dihitung OEE-nya pada rentang ini."
    />

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        label="OEE"
        :value="kpi('oee')"
        :target="summary.target"
        :delta="summary.oeeDelta"
        :formatter="formatPercent"
        icon="i-lucide-gauge"
      />
      <KpiCard
        label="Availability"
        :value="kpi('availability')"
        :delta="summary.availabilityDelta"
        :formatter="formatPercent"
        icon="i-lucide-clock"
      />
      <KpiCard
        label="Performance"
        :value="kpi('performance')"
        :delta="summary.performanceDelta"
        :formatter="formatPercent"
        icon="i-lucide-zap"
      />
      <KpiCard
        label="Quality"
        :value="kpi('quality')"
        :delta="summary.qualityDelta"
        :formatter="formatPercent"
        icon="i-lucide-badge-check"
      />
    </div>

    <p class="text-sm text-muted">
      Dari {{ formatNumber(summary.shiftCount) }} sesi shift terkunci.
      <template v-if="summary.previous">
        Perubahan dibanding {{ formatDateOnly(summary.previous.from) }} – {{ formatDateOnly(summary.previous.to) }}.
      </template>
    </p>

    <UPageCard title="Tren OEE harian" description="Klik titik OEE untuk melihat sesi pada tanggal itu" variant="subtle">
      <ChartBase
        ref="trendChart"
        :option="trendOption"
        :loading="loading"
        @click="onTrendClick"
      />
    </UPageCard>

    <UPageCard title="OEE per mesin" description="Peringkat 1 = OEE terendah. Klik batang untuk melihat sesi mesin itu" variant="subtle">
      <ChartBase
        :option="machineOption"
        :loading="loading"
        :height="`${Math.max(200, machines.length * 36 + 48)}px`"
        @click="onMachineClick"
      />
      <UTable :data="machines" :columns="machineColumns" class="mt-4" />
    </UPageCard>

    <DrilldownSlideover
      v-model:open="drill.open"
      :title="drill.title"
      description="Klik baris untuk melihat rincian perhitungan"
      :columns="sessionColumns"
      :fetch="drill.fetch"
      selectable
      @select="onSessionSelect"
    />

    <UModal v-model:open="breakdown.open" :title="breakdown.title" :ui="{ content: 'sm:max-w-3xl' }">
      <template #body>
        <OeeBreakdown v-if="breakdown.sessionId" :session-id="breakdown.sessionId" />
      </template>
    </UModal>
  </ReportPanel>
</template>
