import client, { unwrapList } from './client'

/**
 * Daftar pilihan untuk dropdown (mesin, shift, item, abnormality, ...).
 * Hanya membaca data aktif; CRUD tiap entitas tetap dibuat di api/<entitas>.js.
 *
 * Contoh: await listOptions('/machines', row => row.code)
 * @returns {Promise<{ label: string, value: number, row: object }[]>}
 */
export async function listOptions(resource, toLabel, { activeOnly = true } = {}) {
  const items = []
  const params = { active: activeOnly ? 'true' : undefined, limit: 100 }
  let page = 1
  let total
  do {
    const { rows, meta } = unwrapList(await client.get(resource, { params: { ...params, page } }))
    items.push(...rows)
    total = rows.length ? meta.total : items.length
    page++
  } while (items.length < total)
  return items.map(row => ({ label: toLabel(row), value: row.id, row }))
}
