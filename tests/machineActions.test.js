import { describe, expect, it } from 'vitest'
import { ENABLED_IN, isEnabled } from '../src/config/machineActions'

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
