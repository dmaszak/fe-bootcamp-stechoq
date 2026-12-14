<script setup>
/*
 * Tabel KPI per jam (panel 4.7). Lima angka per jam dari BE (modul BE P9):
 * rencana, aktual, NG, dandori, dan line stop (abnormality), ditambah OEE
 * jam itu. Komponen ini hanya mengurutkan menurut waktu (shift malam 22 → 05)
 * dan memformat. Diperbarui oleh andon:change type 'hourly' (cron 5 menit dan
 * setelah input NG), tanpa polling.
 */
import { computed } from 'vue'
import { hourlyRows } from '../../utils/andonView'
import { formatMinutes, formatNumber, formatPercent } from '../../utils/format'

const props = defineProps({ rows: { type: Array, default: () => [] } })

const data = computed(() => hourlyRows(props.rows))
// Detik dari BE ditampilkan dalam menit bulat: 1200 → '20 menit'
const minutes = sec => formatMinutes(sec == null ? sec : Math.round(sec / 60))
const columns = [
  { accessorKey: 'jam', header: 'Jam (WIB)' },
  { accessorKey: 'planQty', header: 'Rencana', cell: ({ row }) => formatNumber(row.original.planQty) },
  { accessorKey: 'actualQty', header: 'Aktual', cell: ({ row }) => formatNumber(row.original.actualQty) },
  { accessorKey: 'ngQty', header: 'NG', cell: ({ row }) => formatNumber(row.original.ngQty) },
  { accessorKey: 'setupSec', header: 'Dandori', cell: ({ row }) => minutes(row.original.setupSec) },
  { accessorKey: 'abnormalitySec', header: 'Line stop', cell: ({ row }) => minutes(row.original.abnormalitySec) },
  // OEE pecahan 0–1. insufficientData (misalnya jam tanpa Shoot) → '-', bukan 0%
  {
    accessorKey: 'oee',
    header: 'OEE',
    cell: ({ row }) => formatPercent(row.original.oee, { insufficientData: row.original.insufficientData })
  }
]
</script>

<template>
  <UTable
    :data="data"
    :columns="columns"
    class="text-lg"
    empty="Belum ada data jam ini"
  />
</template>
