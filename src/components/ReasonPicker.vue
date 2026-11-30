<script setup>
/*
 * Pemilih jenis abnormality atau dandori (production setup) di Playground.
 * Daftar tombol besar layar penuh, bukan dropdown kecil: dipakai di tablet,
 * kadang dengan sarung tangan.
 *
 * Komponen ini tidak tahu apa pun tentang socket. Ia hanya menampilkan
 * pilihan dan melaporkan pilihan lewat event `pick`; yang mengirim event
 * adalah halaman Playground.
 *
 * Contoh:
 *   <ReasonPicker v-model:open="pickerOpen" title="Jenis abnormality" :options="abnormalities" @pick="id => ..." />
 */
const open = defineModel('open', { type: Boolean, default: false })

defineProps({
  title: { type: String, required: true },
  // [{ id, name, code? }] dari masterdata aktif
  options: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  // Pesan bila daftar gagal dimuat
  error: { type: String, default: null }
})

const emit = defineEmits(['pick'])

function pick(id) {
  emit('pick', id)
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :title="title" fullscreen>
    <template #body>
      <UAlert
        v-if="error"
        color="error"
        variant="subtle"
        icon="i-lucide-circle-alert"
        :title="error"
        class="mb-4"
      />
      <p v-else-if="!loading && !options.length" class="text-lg text-muted">
        Belum ada data aktif di masterdata.
      </p>
      <div class="grid grid-cols-2 gap-3 md:grid-cols-3">
        <UButton
          v-for="option in options"
          :key="option.id"
          size="xl"
          variant="soft"
          block
          class="h-20 flex-col justify-center gap-0 text-xl"
          @click="pick(option.id)"
        >
          <span>{{ option.name }}</span>
          <span v-if="option.code" class="text-sm font-normal text-muted">{{ option.code }}</span>
        </UButton>
      </div>
    </template>
  </UModal>
</template>
