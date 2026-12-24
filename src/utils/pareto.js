/*
 * Laporan defect dari BE sudah terurut dari qty terbesar dan membawa
 * cumulativePct dalam PERSEN 0–100 (satu desimal), berbeda dengan rasio lain
 * yang berupa pecahan. Di sinilah satu-satunya tempat persen itu diubah ke
 * pecahan agar sumbu dan tooltip tetap memakai formatPercent seperti grafik lain.
 *
 * toPareto([{ name: 'Short shot', qty: 42, cumulativePct: 42 }, ...])
 *   → [{ name: 'Short shot', qty: 42, cumulativePct: 42, cumulativeRatio: 0.42 }, ...]
 */
export function toPareto(series = []) {
  return series.map(row => ({
    ...row,
    cumulativeRatio: row.cumulativePct === null || row.cumulativePct === undefined ? null : row.cumulativePct / 100
  }))
}
