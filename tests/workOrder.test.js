import { describe, expect, it } from 'vitest'
import { availableActions, getWoStatus, WO_ACTIONS, WO_STATUS } from '../src/config/workOrder'
import { ROLE_PERMISSIONS } from '../src/config/permissions'

// Pemeriksa izin tiruan, sama dengan auth.can untuk satu peran
const canFor = role => permission => ROLE_PERMISSIONS[role].includes(permission)
const keys = actions => actions.map(action => action.key)

describe('availableActions', () => {
  it('Supervisor pada WO menunggu persetujuan: setujui, tolak, batalkan', () => {
    expect(keys(availableActions('WAITING_APPROVAL', canFor('Supervisor')))).toEqual(['approve', 'reject', 'cancel'])
  })

  it('Operator tidak mendapat aksi apa pun', () => {
    expect(availableActions('WAITING_APPROVAL', canFor('Operator'))).toEqual([])
    expect(availableActions('DRAFT', canFor('Operator'))).toEqual([])
  })

  it('WO selesai tidak punya aksi, bahkan untuk Admin', () => {
    expect(availableActions('FINISHED', canFor('Admin'))).toEqual([])
  })

  it('Draft bisa diajukan dan dibatalkan oleh Supervisor', () => {
    expect(keys(availableActions('DRAFT', canFor('Supervisor')))).toEqual(['submit', 'cancel'])
  })

  it('WO berjalan hanya bisa dibatalkan', () => {
    expect(keys(availableActions('IN_PROGRESS', canFor('Admin')))).toEqual(['cancel'])
  })

  it('tolak dan batalkan wajib beralasan', () => {
    expect(WO_ACTIONS.reject.needsReason).toBe(true)
    expect(WO_ACTIONS.cancel.needsReason).toBe(true)
    expect(WO_ACTIONS.approve.needsReason).toBeUndefined()
  })

  it('setiap status asal aksi dikenal WO_STATUS', () => {
    const from = Object.values(WO_ACTIONS).flatMap(action => action.from)
    expect(from.every(status => status in WO_STATUS)).toBe(true)
  })
})

describe('getWoStatus', () => {
  it('status yang belum dikenal tetap tampil dengan teks aslinya', () => {
    expect(getWoStatus('APPROVED').label).toBe('Disetujui')
    expect(getWoStatus('ARCHIVED')).toEqual({ label: 'ARCHIVED', color: 'neutral' })
  })
})
