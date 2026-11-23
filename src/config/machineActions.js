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
