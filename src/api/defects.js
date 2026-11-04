import client, { unwrap, unwrapList } from './client'

// Semua pemanggilan API untuk entitas defect (cacat produk).
const RESOURCE = '/defects'

function toPayload(defect) {
  return {
    code: defect.code,
    name: defect.name
  }
}

/**
 * Daftar defect dengan paginasi.
 * params: { search, active ('true'/'false'), page, limit }
 * @returns {Promise<{ rows: object[], meta: { page: number, limit: number, total: number } }>}
 */
export async function list(params) {
  return unwrapList(await client.get(RESOURCE, { params }))
}

export async function get(id) {
  return unwrap(await client.get(`${RESOURCE}/${id}`))
}

export async function create(defect) {
  return unwrap(await client.post(RESOURCE, toPayload(defect)))
}

export async function update(id, defect) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, toPayload(defect)))
}

// Defect tidak dihapus keras, dinonaktifkan dengan setActive
export async function setActive(id, isActive) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, { isActive }))
}

