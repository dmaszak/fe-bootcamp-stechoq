import { TZDate } from '@date-fns/tz'
import { format } from 'date-fns'
import { id } from 'date-fns/locale'

// Semua waktu dari API disimpan dalam UTC. Pabrik berada di WIB, jadi
// tampilan selalu dikonversi ke zona ini, apa pun zona waktu komputer pengguna.
export const TIMEZONE = 'Asia/Jakarta'

const MINUTES_PER_DAY = 24 * 60

/**
 * Menampilkan waktu UTC (string ISO atau Date) dalam WIB.
 * Contoh: formatWib('2026-10-06T01:00:00Z', 'HH:mm') → '08:00'
 */
export function formatWib(isoUtc, pattern = 'dd MMM yyyy HH:mm') {
  if (isoUtc === null || isoUtc === undefined || isoUtc === '') return '-'

  // TZDate membuat tanggal yang "dibaca" dalam zona tertentu,
  // sehingga format() menghasilkan jam WIB, bukan jam lokal browser.
  const date = new TZDate(new Date(isoUtc).getTime(), TIMEZONE)
  return format(date, pattern, { locale: id })
}

/** Mengubah 'HH:mm' menjadi jumlah menit sejak tengah malam. */
export function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

/**
 * Shift disebut lintas tengah malam bila jam selesai lebih kecil dari jam mulai,
 * misalnya 22:00–06:00.
 */
export function isOvernight(startTime, endTime) {
  return timeToMinutes(endTime) < timeToMinutes(startTime)
}

/**
 * Durasi shift dalam menit. Untuk shift lintas tengah malam, selisih yang
 * negatif ditambah 24 jam: 22:00–06:00 → (360 - 1320) + 1440 = 480.
 */
export function shiftDurationMinutes(startTime, endTime) {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime)
  return diff < 0 ? diff + MINUTES_PER_DAY : diff
}

/**
 * Tanggal dan jam WIB ke string ISO UTC.
 * Contoh: wibToUtc('2026-10-06', '07:00') → '2026-10-06T00:00:00.000Z'
 */
export function wibToUtc(localDate, time) {
  const [year, month, day] = localDate.split('-').map(Number)
  const [hour, minute] = time.split(':').map(Number)
  // Bulan pada Date dimulai dari 0, jadi dikurangi satu
  const date = new TZDate(year, month - 1, day, hour, minute, TIMEZONE)
  return new Date(date.getTime()).toISOString()
}

/**
 * Tanggal produksi: tanggal MULAI shift dalam WIB ('yyyy-MM-dd'), aturan yang
 * sama dengan BE. Shift malam yang mulai 22:00 WIB tanggal 6 dan selesai
 * tanggal 7 tetap tercatat sebagai produksi tanggal 6.
 * Contoh: productionDate('2026-10-06T15:00:00.000Z') → '2026-10-06' (22:00 WIB)
 */
export function productionDate(startedAtUtc) {
  if (!startedAtUtc) return null
  return formatWib(startedAtUtc, 'yyyy-MM-dd')
}

/**
 * Jam dan menit WIB untuk grafik dan tabel Andon. Menerima string ISO,
 * Date, atau milidetik (nilai sumbu waktu ECharts).
 * Contoh: formatJamWib('2026-12-14T15:00:00Z') → '22:00'
 */
export function formatJamWib(value) {
  return formatWib(value, 'HH:mm')
}

/**
 * Label kolom tabel KPI per jam, dalam WIB.
 * Contoh: hourLabel('2026-10-06T00:00:00.000Z') → '07:00'
 */
export function hourLabel(hourStartUtc) {
  return formatWib(hourStartUtc, 'HH:mm')
}

/**
 * Tanggal produksi 'yyyy-MM-dd' (sudah tanggal dinding WIB dari BE) untuk tampilan.
 * Tidak dikonversi zona waktu karena nilainya memang bukan waktu UTC.
 * Contoh: formatDateOnly('2026-12-01') → '01 Des 2026'
 */
export function formatDateOnly(date, pattern = 'dd MMM yyyy') {
  if (!date) return '-'
  const [year, month, day] = String(date).slice(0, 10).split('-').map(Number)
  if (!year || !month || !day) return String(date)
  return format(new Date(year, month - 1, day), pattern, { locale: id })
}

/** Tanggal hari ini dalam WIB ('yyyy-MM-dd'), apa pun zona waktu komputer pengguna. */
export function todayWib() {
  return formatWib(new Date(), 'yyyy-MM-dd')
}
