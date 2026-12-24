<script setup>
/*
 * Galeri ChartBase untuk pertemuan P09 dan P10. Semua data di sini tiruan,
 * tetapi bentuknya meniru respons laporan BE: { summary, series } dengan
 * rasio berupa PECAHAN (0,981 = 98,1%). Setiap grafik hanyalah objek
 * `option` ECharts; salin yang dibutuhkan.
 *
 * FE tidak menghitung KPI: OK ratio, persen kumulatif Pareto, dan durasi
 * downtime sudah dikirim BE. Halaman ini hanya menyusun dan memformat.
 */
import { useTemplateRef } from 'vue'
import { ACTIVITY } from '../../config/activityColors'
import { formatWib, hourLabel, wibToUtc } from '../../utils/date'
import { formatNumber, formatPercent } from '../../utils/format'
import { toPareto } from '../../utils/pareto'

// ---------------------------------------------------------------------------
// 1. Produktivitas: batang output + garis OK ratio di sumbu kedua
// ---------------------------------------------------------------------------

// Bentuk seperti GET /reports/productivity?groupBy=... (per jam di sini agar ringkas)
const productivity = {
  summary: { output: 2875, ngQty: 69, okRatio: 0.976 },
  series: [
    { hourStart: '2026-10-05T23:00:00.000Z', output: 410, ngQty: 12, okRatio: 0.971, insufficientData: false },
    { hourStart: '2026-10-06T00:00:00.000Z', output: 455, ngQty: 8, okRatio: 0.982, insufficientData: false },
    { hourStart: '2026-10-06T01:00:00.000Z', output: 380, ngQty: 20, okRatio: 0.947, insufficientData: false },
    // Mesin berhenti: output tetap tampil 0, rasio null karena datanya kurang
    { hourStart: '2026-10-06T02:00:00.000Z', output: 0, ngQty: 0, okRatio: null, insufficientData: true },
    { hourStart: '2026-10-06T03:00:00.000Z', output: 470, ngQty: 5, okRatio: 0.989, insufficientData: false },
    { hourStart: '2026-10-06T04:00:00.000Z', output: 462, ngQty: 9, okRatio: 0.981, insufficientData: false },
    { hourStart: '2026-10-06T05:00:00.000Z', output: 250, ngQty: 4, okRatio: 0.984, insufficientData: false },
    { hourStart: '2026-10-06T06:00:00.000Z', output: 448, ngQty: 11, okRatio: 0.975, insufficientData: false }
  ]
}

const productivityOption = {
  tooltip: { trigger: 'axis' },
  legend: { top: 0 },
  grid: { left: 48, right: 56, bottom: 32, top: 40 },
  xAxis: { type: 'category', data: productivity.series.map(row => hourLabel(row.hourStart)) },
  yAxis: [
    { type: 'value', name: 'pcs' },
    { type: 'value', name: 'OK ratio', min: 0, max: 1, axisLabel: { formatter: value => formatPercent(value) }, splitLine: { show: false } }
  ],
  series: [
    {
      name: 'Output',
      type: 'bar',
      data: productivity.series.map(row => row.output),
      tooltip: { valueFormatter: value => `${formatNumber(value)} pcs` }
    },
    {
      name: 'OK ratio',
      type: 'line',
      yAxisIndex: 1,
      // null membuat garis terputus pada jam tanpa produksi
      data: productivity.series.map(row => row.okRatio),
      tooltip: { valueFormatter: value => formatPercent(value) }
    }
  ]
}

// ---------------------------------------------------------------------------
// 2. Pareto defect: batang terurut turun + garis persen kumulatif
// ---------------------------------------------------------------------------

// Bentuk seperti GET /reports/defects: BE sudah mengurutkan dari jumlah
// terbesar dan mengirim cumulativePct sebagai PERSEN 0–100 (bukan pecahan).
// toPareto() mengubahnya ke pecahan agar tetap memakai formatPercent.
const defects = {
  summary: { totalNg: 100, defectTypes: 5 },
  series: toPareto([
    { defectId: 1, code: 'DF-01', name: 'Short shot', qty: 42, cumulativePct: 42 },
    { defectId: 3, code: 'DF-03', name: 'Sink mark', qty: 27, cumulativePct: 69 },
    { defectId: 2, code: 'DF-02', name: 'Flash', qty: 18, cumulativePct: 87 },
    { defectId: 6, code: 'DF-06', name: 'Weld line', qty: 9, cumulativePct: 96 },
    { defectId: 8, code: 'DF-08', name: 'Burn mark', qty: 4, cumulativePct: 100 }
  ])
}

const paretoOption = {
  tooltip: { trigger: 'axis' },
  legend: { top: 0 },
  grid: { left: 48, right: 56, bottom: 32, top: 40 },
  xAxis: { type: 'category', data: defects.series.map(row => row.name) },
  yAxis: [
    { type: 'value', name: 'pcs' },
    { type: 'value', min: 0, max: 1, axisLabel: { formatter: value => formatPercent(value) }, splitLine: { show: false } }
  ],
  series: [
    { name: 'Jumlah NG', type: 'bar', data: defects.series.map(row => row.qty) },
    {
      name: 'Kumulatif',
      type: 'line',
      yAxisIndex: 1,
      data: defects.series.map(row => row.cumulativeRatio),
      tooltip: { valueFormatter: value => formatPercent(value) },
      // Garis bantu 80%: aturan Pareto
      markLine: { symbol: 'none', data: [{ yAxis: 0.8 }], label: { formatter: '80%', position: 'insideStartTop' }, lineStyle: { type: 'dashed' } }
    }
  ]
}

// ---------------------------------------------------------------------------
// 3. Downtime per mesin: planned dan unplanned ditumpuk, break terpisah
// ---------------------------------------------------------------------------

// Bentuk seperti GET /reports/downtime: durasi dalam detik
const downtime = {
  series: [
    { machineCode: 'MC-01', plannedSec: 2700, unplannedSec: 1800, breakSec: 3600 },
    { machineCode: 'MC-02', plannedSec: 3600, unplannedSec: 5100, breakSec: 3600 },
    { machineCode: 'MC-03', plannedSec: 5400, unplannedSec: 0, breakSec: 2700 }
  ]
}

// Detik → menit hanya untuk skala sumbu, bukan menghitung KPI
const toMinutes = seconds => seconds / 60

const downtimeOption = {
  tooltip: { trigger: 'axis', valueFormatter: value => `${formatNumber(value)} menit` },
  legend: { top: 0 },
  grid: { left: 48, right: 24, bottom: 32, top: 40 },
  xAxis: { type: 'category', data: downtime.series.map(row => row.machineCode) },
  yAxis: { type: 'value', name: 'menit' },
  series: [
    // stack yang sama → batang ditumpuk
    { name: 'Planned', type: 'bar', stack: 'downtime', data: downtime.series.map(row => toMinutes(row.plannedSec)) },
    { name: 'Unplanned', type: 'bar', stack: 'downtime', data: downtime.series.map(row => toMinutes(row.unplannedSec)) },
    // Break bukan downtime, jadi batangnya berdiri sendiri (tanpa stack)
    { name: 'Break', type: 'bar', data: downtime.series.map(row => toMinutes(row.breakSec)) }
  ]
}

// ---------------------------------------------------------------------------
// 4. Grafik Planning: timeline tiga baris pada satu sumbu waktu
// ---------------------------------------------------------------------------

// Baris dari atas ke bawah; `row` pada segmen dari BE memakai kunci ini
const ROWS = [
  { key: 'monthly', label: 'Rencana bulanan' },
  { key: 'daily', label: 'Rencana harian' },
  { key: 'actual', label: 'Realisasi' }
]

// Jenis segmen dan warnanya dari satu peta (config/activityColors.js), sama
// dengan layar Andon dan grafik downtime P10
const KINDS = ACTIVITY

// Segmen dari BE selalu dalam UTC: { row, start, end, kind }, sama dengan
// planning.segments pada keadaan penuh Andon. Di sini disusun dari jam WIB
// supaya mudah dibaca.
const DATE = '2026-10-06'
const segment = (row, start, end, kind) => ({ row, start: wibToUtc(DATE, start), end: wibToUtc(DATE, end), kind })

const segments = [
  segment('monthly', '06:00', '14:00', 'production'),
  segment('daily', '06:00', '06:45', 'setup'),
  segment('daily', '06:45', '15:30', 'production'),
  segment('actual', '06:00', '07:00', 'setup'),
  segment('actual', '07:00', '09:30', 'production'),
  segment('actual', '09:30', '10:10', 'abnormality'),
  segment('actual', '10:10', '12:00', 'production'),
  segment('actual', '12:00', '13:00', 'break'),
  segment('actual', '13:00', '13:20', 'idle'),
  segment('actual', '13:20', '15:45', 'production')
]

const NORMAL_END = wibToUtc(DATE, '14:00') // akhir jam kerja normal; setelahnya lembur

// renderItem menggambar satu persegi panjang per segmen.
// api.value(n) membaca kolom ke-n dari data: [baris, mulai, selesai]
// api.coord([x, y]) mengubah nilai data menjadi posisi piksel
function renderSegment(params, api) {
  const row = api.value(0)
  const start = api.coord([api.value(1), row])
  const end = api.coord([api.value(2), row])
  const height = api.size([0, 1])[1] * 0.6

  return {
    type: 'rect',
    shape: { x: start[0], y: start[1] - height / 2, width: end[0] - start[0], height },
    // api.visual('color') mengambil warna dari itemStyle series
    style: { fill: api.visual('color') }
  }
}

const planningOption = {
  // useUTC: garis bantu sumbu jatuh tepat di pergantian jam UTC. Karena WIB
  // = UTC+7 (selisih jam bulat), posisinya juga tepat di pergantian jam WIB
  // di browser mana pun. Label tetap ditampilkan dalam WIB lewat formatWib.
  useUTC: true,
  tooltip: {
    formatter: params => `${params.marker}${params.seriesName}<br>${formatWib(params.value[1], 'HH:mm')}–${formatWib(params.value[2], 'HH:mm')} WIB`
  },
  legend: { top: 0 },
  grid: { left: 120, right: 24, bottom: 56, top: 64 },
  dataZoom: [{ type: 'inside', filterMode: 'weakFilter' }, { type: 'slider', filterMode: 'weakFilter', height: 16, bottom: 8, labelFormatter: value => formatWib(value, 'HH:mm') }],
  xAxis: {
    type: 'time',
    min: wibToUtc(DATE, '06:00'),
    max: wibToUtc(DATE, '16:00'),
    axisLabel: { formatter: value => formatWib(value, 'HH:mm') }
  },
  yAxis: { type: 'category', data: ROWS.map(row => row.label), inverse: true },
  // Satu series per jenis segmen supaya legenda muncul otomatis
  series: Object.entries(KINDS).map(([kind, config], index) => ({
    name: config.label,
    type: 'custom',
    renderItem: renderSegment,
    itemStyle: { color: config.color },
    encode: { x: [1, 2], y: 0 },
    data: segments
      .filter(item => item.kind === kind)
      // Nomor baris (indeks ROWS), mulai, selesai
      .map(item => [ROWS.findIndex(row => row.key === item.row), item.start, item.end]),
    // Garis penanda cukup dipasang di satu series
    ...(index === 0 && {
      markLine: {
        symbol: 'none',
        lineStyle: { type: 'dashed', color: '#f59e0b', width: 2 },
        label: { formatter: 'Akhir jam normal', position: 'start' },
        data: [{ xAxis: NORMAL_END }]
      }
    })
  }))
}

// ---------------------------------------------------------------------------
// Ekspor gambar lewat getDataURL() dari ChartBase
// ---------------------------------------------------------------------------

const planningChart = useTemplateRef('planningChart')

function downloadPlanning() {
  const url = planningChart.value?.getDataURL()
  if (!url) return
  const link = document.createElement('a')
  link.href = url
  link.download = 'grafik-planning.png'
  link.click()
}
</script>

<template>
  <UDashboardPanel id="contoh-grafik">
    <template #header>
      <UDashboardNavbar title="Contoh: galeri grafik">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <div class="grid gap-6 xl:grid-cols-2">
        <UPageCard title="1. Produktivitas per jam" description="Batang output dan garis OK ratio di sumbu kanan" variant="subtle">
          <ChartBase :option="productivityOption" />
        </UPageCard>

        <UPageCard title="2. Pareto defect" description="Terurut turun dengan garis persen kumulatif" variant="subtle">
          <ChartBase :option="paretoOption" />
        </UPageCard>

        <UPageCard title="3. Downtime per mesin" description="Planned dan unplanned ditumpuk, break sebagai seri terpisah" variant="subtle">
          <ChartBase :option="downtimeOption" />
        </UPageCard>

        <UPageCard title="4. Grafik Planning" description="Data UTC ditampilkan dalam WIB. Geser/zoom dengan roda tetikus." variant="subtle">
          <template #footer>
            <UButton
              label="Unduh PNG"
              icon="i-lucide-download"
              color="neutral"
              variant="outline"
              @click="downloadPlanning"
            />
          </template>
          <ChartBase ref="planningChart" :option="planningOption" height="280px" />
        </UPageCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
