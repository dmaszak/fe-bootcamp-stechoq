<script setup>
/*
 * Dua penanda "terputus" di layar Andon (P09 bagian 4):
 *   Data tidak mutakhir  layar ini terputus dari server; angka bisa usang
 *   Simulator terputus   layar tersambung, tetapi Playground mesin ini tidak
 * v-if lalu v-else-if: bila layar sendiri terputus, status simulator juga
 * tidak bisa dipercaya, jadi hanya penanda pertama yang tampil.
 */
import { formatJamWib } from '../../utils/date'

defineProps({
  connected: Boolean,
  simulatorConnected: { type: Boolean, default: true },
  lastUpdatedAt: { type: String, default: null }
})
</script>

<template>
  <UAlert
    v-if="!connected"
    color="warning"
    variant="subtle"
    icon="i-lucide-wifi-off"
    title="Data tidak mutakhir"
    :description="`Pembaruan terakhir ${formatJamWib(lastUpdatedAt)} WIB. Menyambung ulang…`"
    :ui="{ title: 'text-xl', description: 'text-lg' }"
  />
  <UAlert
    v-else-if="!simulatorConnected"
    color="neutral"
    variant="subtle"
    icon="i-lucide-unplug"
    title="Simulator terputus"
    description="Playground mesin ini tidak tersambung; keadaan mesin tidak diketahui."
    :ui="{ title: 'text-xl', description: 'text-lg' }"
  />
</template>
