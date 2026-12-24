# Catatan Pemateri P10 · Production Analytics

Kode di materi P10 (PDF) ditulis untuk "aplikasi tim" secara umum. Starter repo ini sudah punya `ChartBase`, `KpiCard`, `utils/export.js`, dan pola error sejak P05–P09, jadi beberapa baris diketik berbeda. Versi yang sudah disesuaikan:

| Bagian materi | Berkas di starter |
| --- | --- |
| Fungsi murni filter (`MAX_DAYS`, `addDays`, `daysBetween`, `parseFilter`, `toParams`, `validateFilter`, `PRESETS`, `presetRange`) + 5 test | `src/utils/reportFilter.js`, `tests/reportFilter.test.js` |
| Store filter bersama `{ filter: null }` | `src/stores/sharedFilter.js` |
| `useSharedFilter(load)`: URL menang bila ada `from`/`to`, debounce 400 ms, `router.replace`, tidak memuat bila filter tidak valid | `src/composables/useSharedFilter.js` |
| `useReport(name)` dengan penghitung `seq` | `src/composables/useReport.js` |
| `DateRangeFilter`, `ReportFilterBar` | `src/components/analytics/` |
| Empat halaman laporan | `src/pages/analytics/{productivity,defects,downtime,oee}.vue`; `/analytics` menjadi halaman pintu masuk |
| Empat keadaan (loading, error, kosong, sukses) | `src/components/analytics/ReportPanel.vue`, dipakai keempat halaman |
| Drill-down `USlideover` + `UTable` + `UPagination` (limit 20) | `src/components/analytics/DrilldownSlideover.vue` |
| Rincian OEE + peringatan `consistent: false` | `src/components/analytics/OeeBreakdown.vue` (dibuka dari baris sesi di `/analytics/oee`) |
| `downloadChart`, `exportToXlsx`, `exportName` | `src/utils/export.js` |
| Pareto: persen kumulatif 0–100 dari BE | `toPareto()` di `src/utils/pareto.js`, `tests/pareto.test.js` |
| Endpoint laporan | `src/api/reports.js`; mock di `mock/reports.cjs` |

## Perbedaan yang perlu disampaikan ke peserta

| Di materi | Di starter | Alasan |
| --- | --- | --- |
| Test di samping berkas (`src/utils/reportFilter.test.js`) | `tests/reportFilter.test.js` | Semua test starter ada di `tests/` (KONVENSI) |
| `toApiError(err)` | `normalizeError(err)` dari `src/api/errors.js` | Nama yang sudah ada sejak P04; interceptor juga sudah menolak dengan `ApiError` |
| `import api from '@/api/client'` | `import client from './client'` | Ekspor bawaan starter bernama `client`, tanpa alias `@` |
| `@click` langsung pada `ChartBase` | `ChartBase` kini meneruskan event `click` ECharts (`defineEmits(['click'])`) | Akar `ChartBase` adalah `<div>`, jadi tanpa ini klik jatuh ke div dan tidak membawa `seriesName`/`dataIndex` |
| `exportToXlsx(rows, [{ header, value }])` | `exportToXlsx(rows, [{ key, label, numFmt? }], nama)` | Bentuk kolom starter sejak P05; rasio tetap angka (pecahan) dan diberi format sel `0.0%`, tidak dikali 100 |
| Empat halaman masing-masing menulis navbar, filter, dan empat keadaan | `ReportPanel` + `DrilldownSlideover` | Isi tiap halaman tinggal KPI, `option` grafik, dan kolom drill-down |
| Klik di luar seri batang diabaikan dengan `if (params.seriesName !== 'Actual') return` | Sama, nama seri disimpan di konstanta (`ACTUAL`, `NG`, `OEE`); downtime memetakan nama seri ke `type` lewat `KINDS` | Klik garis OK ratio / kumulatif tidak membuka drill-down |
| Warna downtime ditulis langsung | `ACTIVITY` dari `src/config/activityColors.js` | Abnormality merah, setup biru, break abu-abu sama dengan grafik Planning Andon; Unplanned + Planned satu tumpukan `downtime`, Break terpisah |
| `structuredClone(filter)` | Salinan manual `copyFilter()` | `structuredClone` gagal pada proxy reaktif Vue |
| `KpiCard` baru | `src/components/analytics/KpiCard.vue` (dipindah dari `components/`) | Sudah memenuhi materi: delta null tanpa panah, `Math.abs`, `tabular-nums` |
| `DateRangeFilter` dengan input tanggal | Popover `UCalendar` dua bulan + preset (dari template), memakai `PRESETS`/`presetRange` | Aturan sama dengan `validateFilter`, tampilan mengikuti template dashboard |

Perilaku yang tetap sama dengan materi: FE tidak menghitung KPI (rasio pecahan dari BE diformat sekali dengan `formatPercent`); `cumulativePct` hanya dibagi 100 di `toPareto`; tanggal selalu string `YYYY-MM-DD`; parameter drill-down = `...toParams(filter)` + target klik + `page`/`limit`; nama berkas ekspor `<laporan>_<from>_<to>`; PNG berlatar putih walau mode gelap.

Bagian kontrak yang belum dipakai: `meta.filter`/`meta.generatedAt` laporan (tersedia di `useReport().meta`), `series[].deltaOee`, `reasonCode` dan `targetSec` pada kejadian downtime (yang ditampilkan `overTargetSec`), `lockedAt` sesi OEE.
