<script setup>
/*
 * Panel samping drill-down: daftar baris di balik satu batang/titik grafik,
 * berhalaman 20 baris dari BE.
 *
 * Halaman mengirim `fetch`, fungsi ({ page, limit }) → { rows, meta } yang
 * sudah membawa filter dan target klik. Setiap klik baru membuat fungsi baru,
 * sehingga daftar kembali ke halaman 1.
 *
 * Contoh:
 *   <DrilldownSlideover v-model:open="drill.open" :title="drill.title" :columns="columns" :fetch="drill.fetch">
 *     <template #summary="{ meta }">Total NG {{ formatPcs(meta.ngQty) }}</template>
 *   </DrilldownSlideover>
 *
 * Kolom memakai bentuk UTable: { accessorKey, header, cell? }. Klik baris
 * dikirim lewat emit select (dipakai OEE untuk membuka rincian sesi).
 */
import { ref, watch } from 'vue'
import { normalizeError } from '../../api/errors'

const LIMIT = 20

const open = defineModel('open', { type: Boolean, default: false })

const props = defineProps({
  title: { type: String, default: '' },
  description: { type: String, default: '' },
  columns: { type: Array, required: true },
  fetch: { type: Function, default: null },
  // Baris bisa diklik (emit select) atau tidak
  selectable: { type: Boolean, default: false }
})

const emit = defineEmits(['select'])

const page = ref(1)
const rows = ref([])
const meta = ref({ page: 1, limit: LIMIT, total: 0 })
const loading = ref(false)
const error = ref(null)
let seq = 0

async function run() {
  if (!props.fetch) return
  const current = ++seq
  loading.value = true
  error.value = null
  try {
    const result = await props.fetch({ page: page.value, limit: LIMIT })
    if (current !== seq) return
    rows.value = result.rows
    meta.value = result.meta
  } catch (err) {
    if (current === seq) error.value = normalizeError(err)
  } finally {
    if (current === seq) loading.value = false
  }
}

// Target klik baru: kosongkan daftar lama lalu mulai dari halaman 1
watch(() => props.fetch, () => {
  rows.value = []
  meta.value = { page: 1, limit: LIMIT, total: 0 }
  if (page.value === 1) run()
  else page.value = 1
}, { immediate: true })

watch(page, run)

function onSelect(event, row) {
  if (props.selectable) emit('select', row.original)
}
</script>

<template>
  <USlideover
    v-model:open="open"
    :title="title"
    :description="description || undefined"
    :ui="{ content: 'sm:max-w-3xl' }"
  >
    <template #body>
      <div class="flex flex-col gap-4">
        <UAlert
          v-if="error"
          color="error"
          variant="subtle"
          icon="i-lucide-circle-alert"
          title="Rincian gagal dimuat"
          :description="error.message"
          :actions="[{ label: 'Coba lagi', icon: 'i-lucide-refresh-cw', color: 'error', variant: 'outline', onClick: run }]"
        />

        <template v-else>
          <div v-if="!loading || rows.length" class="text-sm text-muted">
            <slot name="summary" :meta="meta" />
          </div>

          <UTable
            :data="rows"
            :columns="columns"
            :loading="loading"
            :on-select="selectable ? onSelect : undefined"
            :class="selectable ? '[&_tbody_tr]:cursor-pointer' : ''"
          >
            <template #empty>
              <UEmpty
                icon="i-lucide-list-x"
                title="Tidak ada data"
                description="Tidak ada baris untuk titik grafik ini."
                variant="naked"
              />
            </template>
          </UTable>

          <div class="flex flex-wrap items-center justify-between gap-3">
            <p class="text-sm text-muted">
              Total {{ meta.total }} baris
            </p>
            <UPagination
              v-if="meta.total > meta.limit"
              v-model:page="page"
              :total="meta.total"
              :items-per-page="meta.limit"
            />
          </div>
        </template>
      </div>
    </template>
  </USlideover>
</template>
