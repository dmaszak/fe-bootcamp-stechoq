import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { describe, expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const { FileError, readRows, validateRows } = require('../mock/monthlyPlans.cjs')

const root = path.resolve(import.meta.dirname, '..')
const seedData = JSON.parse(fs.readFileSync(path.join(root, 'mock/db.json'), 'utf8'))
const mockDb = {
  get: collection => ({ value: () => seedData[collection] })
}

function previewFixture(relativePath, month = '2026-12') {
  const buffer = fs.readFileSync(path.join(root, relativePath))
  return validateRows(readRows(buffer), month, mockDb)
}

describe('validasi berkas Excel simulasi rencana bulanan (P06)', () => {
  it('simulasi-wo-benar-2026-12.xlsx seluruhnya valid dan siap disimpan', () => {
    const rows = previewFixture('docs/contoh/simulasi-wo-benar-2026-12.xlsx', '2026-12')

    expect(rows).toHaveLength(9)
    expect(rows.filter(row => row.errors.length > 0)).toEqual([])
    expect(rows.every(row => Boolean(row.resolved))).toBe(true)

    // Baris 6 menguji fallback CT standar item (P-001 → 30 detik) dan Dandori (0 menit)
    const fallbackRow = rows.find(row => row.line === 6)
    expect(fallbackRow).toMatchObject({
      date: '2026-12-02',
      machineCode: 'MC-01',
      partNumber: 'P-001',
      shiftName: 'Pagi',
      plannedQty: 850,
      plannedCtSec: 30,
      plannedDandoriMin: 0,
      resolved: { machineId: 1, itemId: 1, shiftId: 1 }
    })

    // Baris 9 menguji CT desimal valid
    const decimalCtRow = rows.find(row => row.line === 9)
    expect(decimalCtRow?.plannedCtSec).toBe(42.5)
  })

  it('simulasi-wo-salah-2026-12.xlsx menandai 8 baris bermasalah dengan nomor baris Excel dan pesan yang tepat', () => {
    const rows = previewFixture('docs/contoh/simulasi-wo-salah-2026-12.xlsx', '2026-12')

    expect(rows).toHaveLength(10)

    const validLines = rows.filter(row => row.errors.length === 0).map(row => row.line)
    expect(validLines).toEqual([2, 3])

    const errorsByLine = Object.fromEntries(
      rows.filter(row => row.errors.length > 0).map(row => [row.line, row.errors])
    )

    expect(errorsByLine).toEqual({
      4: ['Mesin MC-99 tidak ditemukan'],
      5: ['Part P-003 tidak terdaftar di mesin MC-02'],
      6: ['Part P-004 nonaktif'],
      7: ['Shift Non-shift nonaktif'],
      8: ['Tanggal 2026-11-30 di luar bulan 2026-12'],
      9: ['Rencana harus bilangan bulat lebih dari 0'],
      10: ['CT harus lebih dari 0 detik', 'Dandori harus bilangan bulat minimal 0 menit'],
      11: ['Duplikat dengan baris 2 (tanggal, mesin, dan shift sama)']
    })
  })

  it('berkas contoh lengkap P06 (bersih & bermasalah) tetap lolos pemeriksaan', () => {
    const clean = previewFixture('docs/contoh/rencana-2026-12-bersih.xlsx', '2026-12')
    expect(clean).toHaveLength(81)
    expect(clean.filter(row => row.errors.length > 0)).toHaveLength(0)

    const broken = previewFixture('docs/contoh/rencana-2026-12-bermasalah.xlsx', '2026-12')
    expect(broken).toHaveLength(81)
    expect(broken.filter(row => row.errors.length > 0).map(row => row.line)).toEqual([5, 9, 14, 20, 26, 31, 37, 42])
  })

  it('menolak berkas non-.xlsx dengan FileError', () => {
    expect(() => readRows(Buffer.from('Tanggal,Mesin,Part\n2026-12-01,MC-01,P-001'))).toThrow(FileError)
  })
})
