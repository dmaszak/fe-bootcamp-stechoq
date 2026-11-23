<script setup>
/*
 * Halaman unggah rencana bulanan dari Excel, dua langkah (P06 bagian 2).
 * Seluruh alur pratinjau, validasi per baris, dan simpan ada di komponen
 * MonthlyPlanUpload agar juga bisa dipakai langsung dari halaman Work order.
 *
 * Contoh berkas ada di docs/contoh/.
 */
import MonthlyPlanUpload from '../../components/MonthlyPlanUpload.vue'

definePage({ meta: { permission: 'workorder:write' } })
</script>

<template>
  <UDashboardPanel id="monthly-plan-upload">
    <template #header>
      <UDashboardNavbar title="Rencana bulanan">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <MonthlyPlanUpload />
    </template>
  </UDashboardPanel>
</template>
