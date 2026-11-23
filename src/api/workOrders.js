import client, { unwrap, unwrapList } from './client'

// Work order: daftar, detail, buat, bentuk dari rencana bulanan, dan aksi
// perpindahan status (ajukan, setujui, tolak, batalkan).
//
// BE mengirim mesin, item, dan shift sebagai objek bersarang
// (row.machine.code) dan jumlah rencana sebagai `planQty`. Halaman memakai
// nama datar (machineCode, partNumber, plannedQty, plannedCtSec), jadi
// penyesuaiannya dilakukan SEKALI di toWorkOrder. Bila bentuk BE berubah,
// cukup fungsi ini yang diubah. Objek bersarang tetap disertakan.

/** Bentuk BE → bentuk yang dipakai halaman. */
export function toWorkOrder(row) {
  return {
    ...row,
    machineCode: row.machine?.code ?? null,
    machineName: row.machine?.name ?? null,
    partNumber: row.item?.partNumber ?? null,
    partName: row.item?.partName ?? null,
    shiftName: row.shift?.name ?? null,
    plannedQty: row.planQty,
    // CT rencana WO (dari rencana bulanan); cadangan: CT standar item
    plannedCtSec: row.plannedCtSec ?? row.item?.plannedCtSec ?? null
  }
}

/**
 * Daftar work order. Untuk Operator, BE hanya mengirim WO mesin yang dipegangnya;
 * FE tidak boleh menyaring sendiri dengan machineId.
 * params: { status, productionDate, search, page, limit }
 * Contoh: await list({ status: 'APPROVED' })
 */
export async function list(params) {
  const { rows, meta } = unwrapList(await client.get('/work-orders', { params }))
  return { rows: rows.map(toWorkOrder), meta }
}

/** Detail work order, termasuk `history` (riwayat status, urut dari yang terlama). */
export async function get(id) {
  return toWorkOrder(unwrap(await client.get(`/work-orders/${id}`)))
}

/** Buat WO DRAFT secara manual. */
export async function create({ productionDate, shiftId, machineId, itemId, planQty, plannedCtSec, plannedDandoriMin }) {
  return toWorkOrder(unwrap(await client.post('/work-orders', {
    productionDate, shiftId, machineId, itemId, planQty, plannedCtSec, plannedDandoriMin
  })))
}

/**
 * Bentuk WO DRAFT dari rencana bulanan untuk satu tanggal produksi.
 * Baris rencana yang sudah punya WO (selain REJECTED/CANCELLED) dilewati.
 * @returns {Promise<{ rows: object[], created: number, skipped: number }>}
 */
export async function generate(productionDate) {
  const { data } = await client.post('/work-orders/generate', { productionDate })
  return { rows: data.data.map(toWorkOrder), created: data.meta.created, skipped: data.meta.skipped }
}

/**
 * Jalankan satu aksi status: 'submit' | 'approve' | 'reject' | 'cancel'.
 * Nama aksi sekaligus bagian alamat: POST /work-orders/:id/approve.
 * `reason` hanya dikirim untuk aksi yang membutuhkannya (tolak, batal).
 * Gagal: 400 REASON_REQUIRED, 409 INVALID_TRANSITION, 403 FORBIDDEN.
 * @returns {Promise<object>} WO dengan status baru dari BE
 */
export async function runAction(id, action, reason) {
  const body = reason === undefined ? {} : { reason }
  return toWorkOrder(unwrap(await client.post(`/work-orders/${id}/${action}`, body)))
}
