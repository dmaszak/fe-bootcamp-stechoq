# Catatan Pemateri P06 · Work Order & Playground

Kode di materi P06 (PDF) ditulis untuk "aplikasi tim" secara umum. Starter repo ini punya pola sendiri, jadi beberapa baris perlu diketik berbeda. Versi yang sudah disesuaikan ada di branch `feat/p06-work-order-playground`:

| Bagian materi | Berkas di starter |
| --- | --- |
| 2. Upload rencana bulanan | `src/pages/plans/upload.vue`, `src/api/monthlyPlans.js` |
| 3. Work order harian | `src/config/workOrder.js`, `src/components/ReasonModal.vue`, `src/pages/work-orders/index.vue`, `src/pages/work-orders/[id].vue`, `src/api/workOrders.js` |
| 4. Layout kiosk dan penanda | sudah ada: `src/layouts/kiosk.vue`, `src/components/StatusBadge.vue`, `src/components/ConnectionBadge.vue`, `src/config/machineStatus.js` |
| 5. Modul koneksi Socket.IO | sudah ada: `src/realtime/socket.js`, `src/composables/useSocket.js` |
| 6–7. Playground, auto-shoot, matriks tombol | `src/pages/playground.vue`, `src/config/machineActions.js` |
| Latihan 5 (Vitest) | `tests/workOrder.test.js`, `tests/machineActions.test.js` |

## Perbedaan yang perlu disampaikan ke peserta

| Di materi | Di starter | Alasan |
| --- | --- | --- |
| `import { api } from '@/api/client'` | Impor relatif, mis. `import * as workOrdersApi from '../../api/workOrders'` | Starter tidak memakai alias `@/` (KEPUTUSAN #6) |
| `api.post('/work-orders/...')` langsung di halaman | Fungsi di `src/api/` (`workOrdersApi.runAction`, `monthlyPlansApi.preview`, `shiftSessionsApi.start`) | Halaman tidak memanggil Axios langsung (KONVENSI 3); fungsi API sudah membuka amplop `{ data }` |
| `toApiError(err)` | `err` langsung | Interceptor `api/client.js` sudah mengubah error menjadi `ApiError` |
| `VITE_SOCKET_URL` | `VITE_API_URL` (satu variabel untuk REST dan socket) | KEPUTUSAN #26. Tidak perlu menambah variabel di `.env` |
| `auth.refresh()` / `auth.clear()` / `auth.accessToken` di `socket.js` | `handleExpiredSession()` dan `useAuthStore().token` | Starter belum memakai refresh token (token 8 jam). `socket.js` sudah menangani `connect_error` |
| `getSocket('/production')` + `socket.connect()`/`socket.on('connect')`/`socket.off(...)`/`socket.disconnect()` | `useSocket('/production', { onConnect })` | `useSocket` memasang dan melepas listener serta menghitung pemakai koneksi. `join` dikirim di `onConnect` |
| Potongan `App.vue` pemilih layout | Tidak perlu | Layout dipilih `vite-plugin-vue-layouts` dari `meta.layout`; `layouts/kiosk.vue` sudah ada |
| Header Playground di halaman (`<header>` berisi badge) | `<Teleport defer to="#kiosk-title">` dan `#kiosk-status` | Layout kiosk starter sudah punya bilah atas (tombol kembali, jam WIB) |
| `config/machineState.js` (`MACHINE_STATE`, label Produksi/Abnormality/Break/Dandori) | `config/machineStatus.js` (`getMachineStatus`, label Berjalan/Berhenti/Istirahat/Setup, plus ikon) | Satu tabel keadaan mesin untuk Playground dan Andon |
| `StatusBadge` versi materi | `<StatusBadge :state="machineState" size="xl" />` | Komponen starter sudah menampilkan teks + ikon + warna |
| `useCrudList` mengembalikan `{ query, total, limit }` | Mengembalikan `{ rows, meta, page, search, filters, reload, ... }` | `<UPagination v-model:page="page" :total="meta.total" :items-per-page="meta.limit" />` |
| `wo.machineCode`, `wo.partNumber`, `wo.plannedQty` langsung dari BE | BE mengirim `wo.machine.code`, `wo.item.partNumber`, `wo.planQty`; `toWorkOrder()` di `api/workOrders.js` menambahkan nama datar | Halaman tetap bisa memakai nama di materi |
| `Object.assign(wo, data.data)` | `rows.value = rows.value.map(row => (row.id === updated.id ? updated : row))` | KONVENSI 4.4: jangan mengubah data asli |
| `USelectMenu v-model="selectedWo"` dengan `value: wo` | `value: wo.id`, lalu `selectedWo` = `computed` | Membandingkan id lebih aman daripada objek |

Perilaku yang tetap sama dengan materi: pratinjau dikosongkan saat berkas atau bulan berganti, tombol Simpan terkunci bila ada baris bermasalah, `ReasonModal` mengosongkan alasan setiap dibuka dan tidak menutup sendiri, `reload()` saat `INVALID_TRANSITION`, `join` di setiap connect, output dari ack (bukan `output++`), `messageId` dibuat saat tombol ditekan, `stopAuto()` di tombol Hentikan, finish shift, dan `onUnmounted`, konfirmasi hanya untuk finish shift.

## Persiapan kelas

- **Berkas rencana contoh**: `docs/contoh/rencana-2026-12-bersih.xlsx` (81 baris) dan `docs/contoh/rencana-2026-12-bermasalah.xlsx` (81 baris, 8 bermasalah: baris 5, 9, 14, 20, 26, 31, 37, 42). Isi bulan **2026-12** di halaman unggah. Berkasnya sama dengan di repo BE (dibuat `npm run contoh:rencana` di sana), jadi pratinjau mock dan BE sama.
- **Akun**: `supervisor@contoh.id` (unggah, setujui, tolak), `operator@contoh.id` (Playground, MC-01 dan MC-02), kata sandi `password123`.
- **Data mock = data seeder BE**: WO tanggal 23 Nov 2026: `PROD-20261123-0001` dan `-0002` APPROVED di MC-01 (uji `MACHINE_BUSY`), `-0003` APPROVED di MC-02, `-0004` dan `-0005` menunggu persetujuan, `PROD-20261124-0001` Draft. `PROD-20261123-0001` ber-CT 3 detik untuk demo auto-shoot. `pnpm mock:reset` mengembalikannya; di BE `npm run db:reset` (atau `npm run db:seed:p6` untuk staging yang sudah di-seed P5).
- **Mock dan BE di laptop yang sama**: `MOCK_PORT=3100 pnpm mock` dan `VITE_API_URL=http://localhost:3100`.
- **BE sungguhan**: kode `TOKEN_EXPIRED` dan `USER_INACTIVE` sudah ditambahkan ke `SESSION_ENDED` di `api/client.js` dan `realtime/socket.js`.
- **Alur demo Shoot**: Bentuk WO dari rencana (Supervisor, tanggal 2026-12-01) → Ajukan → Setujui → login Operator → Playground. Bukti output sama dengan basis data: `GET /__mock/cycles?shiftSessionId=<id>` di mock, atau `SELECT COUNT(*) FROM production_cycles WHERE shift_session_id = <id>` di BE.

## Kasus uji wajib dan hasilnya di mock

| Kasus | Hasil |
| --- | --- |
| Unggah berkas bermasalah | 8 baris bermasalah dengan pesannya; Simpan terkunci; commit lewat Postman → `422 PLAN_HAS_ERRORS` |
| Approve WO Draft lewat Postman | `409 INVALID_TRANSITION` "Work order berstatus Draft tidak bisa disetujui" |
| Tolak tanpa alasan | Tombol Kirim terkunci; lewat Postman → `400 REASON_REQUIRED` |
| Start shift WO kedua di mesin yang sama | `409 MACHINE_BUSY` (toast "Mesin sedang dipakai") |
| Shoot 10 kali | Output 10, sama dengan `/__mock/cycles` |
| Akses Playground dengan Supervisor | Diarahkan ke `/forbidden`; socket `/production` ditolak `FORBIDDEN` |
| Finish shift | Konfirmasi muncul; WO menjadi `FINISHED` dan hilang dari daftar pilih |
