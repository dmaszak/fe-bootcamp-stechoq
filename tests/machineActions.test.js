import { describe, expect, it } from 'vitest'
import { ENABLED_IN, NEXT_STATE, isEnabled, projectState } from '../src/config/machineActions'

describe('isEnabled', () => {
  it('Shoot hanya saat mesin produksi', () => {
    expect(isEnabled('shoot', 'RUNNING')).toBe(true)
    expect(isEnabled('shoot', 'BREAK')).toBe(false)
    expect(isEnabled('shoot', 'STOP')).toBe(false)
    expect(isEnabled('shoot', 'IDLE')).toBe(false)
  })

  it('finish shift boleh di semua keadaan selain Idle', () => {
    expect(isEnabled('finishShift', 'SETUP')).toBe(true)
    expect(isEnabled('finishShift', 'IDLE')).toBe(false)
  })

  it('selesai break hanya saat Break', () => {
    expect(isEnabled('BREAK_END', 'BREAK')).toBe(true)
    expect(isEnabled('BREAK_END', 'RUNNING')).toBe(false)
  })

  it('start shift hanya saat Idle', () => {
    expect(isEnabled('startShift', 'IDLE')).toBe(true)
    expect(isEnabled('startShift', 'RUNNING')).toBe(false)
  })

  it('aksi yang tidak dikenal dianggap tidak aktif', () => {
    expect(isEnabled('tidakAda', 'RUNNING')).toBe(false)
    expect(isEnabled('shoot', undefined)).toBe(false)
  })

  it('semua keadaan di matriks dikenal BE', () => {
    const states = new Set(Object.values(ENABLED_IN).flat())
    expect([...states].every(state => ['IDLE', 'RUNNING', 'STOP', 'BREAK', 'SETUP'].includes(state))).toBe(true)
  })
})

describe('projectState', () => {
  const confirmed = { state: 'RUNNING', since: '2026-11-30T00:00:00Z' }
  const stateItem = (event, occurredAt) => ({ event: 'state', payload: { event, occurredAt } })

  it('tanpa antrean: sama dengan keadaan terkonfirmasi', () => {
    expect(projectState(confirmed, [])).toEqual(confirmed)
  })

  it('event state di antrean diterapkan berurutan; shoot diabaikan', () => {
    const pending = [
      stateItem('BREAK_START', '2026-11-30T01:00:00Z'),
      { event: 'shoot', payload: {} },
      stateItem('BREAK_END', '2026-11-30T01:30:00Z'),
      stateItem('SETUP_START', '2026-11-30T01:31:00Z')
    ]
    expect(projectState(confirmed, pending)).toEqual({ state: 'SETUP', since: '2026-11-30T01:31:00Z' })
  })

  it('setiap event state punya keadaan tujuan; change part belum aktif', () => {
    expect(Object.keys(NEXT_STATE).sort()).toEqual(Object.keys(ENABLED_IN).filter(a => a === a.toUpperCase()).sort())
    expect(isEnabled('changePart', 'RUNNING')).toBe(false)
  })
})
