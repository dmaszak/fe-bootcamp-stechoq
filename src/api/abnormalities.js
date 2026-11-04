import client, { unwrap, unwrapList } from './client'

// Semua pemanggilan API untuk entitas abnormality (kendala mesin).
const RESOURCE = '/abnormalities'

function toPayload(abnormality) {
  return {
    code: abnormality.code,
    name: abnormality.name
  }
}

/**
 * Daftar abnormality dengan paginasi.
 * params: { search, active ('true'/'false'), page, limit }
 * @returns {Promise<{ rows: object[], meta: { page: number, limit: number, total: number } }>}
 */
export async function list(params) {
  return unwrapList(await client.get(RESOURCE, { params }))
}

export async function get(id) {
  return unwrap(await client.get(`${RESOURCE}/${id}`))
}

export async function create(abnormality) {
  return unwrap(await client.post(RESOURCE, toPayload(abnormality)))
}

export async function update(id, abnormality) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, toPayload(abnormality)))
}

// Abnormality tidak dihapus keras, dinonaktifkan dengan setActive
export async function setActive(id, isActive) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, { isActive }))
}

