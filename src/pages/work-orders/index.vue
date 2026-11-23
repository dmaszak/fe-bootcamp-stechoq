<script setup>
/*
 * Daftar work order harian (P06 bagian 3).
 *
 * - Tombol aksi hanya tampil bila sah: availableActions(status, auth.can)
 *   menyaring tabel WO_ACTIONS di config/workOrder.js
 * - Tolak dan batalkan wajib beralasan (ReasonModal)
 * - Status baru diambil dari respons BE, tidak ditebak di FE
 * - Operator hanya menerima WO mesinnya karena BE yang menyaring; FE tidak
 *   boleh menyaring sendiri dengan machineId
 */
import { computed, ref } from 'vue'
import * as workOrdersApi from '../../api/workOrders'
import { ALL, useCrudList } from '../../composables/useCrudList'
import { useAuthStore } from '../../stores/auth'
import { WO_STATUS, availableActions, getWoStatus } from '../../config/workOrder'
import { formatDateOnly, todayWib } from '../../utils/date'
import { formatNumber } from '../../utils/format'
import ReasonModal from '../../components/ReasonModal.vue'
import MonthlyPlanUpload from '../../components/MonthlyPlanUpload.vue'

definePage({ meta: { permission: 'workorder:read' } })

const auth = useAuthStore()
const toast = useToast()

// ---------------------------------------------------------------------------
// 1. Daftar (pencarian nomor WO, filter status dan tanggal, paginasi di URL)
// ---------------------------------------------------------------------------

const { rows, meta, loading, error, reload, page, search, filters } = useCrudList(
  workOrdersApi.list,
  { filters: { status: ALL, productionDate: '' } }
)

const statusOptions = [
  { label: 'Semua status', value: ALL },
  ...Object.entries(WO_STATUS).map(([value, status]) => ({ label: status.label, value }))
]

const columns = [
  { accessorKey: 'number', header: 'Nomor' },
  { accessorKey: 'productionDate', header: 'Tanggal' },
  { accessorKey: 'shiftName', header: 'Shift' },
  { accessorKey: 'machineName', header: 'Mesin' },
  { accessorKey: 'partName', header: 'Part' },
  { accessorKey: 'plannedQty', header: 'Rencana' },
  { accessorKey: 'status', header: 'Status' },
  { id: 'actions', header: '' }
]

const isFiltered = computed(() => Boolean(search.value || filters.status !== ALL || filters.productionDate))

// ---------------------------------------------------------------------------
// 2. Aksi status
// ---------------------------------------------------------------------------

const busy = ref(false)
const pending = ref(null) // { wo, action } yang menunggu alasan, selama modal terbuka
const reasonOpen = ref(false)

function onAction(wo, action) {
  if (action.needsReason) {
    pending.value = { wo, action }
    reasonOpen.value = true
  } else {
    runAction(wo, action)
  }
}

async function runAction(wo, action, reason) {
  busy.value = true
  try {
    const updated = await workOrdersApi.runAction(wo.id, action.key, action.needsReason ? reason : undefined)
    // Status baru dari BE, bukan ditebak di FE. Baris diganti tanpa memuat ulang tabel.
    rows.value = rows.value.map(row => (row.id === updated.id ? updated : row))
    reasonOpen.value = false
    toast.add({ title: `${updated.number}: ${getWoStatus(updated.status).label}`, color: 'success', icon: 'i-lucide-check' })
  } catch (err) {
    // Status sudah diubah orang lain sejak daftar dimuat: muat ulang agar sesuai kenyataan
    if (err.code === 'INVALID_TRANSITION') reload()
    toast.add({ title: 'Aksi ditolak', description: err.message, color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    busy.value = false
  }
}

// ---------------------------------------------------------------------------
// 3. Unggah rencana bulanan (.xlsx) dan bentuk WO harian (workorder:write)
// ---------------------------------------------------------------------------

const uploadOpen = ref(false)
const lastUploadedPlan = ref(null) // { month, rowCount } untuk memudahkan lanjut bentuk WO

function onPlanCommitted(result) {
  uploadOpen.value = false
  lastUploadedPlan.value = result
}

const generateOpen = ref(false)
const generateDate = ref('')
const generating = ref(false)

function openGenerate(defaultDate) {
  const suggested = typeof defaultDate === 'string' && defaultDate
    ? defaultDate
    : (lastUploadedPlan.value ? `${lastUploadedPlan.value.month}-01` : '')
  generateDate.value = suggested || filters.productionDate || todayWib()
  generateOpen.value = true
}

async function generate() {
  generating.value = true
  try {
    const result = await workOrdersApi.generate(generateDate.value)
    toast.add({
      title: `${result.created} WO Draft dibentuk untuk ${generateDate.value}`,
      description: result.skipped > 0 ? `${result.skipped} baris rencana dilewati karena sudah punya WO` : undefined,
      color: result.created > 0 ? 'success' : 'info',
      icon: 'i-lucide-check'
    })
    generateOpen.value = false
    lastUploadedPlan.value = null
    // Tampilkan WO tanggal itu; bila filternya sudah sama, watcher tidak jalan, jadi muat ulang manual
    if (filters.productionDate === generateDate.value) reload()
    else filters.productionDate = generateDate.value
  } catch (err) {
    toast.add({ title: 'WO gagal dibentuk', description: err.message, color: 'error', icon: 'i-lucide-circle-alert' })
  } finally {
    generating.value = false
  }
}
</script>

<template>
  <UDashboardPanel id="work-orders">
    <template #header>
      <UDashboardNavbar title="Work order">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <UButton
            v-if="auth.can('workorder:write')"
            icon="i-lucide-upload"
            label="Unggah rencana (.xlsx)"
            color="neutral"
            variant="outline"
            @click="uploadOpen = true"
          />
          <UButton
            v-if="auth.can('workorder:write')"
            icon="i-lucide-calendar-plus"
            label="Bentuk WO dari rencana"
            @click="openGenerate()"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UInput
            v-model="search"
            icon="i-lucide-search"
            placeholder="Cari nomor WO…"
            class="w-full sm:w-56"
          />
          <USelect v-model="filters.status" :items="statusOptions" class="w-52" />
          <UInput
            v-model="filters.productionDate"
            type="date"
            aria-label="Tanggal produksi"
            class="w-44"
          />
          <UButton
            v-if="filters.productionDate"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            aria-label="Hapus filter tanggal"
            @click="filters.productionDate = ''"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UAlert
        v-if="lastUploadedPlan"
        color="success"
        variant="subtle"
        icon="i-lucide-file-check"
        :title="`Rencana ${lastUploadedPlan.month} (${formatNumber(lastUploadedPlan.rowCount)} baris) tersimpan`"
        description="Lanjutkan dengan membentuk WO Draft untuk tanggal yang diinginkan."
        :actions="[
          { label: `Bentuk WO (${lastUploadedPlan.month}-01)`, icon: 'i-lucide-calendar-plus', color: 'success', variant: 'outline', onClick: () => openGenerate(`${lastUploadedPlan.month}-01`) }
        ]"
        close
        @update:open="value => { if (!value) lastUploadedPlan = null }"
      />

      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Daftar work order gagal dimuat"
        :description="error.message"
        :actions="[{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: reload }]"
      />

      <UTable
        v-else
        :data="rows"
        :columns="columns"
        :loading="loading"
        class="shrink-0"
      >
        <template #number-cell="{ row }">
          <ULink :to="`/work-orders/${row.original.id}`" class="font-medium text-primary tabular-nums">
            {{ row.original.number }}
          </ULink>
        </template>

        <template #productionDate-cell="{ row }">
          {{ formatDateOnly(row.original.productionDate) }}
        </template>

        <template #shiftName-cell="{ row }">
          {{ row.original.shiftName ?? '-' }}
        </template>

        <template #plannedQty-cell="{ row }">
          <span class="tabular-nums">{{ formatNumber(row.original.plannedQty) }}</span>
        </template>

        <template #status-cell="{ row }">
          <UBadge
            :label="getWoStatus(row.original.status).label"
            :color="getWoStatus(row.original.status).color"
            variant="subtle"
          />
        </template>

        <template #actions-cell="{ row }">
          <div class="flex justify-end gap-1">
            <UButton
              v-for="action in availableActions(row.original.status, auth.can)"
              :key="action.key"
              :label="action.label"
              size="sm"
              variant="soft"
              :color="action.needsReason ? 'error' : 'primary'"
              :disabled="busy"
              @click="onAction(row.original, action)"
            />
          </div>
        </template>

        <template #empty>
          <UEmpty
            icon="i-lucide-clipboard-list"
            :title="isFiltered ? 'Tidak ada work order yang cocok' : 'Belum ada work order'"
            :description="isFiltered ? 'Ubah kata kunci atau filter.' : 'Work order dibentuk dari rencana bulanan.'"
            variant="naked"
          />
        </template>
      </UTable>

      <div v-if="!error" class="mt-auto flex flex-wrap items-center justify-between gap-3 border-t border-default pt-4">
        <p class="text-sm text-muted">
          Total {{ meta.total }} work order
        </p>
        <UPagination
          v-model:page="page"
          :total="meta.total"
          :items-per-page="meta.limit"
        />
      </div>
    </template>
  </UDashboardPanel>

  <ReasonModal
    v-model:open="reasonOpen"
    :title="`${pending?.action.label ?? ''} ${pending?.wo.number ?? ''}`"
    :loading="busy"
    @confirm="reason => runAction(pending.wo, pending.action, reason)"
  />

  <UModal
    v-model:open="uploadOpen"
    title="Unggah rencana bulanan (.xlsx)"
    description="Pratinjau per baris sebelum menyimpan. Simpan semua terkunci bila ada baris bermasalah."
    :ui="{ content: 'sm:max-w-5xl' }"
  >
    <template #body>
      <MonthlyPlanUpload v-if="uploadOpen" @committed="onPlanCommitted" />
    </template>
  </UModal>

  <UModal
    v-model:open="generateOpen"
    title="Bentuk WO dari rencana bulanan"
    description="Satu WO Draft dibuat untuk setiap baris rencana pada tanggal itu. Baris yang sudah punya WO dilewati."
  >
    <template #body>
      <UFormField label="Tanggal produksi" required>
        <UInput v-model="generateDate" type="date" class="w-48" />
      </UFormField>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          label="Batal"
          color="neutral"
          variant="ghost"
          @click="generateOpen = false"
        />
        <UButton
          label="Bentuk WO"
          :disabled="!generateDate"
          :loading="generating"
          @click="generate"
        />
      </div>
    </template>
  </UModal>
</template>
