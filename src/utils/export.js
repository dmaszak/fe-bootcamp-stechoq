import { utils, writeFile } from 'xlsx'

/**
 * Mengubah baris data menjadi baris lembar kerja sesuai urutan kolom.
 * columns: [{ key: 'name', label: 'Nama', format?: (value, row) => any, numFmt?: '0.0%' }]
 * Dipisah dari exportToXlsx agar mudah diuji tanpa menulis berkas.
 */
export function toSheetRows(rows, columns) {
  return rows.map(row => Object.fromEntries(
    columns.map(column => [
      column.label,
      column.format ? column.format(row[column.key], row) : row[column.key]
    ])
  ))
}

/**
 * Mengunduh tabel sebagai berkas .xlsx.
 * Contoh: exportToXlsx(rows, [{ key: 'code', label: 'Kode' }], 'mesin')
 *
 * Angka tetap dikirim sebagai angka agar bisa dijumlah di spreadsheet.
 * Rasio dari BE (pecahan 0–1) cukup diberi `numFmt: '0.0%'`: sel tetap
 * berisi 0.9812, Excel yang menampilkannya sebagai 98.1%.
 */
export function exportToXlsx(rows, columns, filename) {
  const sheet = utils.json_to_sheet(toSheetRows(rows, columns), {
    header: columns.map(column => column.label)
  })

  columns.forEach((column, c) => {
    if (!column.numFmt) return
    // Baris 0 adalah judul kolom, data mulai baris 1
    for (let r = 1; r <= rows.length; r++) {
      const cell = sheet[utils.encode_cell({ r, c })]
      if (typeof cell?.v === 'number') cell.z = column.numFmt
    }
  })

  const book = utils.book_new()
  utils.book_append_sheet(book, sheet, 'Data')

  const name = filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`
  writeFile(book, name)
}

/**
 * Nama berkas ekspor laporan: exportName('oee', { from: '2026-10-01', to: '2026-10-07' })
 * → 'oee_2026-10-01_2026-10-07'. Rentang tanggal ikut di nama agar berkas
 * dari filter berbeda tidak saling tertukar.
 */
export function exportName(report, filter) {
  return `${report}_${filter.from}_${filter.to}`
}

/**
 * Mengunduh grafik ChartBase sebagai PNG.
 * `chart` adalah ref komponen ChartBase (punya getDataURL). Latar dipaksa
 * putih agar gambar tetap terbaca saat ditempel ke laporan, walau dashboard
 * sedang mode gelap.
 *
 * Contoh: downloadChart(chartRef.value, exportName('defects', filter))
 */
export function downloadChart(chart, filename) {
  const url = chart?.getDataURL({ backgroundColor: '#ffffff' })
  if (!url) return

  const link = document.createElement('a')
  link.href = url
  link.download = filename.endsWith('.png') ? filename : `${filename}.png`
  link.click()
}
