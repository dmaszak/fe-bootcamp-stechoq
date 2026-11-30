import { describe, expect, it } from 'vitest'
import { filterMenu, menuItems } from '../src/config/menu'
import { permissionsForRole } from '../src/config/permissions'

const labels = items => items.map(item => item.label)
const canFor = role => permission => permissionsForRole(role).includes(permission)

describe('filterMenu', () => {
  it('Operator melihat Playground dan shift, tanpa Andon dan Analitik', () => {
    const menu = filterMenu(canFor('Operator'))
    expect(labels(menu)).toContain('Operator Playground')
    const masterdata = menu.find(item => item.label === 'Masterdata')
    expect(masterdata).toBeDefined()
    expect(labels(masterdata.children)).not.toContain('User')
    expect(labels(menu)).not.toContain('Andon')
    expect(labels(menu)).not.toContain('Analitik')
  })

  it('Rencana bulanan hanya untuk pemegang workorder:write', () => {
    expect(labels(filterMenu(canFor('Supervisor')))).toEqual(expect.arrayContaining(['Work order', 'Rencana bulanan']))
    expect(labels(filterMenu(canFor('Operator')))).toContain('Work order')
    expect(labels(filterMenu(canFor('Operator')))).not.toContain('Rencana bulanan')
  })

  it('Display hanya melihat menu tanpa izin dan Andon', () => {
    const menu = filterMenu(canFor('Display'))
    expect(labels(menu)).toEqual(['Beranda', 'Andon', 'Contoh'])
    expect(labels(menu.at(-1).children)).toEqual(['Galeri grafik'])
  })

  it('Admin melihat masterdata beserta submenunya', () => {
    const masterdata = filterMenu(canFor('Admin')).find(item => item.label === 'Masterdata')
    expect(labels(masterdata.children)).toEqual([
      'Role',
      'User',
      'Shift',
      'Mesin',
      'Item',
      'Abnormality',
      'Setup Produksi',
      'Defect'
    ])
    expect(filterMenu(canFor('Admin')).filter(item => item.to === '/work-orders')).toHaveLength(1)
  })

  it('tidak menyertakan permission dan tidak mengubah menu asli', () => {
    const menu = filterMenu(canFor('Admin'))
    expect(menu.every(item => !('permission' in item))).toBe(true)
    expect(menuItems[1].permission).toBe('production:operate')
  })

  it('grup yang semua submenunya tersaring ikut disembunyikan', () => {
    expect(labels(filterMenu(() => false))).toEqual(['Beranda', 'Contoh'])
  })
})

describe('permissionsForRole', () => {
  it('peran ditulis persis seperti di BE', () => {
    expect(permissionsForRole('Admin')).toContain('masterdata:write')
    expect(permissionsForRole('Operator')).toContain('production:operate')
    expect(permissionsForRole('Display')).toEqual(['andon:read'])
  })

  it('peran tidak dikenal tidak punya izin', () => {
    expect(permissionsForRole('admin')).toEqual([])
    expect(permissionsForRole(null)).toEqual([])
  })
})
