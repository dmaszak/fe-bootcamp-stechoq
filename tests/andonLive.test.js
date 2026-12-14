import { describe, expect, it } from 'vitest'
import { applyChange, latencyMs } from '../src/stores/andonLive'

const base = { output: 10, lastCtSec: 12, state: { state: 'RUNNING', since: 'a', abnormality: null }, hourly: [], isConnected: true, downtimeSec: 60 }

describe('applyChange', () => {
  it('memakai nilai mutlak, pesan ganda tidak menambah', () => {
    const c = { type: 'cycle', output: 11, lastCtSec: 12.5 }
    expect(applyChange(applyChange(base, c), c).output).toBe(11)
  })

  it('tidak mengubah snapshot lama', () => {
    applyChange(base, { type: 'connection', isConnected: false })
    expect(base.isConnected).toBe(true)
  })

  it('type tak dikenal diabaikan', () => {
    expect(applyChange(base, { type: 'baru' })).toBe(base)
  })

  it('menghitung latensi dari occurredAt ke serverTime', () => {
    expect(latencyMs({ occurredAt: '2026-12-14T00:00:00.000Z', serverTime: '2026-12-14T00:00:00.350Z' })).toBe(350)
  })

  // Latihan 8: test perubahan state buatan sendiri
  it('state ke STOP mengganti state dan since; output tidak berubah; abnormality lama hilang', () => {
    const stopped = { ...base, state: { state: 'STOP', since: 'b', abnormality: { name: 'Mold bermasalah' } } }
    const next = applyChange(stopped, { type: 'state', state: 'RUNNING', since: 'c' })
    expect(next.state).toEqual({ state: 'RUNNING', since: 'c', abnormality: null })
    expect(next.output).toBe(10)
  })

  it('hourly mengganti tabel dan total downtime bila dikirim', () => {
    const rows = [{ hourStart: '2026-12-14T00:00:00Z', planQty: 120, actualQty: 110, ngQty: 1, oee: 0.8 }]
    expect(applyChange(base, { type: 'hourly', rows, downtimeSec: 900 })).toMatchObject({ hourly: rows, downtimeSec: 900 })
    expect(applyChange(base, { type: 'hourly', rows }).downtimeSec).toBe(60)
  })

  it('hourly ikut mengganti grafik Planning bila dikirim (segmen idle baru)', () => {
    const planning = { teiji: null, segments: [{ row: 'actual', start: '2026-12-14T00:00:00Z', kind: 'idle' }] }
    expect(applyChange(base, { type: 'hourly', rows: [], planning }).planning).toBe(planning)
    expect(applyChange(base, { type: 'hourly', rows: [] }).planning).toBe(base.planning)
  })

  it('perubahan sebelum keadaan penuh diterima diabaikan', () => {
    expect(applyChange(null, { type: 'cycle', output: 1 })).toBe(null)
  })

  it('latensi null bila waktu Shoot tidak ada (misalnya hourly)', () => {
    expect(latencyMs({ type: 'hourly', serverTime: '2026-12-14T00:00:00.000Z' })).toBe(null)
  })
})
