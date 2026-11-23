/*
 * Membaca dan memvalidasi berkas rencana bulanan (.xlsx) untuk API tiruan,
 * meniru BE P6:
 *
 *   sheet pertama, baris 1 = judul kolom
 *   Tanggal | Mesin | Part | Shift | Rencana | CT (detik) | Dandori (menit)
 *
 * Setiap baris dikembalikan bersama `errors` (pesan per baris, kosong = OK)
 * dan `line` = nomor baris di Excel, agar perencana bisa langsung menemukan
 * baris yang salah di berkasnya. Pesan error sama dengan BE.
 *
 * Kesalahan tingkat berkas (bukan .xlsx, kolom hilang, kosong) dilempar
 * sebagai FileError dan dijawab 400 INVALID_FILE.
 */
const XLSX = require('xlsx')

const MAX_ROWS = 5000

class FileError extends Error {}

// Judul kolom dibandingkan tanpa huruf besar, spasi, dan tanda baca,
// sehingga "CT (detik)", "ct detik", dan "CT" sama-sama dikenali
const normalize = value => String(value ?? '').toLowerCase().replace(/[^a-z0-9]/g, '')

const COLUMNS = [
  { key: 'date', label: 'Tanggal', match: h => h === 'tanggal', required: true },
  { key: 'machineCode', label: 'Mesin', match: h => h === 'mesin', required: true },
  { key: 'partNumber', label: 'Part', match: h => h === 'part', required: true },
  { key: 'shiftName', label: 'Shift', match: h => h === 'shift', required: true },
  { key: 'plannedQty', label: 'Rencana', match: h => h === 'rencana', required: true },
  { key: 'plannedCtSec', label: 'CT (detik)', match: h => h.startsWith('ct') },
  { key: 'plannedDandoriMin', label: 'Dandori (menit)', match: h => h.startsWith('dandori') }
]

const isBlank = value => value === null || value === undefined || String(value).trim() === ''
const text = value => (isBlank(value) ? '' : String(value).trim())

/** Sel tanggal: nomor seri Excel, teks YYYY-MM-DD, atau DD/MM/YYYY → 'YYYY-MM-DD' atau null. */
function toDateString(value) {
  if (typeof value === 'number') {
    const parsed = XLSX.SSF.parse_date_code(value)
    if (!parsed) return null
    return `${parsed.y}-${String(parsed.m).padStart(2, '0')}-${String(parsed.d).padStart(2, '0')}`
  }
  const raw = text(value)
  let match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  let parts = match && [match[1], match[2], match[3]]
  if (!parts) {
    match = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/)
    parts = match && [match[3], match[2].padStart(2, '0'), match[1].padStart(2, '0')]
  }
  if (!parts) return null
  const date = `${parts[0]}-${parts[1]}-${parts[2]}`
  // Menolak tanggal yang tidak ada, misalnya 2026-02-30
  const check = new Date(`${date}T00:00:00Z`)
  return !Number.isNaN(check.getTime()) && check.toISOString().slice(0, 10) === date ? date : null
}

function toNumber(value) {
  if (isBlank(value)) return null
  const number = typeof value === 'number' ? value : Number(String(value).trim().replace(',', '.'))
  return Number.isFinite(number) ? number : Number.NaN
}

/** Buffer .xlsx → [{ line, cells: { date, machineCode, ... } }] */
function readRows(buffer) {
  // Berkas .xlsx adalah arsip zip (diawali "PK"). SheetJS juga bisa membaca
  // CSV atau teks biasa, jadi format diperiksa sendiri.
  if (!buffer || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new FileError('Berkas harus berformat .xlsx')
  }
  let workbook
  try {
    workbook = XLSX.read(buffer, { type: 'buffer' })
  } catch {
    throw new FileError('Berkas .xlsx tidak bisa dibaca')
  }
  const sheet = workbook.Sheets[workbook.SheetNames[0]]
  if (!sheet || !sheet['!ref']) throw new FileError('Berkas tidak berisi baris rencana')

  const range = XLSX.utils.decode_range(sheet['!ref'])
  // header: 1 → array per baris; defval null agar posisi kolom tetap
  const table = XLSX.utils.sheet_to_json(sheet, { header: 1, raw: true, defval: null, blankrows: true })
  const firstLine = range.s.r + 1 // nomor baris Excel untuk table[0]

  const header = (table[0] ?? []).map(normalize)
  const positions = {}
  for (const column of COLUMNS) {
    const index = header.findIndex(column.match)
    if (index === -1 && column.required) {
      throw new FileError(`Kolom "${column.label}" tidak ditemukan di baris ${firstLine}`)
    }
    positions[column.key] = index
  }

  const rows = []
  table.slice(1).forEach((cells, index) => {
    if (cells.every(isBlank)) return // baris kosong dilewati
    const pick = key => (positions[key] === -1 ? null : cells[positions[key]] ?? null)
    rows.push({
      line: firstLine + 1 + index,
      cells: Object.fromEntries(COLUMNS.map(column => [column.key, pick(column.key)]))
    })
  })

  if (rows.length === 0) throw new FileError('Berkas tidak berisi baris rencana')
  if (rows.length > MAX_ROWS) throw new FileError(`Berkas berisi lebih dari ${MAX_ROWS} baris`)
  return rows
}

/**
 * Validasi semua baris terhadap masterdata.
 * @returns {{ line, date, machineCode, partNumber, shiftName, plannedQty, plannedCtSec,
 *   plannedDandoriMin, errors: string[], resolved?: { machineId, itemId, shiftId } }[]}
 */
function validateRows(rows, month, db) {
  const machines = db.get('machines').value()
  const items = db.get('items').value()
  const shifts = db.get('shifts').value()
  const seen = new Map() // tanggal|mesin|shift → nomor baris pertama

  return rows.map(({ line, cells }) => {
    const errors = []
    const date = toDateString(cells.date)
    const machineCode = text(cells.machineCode)
    const partNumber = text(cells.partNumber)
    const shiftName = text(cells.shiftName)
    const plannedQty = toNumber(cells.plannedQty)
    const ctCell = toNumber(cells.plannedCtSec)
    const dandoriCell = toNumber(cells.plannedDandoriMin)

    if (isBlank(cells.date)) errors.push('Tanggal wajib diisi')
    else if (!date) errors.push('Tanggal tidak valid')
    else if (!date.startsWith(`${month}-`)) errors.push(`Tanggal ${date} di luar bulan ${month}`)

    const machine = machines.find(row => row.code.toLowerCase() === machineCode.toLowerCase())
    if (!machineCode) errors.push('Kode mesin wajib diisi')
    else if (!machine) errors.push(`Mesin ${machineCode} tidak ditemukan`)
    else if (!machine.isActive) errors.push(`Mesin ${machine.code} nonaktif`)

    const item = items.find(row => row.partNumber.toLowerCase() === partNumber.toLowerCase())
    if (!partNumber) errors.push('Part number wajib diisi')
    else if (!item) errors.push(`Part ${partNumber} tidak ditemukan`)
    else if (!item.isActive) errors.push(`Part ${item.partNumber} nonaktif`)
    else if (machine && !(machine.itemIds ?? []).includes(item.id)) {
      errors.push(`Part ${item.partNumber} tidak terdaftar di mesin ${machine.code}`)
    }

    const shift = shifts.find(row => row.name.toLowerCase() === shiftName.toLowerCase())
    if (!shiftName) errors.push('Shift wajib diisi')
    else if (!shift) errors.push(`Shift ${shiftName} tidak ditemukan`)
    else if (!shift.isActive) errors.push(`Shift ${shift.name} nonaktif`)

    if (!Number.isInteger(plannedQty) || plannedQty < 1) errors.push('Rencana harus bilangan bulat lebih dari 0')

    // CT kosong → CT standar item
    const plannedCtSec = ctCell ?? item?.plannedCtSec ?? null
    if (ctCell !== null && !(ctCell > 0)) errors.push('CT harus lebih dari 0 detik')

    const plannedDandoriMin = dandoriCell ?? 0
    if (!Number.isInteger(plannedDandoriMin) || plannedDandoriMin < 0) errors.push('Dandori harus bilangan bulat minimal 0 menit')

    if (date && machineCode && shiftName) {
      const key = `${date}|${machineCode.toLowerCase()}|${shiftName.toLowerCase()}`
      if (seen.has(key)) errors.push(`Duplikat dengan baris ${seen.get(key)} (tanggal, mesin, dan shift sama)`)
      else seen.set(key, line)
    }

    return {
      line,
      date: date ?? text(cells.date),
      machineCode: machine?.code ?? machineCode,
      partNumber: item?.partNumber ?? partNumber,
      shiftName: shift?.name ?? shiftName,
      plannedQty: Number.isNaN(plannedQty) ? text(cells.plannedQty) : plannedQty,
      plannedCtSec: Number.isNaN(plannedCtSec) ? text(cells.plannedCtSec) : plannedCtSec,
      plannedDandoriMin: Number.isNaN(plannedDandoriMin) ? text(cells.plannedDandoriMin) : plannedDandoriMin,
      errors,
      resolved: errors.length === 0 ? { machineId: machine.id, itemId: item.id, shiftId: shift.id } : undefined
    }
  })
}

module.exports = { FileError, readRows, validateRows }
