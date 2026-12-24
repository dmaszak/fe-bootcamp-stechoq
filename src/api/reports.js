import client, { unwrap, unwrapList } from './client'

// Laporan Production Analytics (Modul Ajar Backend P10, docs/KONTRAK-API.md bagian 9).
// Semua endpoint butuh izin analytics:read. params laporan berasal dari
// toParams() di utils/reportFilter.js: { from, to, machineIds, shiftIds, itemIds, groupBy }.
// Filter tidak valid dijawab 400 INVALID_FILTER.

/**
 * Laporan utama: name = 'productivity' | 'defects' | 'downtime' | 'oee'.
 * @returns {Promise<{ data: object, meta: { filter: object, generatedAt: string } }>}
 */
export async function fetchReport(name, params) {
  const { data } = await client.get(`/reports/${name}`, { params })
  return { data: data.data, meta: data.meta }
}

// ---------------------------------------------------------------------------
// Drill-down: daftar berhalaman (page, limit maks 100), parameter filter ikut dikirim
// ---------------------------------------------------------------------------

/** Shoot satu tanggal/shift: params + { date, shiftId?, machineId?, page, limit }. meta membawa ngQty. */
export async function productivityCycles(params) {
  return unwrapList(await client.get('/reports/productivity/cycles', { params }))
}

/** Catatan NG satu jenis defect. meta membawa totalQty. */
export async function defectLogs(defectId, params) {
  return unwrapList(await client.get(`/reports/defects/${defectId}/logs`, { params }))
}

/** Kejadian downtime: params + { type: 'ABNORMALITY' | 'SETUP' | 'BREAK', date? }. meta membawa totalSec dan totalMin. */
export async function downtimeEvents(params) {
  return unwrapList(await client.get('/reports/downtime/events', { params }))
}

/** Sesi shift terkunci beserta OEE-nya: params + { date?, machineId? }. */
export async function oeeSessions(params) {
  return unwrapList(await client.get('/reports/oee/sessions', { params }))
}

/** Rincian perhitungan OEE satu sesi. 404 bila sesi belum dikunci. */
export async function oeeBreakdown(sessionId) {
  return unwrap(await client.get(`/reports/oee/sessions/${sessionId}/breakdown`))
}
