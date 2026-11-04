import client, { unwrap, unwrapList } from './client'

// Semua pemanggilan API untuk entitas setup produksi.
const RESOURCE = '/production-setups'

function toPayload(setup) {
  return {
    code: setup.code,
    name: setup.name
  }
}

/**
 * Daftar production setup dengan paginasi.
 * params: { search, active ('true'/'false'), page, limit }
 * @returns {Promise<{ rows: object[], meta: { page: number, limit: number, total: number } }>}
 */
export async function list(params) {
  return unwrapList(await client.get(RESOURCE, { params }))
}

export async function get(id) {
  return unwrap(await client.get(`${RESOURCE}/${id}`))
}

export async function create(setup) {
  return unwrap(await client.post(RESOURCE, toPayload(setup)))
}

export async function update(id, setup) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, toPayload(setup)))
}

// Production setup tidak dihapus keras, dinonaktifkan dengan setActive
export async function setActive(id, isActive) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, { isActive }))
}

