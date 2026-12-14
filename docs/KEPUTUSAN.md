# Catatan Keputusan

Keputusan yang diambil saat membangun starter repo ini, terutama yang tidak tertulis di brief atau yang menyimpang darinya. Setiap poin disertai alasan agar mudah ditinjau ulang.

Repo ini mengikuti brief yang **diperbarui 8 Oktober 2026** (kontrak API, realtime, dan autentikasi diselaraskan dengan Modul Ajar Backend) dan **12 Oktober 2026** (tanggal mengikuti agenda V3.2, pertemuan setiap Senin: P03 26 Okt, P04 2 Nov, P05 9 Nov). Pembaruan 12 Okt hanya menggeser tenggat keputusan BE; kode dan kontrak tidak berubah.

## Keputusan yang masih terbuka (nilai bawaan dipakai)

| # | Hal | Nilai bawaan yang dipakai | Diputuskan oleh | Tempat mengubah |
| --- | --- | --- | --- | --- |
| 1 | Grup dan nama repo di git.stechoq.com | `dm/bootcamp-unu/dashboard-starter` (sudah diisi) | Taufiq | `git remote set-url origin …` |
| 2 | Izin pengguna di `/auth/me` | Mock mengirim `permissions`; FE memakai cadangan `src/config/permissions.js` bila tidak ada | Amel (BE P5) | `src/stores/auth.js` (`fetchMe`) |
| 3 | Umur token terhadap panjang shift | 8 jam seperti modul BE; habis → login ulang, antrean `localStorage` tidak disentuh | Amel dan Zaky | `src/api/client.js`, `src/stores/auth.js` |
| 4 | Field pada error 409 | Peta `code` → field di halaman (`CONFLICT_FIELDS` di `shifts.vue`) | Amel | `src/utils/formErrors.js`, halaman |
| 5 | Endpoint nonaktifkan dan field shift | `PATCH /shifts/:id { isActive }`; field `id, name, startTime, endTime, breakMinutes, isActive` | Amel | `src/api/shifts.js` |
| 6 | ~~Bentuk keadaan penuh Andon dan nama field KPI per jam~~ | Ditetapkan BE P9 (`KONTRAK-API.md` bagian 8) | Shodik | `applyChange()` di `src/stores/andonLive.js` |
| 7 | Event Change Part (2.9) | Tidak dibuat di starter repo | Bagus, paling lambat 16 Nov | `mock/production.cjs`, `useEventQueue` |
| 8 | Pemilik ekspor spreadsheet | SheetJS di FE untuk data yang sudah dimuat | Rosa dan Safiar, sebelum P10 | `src/utils/export.js` |
| 9 | Warna utama (`primary`) | Bawaan template: `green` dengan netral `zinc` | Tim desain (PM) | `vite.config.ts` → `ui.colors` |

## Repositori dan tooling

1. **Commit awal diselaraskan dengan template @9bc2271.** Isi repo sebelumnya hanya berbeda di `package.json` dan `pnpm-lock.yaml` (versi dependensi yang sudah dinaikkan). Keduanya disamakan dengan commit template, lalu pesan commit diubah menjadi `chore: impor template dashboard-vue @9bc2271`. Aman karena repo belum pernah di-push.
2. **Riwayat disusun ulang setelah brief 8 Okt.** Versi pertama (brief 30 Sep) memakai refresh token, peran huruf kecil, kejadian Playground lewat REST, dan server socket terpisah di port 3001. Karena repo belum pernah di-push, perubahan P03 digabung ke commit P03 yang bersangkutan dan versi project disusun ulang mengikuti urutan commit di brief. Riwayat lama sempat disimpan di branch `arsip/brief-30sep` dan tag `arsip/p03-30sep` serta `arsip/project-v1-30sep`, lalu dihapus pada 8 Okt 2026 karena tidak diperlukan lagi.
3. **Branch `solusi/p03` tidak dibuat** (opsional di brief).
4. **CI GitLab.** `.github/workflows/ci.yml` diganti `.gitlab-ci.yml` karena repo akan dihosting di GitLab. `renovate.json` dihapus agar peserta tidak menerima MR otomatis kenaikan dependensi selama bootcamp.
5. **`allowJs: true` di `tsconfig.app.json`** (tanpa `checkJs`). Tujuannya agar `main.ts` bisa mengimpor modul `.js` baru dan `pnpm typecheck` tetap lulus. Berkas JS tidak diperiksa tipenya; beberapa `ref(null)` diberi anotasi JSDoc agar komponen TS template yang memakainya tetap bertipe benar.
6. **Impor relatif** (`../../api/shifts`) seperti di template, tanpa alias `@/`. Satu konfigurasi yang tidak perlu dijelaskan.
7. **Dependensi tambahan di luar tabel stack:**
   - `@date-fns/tz` (disebut di brief), untuk zona WIB.
   - `socket.io` (dev), untuk Socket.IO tiruan.
   - Vitest berjalan di lingkungan `node` tanpa jsdom atau happy-dom. `localStorage` dan server ditiru dengan objek biasa.
8. **Versi yang terpasang** (diperbarui 25 Okt 2026, pnpm 12.15.0): @nuxt/ui 4.12.0, pinia 4.1.0, axios 1.20.0, echarts 6.1.0, vue-echarts 8.3.2, socket.io-client 4.8.4, xlsx 0.20.3 (CDN SheetJS), json-server 0.17.4, vite-plugin-vue-devtools 8.2.1, vitest 5.0.5, concurrently 10.0.6, @unhead/vue 3.4.3, typescript-eslint 8.72.0.
9. **Peringatan peer dependency** `vite-plugin-vue-layouts` (meminta vite ≤ 5 dan vue-router 4) sudah ada sejak template dan tidak berdampak.
10. **`build.chunkSizeWarningLimit: 800`.** ECharts yang diimpor on-demand tetap sekitar 650 kB sebelum gzip (225 kB gzip), dan hanya dimuat di halaman grafik.
11. **`optimizeDeps.include` di `vite.config.ts`.** Paket yang hanya dipakai halaman tertentu (ECharts, socket.io-client, xlsx, date-fns, dan lainnya) didaftarkan agar dioptimasi sejak `pnpm dev` dinyalakan. Tanpa ini, setelah clone baru, Vite memuat ulang halaman beberapa kali saat halaman-halaman itu pertama dibuka.

## Vue DevTools dan router

12. **`componentInspector` Vue DevTools dimatikan** (`vueDevTools({ componentInspector: false })`). `vite-plugin-vue-inspector` di DevTools 8.2.1 ikut mem-parse modul virtual `?definePage` milik vue-router 5 sebagai template Vue, sehingga setiap halaman yang memakai `definePage()` gagal dimuat saat `pnpm dev`. Panel DevTools lain (komponen, Pinia, rute, timeline) tetap berfungsi; yang hilang hanya fitur "klik elemen untuk membuka berkasnya di editor". Aktifkan kembali bila versi plugin sudah memperbaikinya.
13. **Grup rute dari folder diratakan** (`src/router/flattenRoutes.js`) sebelum `setupLayouts()`. Tanpa ini, `pages/andon/[machine].vue` dengan `layout: 'kiosk'` terbungkus layout default (untuk induk `/andon`) **dan** layout kiosk sekaligus. Callback `handleHotUpdate` juga memakai fungsi yang sama agar layout tidak hilang saat hot reload.
14. **Layout `blank`** ditambahkan untuk halaman login (tanpa sidebar).
15. **Locale Nuxt UI `id`** dipasang di `App.vue`, sehingga teks bawaan komponen ("Cari…", "Tidak ada data") berbahasa Indonesia.
16. **Bilah atas layout kiosk diisi halaman lewat `<Teleport defer>`** ke `#kiosk-title` dan `#kiosk-status`. Hanya halaman yang tahu nama mesin dan socket mana yang dipakai (`/andon` atau `/production`), jadi layout tidak perlu menebaknya.

## Autentikasi dan hak akses

17. **Sesi dipulihkan di `main.ts` sebelum router dipasang** (`auth.restore().finally(...)`), bukan di dalam guard. Guard jadi sederhana dan tidak perlu menunggu.
18. **Server mati saat memulihkan sesi** (bukan 401): token tidak dihapus. Pengguna diarahkan ke login yang menampilkan tombol "Coba lagi" (`auth.restoreError`), sehingga tidak perlu mengetik kata sandi lagi setelah server pulih.
19. **`logout('expired')` menyimpan alasan** di store; halaman login menampilkan "Sesi berakhir, silakan masuk lagi". Logout juga memutus semua socket, karena koneksi lama membawa token pengguna sebelumnya.
20. **Guard tidak menambahkan `?redirect=/`.** Bila tujuan awal adalah beranda, setelah login pengguna diarahkan ke halaman awal sesuai peran (Operator ke `/playground`, Display ke `/andon`).
21. **`/forbidden` wajib login** tetapi terbuka untuk semua pengguna. **`/contoh/grafik` tanpa izin khusus**, karena hanya berisi data tiruan untuk pemateri.
22. **Parameter `?redirect=` hanya menerima path internal** (`/…`, bukan `//…`) untuk mencegah pengalihan ke situs lain.
23. **Menu dan hak akses halaman didefinisikan terpisah**: `config/menu.js` hanya menyembunyikan tautan, sedangkan penjaganya adalah `meta.permission` di tiap halaman. `definePage()` hanya menerima literal, jadi izin tidak bisa diambil dari satu konstanta bersama.
24. **Operator Playground dan `/contoh/antrean` hanya untuk `production:operate`**, sesuai tabel izin. Admin yang ingin mencobanya perlu login sebagai operator.
25. **Token dipakai bersama semua tab** karena disimpan di `localStorage`. Untuk menguji Playground dan Andon bersamaan dengan dua akun, buka salah satunya di jendela penyamaran.

## Server tiruan

26. **Satu proses di port 3000** untuk REST dan Socket.IO, sama dengan BE. Variabel `VITE_SOCKET_URL` dan server socket terpisah dari versi pertama dihapus. `mock/routes.json` milik versi P03 tidak dipakai lagi karena `server.cjs` memasang router json-server di `/api/v1` secara langsung.
27. **Peta izin mock dibaca dari `src/config/permissions.js`** lewat `import()` dinamis, sehingga isi FE dan mock tidak mungkin berbeda. Karena itu berkas tersebut tidak boleh mengimpor apa pun.
28. **Token mock berbentuk JWT HS256 yang tidak disimpan di server.** Token tetap berlaku setelah mock dinyalakan ulang, sehingga layar Andon bisa tersambung kembali tanpa login ulang (kriteria "pulih dari keadaan penuh").
29. **Validasi mock memakai Zod** (sudah menjadi dependensi FE), sehingga `details` pada `VALIDATION_ERROR` benar-benar berisi isu Zod seperti BE.
30. **Data awal dan data kerja dipisah.** `mock/db.json` adalah data awal di Git. Server menulis perubahan ke `mock/db.runtime.json` (di-gitignore), sehingga `git status` tetap bersih. `pnpm mock:reset` mengembalikan data awal. Karena itu versi project memakai `node mock/server.cjs`, bukan `json-server --watch`.
31. **Shift awal sengaja menyisakan celah 14:00–22:00** (Pagi, Malam lintas tengah malam, dan Non-shift yang nonaktif), agar "tambah shift Siang" berhasil, sedangkan mengaktifkan Non-shift memperlihatkan 409 `SHIFT_OVERLAP` dalam bentuk toast.
32. **Tumpang tindih shift** hanya diperiksa terhadap shift aktif, pada lingkaran 24 jam (shift 22:00–06:00 juga dibandingkan dengan hari sebelum dan sesudahnya).
33. **Kata sandi disimpan apa adanya** di `db.json` dan tidak pernah dikirim balik di respons. Hanya untuk mock.
34. **Jeda buatan 300 ms** (`MOCK_DELAY`) agar keadaan memuat terlihat. Setel `MOCK_DELAY=0` untuk mematikannya.
35. **Simulator `MOCK_AUTO_SHOOT`** memakai WO APPROVED pertama MC-03 dan membuka sesi sendiri bila belum ada. Item MC-03 diberi `plannedCtSec` 4 detik agar sesuai dengan Shoot tiap 3–5 detik.
36. **`/__mock/cycles` tanpa token**, supaya bisa dibuka langsung di browser saat demo.

## Pola kode

37. **Antrean Playground disimpan per sesi shift** (`andon.queue.<shiftSessionId>`). `join` dikirim setiap kali tersambung, dan antrean baru dikirim setelah ack `join`. Event yang ditolak (`ok: false`) disimpan di `rejected` sampai halaman membersihkannya.
38. **`createQueue` menerima `newId` dan `now`** yang bisa diganti saat tes, sehingga `messageId` di tes bisa diprediksi.
39. **Socket dihitung pemakainya** (`acquireSocket`/`releaseSocket` di `realtime/socket.js`). Koneksi baru diputus saat komponen terakhir yang memakainya ditutup. Akibatnya, meninggalkan `/contoh/antrean` memunculkan "Simulator terputus" di layar Andon, sama seperti menutup tab.
40. **Layar Andon subscribe ulang saat menerima `connection` dengan `isConnected: true`**, karena work order atau sesi baru hanya ada di keadaan penuh. Ini asumsi dan sudah masuk daftar pertanyaan untuk BE.
41. **`isStale` dan `simulatorOffline` di store `machineLive`.** Koneksi layar disimpan di store (`setScreenConnected`) agar kedua penanda ada di satu tempat bersama data mesin.
42. **`useCrudList` memakai nilai filter string** (sama dengan query URL). Nilai `ALL` (`'all'`) berarti tanpa filter karena `USelect` tidak menerima string kosong; `useCrudList` tidak mengirimnya ke BE.
43. **`DateRangeFilter` memakai string `yyyy-MM-dd` (tanggal produksi WIB)** untuk `{ from, to }`, nama yang sama dengan parameter BE.
44. **`useSharedFilter` mengawasi teks JSON parameter**, bukan objeknya, supaya komponen yang mengganti array dengan isi yang sama tidak memicu pemuatan ulang.
45. **`KpiCard` tidak lagi membandingkan nilai dengan target.** Perbandingan seperti itu termasuk menghitung KPI di klien; kartu hanya menampilkan target sebagai teks dan arah dari `delta` yang dikirim BE.
46. **Opsi pada fungsi format** (`formatPercent(ratio, { insufficientData })`) dipakai untuk penanda `insufficientData`, sehingga pemanggilan biasa tetap singkat. `formatNumber` menerima `{ digits }`.
47. **`formatMinutes`** (480 → `8 jam`) ditambahkan untuk kolom durasi shift.
48. **`wibToUtc(localDate, time)`** dipertahankan di `utils/date.js` untuk menyusun data tiruan grafik Planning dari jam WIB.
49. **Grafik Planning memakai `useUTC: true`** dengan label `formatWib`. Karena selisih WIB–UTC tepat 7 jam, garis bantu sumbu jatuh tepat di pergantian jam WIB di browser mana pun.
50. **Tema ChartBase** membaca variabel CSS Nuxt UI lalu mengonversinya ke `rgb()` lewat canvas, karena Nuxt UI memakai `oklch()`. Warna label `markLine` juga diatur di tema agar terbaca di mode gelap.
51. **`FormErrorSummary` dihapus.** Error yang tidak bisa ditempelkan ke field kini tampil sebagai toast, sesuai brief.
52. **Berkas API tambahan di luar struktur brief**: `api/workOrders.js` (daftar WO untuk start shift), `api/reports.js` (laporan Analytics), dan `api/lookups.js` (pilihan dropdown). Halaman tetap tidak memanggil Axios langsung.

## P06: work order dan Playground (15 Nov 2026)

53. **Kontrak P06 ditetapkan BE** (`bootcamp-backend`, branch `p6-work-order-playground`): aksi WO, rencana bulanan, sesi shift, dan `/production`. Mock mengikutinya persis, termasuk teks error per baris rencana. Lihat `KONTRAK-API.md` bagian 4, 5, 5a, dan 7.
54. **BE tetap mengirim objek bersarang** (`machine.code`, `item.partNumber`) dan `planQty`. Nama datar yang dipakai materi P06 (`machineCode`, `partNumber`, `plannedQty`, `plannedCtSec`) dibuat `toWorkOrder()` di `api/workOrders.js`, sehingga `/contoh/antrean` (yang membaca `row.machine.code`) tetap jalan.
55. **Tabel transisi WO di mock tidak membaca `config/workOrder.js`.** Server yang menentukan; bila FE menambah aksi `reopen` hanya di `WO_ACTIONS` (latihan "Coba ubah" P06), mock tetap menolaknya seperti BE.
56. **Keadaan mesin memakai `config/machineStatus.js` yang sudah ada**, bukan `config/machineState.js` dari materi. Labelnya berbeda (Berjalan/Berhenti/Istirahat/Setup vs Produksi/Abnormality/Break/Dandori); satu tabel cukup. Ganti labelnya di sana bila tim memilih istilah materi.
57. **Playground memakai `useSocket('/production', { onConnect })`**, bukan `getSocket` + `connect()`/`disconnect()` seperti materi. `join` dikirim di `onConnect` (setiap tersambung), dan listener dilepas `useSocket` saat halaman ditutup.
58. ~~**Auto-shoot melewatkan Shoot selama koneksi putus**~~ Diganti P07: Shoot (tombol dan auto-shoot) masuk antrean `localStorage` dan terkirim setelah tersambung; tombol Shoot hanya dibatasi keadaan mesin, bukan koneksi.
59. **`ENABLED_IN.startShift`** ditambahkan ke matriks tombol (materi hanya menuliskannya di tabel), agar tombol Start shift juga membaca matriks.
60. **Baris WO diganti dengan `rows.map(...)`**, bukan `Object.assign(wo, data.data)` seperti materi, mengikuti aturan "jangan mengubah data asli" (KONVENSI 4.4). Hasilnya sama: badge berubah tanpa memuat ulang tabel.
61. **`multer` (dev) untuk unggahan di mock** dan `MOCK_PORT` agar mock bisa berjalan berdampingan dengan BE lokal di port 3000.
62. **Data mock P06**: mesin membawa `itemIds` (seperti BE P5); WO punya `shiftId`, `plannedCtSec`, `plannedDandoriMin`, `statusReason`, `createdAt`, `updatedAt`; WO 5–10 dan riwayatnya sama persis dengan seeder BE `20261116000001-p6-work-orders.cjs` (PROD-20261123-0001..0005 dan PROD-20261124-0001): tiga APPROVED di mesin Operator (dua di MC-01 untuk uji `MACHINE_BUSY`; `PROD-20261123-0001` ber-CT 3 detik untuk demo auto-shoot), dua WAITING_APPROVAL, satu DRAFT; koleksi `workOrderHistory` dan `monthlyPlans`. Berkas rencana contoh di `docs/contoh/` disalin dari repo BE (`npm run contoh:rencana` di sana), agar mock dan BE memberi hasil pratinjau yang sama.

## P07: Playground lanjutan (30 Nov 2026)

63. **`shown` dihitung, bukan disalin.** Materi menyimpan `shown` sebagai ref dan menyamakannya dengan `confirmed` saat antrean kosong. Starter menghitungnya: `shown = projectState(confirmed, isi antrean)` (`config/machineActions.js`). Event `state` yang ditolak keluar dari antrean, jadi layar kembali sendiri ke keadaan terkonfirmasi; setelah muat ulang, event `state` yang masih tertunda tetap terlihat di tombol.
64. **`createQueue` tetap versi starter** (`composables/useEventQueue.js`), bukan `eventQueue.js` materi. Perilakunya sama (simpan dulu, satu per satu, hanya timeout yang dikirim ulang, jeda 1–30 detik). Perubahan P07: jumlah antrean diperbarui SEBELUM `onAck`/`onReject` dipanggil, isi antrean diekspos (`pendingItems`), dan `onJoin`/`onJoinError` meneruskan ack `join` ke halaman.
65. **Sesi berjalan disimpan sebagai snapshot** (`andon.session`: sesi + output, NG, totals, keadaan). Halaman langsung tampil dari snapshot walau BE tidak dapat dihubungi, lalu `GET /shift-sessions/:id` memastikan sesi masih terbuka, dan ack `join` mengisi angka terkini. Sesi terbuka di mesin Operator (misalnya dari tablet lain, atau setelah `MACHINE_BUSY`) bisa dilanjutkan dari layar pilih WO.
66. **Ack `shoot` duplicate tidak memundurkan output** (`Math.max`), karena ack kiriman ulang membawa output saat pertama tersimpan, yang bisa lebih kecil dari angka yang sudah diterima lewat `join`.
67. **Setelah `INVALID_TRANSITION`, Playground mengirim `join` lagi** untuk mengambil keadaan server terkini (misalnya keadaan diubah dari Postman atau tablet lain), bukan hanya kembali ke keadaan terkonfirmasi lama.
68. **Change part** ditampilkan nonaktif dengan label "belum tersedia" sampai BE tim memutuskan event-nya.
69. **Mock mengikuti BE P7**: Shoot terlambat diterima bila jatuh di segmen RUNNING, `LATE_EVENT` hanya untuk event `state`, `INVALID_TRANSITION` membawa `details`, ack `join` dan sesi membawa `ng` dan `totals`, input NG membalas `ngTotal` dan `details.maxQty`.

## P09 · Andon realtime (14 Des 2026)

70. **Store `machineLive` menyimpan satu mesin**, mengikuti modul P09 (sebelumnya peta per kode mesin dengan `fromSnapshot`). Satu layar Andon menampilkan satu mesin; keadaan penuh disimpan apa adanya sehingga tidak ada lapisan pemetaan yang harus dijaga. Menggantikan keputusan #41: penanda koneksi kini `connected` di store, diisi pendengar socket store sendiri.
71. **Store memakai `acquireSocket`/`releaseSocket`, bukan `getSocket().connect()` seperti di modul.** Penghitung pemakai di `realtime/socket.js` yang menentukan socket disambung ulang setelah refresh `TOKEN_EXPIRED`; tanpa acquire, layar kiosk berhenti tersambung setelah access token habis.
72. **`stop(code)` membawa kode mesin.** Pindah `/andon/MC-01` → `/andon/MC-02` membuat halaman baru (RouterView kiosk ber-`key` path), dan `onUnmounted` halaman lama berjalan SETELAH halaman baru memanggil `watchMachine`. Tanpa kode, halaman lama memutus langganan halaman baru. Karena itu juga halaman membaca `route.params.code` sekali, bukan lewat `watch`.
73. **`applyChange` `hourly` ikut menerapkan `downtimeSec`** bila dikirim BE, agar total downtime ikut segar tiap 5 menit selama abnormality berjalan.
74. **Jam kiosk dipindah ke `KioskClock`** di layout kiosk (berlaku juga untuk Playground), bukan header terpisah di halaman Andon. Bilah kiosk sudah punya tempat judul (`#kiosk-title`) dan status.
75. **`ChartBase` starter dipertahankan** (tema dibaca dari variabel CSS Nuxt UI), bukan versi modul yang memakai tema `dark` bawaan ECharts. Hasilnya sama: grafik ikut mode gelap, latar transparan, `autoresize`, dan `getDataURL`.
76. **Tabel KPI per jam mengikuti modul BE P9** ("P9 · Layanan OEE & Kanal Realtime", 14 Des 2026): lima angka per jam (rencana, aktual, NG, dandori, line stop) ditambah OEE jam itu. `HourlyTable` menampilkan kolom Dandori dan Line stop (menit) dan memakai `insufficientData` dari BE untuk menampilkan `-`; sebelumnya `oee: null` yang menandai jam kosong. Nama kolom kontrak tetap `planQty`, `actualQty`, `ngQty` (di tabel BE `oee_hourly`: `plan`, `actual`, `ng`).
77. **`hourly` membawa `planning`** dan `applyChange` menerapkannya bila ada: segmen idle (jeda > 2 × CT tanpa Shoot) baru terlihat tanpa menunggu perubahan `state`.
78. **Performance tidak dibatasi 100%**, mengikuti rumus `computeOee` modul BE. Di awal jam pertama (waktu operasi beberapa detik) OEE per jam bisa jauh di atas 100%. Bila tim pemateri ingin batas atas, ubah di BE (`oee.calc.js`), bukan di FE (aturan emas: FE tidak menghitung KPI).

## Paket yang sengaja ditahan (pembaruan 25 Okt 2026)

| Paket | Terpasang | Terbaru | Alasan ditahan |
| --- | --- | --- | --- |
| `typescript` | 6.0.3 | 7.0.2 | `typescript-eslint` 8.72.0 meminta `typescript >=4.8.4 <6.1.0` |
| `@vueuse/core` | 14.4.0 | 15.0.0 | `@nuxt/ui` 4.12.0 memakai `^14.4.0`; v15 memasang dua salinan (sudah dicoba 25 Okt) |
| `@tanstack/table-core` | 8.21.3 | 9.3.1 | `@nuxt/ui` memakai `@tanstack/vue-table ^8.21.3` |
| `json-server` | 0.17.4 | 1.0.0-beta.15 | Dikunci brief; versi 1 masih beta |

Periksa kembali dengan `pnpm outdated` saat `@nuxt/ui` atau `typescript-eslint` merilis versi yang mendukung versi baru tersebut.
