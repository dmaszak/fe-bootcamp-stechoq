# Andon Monitoring System & OEE: Frontend

Starter repo frontend untuk **Bootcamp STECHOQ × UNU**. Repo ini berisi kerangka aplikasi dan **satu contoh lengkap untuk setiap pola** (CRUD, autentikasi dan izin, layar kiosk, antrean event Playground, grafik, realtime Andon, filter Analytics). Fitur project dibangun sendiri oleh tiap tim.

Dibangun di atas template [nuxt-ui-templates/dashboard-vue](https://github.com/nuxt-ui-templates/dashboard-vue) (commit `9bc2271`, lisensi MIT, lihat [LICENSE](LICENSE)).

Kontrak API dan event mengikuti **Modul Ajar Backend**. API tiruan di repo ini meniru kontrak itu persis, sehingga berpindah ke BE sungguhan cukup dengan mengganti `VITE_API_URL` (lihat [docs/KONTRAK-API.md](docs/KONTRAK-API.md)).

## Kebutuhan

- **Node.js 22.13** atau lebih baru (cek dengan `node -v`)
- **pnpm** (cek dengan `pnpm -v`; pasang dengan `npm install -g pnpm` atau `corepack enable`)
- Editor yang disarankan: VS Code dengan ekstensi **Vue (Official)**

## Menjalankan

```bash
# 1. Pasang dependensi (cukup sekali, atau setiap package.json berubah)
pnpm install

# 2. Salin pengaturan lingkungan
cp .env.example .env

# 3. Jalankan API tiruan (REST + Socket.IO di port 3000) dan aplikasi sekaligus
pnpm dev:all
```

Buka http://localhost:5173 lalu masuk dengan salah satu akun contoh. Semua akun memakai kata sandi `password123`.

| Email | Peran | Halaman awal | Izin |
| --- | --- | --- | --- |
| `admin@contoh.id` | Admin | Beranda | masterdata (baca + tulis), work order, analytics, andon |
| `supervisor@contoh.id` | Supervisor | Beranda | masterdata (baca), work order, analytics, andon |
| `operator@contoh.id` | Operator (MC-01, MC-02) | Operator Playground | masterdata (baca), work order mesinnya, production |
| `display@contoh.id` | Display | Andon | andon |

Backend memakai refresh token dalam cookie HttpOnly. Saat access token habis, dashboard memperbarui sesi dan mengulang request. Jika sesi berakhir, pengguna diarahkan ke login dan antrean produksi tetap tersimpan. API tiruan memakai access token saja.

### Semua perintah

| Perintah | Kegunaan |
| --- | --- |
| `pnpm dev:all` | Menjalankan `mock` dan `dev` sekaligus |
| `pnpm dev` | Aplikasi saja, di http://localhost:5173 |
| `pnpm mock` | API tiruan (REST `/api/v1` + Socket.IO `/production` dan `/andon`) di http://localhost:3000 |
| `pnpm mock:reset` | Mengembalikan data API tiruan ke isi awal `mock/db.json` |
| `pnpm lint` | Memeriksa gaya penulisan kode |
| `pnpm typecheck` | Memeriksa tipe berkas TypeScript bawaan template |
| `pnpm test` | Menjalankan tes unit (Vitest) |
| `pnpm build` | Membuat hasil build produksi di folder `dist/` |

### Pengaturan API tiruan

Variabel lingkungan ditulis sebelum perintah, misalnya `MOCK_TOKEN_TTL=60 pnpm mock`.

| Variabel | Bawaan | Kegunaan |
| --- | --- | --- |
| `MOCK_TOKEN_TTL` | `28800` (8 jam) | Umur token dalam detik. Isi `60` untuk menguji alur token habis |
| `MOCK_DROP_ACK` | `0` | Peluang ack `/production` sengaja tidak dikirim setelah data tersimpan. Isi `0.2` untuk menguji kirim ulang tanpa data ganda |
| `MOCK_AUTO_SHOOT` | mati | Isi `1` untuk menjalankan simulator otomatis MC-03 (Shoot tiap 3–5 detik, sesekali abnormality) |
| `MOCK_DELAY` | `300` | Jeda buatan setiap permintaan REST (milidetik), agar keadaan memuat terlihat |
| `MOCK_PORT` | `3000` | Port lain bila port 3000 sedang dipakai BE lokal (sesuaikan `VITE_API_URL`) |

## Halaman contoh

| URL | Pola | Izin | Pertemuan |
| --- | --- | --- | --- |
| `/login` | UForm + Zod, error dari API, kembali ke `?redirect=` | publik | P05 |
| `/masterdata/{machines,items,abnormalities,production-setups,defects,roles}` | Daftar, cari, filter status, serta tambah, ubah, dan nonaktifkan untuk Admin | `masterdata:read` | P05 |
| `/masterdata/users` | Daftar dan kelola pengguna, NIK, peran, dan penugasan mesin | `user:read` | P05 |
| `/masterdata/shifts` | **CRUD acuan**: daftar, cari, filter, paginasi, tambah/ubah, nonaktifkan, error 400/409 per field | `masterdata:read` | P05–P06 |
| `/masterdata/machines/:id` | Detail relasi mesin–item dan form ubah yang dipakai bersama daftar mesin | `masterdata:read` | P03 |
| `/latihan/counter` | Penghitung latihan dengan judul dari mesin yang dipilih di detail | `masterdata:read` | P03 |
| `/contoh/antrean` | Start shift (REST), Shoot dan abnormality lewat Socket.IO dengan antrean `localStorage` | `production:operate` | P06–P07 |
| `/plans/upload` | Unggah rencana bulanan dua langkah: pratinjau per baris, simpan terkunci bila ada baris bermasalah | `workorder:write` | P06 |
| `/work-orders` | Daftar WO, tambah draft manual, badge status, aksi sesuai status dan izin, `ReasonModal` untuk tolak/batal, bentuk WO dari rencana | `workorder:read` | P06 |
| `/work-orders/1` | Detail WO dan riwayat status | `workorder:read` | P06 |
| `/playground` | Operator Playground di layout kiosk: pilih WO atau lanjutkan shift terbuka, start shift, Shoot dan auto-shoot lewat antrean, abnormality/break/dandori (`ReasonPicker`), input NG (`NgModal`), panel ringkasan, finish shift terkunci selama antrean belum kosong; `?debug=1` menampilkan panel debug | `production:operate` | P06–P07 |
| `/andon/MC-01` | Layar Andon di layout kiosk: identitas produk, CT aktual vs rencana, output, status + abnormality, grafik Planning, tabel KPI per jam, total downtime, banner "Data tidak mutakhir"/"Simulator terputus", peringatan lini 30 detik; keadaan penuh lalu perubahan lewat `/andon`; `?debug=1` menampilkan latensi | `andon:read` | P09 |
| `/latihan/grafik` | Pemanasan ECharts P09: bar chart reaktif, mode gelap, contoh grafik Planning | login | P09 |
| `/contoh/grafik` | Galeri `ChartBase`: produktivitas, Pareto, downtime, Planning | login | P09–P10 |
| `/analytics` | Pintu masuk empat laporan analitik | `analytics:read` | P10 |
| `/analytics/productivity`, `/defects`, `/downtime`, `/oee` | Filter bersama tersinkron URL (+ store), KpiCard, grafik dengan drill-down (USlideover berhalaman), rincian OEE per sesi, unduh PNG dan Excel | `analytics:read` | P10 |

Cara menguji antrean dan Andon bersamaan: login sebagai `operator@contoh.id` dan buka `/contoh/antrean`, lalu buka `/andon/MC-01?debug=1` di **jendela penyamaran (incognito)** dengan akun `display@contoh.id`. Jendela biasa tidak bisa dipakai karena token disimpan di `localStorage` dan berlaku untuk semua tab.

## API tiruan

`pnpm mock` menjalankan `mock/server.cjs`: json-server 0.17.4 sebagai modul, ditambah login JWT, pemeriksaan izin, dan Socket.IO di **satu proses di port 3000**, sama dengan BE.

```
POST   /api/v1/auth/login                        → { data: { token, user } }
GET    /api/v1/shifts?search=pagi&active=true&page=1&limit=20
                                                 → { data: [...], meta: { page, limit, total } }
POST   /api/v1/shifts                            → 201 { data: {...} }, atau 400/409 { error: { code, message, details } }
PATCH  /api/v1/shifts/1                          → { data: {...} }
```

Daftar lengkap endpoint, event Socket.IO, kode error, dan asumsi yang belum ditetapkan BE ada di [docs/KONTRAK-API.md](docs/KONTRAK-API.md).

Perubahan data disimpan ke `mock/db.runtime.json` (tidak masuk Git). Jalankan `pnpm mock:reset` bila datanya berantakan.

Dari kode, panggil API lewat fungsi di `src/api/`, jangan langsung dari halaman. Fungsi itu sudah membuka amplop `{ data, meta }` dari BE:

```js
import * as shiftsApi from '../../api/shifts'

const { rows, meta } = await shiftsApi.list({ page: 1, limit: 20 })
const shift = await shiftsApi.get(1)
```

> **Dari versi P03 ke versi project.** Di versi P03, json-server mengembalikan array atau objek apa adanya, jadi daftar mesin ada di `response.data`. BE sungguhan dan API tiruan versi project membungkusnya dalam amplop `{ data, meta }`, sehingga daftar ada di `response.data.data`. Fungsi `unwrap` dan `unwrapList` di `src/api/client.js` yang membuka amplop itu.

## Peta folder

```
src/
  api/                pemanggilan REST + penyesuaian bentuk data dari BE
    client.js         satu instance Axios: baseURL /api/v1, token, 401 → login, unwrap amplop
    errors.js         ApiError, normalizeError (REST), fromAck (ack socket)
    auth.js           login, me
    shifts.js         endpoint shift: ACUAN untuk 7 masterdata lainnya
    shiftSessions.js  start shift, finish shift, lapor NG
    workOrders.js     work order + aksi status; toWorkOrder meratakan bentuk BE
    monthlyPlans.js   pratinjau dan simpan rencana bulanan (FormData)
    reports.js        laporan Analytics
    lookups.js        pilihan dropdown
  realtime/
    socket.js         satu koneksi Socket.IO per namespace, token di handshake
  assets/css/         CSS global (Tailwind CSS v4 + Nuxt UI)
  components/
    ChartBase.vue     pembungkus grafik ECharts, ikut mode terang/gelap
    KpiCard.vue       kartu angka KPI dengan target dan arah perubahan
    KioskClock.vue    jam WIB di bilah layout kiosk
    andon/            LiveBanner (banner koneksi) dan HourlyTable (KPI per jam) layar Andon
    StatusBadge.vue   keadaan mesin: warna + ikon + teks, durasi berjalan dan "Menunggu server" (P07)
    DateRangeFilter.vue  pemilih rentang tanggal dengan preset, maksimal 92 hari
    ConnectionBadge.vue  penanda koneksi socket dan jumlah antrean
    UserMenu.vue      menu pengguna (tema, keluar)
    ReasonModal.vue   modal alasan wajib (tolak dan batalkan WO)
    ReasonPicker.vue  pemilih jenis abnormality/dandori layar penuh (Playground)
    NgModal.vue       input NG lewat REST; pesan 422 tampil apa adanya
  composables/
    useCrudList.js    daftar + paginasi + pencarian, tersinkron ke URL
    useEventQueue.js  antrean event Playground yang belum di-ack
    useSocket.js      status koneksi satu namespace, hook saat tersambung
    useSharedFilter.js  filter Analytics di Pinia + URL
    usePlanningOption.js  opsi ECharts grafik Planning (segmen per baris, garis teiji)
  config/
    menu.js           menu sidebar dan izin yang dibutuhkan
    permissions.js    peta peran → izin (cadangan bila /auth/me tidak mengirim izin)
    machineStatus.js  keadaan mesin → label, warna, ikon
    machineActions.js matriks tombol Playground per keadaan mesin (isEnabled)
    activityColors.js warna dan label jenis segmen Planning (produksi, dandori, break, idle, abnormality)
    workOrder.js      status WO, aksi yang sah per status dan izin (availableActions)
  layouts/
    default.vue       sidebar + konten; menu difilter per izin
    kiosk.vue         layar penuh untuk Playground dan Andon
    blank.vue         tanpa sidebar, untuk login
  pages/              setiap berkas menjadi satu rute (lihat tabel di atas)
  router/
    guards.js         cek login dan izin sebelum pindah halaman
    flattenRoutes.js  agar setiap halaman memakai tepat satu layout
  stores/             state global Pinia: auth, machineLive (layar Andon), sharedFilter;
                      andonLive.js berisi applyChange dan latencyMs (fungsi murni, dites)
  utils/
    date.js           UTC → WIB, shift lintas tengah malam, tanggal produksi
    format.js         angka, persen dari pecahan, durasi, pcs
    shiftSummary.js   ringkasan shift Playground (tampilan operator, bukan OEE resmi)
    andonView.js      warna CT dan baris tabel KPI per jam layar Andon
    formErrors.js     ApiError → error field UForm
    export.js         ekspor tabel ke xlsx
  App.vue             komponen akar
  main.ts             titik masuk: Pinia, pemulihan sesi, router, Nuxt UI
mock/
  db.json             data awal API tiruan
  server.cjs          REST /api/v1 (json-server) + Socket.IO di port 3000
  production.cjs      namespace /production: join, shoot, state
  monthlyPlans.cjs    membaca dan memvalidasi berkas rencana bulanan (.xlsx)
  andon.cjs           namespace /andon: andon:subscribe (keadaan penuh), andon:change, alert:line; bentuk sama dengan BE P9
  reports.cjs         laporan /reports/* P10 (produktivitas, defect, downtime, OEE + drill-down), data acak stabil
tests/                tes unit Vitest untuk utils, error, antrean, dan store
docs/
  KONVENSI.md         penamaan, struktur, commit, merge request
  KONTRAK-API.md      kontrak yang dipakai mock, dengan tanda asumsi
  KEPUTUSAN.md        keputusan saat membangun repo ini
  CATATAN-P06.md      untuk pemateri: kode PDF P06 → kode di starter ini
  CATATAN-P07.md      untuk pemateri: kode PDF P07 → kode di starter ini
  CATATAN-P09.md      untuk pemateri: kode PDF P09 → kode di starter ini
  CATATAN-P10.md      untuk pemateri: kode PDF P10 → kode di starter ini
  contoh/             berkas rencana bulanan contoh (bersih dan bermasalah), salinan dari repo BE
  referensi-template/ komponen template asli sebagai bahan acuan
```

Beberapa hal yang perlu diketahui:

- **Rute dari berkas.** `src/pages/index.vue` menjadi `/`, `src/pages/masterdata/items.vue` menjadi `/masterdata/items`, dan `src/pages/andon/[code].vue` menjadi `/andon/MC-01`.
- **Meta halaman** diatur dari dalam halaman dengan `definePage()`. Argumennya harus berupa literal:
  ```js
  definePage({ meta: { permission: 'masterdata:read' } })      // butuh satu izin
  definePage({ meta: { layout: 'kiosk' } })                    // layout kiosk
  definePage({ meta: { public: true, layout: 'blank' } })      // tanpa login
  ```
- **Izin, bukan peran.** Halaman dan tombol memeriksa izin berbentuk `modul:aksi` dengan `auth.can('masterdata:write')`, tidak pernah memeriksa nama peran.
- **Komponen Nuxt UI** (`UButton`, `UTable`, `UForm`, dan lainnya), komponen di `src/components/`, serta `useToast()` bisa langsung dipakai tanpa `import`. Dokumentasinya ada di [ui.nuxt.com](https://ui.nuxt.com/docs/components).
- **Bahasa.** Berkas bawaan template ditulis dalam TypeScript. Berkas baru ditulis dalam **JavaScript**: `.js` dan `<script setup>` tanpa `lang="ts"`.
- Aturan lengkap ada di [docs/KONVENSI.md](docs/KONVENSI.md).

## Vue DevTools

Vue DevTools sudah terpasang sebagai plugin Vite, jadi tidak perlu ekstensi browser. Saat `pnpm dev` berjalan:

- klik tombol kecil mengambang di bagian bawah tengah halaman, atau
- tekan **Alt+Shift+D** (di macOS **Option+Shift+D**).

Dari DevTools, kamu bisa memeriksa komponen dan props, state Pinia (`auth`, `machineLive`, `sharedFilter`), rute aktif, dan timeline event. DevTools tidak ikut ke hasil `pnpm build`.

## Aturan commit

Pesan commit memakai format [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) dengan deskripsi berbahasa Indonesia:

```
<tipe>(<cakupan opsional>): <deskripsi singkat>

feat(machines): tambah halaman daftar mesin
fix(auth): perbaiki redirect setelah login
docs: lengkapi README
chore: pasang json-server 0.17.4
```

Tipe yang umum dipakai: `feat` (fitur baru), `fix` (perbaikan bug), `docs` (dokumentasi), `refactor` (ubah struktur tanpa ubah perilaku), `style` (format kode), `test`, dan `chore` (dependensi atau konfigurasi).

Satu commit berisi satu perubahan utuh. Alur branch dan merge request dijelaskan di [docs/KONVENSI.md](docs/KONVENSI.md).
