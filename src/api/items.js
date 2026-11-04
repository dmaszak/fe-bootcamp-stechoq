import client, { unwrap, unwrapList } from './client'

// Semua pemanggilan API untuk entitas item / part.
const RESOURCE = '/items'

function toPayload(item) {
  return {
    partNumber: item.partNumber,
    partName: item.partName,
    plannedCtSec: Number(item.plannedCtSec)
  }
}

/**
 * Daftar item dengan paginasi.
 * params: { search, active ('true'/'false'), page, limit }
 * @returns {Promise<{ rows: object[], meta: { page: number, limit: number, total: number } }>}
 */
export async function list(params) {
  return unwrapList(await client.get(RESOURCE, { params }))
}

export async function get(id) {
  return unwrap(await client.get(`${RESOURCE}/${id}`))
}

export async function create(item) {
  return unwrap(await client.post(RESOURCE, toPayload(item)))
}

export async function update(id, item) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, toPayload(item)))
}

// Item tidak dihapus keras, dinonaktifkan dengan setActive
export async function setActive(id, isActive) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, { isActive }))
}

