/*
 * Filter bersama laporan Production Analytics (Modul Ajar Frontend P10).
 *
 * Bentuk filter di FE:
 *   { from: '2026-10-01', to: '2026-10-07', machineIds: [1, 3], shiftIds: [], itemIds: [], groupBy: 'day' }
 *
 * Nama field sama dengan parameter BE (docs/KONTRAK-API.md bagian 9), jadi
 * toParams() dipakai untuk query URL halaman sekaligus parameter API.
 * Semua fungsi di sini murni (tanpa Vue, tanpa jam sistem) agar mudah diuji:
 * "hari ini" selalu dikirim dari luar, biasanya todayWib().
 */

// Batas rentang dari BE; rentang lebih panjang dijawab 400 INVALID_FILTER
export const MAX_DAYS = 92

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000
const GROUP_BY = ['day', 'shift']

// Tanggal 'YYYY-MM-DD' dihitung di UTC agar tidak terpengaruh zona waktu
// browser; yang dihitung hanya tanggal kalender, bukan jam.
function toTime(date) {
  const [year, month, day] = date.split('-').map(Number)
  return Date.UTC(year, month - 1, day)
}

function fromTime(time) {
  return new Date(time).toISOString().slice(0, 10)
}

function isDate(value) {
  return typeof value === 'string' && DATE_PATTERN.test(value) && fromTime(toTime(value)) === value
}

/** addDays('2026-10-30', 3) → '2026-11-02' */
export function addDays(date, days) {
  return fromTime(toTime(date) + days * DAY_MS)
}

/** Jumlah hari dengan kedua ujung dihitung: daysBetween('2026-10-01', '2026-10-07') → 7 */
export function daysBetween(from, to) {
  return Math.round((toTime(to) - toTime(from)) / DAY_MS) + 1
}

// '1,3' atau ['1', '3'] (bentuk query URL) → [1, 3]; nilai bukan angka dibuang
function parseIds(value) {
  if (value === undefined || value === null || value === '') return []
  const parts = Array.isArray(value) ? value : String(value).split(',')
  return parts.map(Number).filter(id => Number.isInteger(id) && id > 0)
}

export const PRESETS = [
  { key: 'today', label: 'Hari ini' },
  { key: '7d', label: '7 hari terakhir' },
  { key: '30d', label: '30 hari terakhir' },
  { key: 'month', label: 'Bulan ini' }
]

/** Rentang preset sampai `today`: presetRange('7d', '2026-10-07') → { from: '2026-10-01', to: '2026-10-07' } */
export function presetRange(key, today) {
  switch (key) {
    case 'today': return { from: today, to: today }
    case '30d': return { from: addDays(today, -29), to: today }
    case 'month': return { from: `${today.slice(0, 8)}01`, to: today }
    default: return { from: addDays(today, -6), to: today }
  }
}

/**
 * Query URL → filter. Tanggal di URL hanya dipakai bila from dan to sama-sama
 * berformat YYYY-MM-DD; selain itu kembali ke 7 hari terakhir.
 * Rentang yang terlalu panjang tetap dibaca apa adanya, lalu ditolak validateFilter().
 */
export function parseFilter(query = {}, today) {
  const range = isDate(query.from) && isDate(query.to) ? { from: query.from, to: query.to } : presetRange('7d', today)
  return {
    ...range,
    machineIds: parseIds(query.machineIds),
    shiftIds: parseIds(query.shiftIds),
    itemIds: parseIds(query.itemIds),
    groupBy: GROUP_BY.includes(query.groupBy) ? query.groupBy : 'day'
  }
}

/**
 * Filter → parameter API dan query URL. Daftar ID digabung koma,
 * daftar kosong tidak dikirim (berarti semua).
 */
export function toParams(filter) {
  const params = { from: filter.from, to: filter.to }
  for (const key of ['machineIds', 'shiftIds', 'itemIds']) {
    if (filter[key]?.length) params[key] = filter[key].join(',')
  }
  params.groupBy = filter.groupBy ?? 'day'
  return params
}

/** Pesan kesalahan filter, atau null bila filter boleh dikirim ke BE. */
export function validateFilter(filter) {
  if (!isDate(filter.from) || !isDate(filter.to)) return 'Tanggal awal dan akhir wajib diisi'
  if (filter.from > filter.to) return 'Tanggal akhir tidak boleh sebelum tanggal awal'
  if (daysBetween(filter.from, filter.to) > MAX_DAYS) return `Rentang maksimal ${MAX_DAYS} hari`
  return null
}
