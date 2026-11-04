import client, { unwrap, unwrapList } from './client'

// Semua pemanggilan API untuk entitas mesin.
const RESOURCE = '/machines'

function toPayload(machine) {
  return {
    code: machine.code,
    name: machine.name,
    line: machine.line
  }
}

/**
 * Daftar mesin dengan paginasi.
 * params: { search, active ('true'/'false'), page, limit }
 * @returns {Promise<{ rows: object[], meta: { page: number, limit: number, total: number } }>}
 */
export async function list(params) {
  return unwrapList(await client.get(RESOURCE, { params }))
}

export async function get(id) {
  return unwrap(await client.get(`${RESOURCE}/${id}`))
}

export async function create(machine) {
  return unwrap(await client.post(RESOURCE, toPayload(machine)))
}

export async function update(id, machine) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, toPayload(machine)))
}

// Mesin tidak dihapus keras, dinonaktifkan dengan setActive
export async function setActive(id, isActive) {
  return unwrap(await client.patch(`${RESOURCE}/${id}`, { isActive }))
}

