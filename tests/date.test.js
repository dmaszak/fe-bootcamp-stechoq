import { describe, expect, it } from 'vitest'
import {
  formatJamWib,
  formatWib,
  hourLabel,
  isOvernight,
  productionDate,
  shiftDurationMinutes,
  wibToUtc
} from '../src/utils/date'

describe('formatWib', () => {
  it('menampilkan UTC dalam WIB (UTC+7)', () => {
    expect(formatWib('2026-10-06T01:00:00Z', 'HH:mm')).toBe('08:00')
    expect(formatWib('2026-10-06T20:30:00Z', 'yyyy-MM-dd HH:mm')).toBe('2026-10-07 03:30')
  })

  it('mengembalikan - untuk nilai kosong', () => {
    expect(formatWib(null)).toBe('-')
    expect(formatWib(undefined)).toBe('-')
  })
})

describe('shiftDurationMinutes dan isOvernight', () => {
  it('shift biasa', () => {
    expect(shiftDurationMinutes('07:00', '15:00')).toBe(480)
    expect(isOvernight('07:00', '15:00')).toBe(false)
  })

  it('shift lintas tengah malam', () => {
    expect(shiftDurationMinutes('22:00', '06:00')).toBe(480)
    expect(shiftDurationMinutes('23:30', '00:15')).toBe(45)
    expect(isOvernight('22:00', '06:00')).toBe(true)
  })
})

describe('productionDate', () => {
  it('tanggal mulai shift dalam WIB, bukan tanggal UTC', () => {
    // 22:00 WIB tanggal 6 = 15:00 UTC tanggal 6
    expect(productionDate('2026-10-06T15:00:00.000Z')).toBe('2026-10-06')
    // 06:00 WIB tanggal 7 = 23:00 UTC tanggal 6
    expect(productionDate('2026-10-06T23:00:00.000Z')).toBe('2026-10-07')
  })

  it('null untuk nilai kosong', () => {
    expect(productionDate(null)).toBe(null)
  })
})

describe('hourLabel', () => {
  it('label jam dalam WIB', () => {
    expect(hourLabel('2026-10-06T00:00:00.000Z')).toBe('07:00')
    expect(hourLabel('2026-10-06T17:00:00.000Z')).toBe('00:00')
  })
})

describe('formatJamWib', () => {
  it('jam WIB dari ISO dan dari milidetik (nilai sumbu ECharts)', () => {
    expect(formatJamWib('2026-12-14T15:00:00Z')).toBe('22:00')
    expect(formatJamWib(Date.parse('2026-12-14T00:00:00Z'))).toBe('07:00')
    expect(formatJamWib(null)).toBe('-')
  })
})

describe('wibToUtc', () => {
  it('mengurangi 7 jam, termasuk mundur ke tanggal sebelumnya', () => {
    expect(wibToUtc('2026-10-06', '07:00')).toBe('2026-10-06T00:00:00.000Z')
    expect(wibToUtc('2026-10-06', '03:30')).toBe('2026-10-05T20:30:00.000Z')
  })
})
