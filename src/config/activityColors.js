// Warna jenis kegiatan untuk grafik Planning (P09) dan grafik downtime (P10).
// Satu peta untuk semua grafik, agar dandori selalu biru dan abnormality
// selalu merah di mana pun. Selaras dengan warna keadaan di machineStatus.js:
// produksi hijau, dandori biru, break abu-abu, idle kuning, abnormality merah.
//
// Kunci sama dengan `kind` pada planning.segments dari BE.
export const ACTIVITY = {
  production: { label: 'Produksi', color: '#16a34a' },
  setup: { label: 'Dandori', color: '#2563eb' },
  break: { label: 'Break', color: '#a3a3a3' },
  idle: { label: 'Idle', color: '#f59e0b' },
  abnormality: { label: 'Abnormality', color: '#dc2626' }
}
