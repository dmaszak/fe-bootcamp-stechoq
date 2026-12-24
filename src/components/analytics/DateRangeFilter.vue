<script setup>
/*
 * Pemilih rentang tanggal dengan preset, diadaptasi dari HomeDateRangePicker
 * template (docs/referensi-template/HomeDateRangePicker.vue).
 *
 * v-model berisi tanggal produksi WIB 'YYYY-MM-DD' dengan nama yang sama
 * dengan parameter laporan BE:
 *   <DateRangeFilter v-model="range" />   // range = { from: '2026-10-01', to: '2026-10-07' }
 *
 * Preset dan batas 92 hari memakai utils/reportFilter.js, jadi aturannya
 * sama dengan validasi filter sebelum API dipanggil.
 */
import { computed, ref, watch } from 'vue'
import { parseDate } from '@internationalized/date'
import { formatDateOnly, todayWib } from '../../utils/date'
import { daysBetween, MAX_DAYS, PRESETS, presetRange } from '../../utils/reportFilter'

const model = defineModel({ type: Object, required: true })

// UCalendar memakai objek CalendarDate dengan { start, end }. Saat memilih
// rentang, klik pertama hanya mengisi `start`. Pilihan setengah jadi ini
// disimpan di `draft` dan baru dikirim ke v-model setelah keduanya terisi.
const draft = ref(null)
const rangeError = ref('')

watch(model, (value) => {
  draft.value = {
    start: value.from ? parseDate(value.from) : undefined,
    end: value.to ? parseDate(value.to) : undefined
  }
}, { immediate: true })

function onCalendarUpdate(value) {
  draft.value = value
  rangeError.value = ''
  if (!value?.start || !value?.end) return

  const range = { from: value.start.toString(), to: value.end.toString() }
  if (daysBetween(range.from, range.to) > MAX_DAYS) {
    rangeError.value = `Rentang maksimal ${MAX_DAYS} hari`
    return
  }
  model.value = range
}

// Preset dihitung saat diklik agar "hari ini" selalu tanggal terkini di WIB
function selectPreset(preset) {
  rangeError.value = ''
  model.value = presetRange(preset.key, todayWib())
}

function isPresetActive(preset) {
  const range = presetRange(preset.key, todayWib())
  return range.from === model.value.from && range.to === model.value.to
}

const label = computed(() => {
  const active = PRESETS.find(isPresetActive)
  if (active) return active.label
  if (!model.value.from || !model.value.to) return 'Pilih tanggal'

  const start = formatDateOnly(model.value.from)
  const end = formatDateOnly(model.value.to)
  return start === end ? start : `${start} – ${end}`
})
</script>

<template>
  <UPopover :content="{ align: 'start' }" :modal="true">
    <UButton
      color="neutral"
      variant="outline"
      icon="i-lucide-calendar"
      trailing-icon="i-lucide-chevron-down"
      :label="label"
      class="data-[state=open]:bg-elevated"
    />

    <template #content>
      <div class="flex items-stretch sm:divide-x divide-default">
        <div class="hidden flex-col justify-center sm:flex">
          <UButton
            v-for="preset in PRESETS"
            :key="preset.key"
            :label="preset.label"
            color="neutral"
            variant="ghost"
            class="rounded-none px-4"
            :class="[isPresetActive(preset) ? 'bg-elevated' : 'hover:bg-elevated/50']"
            @click="selectPreset(preset)"
          />
        </div>

        <div class="p-2">
          <UCalendar
            :model-value="draft"
            :number-of-months="2"
            range
            @update:model-value="onCalendarUpdate"
          />
          <p v-if="rangeError" class="px-2 pt-2 text-sm text-error">
            {{ rangeError }}
          </p>
        </div>
      </div>
    </template>
  </UPopover>
</template>
