import { describe, expect, it } from 'vitest'
import { addDuration, shiftSummary } from '../src/utils/shiftSummary'

// Contoh di materi P07 bagian 3: shift 07.00 WIB (00.00 UTC) dilihat 10.00 WIB,
// abnormality 10 menit dan break 30 menit sudah selesai, dandori berjalan
// sejak 09.55 WIB, actual 100, NG 4.
const START = '2026-11-30T00:00:00Z'
const NOW = '2026-11-30T03:00:00Z'

describe('addDuration', () => {
  it('menambah durasi keadaan lama yang dilacak, tanpa mengubah objek asal', () => {
    const totals = { STOP: 60 }
    const next = addDuration(totals, { state: 'STOP', since: '2026-11-30T01:00:00Z' }, { state: 'RUNNING', since: '2026-11-30T01:10:00Z' })
    expect(next).toEqual({ STOP: 660 })
    expect(totals).toEqual({ STOP: 60 })
  })

  it('RUNNING atau keadaan tanpa since tidak menambah apa pun', () => {
    const totals = {}
    expect(addDuration(totals, { state: 'RUNNING', since: START }, { state: 'BREAK', since: NOW })).toBe(totals)
    expect(addDuration(totals, { state: 'BREAK', since: null }, { state: 'RUNNING', since: NOW })).toBe(totals)
  })

  it('selisih jam negatif dianggap 0', () => {
    expect(addDuration({}, { state: 'SETUP', since: NOW }, { state: 'RUNNING', since: START })).toEqual({ SETUP: 0 })
  })
})

describe('shiftSummary', () => {
  const example = () => shiftSummary({
    output: 100,
    ng: 4,
    startedAt: START,
    totals: { STOP: 600, BREAK: 1800 },
    current: { state: 'SETUP', since: '2026-11-30T02:55:00Z' },
    now: NOW
  })

  it('contoh materi: waktu kerja, downtime, CT rata-rata, good', () => {
    expect(example()).toMatchObject({
      workSec: 10_800,
      downtimeSec: 900,
      breakSec: 1800,
      runSec: 8100,
      actualCtSec: 81,
      good: 96
    })
  })

  it('break tidak menambah downtime', () => {
    const before = shiftSummary({ output: 10, startedAt: START, current: { state: 'RUNNING', since: START }, now: NOW })
    const onBreak = shiftSummary({ output: 10, startedAt: START, current: { state: 'BREAK', since: '2026-11-30T02:00:00Z' }, now: NOW })
    expect(onBreak.downtimeSec).toBe(before.downtimeSec)
    expect(onBreak.breakSec).toBe(3600)
  })

  it('keadaan yang sedang berjalan ikut dihitung sampai sekarang', () => {
    const summary = shiftSummary({ output: 1, startedAt: START, current: { state: 'STOP', since: '2026-11-30T02:59:00Z' }, now: NOW })
    expect(summary.abnormalitySec).toBe(60)
    expect(summary.downtimeSec).toBe(60)
  })

  it('output 0: CT rata-rata null (ditampilkan "-"), good tidak negatif', () => {
    const summary = shiftSummary({ output: 0, ng: 0, startedAt: START, current: { state: 'RUNNING', since: START }, now: NOW })
    expect(summary.actualCtSec).toBeNull()
    expect(summary.good).toBe(0)
  })
})
