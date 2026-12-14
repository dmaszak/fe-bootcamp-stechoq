// Bantuan tampilan layar Andon: hanya pewarnaan dan pengurutan. KPI tetap
// dihitung BE; tidak ada angka yang dihitung di sini.
import { formatJamWib } from './date'

/**
 * CT aktual dibanding rencana: hijau bila sesuai atau lebih cepat, kuning
 * bila lebih lambat sampai 10%, merah bila lebih dari itu.
 *   ctTone(11.8, 12) → 'success'   ctTone(13, 12) → 'warning'
 *   ctTone(14, 12)   → 'error'     ctTone(null, 12) → 'neutral'
 */
export function ctTone(actualSec, plannedSec) {
  if (!actualSec || !plannedSec) return 'neutral'
  const ratio = actualSec / plannedSec
  if (ratio <= 1) return 'success'
  if (ratio <= 1.1) return 'warning'
  return 'error'
}

/**
 * Baris KPI per jam diurutkan menurut WAKTU, bukan angka jam: shift
 * 22:00–06:00 tampil 22, 23, 00, …, 05. Array asli tidak diubah (sort
 * mengubah array di tempat, jadi disalin dulu).
 * Kolom `jam` berisi rentang WIB dengan en dash, misalnya '22:00–23:00'.
 */
export const hourlyRows = (rows = []) =>
  [...rows]
    .sort((a, b) => Date.parse(a.hourStart) - Date.parse(b.hourStart))
    .map(r => ({ ...r, jam: `${formatJamWib(r.hourStart)}–${formatJamWib(Date.parse(r.hourStart) + 3600e3)}` }))
