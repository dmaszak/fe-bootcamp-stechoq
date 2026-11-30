import client, { unwrap, unwrapList } from './client'

export function createMasterdataApi(resource, fields) {
  function toPayload(data) {
    return Object.fromEntries(fields
      .filter(field => !(field === 'password' && !data[field]))
      .map(field => [field, data[field]]))
  }

  return {
    async list(params) {
      return unwrapList(await client.get(resource, { params }))
    },
    async get(id) {
      return unwrap(await client.get(`${resource}/${id}`))
    },
    async create(data) {
      return unwrap(await client.post(resource, toPayload(data)))
    },
    async update(id, data) {
      return unwrap(await client.patch(`${resource}/${id}`, toPayload(data)))
    },
    async setActive(id, isActive) {
      return unwrap(await client.patch(`${resource}/${id}`, { isActive }))
    }
  }
}
