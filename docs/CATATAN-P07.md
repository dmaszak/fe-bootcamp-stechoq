# Catatan Pemateri P07 · Playground Lanjutan

Kode di materi P07 (PDF) ditulis untuk "aplikasi tim" secara umum. Starter repo ini sudah punya antrean dan pola koneksi sejak P06, jadi beberapa baris diketik berbeda. Versi yang sudah disesuaikan:

| Bagian materi | Berkas di starter |
| --- | --- |
| 1. Event `state`, `ReasonPicker` | `src/components/ReasonPicker.vue`, tombol keadaan di `src/pages/playground.vue` |
| 2. Input NG | `src/components/NgModal.vue`, `shiftSessionsApi.reportDefect` di `src/api/shiftSessions.js` |
| 3. Keadaan terkonfirmasi, `StatusBadge` berdurasi, ringkasan | `projectState` + `NEXT_STATE` di `src/config/machineActions.js`, `src/utils/shiftSummary.js`, `src/components/StatusBadge.vue` |
| 4. `createQueue` + test | `createQueue` di `src/composables/useEventQueue.js`, `tests/eventQueue.test.js` |
| 5. `useEventQueue`, `ConnectionBadge` | `useEventQueue` di berkas yang sama, `src/components/ConnectionBadge.vue` |
| 6. Menyambungkan ke Playground | `src/pages/playground.vue` |
| 7. Panel debug | `src/pages/playground.vue` (`?debug=1`) |
| Latihan 3–5 (Vitest) | `tests/shiftSummary.test.js`, `tests/eventQueue.test.js`, `tests/machineActions.test.js` |

## Perbedaan yang perlu disampaikan ke peserta

| Di materi | Di starter | Alasan |
| --- | --- | --- |
| `src/composables/eventQueue.js` + `eventQueue.test.js` | `createQueue` di `src/composables/useEventQueue.js`, test di `tests/eventQueue.test.js` | Sudah ada sejak P06 (dipakai `/contoh/antrean`). Lima test materi ada di sana, ditambah "dua kali timeout lalu berhasil" (Coba ubah 3) |
| `createQueue({ storage, key, send, canSend, onAck(item, res) })` | `createQueue({ storage, key, shiftSessionId, send, isConnected, onAck(event, res, payload) })` | `shiftSessionId` diisi antrean, jadi `push('shoot')` cukup tanpa data |
| `queue.pending.value`, `queue.push`, `queue.flush` | `pendingCount`, `pendingItems`, `push`, `flush`, `join` dari `useEventQueue({ shiftSessionId, onAck, onReject, onJoin, onJoinError })` | Composable sekaligus memegang `useSocket('/production')`, mengirim `join` setiap tersambung, lalu flush |
| `onConnect: await join(); queue.flush()` di halaman | Di dalam `useEventQueue` (`joinAndFlush`) | Urutan sama: room dulu, baru antrean |
| `shown` ref, disamakan dengan `confirmed` saat antrean kosong | `shown = computed(() => projectState(confirmed, pendingItems))` | Event ditolak keluar dari antrean, jadi layar kembali sendiri; setelah muat ulang, event `state` tertunda tetap tampil (KEPUTUSAN #63) |
| `api.get('/abnormalities', { params: { active: true, limit: 100 } })` | `listOptions('/abnormalities', row => row.name)` di `src/api/lookups.js` | Halaman tidak memanggil Axios langsung; `listOptions` juga mengambil halaman berikutnya bila lebih dari 100 |
| `toApiError(err).message` di `NgModal` | `error.message` | Interceptor `api/client.js` sudah mengubah error menjadi `ApiError` |
| `@saved="(q) => (ng += q)"` | `@saved="onNgSaved"` memakai `ngTotal` dari BE | Angka dari server, bukan dihitung sendiri |
| `config/machineState.js` (`MACHINE_STATE`) di `StatusBadge` | `config/machineStatus.js` (`getMachineStatus`) | Satu tabel keadaan untuk Playground dan Andon (sama dengan catatan P06) |
| `StatusBadge` diganti total | Prop `since` dan `waiting` ditambahkan, prop lama tetap | Andon dan `/contoh/antrean` memakai versi lama |
| `ConnectionBadge` dengan badge kedua "3 belum terkirim" | Satu badge: "Terputus · 3 belum terkirim", kuning saat tersambung tetapi masih mengejar | Komponen P06 sudah menerima `pending-count` |
| `localStorage.setItem('andon.session', { session, wo })` | Snapshot sesi + output, NG, totals, keadaan; dicek `GET /shift-sessions/:id` saat dibuka | Tampil walau BE mati; sesi yang sudah ditutup di tempat lain langsung dibersihkan (KEPUTUSAN #65) |
| Belum dibahas | Daftar "Shift yang masih berjalan" di layar pilih WO (`GET /shift-sessions?open=true`) | Jalan keluar dari `MACHINE_BUSY` dan pindah tablet |
| `socket.disconnect()` di panel debug | `disconnect` dan `connect` dari `useEventQueue` | Socket dipakai bersama lewat `realtime/socket.js` |
| `isEnabled('reportNg', shown.state)` | Sama | Matriks tombol tetap satu sumber |

Perilaku yang tetap sama dengan materi: `messageId` dan `occurredAt` dibuat saat tombol ditekan; antrean di `localStorage` per sesi (`andon.queue.<id>`); satu per satu menunggu ack; ack `ok: false` dibuang dan ditampilkan sebagai toast, hanya timeout yang dikirim ulang dengan jeda bertahap; Shoot tidak dinonaktifkan saat terputus; Finish shift terkunci selama antrean belum kosong ("Menunggu N event terkirim"); kunci antrean dihapus setelah finish berhasil; NG lewat REST dan modal tetap terbuka saat ditolak; durasi berjalan dihitung dari `since` server; break tidak dihitung downtime; Change part nonaktif.

## Persiapan kelas

- **BE**: repo BE sudah berisi P7 (`npm run db:migrate` untuk migrasi `…30000001`). Masterdata seeder: 4 abnormality, 3 setup produksi, 3 defect aktif.
- **Mock**: `pnpm dev:all` meniru BE P7 (KEPUTUSAN #69). `MOCK_DROP_ACK=0.2 pnpm mock` membuang 20% ack setelah data tersimpan, untuk melihat kiriman ulang tanpa data ganda.
- **Akun**: `operator@contoh.id` (MC-01, MC-02), `supervisor@contoh.id` untuk menyetujui WO. Kata sandi `password123`.
- **Demo pembuka** (Shoot hilang di P06): sudah tidak bisa ditiru di branch ini karena antrean sudah terpasang. Pakai branch P06 (`feat/p06-work-order-playground`) bila ingin menunjukkannya.

## Kasus uji wajib

Jalankan dengan `?debug=1` (Putuskan, Sambungkan, Shoot ×20) atau dengan menghentikan BE (`Ctrl+C`) lalu menjalankannya lagi. Mode Offline DevTools tidak selalu memutus WebSocket yang sudah terbuka. Bukti dihitung di basis data, bukan di layar (SQL di `docs/QA-P07.md` repo BE; di mock: `GET /__mock/cycles?shiftSessionId=<id>`).

| Kasus | Harapan |
| --- | --- |
| Putus koneksi, Shoot 5 kali, sambung lagi | Tepat 5 baris baru di `production_cycles`; output di layar sama |
| Putus koneksi, Shoot 3 kali, muat ulang halaman, sambung lagi | Tepat 3 baris baru; sesi tetap tampil; badge "3 belum terkirim" lalu hilang |
| Start Abnormality lalu Selesai abnormality saat koneksi putus | Keduanya tercatat berurutan; satu baris `downtime_logs` dengan durasi benar |
| Start Break saat keadaan Stop (lewat Postman/skrip) | Ack `INVALID_TRANSITION`; di FE tombolnya memang nonaktif |
| Lapor NG 5 saat actual 3 | Pesan 422 `NG_EXCEEDS_ACTUAL` dengan sisa maksimal; modal tetap terbuka |
| Matikan BE di tengah 20 Shoot cepat, nyalakan lagi | 20 baris, tidak ada yang ganda |
| Finish shift saat antrean belum kosong | Tombol finish terkunci sampai antrean kosong |
| `pnpm test` | Lulus: urutan, kirim ulang dengan ID sama, ditolak dibuang, bertahan setelah muat ulang, ringkasan shift |
