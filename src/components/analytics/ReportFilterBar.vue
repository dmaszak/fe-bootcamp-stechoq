<script setup>
/*
 * Baris filter bersama untuk semua halaman analitik: rentang tanggal, mesin,
 * shift, item, dan (opsional) pengelompokan per hari/per shift.
 *
 * Contoh:
 *   const { filter, error } = useSharedFilter(report.load)
 *   <ReportFilterBar v-model="filter" :error="error" group-by />
 *
 * Komponen tidak mengubah isi objek filter secara langsung; setiap perubahan
 * mengirim objek baru lewat v-model sehingga watcher di useSharedFilter jalan.
 */
import { computed, onMounted, ref } from 'vue'
import { listOptions } from '../../api/lookups'
import { todayWib } from '../../utils/date'
import { parseFilter } from '../../utils/reportFilter'

const model = defineModel({ type: Object, required: true })

defineProps({
  // Pesan dari validateFilter(); filter tidak dikirim selama masih ada
  error: { type: String, default: null },
  // Hanya laporan produktivitas yang bisa dikelompokkan per shift
  groupBy: { type: Boolean, default: false }
})

const machineOptions = ref([])
const shiftOptions = ref([])
const itemOptions = ref([])
const optionsError = ref(null)

const groupByOptions = [
  { label: 'Per hari', value: 'day' },
  { label: 'Per shift', value: 'shift' }
]

onMounted(async () => {
  try {
    // Tiga daftar tidak saling bergantung, jadi diminta bersamaan
    const [machines, shifts, items] = await Promise.all([
      listOptions('/machines', row => row.code),
      listOptions('/shifts', row => row.name),
      listOptions('/items', row => `${row.partNumber} · ${row.partName}`)
    ])
    machineOptions.value = machines
    shiftOptions.value = shifts
    itemOptions.value = items
  } catch (error) {
    optionsError.value = error
  }
})

// Satu computed per field: get membaca model, set mengirim objek filter baru
function field(key) {
  return computed({
    get: () => model.value[key],
    set: value => (model.value = { ...model.value, [key]: value })
  })
}

const machineIds = field('machineIds')
const shiftIds = field('shiftIds')
const itemIds = field('itemIds')
const groupByValue = field('groupBy')

const range = computed({
  get: () => ({ from: model.value.from, to: model.value.to }),
  set: value => (model.value = { ...model.value, from: value.from, to: value.to })
})

function reset() {
  model.value = parseFilter({}, todayWib())
}
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="flex flex-wrap items-center gap-2">
      <DateRangeFilter v-model="range" />
      <USelectMenu
        v-model="machineIds"
        :items="machineOptions"
        value-key="value"
        multiple
        placeholder="Semua mesin"
        aria-label="Filter mesin"
        class="w-40"
      />
      <USelectMenu
        v-model="shiftIds"
        :items="shiftOptions"
        value-key="value"
        multiple
        placeholder="Semua shift"
        aria-label="Filter shift"
        class="w-40"
      />
      <USelectMenu
        v-model="itemIds"
        :items="itemOptions"
        value-key="value"
        multiple
        placeholder="Semua item"
        aria-label="Filter item"
        class="w-56"
      />
      <USelect
        v-if="groupBy"
        v-model="groupByValue"
        :items="groupByOptions"
        aria-label="Kelompokkan"
        class="w-32"
      />
      <UButton
        label="Atur ulang"
        icon="i-lucide-rotate-ccw"
        color="neutral"
        variant="ghost"
        @click="reset"
      />
    </div>

    <p v-if="error" class="text-sm text-error">
      {{ error }}
    </p>
    <p v-if="optionsError" class="text-sm text-error">
      Pilihan filter gagal dimuat: {{ optionsError.message }}
    </p>
  </div>
</template>
