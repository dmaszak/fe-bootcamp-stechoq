import client, { unwrap, unwrapList } from './client'

// Rencana bulanan dari berkas Excel, dua langkah:
//   preview  memvalidasi per baris, TIDAK menyimpan apa pun
//   commit   memvalidasi ulang lalu menyimpan seluruhnya atau tidak sama sekali
//            (422 PLAN_HAS_ERRORS bila ada satu baris bermasalah)
//
// Berkas dikirim sebagai multipart/form-data. Header Content-Type JANGAN
// diatur manual: Axios mengenali FormData dan menambahkan pembatas (boundary)
// sendiri. Header manual tanpa boundary membuat BE gagal membaca berkas.

// FormData baru setiap kali dipanggil: satu FormData sebaiknya tidak dikirim dua kali
function toFormData(file, month) {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('month', month) // YYYY-MM
  return formData
}

/**
 * @returns {Promise<{ rows: { line: number, date: string, machineCode: string, partNumber: string,
 *   shiftName: string, plannedQty: number, plannedCtSec: number, plannedDandoriMin: number,
 *   errors: string[] }[], meta: { month: string, total: number, errorCount: number } }>}
 */
export async function preview(file, month) {
  return unwrapList(await client.post('/monthly-plans/preview', toFormData(file, month)))
}

/** @returns {Promise<{ month: string, rowCount: number, replacedCount: number }>} */
export async function commit(file, month) {
  return unwrap(await client.post('/monthly-plans/commit', toFormData(file, month)))
}

/** Rencana yang sudah tersimpan untuk satu bulan. params: { month, page, limit } */
export async function list(params) {
  return unwrapList(await client.get('/monthly-plans', { params }))
}
