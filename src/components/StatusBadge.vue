<script setup>
/*
 * Keadaan mesin: warna + ikon + teks.
 *
 * Versi P07 (opsional): durasi berjalan dihitung dari `since` dari server,
 * bukan dari kapan halaman dibuka, sehingga tetap benar setelah muat ulang.
 * `waiting` menampilkan penanda "Menunggu server" selama masih ada event
 * yang belum dijawab.
 *
 * Contoh:
 *   <StatusBadge :state="machineState" size="xl" />
 *   <StatusBadge :state="shown.state" :since="shown.since" :waiting="pendingCount > 0" size="xl" />
 */
import { computed } from 'vue'
import { useNow } from '@vueuse/core'
import { getMachineStatus } from '../config/machineStatus'
import { formatDuration } from '../utils/format'

const props = defineProps({
  // Keadaan mesin dari BE: IDLE, RUNNING, STOP, BREAK, SETUP
  state: { type: String, default: null },
  // Ukuran UBadge: xs, sm, md, lg, xl
  size: { type: String, default: 'md' },
  // Awal keadaan sekarang (ISO dari server); kosong = durasi tidak ditampilkan
  since: { type: [String, Date], default: null },
  waiting: { type: Boolean, default: false }
})

const config = computed(() => getMachineStatus(props.state))
const now = useNow({ interval: 1000 })
const elapsed = computed(() => (props.since ? formatDuration(Math.max(0, (now.value - new Date(props.since)) / 1000)) : ''))
</script>

<template>
  <span class="inline-flex items-center gap-2">
    <!-- Label teks selalu tampil; warna dan ikon hanya penanda tambahan -->
    <UBadge
      :color="config.color"
      :icon="config.icon"
      :label="config.label"
      :size="size"
      variant="subtle"
    />
    <span v-if="elapsed" class="font-mono tabular-nums text-highlighted" :class="size === 'xl' ? 'text-xl' : 'text-sm'">{{ elapsed }}</span>
    <UBadge
      v-if="waiting"
      label="Menunggu server"
      color="neutral"
      variant="outline"
      icon="i-lucide-loader"
      :size="size === 'xl' ? 'lg' : size"
    />
  </span>
</template>
