<script setup>
/*
 * Halaman awal Analitik: pintu masuk ke empat laporan. Filter terakhir
 * disimpan di store sharedFilter, jadi pindah laporan tidak mengulang
 * pilihan tanggal dan mesin.
 */
definePage({ meta: { permission: 'analytics:read' } })

const reports = [
  { title: 'Produktivitas', description: 'Actual dibanding rencana dan OK ratio per hari atau per shift.', icon: 'i-lucide-package', to: '/analytics/productivity' },
  { title: 'Pareto defect', description: 'Jenis NG terbanyak dan persen kumulatifnya.', icon: 'i-lucide-octagon-x', to: '/analytics/defects' },
  { title: 'Downtime', description: 'Menit abnormality, setup, dan break per hari.', icon: 'i-lucide-timer-off', to: '/analytics/downtime' },
  { title: 'OEE', description: 'Availability, performance, quality, tren, dan peringkat mesin.', icon: 'i-lucide-gauge', to: '/analytics/oee' }
]
</script>

<template>
  <UDashboardPanel id="analytics">
    <template #header>
      <UDashboardNavbar title="Analitik Produksi">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UPageGrid class="lg:grid-cols-2">
        <UPageCard
          v-for="report in reports"
          :key="report.to"
          :title="report.title"
          :description="report.description"
          :icon="report.icon"
          :to="report.to"
          variant="subtle"
        />
      </UPageGrid>
    </template>
  </UDashboardPanel>
</template>
