<script setup>
/*
 * Downtime per hari dalam menit, dipisah tiga jenis:
 *   Unplanned (abnormality) dan Planned (setup/dandori) ditumpuk dalam satu
 *   batang "downtime"; Break berdiri sendiri karena bukan kerugian.
 * Warna mengikuti config/activityColors.js, sama dengan timeline Andon.
 * Klik batang untuk melihat kejadiannya.
 */
import { computed, ref, useTemplateRef } from 'vue'
import { downtimeEvents } from '../../api/reports'
import { ACTIVITY } from '../../config/activityColors'
import { useReport } from '../../composables/useReport'
import { useSharedFilter } from '../../composables/useSharedFilter'
import { downloadChart, exportName, exportToXlsx } from '../../utils/export'
import { formatDateOnly, formatWib } from '../../utils/date'
import { formatDuration, formatNumber } from '../../utils/format'
import { toParams } from '../../utils/reportFilter'

definePage({ meta: { permission: 'analytics:read' } })

const { data, loading, error, load, reload } = useReport('downtime')
const { filter, error: filterError } = useSharedFilter(load)
const chart = useTemplateRef('chart')

const summary = computed(() => data.value?.summary ?? null)
const series = computed(() => data.value?.series ?? [])

// Menit dari BE bisa berdesimal
function formatMin(value) {
  const text = formatNumber(value, { digits: 1 })
  return text === '-' ? text : `${text} menit`
}

// Nama seri grafik → jenis kejadian di GET /reports/downtime/events
const KINDS = [
  { name: 'Unplanned', key: 'unplannedMin', type: 'ABNORMALITY', activity: ACTIVITY.abnormality, stack: 'downtime' },
  { name: 'Planned', key: 'plannedMin', type: 'SETUP', activity: ACTIVITY.setup, stack: 'downtime' },
  { name: 'Break', key: 'breakMin', type: 'BREAK', activity: ACTIVITY.break, stack: 'break' }
]

const chartOption = computed(() => ({
  tooltip: { trigger: 'axis', valueFormatter: value => formatMin(value) },
  legend: { top: 0 },
  grid: { left: 56, right: 24, bottom: 32, top: 40 },
  xAxis: { type: 'category', data: series.value.map(row => formatDateOnly(row.productionDate, 'd MMM')) },
  yAxis: { type: 'value', name: 'menit', axisLabel: { formatter: value => formatNumber(value) } },
  series: KINDS.map(kind => ({
    name: kind.name,
    type: 'bar',
    stack: kind.stack,
    itemStyle: { color: kind.activity.color },
    data: series.value.map(row => row[kind.key])
  }))
}))

// ---------------------------------------------------------------------------
// Drill-down: kejadian satu jenis pada satu tanggal
// ---------------------------------------------------------------------------

const drill = ref({ open: false, title: '', fetch: null })

function openEvents(kind, productionDate = null) {
  const base = {
    ...toParams(filter.value),
    type: kind.type,
    ...(productionDate ? { date: productionDate } : {})
  }
  drill.value = {
    open: true,
    title: `${kind.activity.label} · ${productionDate ? formatDateOnly(productionDate) : 'semua tanggal'}`,
    fetch: ({ page, limit }) => downtimeEvents({ ...base, page, limit })
  }
}

function onChartClick(params) {
  const kind = KINDS.find(item => item.name === params.seriesName)
  const row = series.value[params.dataIndex]
  if (kind && row) openEvents(kind, row.productionDate)
}

const eventColumns = [
  { accessorKey: 'startedAt', header: 'Mulai', cell: ({ row }) => formatWib(row.original.startedAt, 'dd MMM HH:mm') },
  { accessorKey: 'endedAt', header: 'Selesai', cell: ({ row }) => formatWib(row.original.endedAt, 'HH:mm') },
  { accessorKey: 'durationSec', header: 'Durasi', cell: ({ row }) => formatDuration(row.original.durationSec) },
  { accessorKey: 'machineCode', header: 'Mesin' },
  { accessorKey: 'workOrderNumber', header: 'Work order', cell: ({ row }) => row.original.workOrderNumber ?? '-' },
  { accessorKey: 'reasonName', header: 'Alasan', cell: ({ row }) => row.original.reasonName ?? '-' },
  // Lewat target hanya untuk setup dan break yang punya durasi standar
  { accessorKey: 'overTargetSec', header: 'Lewat target', cell: ({ row }) => formatDuration(row.original.overTargetSec) }
]

function onExportXlsx() {
  exportToXlsx(series.value, [
    { key: 'productionDate', label: 'Tanggal' },
    { key: 'unplannedMin', label: 'Unplanned (menit)' },
    { key: 'plannedMin', label: 'Planned (menit)' },
    { key: 'breakMin', label: 'Break (menit)' }
  ], exportName('downtime', filter.value))
}
</script>

<template>
  <ReportPanel
    id="analytics-downtime"
    v-model:filter="filter"
    title="Downtime"
    :filter-error="filterError"
    :loading="loading"
    :error="error"
    :has-data="Boolean(data)"
    :empty="series.length === 0"
    @retry="reload"
  >
    <template #actions>
      <UButton
        label="PNG"
        icon="i-lucide-image-down"
        color="neutral"
        variant="outline"
        :disabled="series.length === 0"
        @click="downloadChart(chart, exportName('downtime', filter))"
      />
      <UButton
        label="Excel"
        icon="i-lucide-file-spreadsheet"
        color="neutral"
        variant="outline"
        :disabled="series.length === 0"
        @click="onExportXlsx"
      />
    </template>

    <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <KpiCard
        label="Downtime"
        :value="summary.downtimeMin"
        :formatter="formatMin"
        icon="i-lucide-timer-off"
      />
      <KpiCard
        label="Unplanned"
        :value="summary.unplannedMin"
        :formatter="formatMin"
        icon="i-lucide-triangle-alert"
      />
      <KpiCard
        label="Planned (setup)"
        :value="summary.plannedMin"
        :formatter="formatMin"
        icon="i-lucide-wrench"
      />
      <KpiCard
        label="Break"
        :value="summary.breakMin"
        :formatter="formatMin"
        icon="i-lucide-coffee"
      />
    </div>

    <UPageCard title="Downtime per hari" description="Klik batang untuk melihat kejadiannya" variant="subtle">
      <template #footer>
        <div class="flex flex-wrap gap-2">
          <UButton
            v-for="kind in KINDS"
            :key="kind.type"
            :label="`Semua ${kind.activity.label.toLowerCase()}`"
            icon="i-lucide-list"
            color="neutral"
            variant="ghost"
            size="sm"
            @click="openEvents(kind)"
          />
        </div>
      </template>
      <ChartBase
        ref="chart"
        :option="chartOption"
        :loading="loading"
        @click="onChartClick"
      />
    </UPageCard>

    <DrilldownSlideover
      v-model:open="drill.open"
      :title="drill.title"
      :columns="eventColumns"
      :fetch="drill.fetch"
    >
      <template #summary="{ meta }">
        {{ formatNumber(meta.total) }} kejadian, total {{ formatMin(meta.totalMin) }}
      </template>
    </DrilldownSlideover>
  </ReportPanel>
</template>
