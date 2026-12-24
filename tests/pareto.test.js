import { describe, expect, it } from 'vitest'
import { toPareto } from '../src/utils/pareto'
import { exportName } from '../src/utils/export'

describe('pareto dan nama ekspor', () => {
  it('cumulativePct 0–100 dari BE menjadi pecahan, urutan tidak diubah', () => {
    const rows = toPareto([
      { defectId: 3, name: 'Short shot', qty: 42, cumulativePct: 42 },
      { defectId: 1, name: 'Flash', qty: 8, cumulativePct: 100 }
    ])
    expect(rows.map(row => row.defectId)).toEqual([3, 1])
    expect(rows.map(row => row.cumulativeRatio)).toEqual([0.42, 1])
    expect(toPareto([{ qty: 0, cumulativePct: null }])[0].cumulativeRatio).toBeNull()
  })

  it('exportName memuat nama laporan dan rentang tanggal', () => {
    expect(exportName('oee', { from: '2026-10-01', to: '2026-10-07' })).toBe('oee_2026-10-01_2026-10-07')
  })
})
