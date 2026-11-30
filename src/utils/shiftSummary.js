// Ringkasan shift di layar operator Playground (P07).
//
// Ini angka TAMPILAN operator, bukan angka resmi OEE. Angka resmi dihitung
// layanan OEE di BE dan tampil di Andon (P09). Fungsi di sini murni (tanpa
// Vue), sehingga bisa diuji Vitest.

const TRACKED = ['STOP', 'BREAK', 'SETUP']

const seconds = (from, to) => Math.max(0, (new Date(to) - new Date(from)) / 1000)

/**
 * Keadaan terkonfirmasi berganti dari `prev` ke `next`: tambahkan durasi
 * keadaan lama ke totalnya. Mengembalikan objek baru, tidak mengubah `totals`.
 *
 *   addDuration({}, { state: 'BREAK', since: '…T01:00:00Z' }, { state: 'RUNNING', since: '…T01:30:00Z' })
 *   → { BREAK: 1800 }
 */
export function addDuration(totals, prev, next) {
  if (!TRACKED.includes(prev?.state) || !prev.since) return totals
  return { ...totals, [prev.state]: (totals[prev.state] ?? 0) + seconds(prev.since, next.since) }
}

/**
 * @param {object} p
 * @param {number} p.output     actual dari ack server
 * @param {number} p.ng         total NG tercatat
 * @param {string} p.startedAt  awal shift (dari BE)
 * @param {object} p.totals     detik STOP/BREAK/SETUP yang sudah selesai
 * @param {{ state: string, since: string }} p.current  keadaan terkonfirmasi sekarang
 * @param {Date|string|number} p.now
 */
export function shiftSummary({ output = 0, ng = 0, startedAt, totals = {}, current = {}, now }) {
  const t = { STOP: 0, BREAK: 0, SETUP: 0, ...totals }
  // Keadaan yang sedang berjalan ikut dihitung sampai detik ini
  if (TRACKED.includes(current.state) && current.since) t[current.state] += seconds(current.since, now)

  const workSec = startedAt ? seconds(startedAt, now) : 0
  const runSec = Math.max(0, workSec - t.STOP - t.BREAK - t.SETUP)
  return {
    output,
    ng,
    good: Math.max(0, output - ng),
    workSec,
    runSec,
    downtimeSec: t.STOP + t.SETUP, // break terjadwal, tidak dihitung downtime
    abnormalitySec: t.STOP,
    setupSec: t.SETUP,
    breakSec: t.BREAK,
    actualCtSec: output > 0 ? runSec / output : null
  }
}
