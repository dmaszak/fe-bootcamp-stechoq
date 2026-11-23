<script setup>
/*
 * Unggah rencana bulanan dari Excel, dua langkah (P06 bagian 2):
 *   1. Pratinjau: BE memvalidasi per baris, tidak menyimpan apa pun
 *   2. Simpan: BE memvalidasi ulang lalu menyimpan seluruhnya atau tidak sama sekali
 *
 * Dipakai oleh halaman /plans/upload dan modal unggah di /work-orders.
 * Tombol Simpan dikunci bila ada baris bermasalah. BE tetap pengaman utama
 * (422 PLAN_HAS_ERRORS); FE hanya mencegah request yang pasti ditolak.
 *
 * Format berkas: sheet pertama, baris 1 judul kolom
 *   Tanggal | Mesin | Part | Shift | Rencana | CT (detik) | Dandori (menit)
 */
import { computed, ref, watch } from 'vue'
import * as monthlyPlansApi from '../api/monthlyPlans'
import { exportToXlsx } from '../utils/export'
import { formatNumber } from '../utils/format'

const props = defineProps({
  defaultMonth: { type: String, default: '' }
})

const emit = defineEmits(['committed'])

const toast = useToast()

// Bulan depan sebagai bawaan (YYYY-MM); rencana biasanya disusun sebelum bulannya mulai
function nextMonth() {
  const now = new Date()
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1)
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`
}

const month = ref(props.defaultMonth || nextMonth())
const file = ref(null)
const rows = ref([])
const onlyErrors = ref(false)
const busy = ref(false)

const columns = [
  { accessorKey: 'line', header: 'Baris' },
  { accessorKey: 'date', header: 'Tanggal' },
  { accessorKey: 'machineCode', header: 'Mesin' },
  { accessorKey: 'partNumber', header: 'Part' },
  { accessorKey: 'shiftName', header: 'Shift' },
  { accessorKey: 'plannedQty', header: 'Rencana' },
  { accessorKey: 'plannedCtSec', header: 'CT (detik)' },
  { accessorKey: 'plannedDandoriMin', header: 'Dandori (menit)' },
  { id: 'result', header: 'Hasil validasi' }
]

const TEMPLATE_COLUMNS = [
  { key: 'date', label: 'Tanggal' },
  { key: 'machineCode', label: 'Mesin' },
  { key: 'partNumber', label: 'Part' },
  { key: 'shiftName', label: 'Shift' },
  { key: 'plannedQty', label: 'Rencana' },
  { key: 'plannedCtSec', label: 'CT (detik)' },
  { key: 'plannedDandoriMin', label: 'Dandori (menit)' }
]

const errorCount = computed(() => rows.value.filter(row => row.errors.length > 0).length)
const shown = computed(() => (onlyErrors.value ? rows.value.filter(row => row.errors.length > 0) : rows.value))

// UFileUpload bisa mengembalikan array; BE hanya menerima satu berkas
const selectedFile = computed(() => (Array.isArray(file.value) ? file.value[0] ?? null : file.value))

// Berkas atau bulan berganti → pratinjau lama tidak berlaku lagi, sehingga
// tidak mungkin menyimpan berkas B dengan pratinjau milik berkas A
watch([file, month], () => {
  rows.value = []
  onlyErrors.value = false
})

function downloadTemplate() {
  const targetMonth = month.value || nextMonth()
  const sampleRows = [
    { date: `${targetMonth}-01`, machineCode: 'MC-01', partNumber: 'P-001', shiftName: 'Pagi', plannedQty: 800, plannedCtSec: 30, plannedDandoriMin: 15 },
    { date: `${targetMonth}-01`, machineCode: 'MC-02', partNumber: 'P-002', shiftName: 'Pagi', plannedQty: 500, plannedCtSec: 45, plannedDandoriMin: 15 },
    { date: `${targetMonth}-01`, machineCode: 'MC-03', partNumber: 'P-003', shiftName: 'Malam', plannedQty: 6000, plannedCtSec: 4, plannedDandoriMin: 10 }
  ]
  exportToXlsx(sampleRows, TEMPLATE_COLUMNS, `template-rencana-${targetMonth}`)
}

async function preview() {
  busy.value = true
  try {
    rows.value = (await monthlyPlansApi.preview(selectedFile.value, month.value)).rows
  } catch (err) {
    toast.add({ title: 'Pratinjau gagal', description: err.message, color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    busy.value = false
  }
}

async function commit() {
  busy.value = true
  try {
    const result = await monthlyPlansApi.commit(selectedFile.value, month.value)
    toast.add({
      title: `${formatNumber(result.rowCount)} baris rencana ${result.month} tersimpan`,
      description: result.replacedCount > 0 ? `Menggantikan ${formatNumber(result.replacedCount)} baris rencana lama bulan ini` : undefined,
      color: 'success',
      icon: 'i-lucide-check'
    })
    file.value = null // watcher di atas mengosongkan pratinjau
    emit('committed', result)
  } catch (err) {
    toast.add({ title: 'Tidak disimpan', description: err.message, color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <div class="flex flex-wrap items-end gap-3">
      <UFormField label="Bulan" required>
        <UInput v-model="month" type="month" class="w-44" />
      </UFormField>
      <UFileUpload
        v-model="file"
        accept=".xlsx"
        label="Pilih berkas rencana (.xlsx)"
        description="Kolom: Tanggal, Mesin, Part, Shift, Rencana, CT (detik), Dandori (menit)"
        layout="list"
        class="min-w-72 flex-1"
      />
      <UButton
        label="Template .xlsx"
        icon="i-lucide-download"
        color="neutral"
        variant="outline"
        @click="downloadTemplate"
      />
      <UButton
        label="Pratinjau"
        icon="i-lucide-scan-search"
        :disabled="!selectedFile || !month"
        :loading="busy"
        @click="preview"
      />
      <UButton
        label="Simpan semua"
        icon="i-lucide-save"
        color="success"
        :disabled="!rows.length || errorCount > 0"
        :loading="busy"
        @click="commit"
      />
    </div>

    <div v-if="rows.length" class="flex flex-wrap items-center gap-4">
      <span class="tabular-nums">{{ formatNumber(rows.length) }} baris, {{ formatNumber(errorCount) }} bermasalah</span>
      <USwitch v-model="onlyErrors" label="Tampilkan yang bermasalah saja" />
    </div>

    <UAlert
      v-if="errorCount"
      color="warning"
      variant="subtle"
      icon="i-lucide-triangle-alert"
      :title="`${errorCount} baris bermasalah. Perbaiki berkasnya, lalu pratinjau ulang.`"
      description="Nomor di kolom Baris adalah nomor baris di Excel."
    />

    <UTable :data="shown" :columns="columns" class="shrink-0">
      <template #result-cell="{ row }">
        <UBadge
          v-if="!row.original.errors.length"
          color="success"
          variant="subtle"
          icon="i-lucide-check"
          label="OK"
        />
        <ul v-else class="list-disc ps-4 text-sm text-error">
          <li v-for="message in row.original.errors" :key="message">
            {{ message }}
          </li>
        </ul>
      </template>

      <template #empty>
        <UEmpty
          icon="i-lucide-file-spreadsheet"
          title="Belum ada pratinjau"
          description="Pilih bulan dan berkas .xlsx, lalu tekan Pratinjau."
          variant="naked"
        />
      </template>
    </UTable>
  </div>
</template>
