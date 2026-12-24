<script setup>
/*
 * Kerangka halaman laporan analitik: judul, tombol ekspor, filter bersama,
 * lalu empat keadaan isi laporan.
 *
 *   error   → UAlert merah dengan tombol "Coba lagi" (emit retry)
 *   loading → kerangka abu-abu, hanya saat belum ada data sama sekali
 *             (termasuk jeda debounce 400 ms pertama); saat filter berubah,
 *             data lama tetap tampil dan grafik menampilkan animasi memuat
 *   kosong  → UEmpty, tanpa KPI 0 yang menyesatkan
 *   sukses  → slot bawaan
 *
 * Contoh:
 *   <ReportPanel id="oee" title="OEE" v-model:filter="filter" :filter-error="filterError"
 *     :loading="loading" :error="error" :has-data="Boolean(data)" :empty="data?.series.length === 0"
 *     @retry="reload">
 *     <template #actions>…</template>
 *     …isi laporan…
 *   </ReportPanel>
 */
defineProps({
  id: { type: String, required: true },
  title: { type: String, required: true },
  filterError: { type: String, default: null },
  groupBy: { type: Boolean, default: false },
  loading: { type: Boolean, default: false },
  error: { type: Object, default: null },
  hasData: { type: Boolean, default: false },
  empty: { type: Boolean, default: false },
  emptyDescription: { type: String, default: 'Tidak ada shift terkunci pada rentang dan filter ini. Ubah tanggal atau filter.' }
})

defineEmits(['retry'])

const filter = defineModel('filter', { type: Object, required: true })
</script>

<template>
  <UDashboardPanel :id="id">
    <template #header>
      <UDashboardNavbar :title="title">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>

        <template #right>
          <slot name="actions" />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar class="py-2">
        <ReportFilterBar v-model="filter" :error="filterError" :group-by="groupBy" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        title="Laporan gagal dimuat"
        :description="error.message"
        :actions="[{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: () => $emit('retry') }]"
      />

      <div v-else-if="!hasData && !filterError" class="flex flex-col gap-4" aria-busy="true">
        <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <USkeleton v-for="n in 4" :key="n" class="h-24" />
        </div>
        <USkeleton class="h-80" />
      </div>

      <UEmpty
        v-else-if="hasData && empty"
        icon="i-lucide-chart-no-axes-column"
        title="Belum ada data"
        :description="emptyDescription"
        variant="naked"
      />

      <slot v-else-if="hasData" />
    </template>
  </UDashboardPanel>
</template>
