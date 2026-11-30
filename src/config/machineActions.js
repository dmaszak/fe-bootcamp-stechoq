// Matriks tombol Playground per keadaan mesin: SATU sumber untuk tombol di
// halaman dan untuk test case QA. Bila aturan berubah, cukup ubah di sini.
//
// Keadaan mesin sama dengan BE: IDLE, RUNNING, STOP, BREAK, SETUP
// (label dan warnanya di config/machineStatus.js).
//
// | Aksi                    | Idle | Running | Stop    | Break   | Setup   | Dibangun |
// | ----------------------- | ---- | ------- | ------- | ------- | ------- | -------- |
// | Pilih WO, start shift   | Ya   | -       | -       | -       | -       | P06      |
// | Shoot                   | -    | Ya      | -       | -       | -       | P06      |
// | Finish shift            | -    | Ya      | Ya      | Ya      | Ya      | P06      |
// | Input NG                | -    | Ya      | Ya      | Ya      | Ya      | P07      |
// | Abnormality mulai/sls   | -    | Mulai   | Selesai | -       | -       | P07      |
// | Break mulai/selesai     | -    | Mulai   | -       | Selesai | -       | P07      |
// | Setup mulai/selesai     | -    | Mulai   | -       | -       | Selesai | P07      |
// | Change part (2.9)       | -    | -       | -       | -       | -       | belum    |
//
// Change part belum punya event di BE: tombolnya ada tetapi selalu nonaktif
// sampai keputusan BE tim (aksi yang tidak ada di tabel dianggap nonaktif).
//
// Nama aksi keadaan (ABNORMALITY_START, ...) sama dengan nama `event` pada
// event socket `state` (P07), agar tidak perlu diterjemahkan.

export const ENABLED_IN = {
  startShift: ['IDLE'],
  shoot: ['RUNNING'],
  finishShift: ['RUNNING', 'STOP', 'BREAK', 'SETUP'],
  reportNg: ['RUNNING', 'STOP', 'BREAK', 'SETUP'],
  ABNORMALITY_START: ['RUNNING'],
  ABNORMALITY_END: ['STOP'],
  BREAK_START: ['RUNNING'],
  BREAK_END: ['BREAK'],
  SETUP_START: ['RUNNING'],
  SETUP_END: ['SETUP']
}

/** Aksi yang tidak ada di tabel dianggap tidak aktif, bukan error. */
export function isEnabled(action, state) {
  return ENABLED_IN[action]?.includes(state) ?? false
}

/**
 * Keadaan baru setelah event `state`, sama dengan STATE_RULES di BE
 * (src/constants.js). BE tetap memeriksa sendiri; tabel ini hanya untuk
 * layar yang langsung berubah saat tombol ditekan.
 */
export const NEXT_STATE = {
  ABNORMALITY_START: 'STOP',
  ABNORMALITY_END: 'RUNNING',
  BREAK_START: 'BREAK',
  BREAK_END: 'RUNNING',
  SETUP_START: 'SETUP',
  SETUP_END: 'RUNNING'
}

/**
 * Keadaan yang ditampilkan = keadaan terkonfirmasi server, ditambah event
 * `state` yang masih menunggu di antrean (urut sesuai tombol ditekan).
 *
 *   confirmed  { state, since } dari ack atau join terakhir
 *   pending    isi antrean: [{ event: 'state' | 'shoot', payload }]
 *
 * Bila event ditolak server, event itu keluar dari antrean dan layar kembali
 * sendiri ke keadaan terkonfirmasi, tanpa kode tambahan.
 */
export function projectState(confirmed, pending = []) {
  let shown = { ...confirmed }
  for (const { event, payload } of pending) {
    const next = event === 'state' ? NEXT_STATE[payload?.event] : null
    if (next) shown = { state: next, since: payload.occurredAt }
  }
  return shown
}
