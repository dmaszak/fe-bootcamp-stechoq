import { computed } from 'vue'
import { ACTIVITY } from '../config/activityColors'
import { formatJamWib } from '../utils/date'

/*
 * Grafik Planning (panel 4.6): tiga baris pada satu sumbu waktu.
 *
 *   const planningOption = usePlanningOption(computed(() => snapshot.value?.planning))
 *   <ChartBase :option="planningOption" height="260px" />
 *
 * `planning` = { teiji, segments: [{ row, start, end?, kind }] } dalam UTC
 * dari keadaan penuh Andon. Menerima ref atau computed, mengembalikan computed.
 */

const ROWS = ['monthly', 'daily', 'actual']
const ROW_LABEL = ['Rencana bulanan', 'Rencana harian', 'Realisasi']

// Setiap segmen digambar sebagai persegi dari start sampai end di barisnya.
// Data satu segmen: [baris, mulai ms, selesai ms, jenis]
function renderItem(params, api) {
  const row = api.value(0)
  const [x0, y] = api.coord([api.value(1), row])
  const [x1] = api.coord([api.value(2), row])
  const h = api.size([0, 1])[1] * 0.6 // 60% tinggi baris, agar ada jarak antarbaris
  // Lebar minimal 1 px, agar segmen sangat pendek tetap terlihat
  return { type: 'rect', shape: { x: x0, y: y - h / 2, width: Math.max(x1 - x0, 1), height: h }, style: api.style() }
}

export function usePlanningOption(planning) {
  return computed(() => ({
    backgroundColor: 'transparent',
    // Garis bantu sumbu jatuh di pergantian jam UTC, yang juga pergantian jam
    // WIB (selisih tepat 7 jam). Label tetap WIB lewat formatJamWib.
    useUTC: true,
    tooltip: {
      formatter: p => `${ROW_LABEL[p.value[0]]}<br>${ACTIVITY[p.value[3]]?.label ?? p.value[3]}: `
        + `${formatJamWib(p.value[1])}–${formatJamWib(p.value[2])} WIB`
    },
    grid: { left: 120, right: 24, top: 24, bottom: 32 },
    // Sumbu waktu ECharts memakai zona perangkat; label diformat ulang ke WIB
    // agar TV yang disetel ke zona lain tetap menampilkan jam pabrik
    xAxis: { type: 'time', axisLabel: { formatter: v => formatJamWib(v) } },
    yAxis: { type: 'category', data: ROW_LABEL, inverse: true }, // bulanan di atas
    series: [{
      type: 'custom',
      renderItem,
      encode: { x: [1, 2], y: 0 },
      data: (planning.value?.segments ?? []).map(s => ({
        // Segmen realisasi yang masih berjalan tidak punya end: digambar
        // sampai sekarang. Option dihitung ulang setiap planning berubah dari
        // server, jadi segmen berjalan memanjang per perubahan, bukan per detik.
        value: [ROWS.indexOf(s.row), Date.parse(s.start), Date.parse(s.end ?? new Date().toISOString()), s.kind],
        itemStyle: { color: ACTIVITY[s.kind]?.color }
      })),
      // Teiji: akhir jam kerja normal. Produksi di kanannya adalah lembur.
      markLine: planning.value?.teiji
        ? { symbol: 'none', label: { formatter: 'Teiji' }, lineStyle: { type: 'dashed' }, data: [{ xAxis: Date.parse(planning.value.teiji) }] }
        : undefined
    }]
  }))
}
