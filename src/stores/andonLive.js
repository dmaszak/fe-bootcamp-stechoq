// Bagian murni layar Andon: menerapkan satu andon:change ke keadaan penuh.
// Tidak menyentuh socket, Pinia, atau layar, sehingga diuji Vitest tanpa
// server (tests/andonLive.test.js). Dipakai store machineLive.
//
// Tiga sifat yang dijaga:
//   1. Nilai mutlak: `cycle` MENIMPA output (431), tidak menambah (+1).
//      Pesan ganda atau terlewat tidak merusak tampilan.
//   2. Tidak mengubah objek lama: selalu objek baru { ...snapshot, ... }.
//   3. Tahan terhadap jenis baru: type yang belum dikenal diabaikan.
//
// Bentuk keadaan penuh dan perubahan: docs/KONTRAK-API.md bagian 8.

export function applyChange(snapshot, change) {
  // Perubahan sebelum keadaan penuh diterima diabaikan; keadaan penuh yang
  // datang kemudian sudah memuatnya
  if (!snapshot) return snapshot
  switch (change.type) {
    case 'cycle':
      return { ...snapshot, output: change.output, lastCtSec: change.lastCtSec }
    case 'state':
      // Seluruh objek state diganti, jadi nama abnormality lama ikut hilang.
      // Nama yang baru datang dari keadaan penuh (store berlangganan ulang).
      return { ...snapshot, state: { state: change.state, since: change.since, abnormality: null } }
    case 'hourly':
      // BE ikut mengirim total downtime dan grafik Planning terbaru (segmen
      // idle baru) bersama tabel per jam; yang tidak dikirim tetap
      return {
        ...snapshot,
        hourly: change.rows,
        downtimeSec: change.downtimeSec ?? snapshot.downtimeSec,
        planning: change.planning ?? snapshot.planning
      }
    case 'connection':
      return { ...snapshot, isConnected: change.isConnected }
    default:
      return snapshot // type baru dari BE diabaikan, layar tidak error
  }
}

/** Selisih saat tombol Shoot ditekan (occurredAt) dan saat server mengirim (serverTime), ms. */
export const latencyMs = change =>
  change.occurredAt && change.serverTime ? new Date(change.serverTime) - new Date(change.occurredAt) : null
