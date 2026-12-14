# Catatan Pemateri P09 · Andon Monitoring Realtime

Kode di materi P09 (PDF) ditulis untuk "aplikasi tim" secara umum. Starter repo ini sudah punya pola koneksi socket, `ChartBase`, layout kiosk, dan tabel keadaan mesin sejak P05–P07, jadi beberapa baris diketik berbeda. Versi yang sudah disesuaikan:

| Bagian materi | Berkas di starter |
| --- | --- |
| Pemanasan ECharts (bar chart, tombol "Tambah 10", mode gelap) | `src/pages/latihan/grafik.vue` (`/latihan/grafik`) |
| `ChartBase` | `src/components/ChartBase.vue` (sudah ada sejak P05, tidak diganti) |
| Warna aktivitas Planning | `src/config/activityColors.js`, dipakai juga oleh `/contoh/grafik` |
| Grafik Planning (custom series, `renderItem`, garis teiji) | `src/composables/usePlanningOption.js` |
| Store `machineLive`: subscribe, `andon:change`, `alert:line` | `src/stores/machineLive.js` |
| `applyChange` + test | `src/stores/andonLive.js`, `tests/andonLive.test.js` |
| Halaman `/andon/:code` (panel 4.1–4.8) | `src/pages/andon/[code].vue` |
| 4.1 Header + jam WIB | Judul lewat `Teleport` ke `#kiosk-title`; jam di `src/components/KioskClock.vue` (layout kiosk) |
| 4.3 Warna CT | `ctTone` di `src/utils/andonView.js`, `tests/andonView.test.js` |
| 4.7 Tabel KPI per jam | `src/components/andon/HourlyTable.vue` (Rencana, Aktual, NG, Dandori, Line stop, OEE), `hourlyRows` di `src/utils/andonView.js` |
| Banner "Data tidak mutakhir" / "Simulator terputus" | `src/components/andon/LiveBanner.vue` |
| Peringatan lini 30 detik | `watch(alert)` di `src/pages/andon/[code].vue` |
| Latensi `?debug=1` | `latencyMs` di `src/stores/andonLive.js`, pojok kanan bawah halaman Andon |
| Format jam `HH:mm` WIB | `formatJamWib` di `src/utils/date.js`, `tests/date.test.js` |

## Perbedaan yang perlu disampaikan ke peserta

| Di materi | Di starter | Alasan |
| --- | --- | --- |
| Test di samping berkas (`src/stores/andonLive.test.js`) | `tests/andonLive.test.js`, `tests/andonView.test.js` | Semua test starter ada di `tests/` (KONVENSI) |
| Import `@/stores/...` | Import relatif (`../../stores/machineLive`) | Starter tidak memakai alias `@` |
| `getSocket('/andon').connect()` / `.disconnect()` | `acquireSocket('/andon')` / `releaseSocket('/andon')` | Penghitung pemakai di `realtime/socket.js` yang menyambung ulang setelah refresh `TOKEN_EXPIRED` (KEPUTUSAN #71) |
| `stop()` tanpa argumen | `stop(code)`; diabaikan bila kode berbeda | `onUnmounted` halaman MC-01 berjalan SETELAH halaman MC-02 memanggil `watchMachine` (KEPUTUSAN #72) |
| `watch(() => route.params.code, ...)` | Kode dibaca sekali saat halaman dibuat | Layout kiosk memberi `RouterView` key per path, jadi pindah mesin = halaman baru |
| Komponen header terpisah dengan jam | `KioskClock` di layout kiosk, judul lewat `Teleport` | Bilah kiosk sudah punya tempat judul dan status; Playground ikut mendapat jam (KEPUTUSAN #74) |
| `ChartBase` versi materi (tema `dark` ECharts) | `ChartBase` starter (tema dari variabel CSS Nuxt UI) | Hasil sama: ikut mode gelap, latar transparan, `autoresize` (KEPUTUSAN #75) |
| `applyChange` `hourly` hanya mengganti `rows` | Juga `downtimeSec` dan `planning` bila dikirim BE | Total downtime dan segmen idle ikut segar dari cron 5 menit (KEPUTUSAN #73, #77) |
| Ack subscribe langsung berisi keadaan penuh | Keadaan penuh dengan `ok: true`; gagal `{ ok: false, error }` | Bentuk ack sama dengan `/production`; `fromAck(res)` → `ApiError` dengan pesan BE ("Mesin MC-99 tidak ditemukan") |
| Kolom tabel per jam: Jam, Rencana, Aktual, NG, OEE | Ditambah Dandori dan Line stop; `-` saat `insufficientData` | Modul BE P9 menetapkan lima angka per jam (`planQty`, `actualQty`, `ngQty`, `setupSec`, `abnormalitySec`) plus OEE dari `computeOee`; rasio pecahan 0–1 (KEPUTUSAN #76) |
| `text-${warna}` di template | Peta `CT_CLASS` berisi kelas lengkap | Tailwind hanya membuat kelas yang tertulis utuh; versi dinamis tampil di `pnpm dev` tetapi tanpa warna setelah build |
| Store `machineLive` lama (peta per kode, `fromSnapshot`) | Satu mesin per store, keadaan penuh disimpan apa adanya | Mengikuti materi; `tests/machineLive.test.js` lama dihapus (KEPUTUSAN #70) |
| `src/pages/andon/[machine].vue` | `src/pages/andon/[code].vue` | Nama parameter sama dengan materi |

Perilaku yang tetap sama dengan materi: ack `andon:subscribe` = keadaan penuh, `andon:change` membawa nilai mutlak (bukan selisih); berlangganan ulang di SETIAP `connect`; perubahan `state` memicu keadaan penuh lagi (nama abnormality, WO baru); perubahan mesin lain diabaikan lewat `machineCode`; lama tidak ada pesan bukan tanda data basi; semua KPI dihitung server, FE hanya memformat; segmen aktual yang berjalan tidak punya `end` (digambar sampai sekarang); jam di grafik dan tabel ditampilkan WIB (`useUTC: true` + formatter WIB); peringatan lini tidak muncul untuk mesin sendiri dan timer lama dibatalkan saat peringatan baru datang.

## Hubungan dengan modul BE P9

Modul BE "P9 · Layanan OEE & Kanal Realtime" menetapkan rumus dan bentuk data yang ditampilkan layar ini:

- **Aturan emas**: semua KPI dari satu layanan OEE di server (`computeOee`). FE hanya memformat; satu-satunya keputusan di klien adalah warna CT.
- **Tabel per jam**: lima angka per jam dari satu query SQL. Rencana per jam = (detik kerja − break di jam itu) ÷ CT, jadi jam pertama dan jam berjalan lebih kecil dari jam penuh.
- **Pembagi nol** → `insufficientData: true`, tampil `-` (bukan 0%).
- **Performance tidak dibatasi 100%**: di awal jam pertama OEE per jam bisa jauh di atas 100% (KEPUTUSAN #78). Bagus dijadikan bahan diskusi kenapa angka satu jam awal belum bermakna.
- **Idle** = jeda Running tanpa Shoot > 2 × CT; tampil sebagai segmen `idle` di grafik Planning, tidak mengurangi Availability.
- **Total downtime** = abnormality + dandori + kelebihan break di atas jadwal shift.

## Persiapan kelas

- **BE**: branch `feat/p09-andon-realtime` repo BE (namespace `/andon`, `computeOee`, cron 5 menit). Ada migrasi baru: `npm run db:migrate` (`…20261214000001-p9-oee`).
- **Mock**: `pnpm dev:all` meniru BE P9 (`mock/andon.cjs`): keadaan penuh, `andon:change` cycle/state/hourly/connection, `alert:line`, `MACHINE_NOT_FOUND`. Rumus OEE per jam sama dengan BE; segmen idle tidak ditiru.
- **Akun**: `operator@contoh.id` untuk Playground, `display@contoh.id` untuk Andon. Buka keduanya di jendela berbeda (salah satunya incognito), karena token disimpan di `localStorage`. Kata sandi `password123`.
- **Shift malam** (tabel 22 → 05): lihat "Data shift malam" di `docs/QA-P09.md` repo BE.

## Kasus uji wajib

Daftar lengkap ada di `docs/QA-P09.md` repo BE (F1–F10). Ringkasnya:

| Kasus | Harapan |
| --- | --- |
| Shoot di Playground, Andon terbuka di jendela lain | Output dan CT berubah tanpa muat ulang; latensi `?debug=1` < 2 000 ms |
| Matikan BE lalu nyalakan lagi | Banner kuning "Data tidak mutakhir" dengan jam pembaruan terakhir, lalu pulih tanpa muat ulang |
| Tutup tab Playground satu-satunya | Banner "Simulator terputus", bukan banner kuning |
| Mulai abnormality di MC-02 | Layar MC-02: status Stop + nama abnormality; layar MC-01: banner merah 30 detik |
| `/andon/MC-01` dengan akun Operator | Diarahkan ke `/forbidden` |
| `/andon/MC-99` | Pesan "Mesin MC-99 tidak ditemukan", bukan layar kosong |
| Mode gelap | Grafik Planning ikut gelap, label terbaca |
| `pnpm test` | Lulus: `applyChange` (nilai mutlak, state, hourly, perubahan sebelum keadaan penuh), latensi, warna CT, urutan tabel shift malam, `formatJamWib` |
