<script setup>
/*
 * Pareto defect: batang qty NG per jenis defect (terurut turun dari BE)
 * dan garis persen kumulatif. Klik batang untuk melihat catatan NG-nya.
 */
import { computed, ref, useTemplateRef } from 'vue'
import { defectLogs } from '../../api/reports'
import { useReport } from '../../composables/useReport'
import { useSharedFilter } from '../../composables/useSharedFilter'
import { downloadChart, exportName, exportToXlsx } from '../../utils/export'
import { formatWib } from '../../utils/date'
import { formatNumber, formatPcs, formatPercent } from '../../utils/format'
import { toPareto } from '../../utils/pareto'
import { toParams } from '../../utils/reportFilter'

definePage({ meta: { permission: 'analytics:read' } })

const { data, loading, error, load, reload } = useReport('defects')
const { filter, error: filterError } = useSharedFilter(load)
const chart = useTemplateRef('chart')

const summary = computed(() => data.value?.summary ?? null)
const pareto = computed(() => toPareto(data.value?.series))

const NG = 'NG'

const chartOption = computed(() => ({
  tooltip: { trigger: 'axis' },
  legend: { top: 0 },
  grid: { left: 56, right: 56, bottom: 56, top: 40 },
  xAxis: {
    type: 'category',
    data: pareto.value.map(row => row.name),
    axisLabel: { interval: 0, rotate: pareto.value.length > 6 ? 30 : 0 }
  },
  yAxis: [
    { type: 'value', name: 'pcs', axisLabel: { formatter: value => formatNumber(value) } },
    { type: 'value', name: 'Kumulatif', min: 0, max: 1, axisLabel: { formatter: value => formatPercent(value) }, splitLine: { show: false } }
  ],
  series: [
    { name: NG, type: 'bar', data: pareto.value.map(row => row.qty), tooltip: { valueFormatter: value => formatPcs(value) } },
    {
      name: 'Kumulatif',
      type: 'line',
      yAxisIndex: 1,
      data: pareto.value.map(row => row.cumulativeRatio),
      tooltip: { valueFormatter: value => formatPercent(value) },
      // Garis bantu 80%: jenis defect di kiri garis ini yang diprioritaskan
      markLine: { symbol: 'none', data: [{ yAxis: 0.8 }], label: { formatter: '80%' }, lineStyle: { type: 'dashed' } }
    }
  ]
}))

// ---------------------------------------------------------------------------
// Drill-down: catatan NG satu jenis defect
// ---------------------------------------------------------------------------

const drill = ref({ open: false, title: '', fetch: null })

function onChartClick(params) {
  if (params.seriesName !== NG) return
  const row = pareto.value[params.dataIndex]
  if (!row) return

  const base = toParams(filter.value)
  drill.value = {
    open: true,
    title: `${row.code} · ${row.name}`,
    fetch: ({ page, limit }) => defectLogs(row.defectId, { ...base, page, limit })
  }
}

const logColumns = [
  { accessorKey: 'occurredAt', header: 'Waktu', cell: ({ row }) => formatWib(row.original.occurredAt, 'dd MMM HH:mm') },
  { accessorKey: 'machineCode', header: 'Mesin' },
  { accessorKey: 'workOrderNumber', header: 'Work order' },
  { accessorKey: 'operatorName', header: 'Operator', cell: ({ row }) => row.original.operatorName ?? '-' },
  { accessorKey: 'qty', header: 'Qty', cell: ({ row }) => formatPcs(row.original.qty) },
  { accessorKey: 'note', header: 'Catatan', cell: ({ row }) => row.original.note || '-' }
]

function onExportXlsx() {
  exportToXlsx(pareto.value, [
    { key: 'code', label: 'Kode' },
    { key: 'name', label: 'Defect' },
    { key: 'qty', label: 'NG (pcs)' },
    { key: 'cumulativeRatio', label: 'Kumulatif', numFmt: '0.0%' }
  ], exportName('defect', filter.value))
}
</script>

<template>
  <ReportPanel
    id="analytics-defects"
    v-model:filter="filter"
    title="Pareto defect"
    :filter-error="filterError"
    :loading="loading"
    :error="error"
    :has-data="Boolean(data)"
    :empty="pareto.length === 0"
    empty-description="Tidak ada NG tercatat pada rentang dan filter ini."
    @retry="reload"
  >
    <template #actions>
      <UButton
        label="PNG"
        icon="i-lucide-image-down"
        color="neutral"
        variant="outline"
        :disabled="pareto.length === 0"
        @click="downloadChart(chart, exportName('defect', filter))"
      />
      <UButton
        label="Excel"
        icon="i-lucide-file-spreadsheet"
        color="neutral"
        variant="outline"
        :disabled="pareto.length === 0"
        @click="onExportXlsx"
      />
    </template>

    <div class="grid gap-4 sm:grid-cols-3">
      <KpiCard
        label="Total NG"
        :value="summary.totalNg"
        unit="pcs"
        icon="i-lucide-octagon-x"
      />
      <KpiCard label="Jenis defect" :value="summary.defectTypes" icon="i-lucide-list" />
      <KpiCard
        :label="`Terbanyak: ${pareto[0].name}`"
        :value="pareto[0].qty"
        unit="pcs"
        icon="i-lucide-trending-up"
      />
    </div>

    <UPageCard title="Pareto defect" description="Klik batang untuk melihat catatan NG-nya" variant="subtle">
      <ChartBase
        ref="chart"
        :option="chartOption"
        :loading="loading"
        height="360px"
        @click="onChartClick"
      />
    </UPageCard>

    <DrilldownSlideover
      v-model:open="drill.open"
      :title="drill.title"
      :columns="logColumns"
      :fetch="drill.fetch"
    >
      <template #summary="{ meta }">
        {{ formatNumber(meta.total) }} catatan, total {{ formatPcs(meta.totalQty) }}
      </template>
    </DrilldownSlideover>
  </ReportPanel>
</template>
