# Kontrak API

Kontrak antara FE dan BE yang dipakai starter repo ini dan ditiru persis oleh API tiruan (`mock/server.cjs`, `mock/production.cjs`, `mock/andon.cjs`).

- **Acuan utama:** [Modul Ajar Backend](https://claude.ai/code/artifact/4cefc4db-3f22-4e97-9dbf-8f62d4dca421) (disingkat **BE Pn** untuk pertemuan ke-n) dan ringkasannya di bagian "Kontrak dengan BE" pada Silabus FE.
- Bagian bertanda **(asumsi)** belum tertulis di modul BE. Bagian itu dipilih FE agar mock bisa berjalan, dan dibawa ke BE sebelum P04, 2 Nov (lihat [bagian 11](#11-pertanyaan-untuk-be)).
- Bila kontrak final berbeda, ubah **hanya** berkas pemetaan di tabel berikut. Halaman tidak perlu ikut diubah.

| Bagian | Berkas FE yang menyesuaikan | Pemutus | Tenggat |
| --- | --- | --- | --- |
| Amplop respons dan error | `src/api/client.js`, `src/api/errors.js` | Tim BE | 2 Nov |
| Auth dan izin | `src/api/auth.js`, `src/stores/auth.js`, `src/config/permissions.js` | Amel (BE P5) | 2 Nov |
| Masterdata (shift sebagai acuan) | `src/api/shifts.js` dan `src/api/<entitas>.js` | Amel | 2 Nov |
| Event Playground | `src/composables/useEventQueue.js`, `src/api/shiftSessions.js` | Bagus | 16 Nov |
| Keadaan penuh Andon | `applyChange()` di `src/stores/andonLive.js`, pemetaan di `src/pages/andon/[code].vue` | Shodik | ~~30 Nov~~ ditetapkan BE P9 |
| Laporan Analytics | `src/api/reports.js` | Rosa dan Safiar | ~~sebelum P10~~ ditetapkan BE P10 |

---

## 1. Umum

- REST di `${VITE_API_URL}/api/v1`, Socket.IO di `${VITE_API_URL}/<namespace>`. Bawaan `VITE_API_URL=http://localhost:3000` (port BE). Tidak ada variabel URL socket terpisah.
- Body dan respons berupa JSON. Nama field `camelCase`; status aktif memakai `isActive`.
- **Semua waktu dalam UTC** (ISO 8601, misalnya `2026-10-06T01:00:00.000Z`). FE menampilkannya dalam WIB (`Asia/Jakarta`). Pengecualian: jam shift (`HH:mm`) dan tanggal produksi (`YYYY-MM-DD`) ditulis dalam WIB karena keduanya jam/tanggal dinding pabrik.
- Semua endpoint selain `POST /auth/login` wajib membawa `Authorization: Bearer <token>`.
- CORS hanya untuk `http://localhost:5173`, **tanpa credentials** (BE tidak memakai cookie).
- Rasio (OK ratio, OEE, pencapaian) dikirim sebagai **pecahan** 0–1. FE tidak menghitung KPI apa pun.

### Respons sukses

```json
{ "data": { "id": 1, "name": "Pagi" } }
{ "data": [ { "id": 1 } ], "meta": { "page": 1, "limit": 20, "total": 3 } }
```

`unwrap()` di `src/api/client.js` mengembalikan `data` untuk detail, buat, dan ubah; `unwrapList()` mengembalikan `{ rows, meta }` untuk daftar.

### Respons gagal

```json
{ "error": { "code": "VALIDATION_ERROR", "message": "Data tidak valid", "details": [ { "path": ["name"], "message": "Nama shift wajib diisi", "code": "too_small" } ] } }
```

Pesan berbahasa Indonesia. FE menormalkannya menjadi `ApiError { status, code, message, details, fieldErrors }` (`src/api/errors.js`). `fieldErrors` diisi dari `details` bila `code = VALIDATION_ERROR`, dengan `path[0]` sebagai nama field. Kegagalan jaringan menjadi `code: 'NETWORK_ERROR'` dengan pesan "Server tidak dapat dihubungi".

| Status | Kode | Kapan | Perlakuan FE |
| --- | --- | --- | --- |
| 400 | `VALIDATION_ERROR` | Body tidak valid; `details` = isu Zod | Pesan di bawah field terkait |
| 400 | `REASON_REQUIRED` | Alasan kosong | Pesan di form |
| 400 | `INVALID_FILTER` | Filter laporan tidak valid | Pesan di halaman |
| 400 | `INVALID_FILE` | Berkas rencana bukan .xlsx, terlalu besar, atau kolomnya tidak lengkap | Toast |
| 401 | `UNAUTHENTICATED` | Tanpa token | Logout, ke `/login?redirect=` |
| 401 | `TOKEN_INVALID` | Token salah atau habis | Logout, ke `/login?redirect=` |
| 401 | `TOKEN_EXPIRED`, `USER_INACTIVE` | Hanya BE sungguhan: token habis; akun dinonaktifkan saat masih login | Logout, ke `/login?redirect=` |
| 401 | `INVALID_CREDENTIALS` | Login gagal | Pesan di form login (tidak dialihkan) |
| 403 | `FORBIDDEN` | Tidak punya izin | Toast "Anda tidak berhak melakukan aksi ini" (tidak dialihkan) |
| 404 | `NOT_FOUND` | Data tidak ada, termasuk WO mesin lain bagi Operator | Pesan di halaman |
| 409 | `SHIFT_NAME_TAKEN`, `SHIFT_OVERLAP` **(asumsi nama kode)** | Nama shift ganda; jam bertumpang tindih | Pesan di field `name` / `startTime` |
| 409 | `ROLE_IN_USE`, `INVALID_TRANSITION`, `MACHINE_BUSY`, `SESSION_CLOSED` | Bentrok dengan data atau status | Toast atau pesan halaman |
| 422 | `PLAN_HAS_ERRORS`, `NG_EXCEEDS_ACTUAL`, `INVALID_TIME`, `LATE_EVENT` | Format benar tetapi melanggar aturan bisnis | Toast atau pesan halaman |

## 2. Autentikasi dan izin (BE P5)

| Metode | Path | Body | Respons sukses |
| --- | --- | --- | --- |
| POST | `/auth/login` | `{ email, password }` | `{ data: { token, user: { id, name, role } } }` |
| GET | `/auth/me` | | `{ data: { id, name, role, permissions } }` |

- Backend mengirim access token dan cookie HttpOnly untuk `POST /auth/refresh` dan `POST /auth/logout`. API tiruan memakai access token dengan umur bawaan 8 jam. Dashboard memakai cookie untuk memperbarui sesi backend.
- FE menyimpan token di `localStorage` (kunci `andon.token`) agar layar kiosk tetap login setelah dimuat ulang. Risiko dan mitigasinya ditulis di `src/stores/auth.js`.
- Peran ditulis persis seperti di BE: `Operator`, `Supervisor`, `Admin`, `Display`.
- Endpoint dan halaman memeriksa **izin** berbentuk `modul:aksi`, bukan nama peran.
- Field `permissions` di `/auth/me` adalah **(asumsi)** usulan FE. Bila tidak dikirim, FE memakai `src/config/permissions.js`, salinan tabel izin seeder:

| Izin | Operator | Supervisor | Admin | Display |
| --- | --- | --- | --- | --- |
| `masterdata:read` | ✓ | ✓ | ✓ | |
| `masterdata:write` | | | ✓ | |
| `workorder:read` | ✓ (mesinnya) | ✓ | ✓ | |
| `workorder:write` | | ✓ | ✓ | |
| `workorder:approve` | | ✓ | ✓ | |
| `production:operate` | ✓ | | | |
| `analytics:read` | | ✓ | ✓ | |
| `andon:read` | | ✓ **(asumsi)** | ✓ **(asumsi)** | ✓ |

Akun contoh (hanya di mock), semuanya dengan kata sandi `password123`: `admin@contoh.id`, `supervisor@contoh.id`, `operator@contoh.id` (memegang MC-01 dan MC-02), `display@contoh.id`.

## 3. Daftar, detail, buat, dan ubah

```
GET   /shifts?search=pagi&active=true&page=1&limit=20
GET   /shifts/:id
POST  /shifts
PATCH /shifts/:id
```

| Parameter | Arti | Bawaan |
| --- | --- | --- |
| `search` | Pencarian teks | tidak ada |
| `active` | `'true'` atau `'false'` | semua |
| `page` | Nomor halaman, mulai dari 1 | 1 |
| `limit` | Baris per halaman, maksimal 100 | 20 |

- Di mock, parameter diterjemahkan ke json-server (`q`, `isActive`, `_page`, `_limit`) lalu dibungkus lewat `router.render` memakai header `X-Total-Count`. Pola yang sama berlaku untuk `/roles`, `/users`, `/shifts`, `/machines`, `/items`, `/abnormalities`, `/production-setups`, dan `/defects`.
- Baca butuh `masterdata:read`; buat dan ubah butuh `masterdata:write`. `GET /machines` juga boleh untuk `andon:read`, karena layar Andon perlu memilih mesin **(asumsi)**.
- **Tidak ada hapus** untuk data yang mungkin sudah dipakai transaksi. Nonaktifkan dengan `PATCH /:id { "isActive": false }` **(asumsi endpoint)**. Mock menjawab `DELETE` dengan `405 METHOD_NOT_ALLOWED` (kode khusus mock).

### Shift **(asumsi field, cocokkan dengan OpenAPI BE)**

```json
{ "id": 2, "name": "Malam", "startTime": "22:00", "endTime": "06:00", "breakMinutes": 45, "isActive": true }
```

- `startTime` dan `endTime` berformat `HH:mm` dalam WIB. Shift lintas tengah malam bila `endTime < startTime` (22:00–06:00 = 8 jam).
- Validasi (400 `VALIDATION_ERROR`): nama wajib; jam `HH:mm`; jam mulai ≠ jam selesai; `breakMinutes` bilangan bulat ≥ 0 dan lebih kecil dari durasi shift.
- Bentrok (409): `SHIFT_NAME_TAKEN` bila nama sudah dipakai (tidak peka huruf besar/kecil); `SHIFT_OVERLAP` bila jam bertumpang tindih dengan shift **aktif** lain, termasuk lintas tengah malam. BE belum menyebut field pada 409, jadi halaman memetakan kode ke field (`SHIFT_NAME_TAKEN → name`, `SHIFT_OVERLAP → startTime`).

### Field masterdata tambahan

- Mesin memakai `itemIds` untuk daftar item yang bisa diproduksi.
- Abnormality memakai `causeGroup`: `MAN`, `MACHINE`, `MATERIAL`, `METHOD`, atau `ENVIRONMENT`.
- Setup produksi memakai `standardMinutes` (bilangan bulat positif), dan defect memakai `action` (`REWORK` atau `SCRAP`).
- User memakai `nik`, `name`, `email`, `roleId`, dan `machineIds`. Kata sandi wajib saat membuat user (minimal 8 karakter), opsional ketika mengubah, dan tidak dikirim dalam respons. Daftar dan detail pengguna memerlukan `user:read`.
- Role yang masih dipakai oleh user aktif tidak dapat dinonaktifkan (`409 ROLE_IN_USE`).

## 4. Work order (BE P6)

Butuh `workorder:read` untuk membaca. Untuk Operator, BE hanya mengirim WO mesin yang dipegangnya; WO mesin lain dijawab 404. FE tidak boleh menyaring sendiri dengan `machineId`. Nomor WO berformat `PROD-YYYYMMDD-NNNN` dan dibuat BE.

| Metode | Path | Izin | Body | Respons |
| --- | --- | --- | --- | --- |
| GET | `/work-orders?status=&productionDate=&search=&page=&limit=` | `workorder:read` | | daftar WO; `search` mencari nomor WO, mesin, atau part |
| GET | `/work-orders/:id` | `workorder:read` | | WO + `history` |
| POST | `/work-orders` | `workorder:write` | `{ productionDate, shiftId, machineId, itemId, planQty, plannedCtSec?, plannedDandoriMin? }` | `201` WO berstatus `DRAFT` |
| POST | `/work-orders/generate` | `workorder:write` | `{ productionDate }` | `201 { data: [WO], meta: { created, skipped } }` |
| POST | `/work-orders/:id/submit` | `workorder:write` | | WO (`DRAFT → WAITING_APPROVAL`) |
| POST | `/work-orders/:id/approve` | `workorder:approve` | | WO (`WAITING_APPROVAL → APPROVED`) |
| POST | `/work-orders/:id/reject` | `workorder:approve` | `{ reason }` | WO (`WAITING_APPROVAL → REJECTED`) |
| POST | `/work-orders/:id/cancel` | `workorder:approve` | `{ reason }` | WO (`DRAFT`, `WAITING_APPROVAL`, `APPROVED`, `IN_PROGRESS → CANCELLED`) |

Bentuk WO (baris daftar dan respons aksi):

```json
{
  "id": 1, "number": "PROD-20261201-0001", "productionDate": "2026-12-01", "shiftId": 1,
  "machineId": 1, "itemId": 1, "monthlyPlanId": 12, "planQty": 800, "plannedCtSec": 30, "plannedDandoriMin": 15,
  "status": "APPROVED", "statusReason": null, "createdAt": "…", "updatedAt": "…",
  "machine": { "id": 1, "code": "MC-01", "name": "Press 01" },
  "item": { "id": 1, "partNumber": "P-001", "partName": "Cover A", "plannedCtSec": 30 },
  "shift": { "id": 1, "name": "Pagi", "startTime": "06:00", "endTime": "14:00" }
}
```

- `plannedCtSec` dan `plannedDandoriMin` milik WO (dari rencana bulanan); `item.plannedCtSec` adalah CT standar item. `statusReason` berisi alasan tolak/batal terakhir, selain itu `null`.
- `GET /work-orders/:id` menambahkan `history: [{ id, action, fromStatus, toStatus, reason, createdAt, user: { id, name } | null }]`, urut dari yang terlama. `action`: `CREATE`, `GENERATE`, `SUBMIT`, `APPROVE`, `REJECT`, `CANCEL`, `START`, `FINISH`; `fromStatus` bernilai `null` untuk `CREATE` dan `GENERATE`.
- Halaman memakai nama datar (`machineCode`, `partNumber`, `plannedQty`, ...). Pemetaannya ada di `toWorkOrder()` (`src/api/workOrders.js`).
- Aksi: alasan diperiksa lebih dulu (`400 REASON_REQUIRED` bila kosong atau hanya spasi), lalu status (`409 INVALID_TRANSITION`, `details: { status, action }`). Tanpa izin aksi: `403 FORBIDDEN`.
- `generate` membuat satu WO `DRAFT` untuk setiap baris rencana bulanan pada tanggal itu, kecuali baris yang sudah punya WO (tanggal, mesin, shift, dan item sama) berstatus selain `REJECTED`/`CANCELLED`.
- Membatalkan WO `IN_PROGRESS` ikut menutup sesi shift-nya.
- Start shift (`APPROVED → IN_PROGRESS`) dan finish shift (`IN_PROGRESS → FINISHED`) lewat sesi shift (bagian 5).

## 5. Sesi shift (REST, BE P6)

Start shift, finish shift, dan input NG lewat REST. Shoot dan perubahan keadaan mesin lewat Socket.IO (bagian 7). Semua butuh `production:operate`, dan hanya untuk mesin yang dipegang pengguna (mesin lain dijawab 404).

| Metode | Path | Body | Respons |
| --- | --- | --- | --- |
| POST | `/shift-sessions` | `{ workOrderId }` | `201` sesi |
| POST | `/shift-sessions/:id/finish` | | sesi dengan `finishedAt` |
| GET | `/shift-sessions/:id` | | sesi |
| GET | `/shift-sessions?open=true` | | daftar sesi yang masih terbuka di mesin pengguna (P07: melanjutkan sesi) |
| POST | `/shift-sessions/:id/defects` (P07) | `{ defectId, qty, note? }` | `201 { data: { id, shiftSessionId, defectId, qty, note, occurredAt, createdAt, ngTotal, defect: { id, code, name } } }` |

Bentuk sesi: `{ id, workOrderId, machineId, operatorId, startedAt, finishedAt, state, stateSince, output, ng, totals, workOrder }` (`workOrder` berbentuk seperti bagian 4). `ng` = total NG; `totals` = `{ STOP, BREAK, SETUP }` detik keadaan yang **sudah selesai** (keadaan yang sedang berjalan dihitung dari `state` + `stateSince`). Keduanya dipakai Playground untuk memulihkan panel ringkasan setelah muat ulang.

- Start shift: WO harus `APPROVED` (selain itu `409 INVALID_TRANSITION`). WO menjadi `IN_PROGRESS`, keadaan mesin `RUNNING`, `output` 0.
- `409 MACHINE_BUSY` bila mesin sudah punya sesi terbuka; `details: { shiftSessionId }` berisi sesi itu.
- Finish shift: WO menjadi `FINISHED`, keadaan `IDLE`. `409 SESSION_CLOSED` untuk sesi yang sudah diakhiri.
- Input NG: `422 NG_EXCEEDS_ACTUAL` bila total NG melebihi output; pesan berisi sisa maksimal ("NG maksimal 3 pcs …"), `details: { actual, ng, maxQty }`. Defect tidak ada atau nonaktif: `400 VALIDATION_ERROR` di field `defectId`. Sesi sudah ditutup: `409 SESSION_CLOSED`.

## 5a. Rencana bulanan (BE P6)

Unggah Excel dua langkah. Semua butuh `workorder:write`.

| Metode | Path | Body | Respons |
| --- | --- | --- | --- |
| POST | `/monthly-plans/preview` | multipart: `file` (.xlsx, maks. 2 MB), `month` (`YYYY-MM`) | `{ data: [baris], meta: { month, total, errorCount } }`; tidak menyimpan apa pun |
| POST | `/monthly-plans/commit` | sama dengan preview | `201 { data: { month, rowCount, replacedCount } }`, atau `422 PLAN_HAS_ERRORS` |
| GET | `/monthly-plans?month=YYYY-MM&page=&limit=` | | `{ id, productionDate, machineId, itemId, shiftId, plannedQty, plannedCtSec, plannedDandoriMin, machine, item, shift }` |

Format berkas: sheet pertama, baris 1 judul kolom `Tanggal | Mesin | Part | Shift | Rencana | CT (detik) | Dandori (menit)`, data mulai baris 2, baris kosong dilewati. Tanggal boleh sel tanggal Excel, teks `YYYY-MM-DD`, atau `DD/MM/YYYY`. CT kosong = CT item, Dandori kosong = 0. Contoh berkas: `docs/contoh/rencana-2026-12-bersih.xlsx` (81 baris) dan `…-bermasalah.xlsx` (81 baris, 8 bermasalah), disalin dari repo BE (`npm run contoh:rencana`). Templat kosong: `GET /monthly-plans/template` (hanya BE).

Baris pratinjau: `{ line, date, machineCode, partNumber, shiftName, plannedQty, plannedCtSec, plannedDandoriMin, errors: string[] }`. `line` adalah nomor baris di Excel. CT kosong diisi CT standar item; dandori kosong = 0.

- Commit memvalidasi ulang lalu menyimpan **seluruhnya atau tidak sama sekali**, menggantikan seluruh rencana bulan itu. `422 PLAN_HAS_ERRORS` membawa `details: { errorCount, rows: [{ line, errors }] }`.
- Berkas atau bulan kosong: `400 VALIDATION_ERROR` dengan `details[].path` `['file']` / `['month']`. Berkas bukan .xlsx, terlalu besar, kolom wajib hilang, atau tanpa baris: `400 INVALID_FILE`.
- Pesan per baris: `Tanggal wajib diisi`, `Tanggal tidak valid`, `Tanggal 2027-01-04 di luar bulan 2026-12`, `Kode mesin wajib diisi`, `Mesin MC-09 tidak ditemukan`, `Mesin MC-09 nonaktif`, `Part number wajib diisi`, `Part P-009 tidak ditemukan`, `Part P-004 nonaktif`, `Part P-001 tidak terdaftar di mesin MC-02`, `Shift wajib diisi`, `Shift Siang tidak ditemukan`, `Shift Non-shift nonaktif`, `Rencana harus bilangan bulat lebih dari 0`, `CT harus lebih dari 0 detik`, `Dandori harus bilangan bulat minimal 0 menit`, `Duplikat dengan baris 2 (tanggal, mesin, dan shift sama)`.
- Item yang boleh di tiap mesin dibaca dari `machine.itemIds` (P5).

## 6. Socket.IO: aturan umum

- Satu koneksi per namespace. Token dikirim di handshake: `io(url, { auth: (cb) => cb({ token }) })`. Bentuk fungsi membuat setiap reconnect memakai token terbaru.
- Middleware menolak koneksi dengan `connect_error` yang `message`-nya berisi kode: `UNAUTHENTICATED` (token kosong; mock juga untuk token salah atau habis), `TOKEN_EXPIRED`, `TOKEN_INVALID`, `USER_INACTIVE` (BE sungguhan), atau `FORBIDDEN` (tidak punya izin namespace). Empat kode pertama berarti sesi berakhir (`SESSION_ENDED` di `src/realtime/socket.js`). Koneksi yang ditolak middleware **tidak** disambung ulang otomatis oleh Socket.IO; FE memanggil `connect()` lagi setelah login.
- Room hilang saat koneksi putus. Klien mengirim ulang `join` / `andon:subscribe` **setiap kali tersambung**.
- Ack gagal berbentuk `{ ok: false, error: { code, message } }`. FE mengubahnya menjadi `ApiError` lewat `fromAck()`.

## 7. Namespace `/production` (BE P6–P7)

Izin `production:operate`.

| Event (klien → server) | Payload | Ack sukses |
| --- | --- | --- |
| `join` | `{ shiftSessionId }` | `{ ok: true, output, ng, state, since, totals }` (angka dan keadaan terkini sesi) |
| `shoot` | `{ messageId, shiftSessionId, occurredAt }` | `{ ok: true, output }` (output mutlak, bukan selisih) |
| `state` | `{ messageId, shiftSessionId, event, occurredAt, abnormalityId?, productionSetupId? }` | `{ ok: true, state, since, duplicate? }` |

- `event`: `ABNORMALITY_START` (wajib `abnormalityId`), `ABNORMALITY_END`, `BREAK_START`, `BREAK_END`, `SETUP_START` (wajib `productionSetupId`), `SETUP_END`.
- `messageId` (UUID) dan `occurredAt` dibuat FE **saat tombol ditekan**. Server idempoten terhadap `messageId`: kiriman ganda dijawab sama seperti kiriman pertama (mock menambahkan `duplicate: true`, juga pada ack `shoot`). Server baru mengirim ack setelah data tersimpan.
- Kode ack gagal: `INVALID_TRANSITION` (`details: { state, event }`), `MACHINE_NOT_RUNNING` (Shoot yang `occurredAt`-nya tidak jatuh di segmen `RUNNING`; Shoot terlambat yang jatuh di segmen `RUNNING` sebelumnya tetap diterima), `SESSION_CLOSED`, `INVALID_TIME` (lebih dari 60 detik di masa depan, atau lebih dari 60 detik sebelum shift dimulai), `LATE_EVENT` (event `state` yang lebih awal dari keadaan berjalan), `VALIDATION_ERROR`, `NOT_FOUND` (sesi, atau jenis abnormality/setup tidak ada atau nonaktif).
- Event satu sesi diproses berurutan sesuai urutan datang. Event tanpa fungsi ack diabaikan BE.
- Penolakan dicatat BE di tabel `ingest_errors`.

Tabel transisi keadaan (final, sama dengan `STATE_RULES` BE P7 dan `NEXT_STATE` di `src/config/machineActions.js`):

| Keadaan | Event yang sah → keadaan baru |
| --- | --- |
| `RUNNING` | `ABNORMALITY_START → STOP`, `BREAK_START → BREAK`, `SETUP_START → SETUP` |
| `STOP` | `ABNORMALITY_END → RUNNING` |
| `BREAK` | `BREAK_END → RUNNING` |
| `SETUP` | `SETUP_END → RUNNING` |
| `IDLE` | (tidak ada; mesin tanpa sesi shift) |

## 8. Namespace `/andon` (BE P9)

Izin `andon:read` (Display, Supervisor, Admin). Layar Andon login dengan akun berperan `Display`. Ditetapkan BE P9; rincian di `docs/INTEGRASI-FE.md` repo BE.

| Arah | Event | Payload |
| --- | --- | --- |
| klien → server | `andon:subscribe` | kode mesin (string), misalnya `'MC-01'`. Ack sukses = **keadaan penuh di akar** (`{ ok: true, machine, ... }`, tanpa `data`). Ack gagal `{ ok: false, error: { code, message } }`: `MACHINE_NOT_FOUND`, `VALIDATION_ERROR` |
| server → klien | `andon:change` | `{ machineCode, type, ...nilai mutlak, serverTime }` |
| server → semua layar | `alert:line` | `{ machineCode, machineName, abnormalityCode, abnormalityName, since, serverTime }` saat abnormality baru dimulai di mesin mana pun |

Jenis `andon:change`:

| `type` | Isi |
| --- | --- |
| `cycle` | `{ output, lastCtSec, occurredAt }` |
| `state` | `{ state, since }`. Juga dikirim saat start shift (`RUNNING`), finish shift, dan WO dibatalkan saat berjalan (`IDLE`) |
| `hourly` | `{ rows, downtimeSec, planning }`, dari cron 5 menit (mock: 60 detik) dan seketika setelah input NG |
| `connection` | `{ isConnected }`: simulator Playground mesin itu tersambung atau tidak |

- Satu socket melanggan satu mesin. Subscribe ke mesin lain mengeluarkan socket dari room mesin sebelumnya.
- `state` tidak membawa nama abnormality, total downtime, maupun WO baru. FE subscribe ulang setiap menerima `state` (jarang, jadi murah).
- Room hilang saat koneksi putus. FE subscribe ulang di **setiap** event `connect`.
- Latensi untuk mode debug = `serverTime − occurredAt` pada perubahan `cycle`. Target BE: kurang dari 2 detik (DoD #02).
- Layar ditandai **tidak mutakhir** hanya saat socket layar terputus, bukan karena lama tidak ada perubahan (server hanya mengirim saat ada perubahan).

### Keadaan penuh

Disimpan apa adanya di `snapshot` store `machineLive`; perubahan diterapkan `applyChange()` (`src/stores/andonLive.js`).

```json
{
  "ok": true,
  "machine": { "code": "MC-01", "name": "Press 01", "line": "Line A" },
  "workOrder": { "number": "PROD-20261214-0003", "partNumber": "P-001", "partName": "Cover A", "plannedQty": 1200, "plannedCtSec": 12, "plannedDandoriMin": 30 },
  "output": 431, "lastCtSec": 12.4,
  "state": { "state": "RUNNING", "since": "2026-12-14T02:25:00.000Z", "abnormality": null },
  "isConnected": true,
  "downtimeSec": 900,
  "hourly": [{ "hourStart": "2026-12-14T00:00:00.000Z", "planQty": 120, "actualQty": 90, "ngQty": 2, "setupSec": 0, "abnormalitySec": 360, "oee": 0.7333, "availability": 0.9, "performance": 0.8333, "quality": 0.9778, "insufficientData": false }],
  "planning": { "teiji": "2026-12-14T08:00:00.000Z", "segments": [{ "row": "actual", "start": "2026-12-14T02:25:00.000Z", "kind": "production" }] },
  "serverTime": "2026-12-14T03:10:00.000Z"
}
```

- `workOrder` bernilai `null`, `state.state` bernilai `IDLE`, angka 0, tabel dan grafik kosong bila mesin tidak punya sesi berjalan (layar: "Mesin idle").
- `state.abnormality` saat `STOP`: `{ id, code, name, since }`; selain itu `null`.
- `hourly[]`: lima angka per jam dari modul BE P9: `planQty` (rencana), `actualQty`, `ngQty`, `setupSec` (dandori), `abnormalitySec` (line stop), ditambah OEE jam itu. Rasio berupa **pecahan**; `insufficientData: true` = ada pembagi nol (misalnya jam tanpa Shoot), rasionya 0 dan FE menampilkan `-`. Performance tidak dibatasi 100% (rumus modul), jadi awal jam pertama bisa menampilkan angka besar.
- Rencana per jam = (detik kerja sesi di jam itu − break di jam itu) ÷ CT rencana, dibulatkan ke bawah. Tabel dimulai dari jam start shift.
- `downtimeSec`: abnormality + dandori + kelebihan break di atas jadwal shift, termasuk jeda yang belum selesai.
- `planning.segments[]`: `row` `monthly` | `daily` | `actual`; `kind` `production` | `setup` | `break` | `idle` | `abnormality`; waktu UTC. Segmen realisasi yang masih berjalan **tidak punya `end`**. `teiji` = akhir jam shift, `null` bila jam shift tidak berlaku.

## 9. Laporan Analytics (BE P10)

```
GET /reports/productivity|defects|downtime|oee?from=2026-10-01&to=2026-10-07&machineIds=1,3&shiftIds=1&itemIds=2&groupBy=day
```

| Parameter | Arti |
| --- | --- |
| `from`, `to` | Tanggal produksi WIB `YYYY-MM-DD`, wajib, rentang maksimal 92 hari (kedua ujung dihitung) |
| `machineIds`, `shiftIds`, `itemIds` | ID dipisah koma, opsional |
| `groupBy` | `day` atau `shift` (hanya berpengaruh pada produktivitas) |

- Semua butuh izin `analytics:read`. Hanya sesi shift yang **sudah terkunci** yang dihitung.
- Respons laporan `{ data, meta: { filter, generatedAt } }`. Filter tidak valid → `400 INVALID_FILTER`.
- Daftar drill-down berhalaman: `page`, `limit` (maks 100), parameter filter yang sama ikut dikirim; `meta` berisi `page`, `limit`, `total` dan total tambahan per endpoint.
- Rasio berupa **pecahan 4 desimal**, kecuali `cumulativePct` pada laporan defect yang berupa **persen 0–100** (1 desimal). FE mengubahnya ke pecahan hanya di `toPareto()` (`src/utils/pareto.js`).
- Query URL halaman Analytics memakai nama parameter yang sama (`toParams()` di `src/utils/reportFilter.js`), jadi tautan bisa dibagikan.
- Ekspor Excel dibuat di FE dengan SheetJS (`src/utils/export.js`); angka tetap angka, rasio diberi format `0.0%`.

| Endpoint | `data` | Dipakai di |
| --- | --- | --- |
| `GET /reports/productivity` | `summary { totalActual, totalPlan, totalNg, achievement, okRatio }`, `series[] { period, productionDate, shiftId, shiftName, actual, plan, ng, okRatio }` (`shiftId`/`shiftName` null bila `groupBy=day`) | `pages/analytics/productivity.vue` |
| `GET /reports/productivity/cycles` (+ `date`, `shiftId`, `machineId`) | `[] { id, occurredAt, productionDate, machineId, machineCode, shiftName, workOrderNumber, operatorName, ctActualSec \| null }`, `meta.ngQty` | drill-down batang Actual |
| `GET /reports/defects` | `summary { totalNg, defectTypes }`, `series[] { defectId, code, name, qty, cumulativePct }` terurut turun | `pages/analytics/defects.vue` |
| `GET /reports/defects/:defectId/logs` | `[] { id, occurredAt, productionDate, machineCode, workOrderNumber, operatorName, qty, note }`, `meta.totalQty` | drill-down batang defect |
| `GET /reports/downtime` | `summary { unplannedMin, plannedMin, breakMin, downtimeMin }`, `series[] { productionDate, unplannedMin, plannedMin, breakMin }` | `pages/analytics/downtime.vue` |
| `GET /reports/downtime/events?type=ABNORMALITY\|SETUP\|BREAK` (+ `date`) | `[] { id, type, productionDate, startedAt, endedAt, durationSec, machineCode, workOrderNumber, reasonCode, reasonName, targetSec, overTargetSec }`, `meta.totalSec`, `meta.totalMin` | drill-down batang downtime |
| `GET /reports/oee` | `summary { oee, availability, performance, quality, oeeDelta, availabilityDelta, performanceDelta, qualityDelta, target, insufficientData, shiftCount, previous { from, to } }` (delta null bila tidak ada periode pembanding), `series[] { productionDate, oee, availability, performance, quality, deltaOee }`, `machines[] { machineId, machineCode, machineName, oee, availability, performance, quality, rank }` (rank 1 = terendah) | `pages/analytics/oee.vue` |
| `GET /reports/oee/sessions` (+ `date`, `machineId`) | `[] { sessionId, productionDate, machineId, machineCode, shiftName, workOrderNumber, partNumber, actual, ng, oee, availability, performance, quality, lockedAt }` | drill-down titik tren / batang mesin |
| `GET /reports/oee/sessions/:sessionId/breakdown` | `{ sessionId, productionDate, machineCode, shiftName, workOrderNumber, stored { a, p, q, oee }, recomputed { a, p, q, oee }, consistent, components { … }, events { downtime[], defects[] } }`; `404` bila sesi belum terkunci | `components/analytics/OeeBreakdown.vue` |

- `consistent: false` berarti angka tersimpan berbeda dengan hitung ulang: FE menampilkan peringatan merah, tidak memilih salah satu.
- Mock (`mock/reports.cjs`) menyediakan kesembilan endpoint dengan data acak yang stabil: setiap tanggal × shift × mesin (kecuali Minggu) dianggap satu sesi terkunci.

## 10. Khusus server tiruan (di luar kontrak)

| Hal | Kegunaan |
| --- | --- |
| `GET /__mock/cycles?shiftSessionId=1` | Shoot yang tersimpan untuk satu sesi (tanpa token), bukti tidak ada data ganda |
| `405 METHOD_NOT_ALLOWED` untuk `DELETE` | Mengingatkan bahwa data dinonaktifkan, bukan dihapus |
| `MOCK_TOKEN_TTL`, `MOCK_DROP_ACK`, `MOCK_AUTO_SHOOT`, `MOCK_DELAY`, `MOCK_PORT` | Lihat README |

## 11. Pertanyaan untuk BE

Dibawa ke BE sebelum P04, 2 Nov (sama dengan butir 2–8 di `docs/KEPUTUSAN.md`).

1. Apakah `/auth/me` mengirim `permissions`? (Amel)
2. Umur token 8 jam terhadap panjang shift: apa yang terjadi bila token habis di tengah shift? FE: login ulang tanpa kehilangan antrean. (Amel dan Zaky)
3. Apakah error 409 bisa menyebut field (misalnya `details: { field: 'name' }`)? (Amel)
4. Endpoint nonaktifkan dan field shift final. (Amel)
5. ~~Bentuk keadaan penuh Andon, bentuk ack `andon:subscribe`, nama field KPI per jam, dan perubahan sesi/WO di `/andon`. (Shodik, paling lambat 30 Nov)~~ Terjawab BE P9: bagian 8; perubahan sesi/WO dikirim sebagai `state`.
6. Event Change Part (2.9): belum dibuat di starter repo. (Bagus, paling lambat 16 Nov)
7. ~~Ekspor spreadsheet di FE (SheetJS) atau BE?~~ Terjawab BE P10: ekspor di FE dengan SheetJS, BE tidak menyediakan endpoint ekspor.
8. ~~Cara Playground melanjutkan sesi terbuka setelah dimuat ulang.~~ Terjawab BE P6: `GET /shift-sessions?open=true`, `GET /shift-sessions/:id`, dan `details.shiftSessionId` pada `MACHINE_BUSY`; ack `join` membawa `output`, `state`, `since`.
9. ~~Tabel transisi keadaan mesin final (BE P7).~~ Terjawab BE P7: tabel di bagian 7 tanpa perubahan; ack `join` dan detail sesi membawa `ng` dan `totals`.
