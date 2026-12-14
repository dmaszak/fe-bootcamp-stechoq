import { describe, expect, it } from 'vitest'
import { ctTone, hourlyRows } from '../src/utils/andonView'

describe('andonView', () => {
  it('mewarnai CT terhadap rencana', () => {
    expect(ctTone(12, 12)).toBe('success')
    expect(ctTone(11.8, 12)).toBe('success')
    expect(ctTone(13, 12)).toBe('warning')
    expect(ctTone(14, 12)).toBe('error')
    expect(ctTone(null, 12)).toBe('neutral')
    expect(ctTone(12, null)).toBe('neutral')
  })

  it('mengurutkan shift malam menurut waktu', () => {
    const rows = hourlyRows([
      { hourStart: '2026-12-14T21:00:00Z' }, { hourStart: '2026-12-14T15:00:00Z' }, { hourStart: '2026-12-14T17:00:00Z' }
    ])
    expect(rows.map(r => r.jam)).toEqual(['22:00–23:00', '00:00–01:00', '04:00–05:00'])
  })

  it('shift 22.00–06.00 lengkap tampil 22 sampai 05, array asli tidak berubah', () => {
    const hours = [0, 1, 2, 3, 4, 5, 6, 7].map(h => ({ hourStart: new Date(Date.UTC(2026, 11, 14, 15 + h)).toISOString() }))
    const shuffled = [...hours].reverse()
    expect(hourlyRows(shuffled).map(r => r.jam.slice(0, 2))).toEqual(['22', '23', '00', '01', '02', '03', '04', '05'])
    expect(shuffled[0]).toBe(hours[7])
  })
})
