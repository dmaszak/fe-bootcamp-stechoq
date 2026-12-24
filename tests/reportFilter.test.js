import { describe, expect, it } from 'vitest'
import { addDays, daysBetween, parseFilter, presetRange, toParams, validateFilter } from '../src/utils/reportFilter'

const TODAY = '2026-10-07'

describe('reportFilter', () => {
  it('query kosong → 7 hari terakhir, tanpa filter mesin/shift/item, groupBy day', () => {
    expect(parseFilter({}, TODAY)).toEqual({
      from: '2026-10-01',
      to: TODAY,
      machineIds: [],
      shiftIds: [],
      itemIds: [],
      groupBy: 'day'
    })
  })

  it('membaca query URL: ID dipisah koma, nilai bukan angka dibuang', () => {
    const filter = parseFilter({ from: '2026-09-01', to: '2026-09-30', machineIds: '1,3,x', shiftIds: ['2'], groupBy: 'shift' }, TODAY)
    expect(filter).toMatchObject({ from: '2026-09-01', to: '2026-09-30', machineIds: [1, 3], shiftIds: [2], itemIds: [], groupBy: 'shift' })
    // Tanggal rusak di URL tidak dipakai
    expect(parseFilter({ from: '2026-02-30', to: TODAY }, TODAY).from).toBe('2026-10-01')
  })

  it('toParams lalu parseFilter menghasilkan filter yang sama (URL bisa dibagikan)', () => {
    const filter = { from: '2026-10-01', to: '2026-10-07', machineIds: [1, 3], shiftIds: [], itemIds: [5], groupBy: 'shift' }
    const params = toParams(filter)
    expect(params).toEqual({ from: '2026-10-01', to: '2026-10-07', machineIds: '1,3', itemIds: '5', groupBy: 'shift' })
    expect(parseFilter(params, TODAY)).toEqual(filter)
  })

  it('validateFilter: urutan tanggal dan batas 92 hari (kedua ujung dihitung)', () => {
    const base = { machineIds: [], shiftIds: [], itemIds: [], groupBy: 'day' }
    expect(validateFilter({ ...base, from: '2026-10-07', to: '2026-10-01' })).toMatch(/sebelum/)
    expect(validateFilter({ ...base, from: '2026-07-01', to: '2026-09-30' })).toBeNull() // 92 hari
    expect(validateFilter({ ...base, from: '2026-07-01', to: '2026-10-01' })).toMatch(/92/) // 93 hari
    expect(validateFilter({ ...base, from: '', to: TODAY })).toMatch(/wajib/)
  })

  it('aritmetika tanggal melewati batas bulan dan tahun, serta preset', () => {
    expect(addDays('2026-10-30', 3)).toBe('2026-11-02')
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31')
    expect(daysBetween('2026-10-01', '2026-10-01')).toBe(1)
    expect(presetRange('today', TODAY)).toEqual({ from: TODAY, to: TODAY })
    expect(presetRange('30d', TODAY)).toEqual({ from: '2026-09-08', to: TODAY })
    expect(presetRange('month', TODAY)).toEqual({ from: '2026-10-01', to: TODAY })
  })
})
