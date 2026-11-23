<script setup>
/*
 * Modal alasan, dipakai aksi yang wajib beralasan (tolak dan batalkan WO).
 *
 * Contoh:
 *   <ReasonModal v-model:open="reasonOpen" title="Tolak PROD-20261201-0001"
 *                :loading="busy" @confirm="reason => runAction(..., reason)" />
 *
 * Modal TIDAK menutup dirinya setelah Kirim. Induk yang menutup setelah
 * request berhasil, sehingga bila gagal, alasan yang sudah diketik tidak hilang.
 */
import { ref, watch } from 'vue'

// defineModel membuat prop `open` dan event `update:open` sekaligus
const open = defineModel('open', { type: Boolean, default: false })
const props = defineProps({
  title: { type: String, required: true },
  description: { type: String, default: undefined },
  loading: { type: Boolean, default: false },
  confirmLabel: { type: String, default: 'Kirim' }
})
const emit = defineEmits(['confirm'])

const reason = ref('')

// Alasan WO sebelumnya tidak terbawa ke WO lain
watch(open, (value) => {
  if (value) reason.value = ''
})
</script>

<template>
  <UModal v-model:open="open" :title="props.title" :description="props.description">
    <template #body>
      <UFormField label="Alasan" required>
        <UTextarea
          v-model="reason"
          :rows="3"
          :maxlength="500"
          autofocus
          class="w-full"
        />
      </UFormField>
    </template>

    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          label="Batal"
          color="neutral"
          variant="ghost"
          @click="open = false"
        />
        <!-- Alasan yang hanya berisi spasi dianggap kosong -->
        <UButton
          :label="props.confirmLabel"
          color="error"
          :disabled="!reason.trim()"
          :loading="props.loading"
          @click="emit('confirm', reason.trim())"
        />
      </div>
    </template>
  </UModal>
</template>
