<script setup>
/*
 * Latihan P09 bagian 1–2: ChartBase dan grafik Planning dengan data statis.
 *   - ganti mode gelap: grafik ikut gelap tanpa muat ulang
 *   - persempit jendela / buka-tutup sidebar: grafik menyesuaikan lebar (autoresize)
 *   - "Tambah 10 ke MC-03": mengubah data cukup untuk memperbarui grafik
 * Sumbu grafik Planning harus 07:00–15:00 WIB di zona waktu perangkat mana pun.
 */
import { computed, ref } from 'vue'
import ChartBase from '../../components/ChartBase.vue'
import { usePlanningOption } from '../../composables/usePlanningOption'

const rows = ref([
  { machine: 'MC-01', output: 431 },
  { machine: 'MC-02', output: 388 },
  { machine: 'MC-03', output: 120 }
])

const option = computed(() => ({
  backgroundColor: 'transparent',
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: rows.value.map(r => r.machine) },
  yAxis: { type: 'value', name: 'pcs' },
  series: [{ name: 'Output', type: 'bar', data: rows.value.map(r => r.output) }]
}))

// Bentuk sama dengan planning di keadaan penuh Andon (UTC)
const planning = ref({
  teiji: '2026-12-14T08:00:00Z',
  segments: [
    { row: 'monthly', start: '2026-12-14T00:00:00Z', end: '2026-12-14T08:00:00Z', kind: 'production' },
    { row: 'daily', start: '2026-12-14T00:00:00Z', end: '2026-12-14T00:30:00Z', kind: 'setup' },
    { row: 'daily', start: '2026-12-14T00:30:00Z', end: '2026-12-14T08:00:00Z', kind: 'production' },
    { row: 'actual', start: '2026-12-14T00:00:00Z', end: '2026-12-14T00:40:00Z', kind: 'setup' },
    { row: 'actual', start: '2026-12-14T00:40:00Z', end: '2026-12-14T02:10:00Z', kind: 'production' },
    { row: 'actual', start: '2026-12-14T02:10:00Z', end: '2026-12-14T02:25:00Z', kind: 'abnormality' },
    // Belum punya end: digambar sampai sekarang. Dibuka di hari lain, sumbu
    // ikut memanjang sampai hari ini; hapus baris ini untuk melihat 07:00–15:00 saja
    { row: 'actual', start: '2026-12-14T02:25:00Z', kind: 'production' }
  ]
})
const planningOption = usePlanningOption(planning)
</script>

<template>
  <UDashboardPanel id="latihan-grafik">
    <template #header>
      <UDashboardNavbar title="Latihan: grafik">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UColorModeButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UPageCard title="Output per mesin" variant="subtle">
        <ChartBase :option="option" />
        <template #footer>
          <UButton label="Tambah 10 ke MC-03" icon="i-lucide-plus" @click="rows[2].output += 10" />
        </template>
      </UPageCard>

      <UPageCard title="Grafik Planning" description="Data UTC, ditampilkan dalam WIB" variant="subtle">
        <ChartBase :option="planningOption" height="260px" />
      </UPageCard>
    </template>
  </UDashboardPanel>
</template>
