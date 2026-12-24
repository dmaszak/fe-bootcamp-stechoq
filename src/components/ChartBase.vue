<script setup>
/*
 * Pembungkus grafik ECharts. Halaman cukup mengirim `option` (resep grafik).
 * Warna teks, garis, dan palet mengikuti mode terang/gelap Nuxt UI.
 *
 * Contoh:
 *   <ChartBase :option="option" :loading="loading" height="400px" />
 *   <ChartBase ref="chart" :option="option" @click="onBarClick" />
 *
 * Referensi option: https://echarts.apache.org/en/option.html
 */
import { nextTick, onMounted, ref, useTemplateRef, watch } from 'vue'
import { useColorMode } from '@vueuse/core'
import VChart from 'vue-echarts'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { BarChart, CustomChart, LineChart } from 'echarts/charts'
import {
  DataZoomComponent,
  DatasetComponent,
  GridComponent,
  LegendComponent,
  MarkLineComponent,
  ToolboxComponent,
  TooltipComponent
} from 'echarts/components'

// Impor on-demand: hanya bagian ECharts yang dipakai yang ikut ke hasil build.
// Butuh jenis grafik lain (misalnya PieChart)? Tambahkan di sini.
use([
  CanvasRenderer,
  BarChart,
  LineChart,
  CustomChart,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  DataZoomComponent,
  MarkLineComponent,
  ToolboxComponent,
  DatasetComponent
])

// Klik pada batang/titik diteruskan ke halaman (drill-down). Parameter
// berisi seriesName, name (kategori sumbu x), dataIndex, dan value.
const emit = defineEmits(['click'])

defineProps({
  option: { type: Object, required: true },
  loading: { type: Boolean, default: false },
  height: { type: String, default: '320px' }
})

const chart = useTemplateRef('chart')
const colorMode = useColorMode()
const theme = ref(null)

// Nuxt UI menyimpan warna di variabel CSS (--ui-primary, --ui-border, ...)
// dalam format oklch. Canvas ECharts lebih aman dengan rgb, jadi warna
// dikonversi dengan menggambar satu piksel lalu membaca nilainya.
function readColor(variable) {
  const value = getComputedStyle(document.documentElement).getPropertyValue(variable).trim()
  const context = document.createElement('canvas').getContext('2d')
  context.fillStyle = value
  context.fillRect(0, 0, 1, 1)
  const [r, g, b] = context.getImageData(0, 0, 1, 1).data
  return `rgb(${r}, ${g}, ${b})`
}

function buildTheme() {
  const text = readColor('--ui-text')
  const muted = readColor('--ui-text-muted')
  const highlighted = readColor('--ui-text-highlighted')
  const border = readColor('--ui-border')
  const borderMuted = readColor('--ui-border-muted')
  const elevated = readColor('--ui-bg-elevated')

  const axis = {
    axisLine: { lineStyle: { color: border } },
    axisTick: { lineStyle: { color: border } },
    axisLabel: { color: muted },
    splitLine: { lineStyle: { color: [borderMuted] } },
    nameTextStyle: { color: muted }
  }

  // Label garis penanda (markLine) bawaan ECharts berwarna gelap dengan tepi
  // putih sehingga sulit dibaca di mode gelap; samakan dengan warna teks
  const markLine = { label: { color: text, textBorderWidth: 0 } }

  return {
    color: ['--ui-primary', '--ui-info', '--ui-warning', '--ui-error', '--ui-secondary', '--ui-success'].map(readColor),
    backgroundColor: 'transparent',
    textStyle: { color: text, fontFamily: 'Public Sans, sans-serif' },
    legend: { textStyle: { color: text } },
    tooltip: {
      backgroundColor: elevated,
      borderColor: border,
      textStyle: { color: highlighted }
    },
    categoryAxis: axis,
    valueAxis: axis,
    timeAxis: axis,
    toolbox: { iconStyle: { borderColor: muted } },
    dataZoom: { textStyle: { color: muted }, borderColor: border },
    line: { markLine },
    bar: { markLine },
    custom: { markLine }
  }
}

// Kelas `dark` pada <html> baru terpasang setelah render, jadi warna
// dibaca ulang di nextTick agar mengambil nilai variabel CSS yang baru
watch(colorMode, async () => {
  await nextTick()
  theme.value = buildTheme()
})

onMounted(() => {
  theme.value = buildTheme()
})

// Dipanggil halaman lewat ref, misalnya untuk tombol "Unduh PNG"
defineExpose({
  getDataURL: (options = {}) => chart.value?.getDataURL({
    type: 'png',
    pixelRatio: 2,
    backgroundColor: readColor('--ui-bg'),
    ...options
  })
})
</script>

<template>
  <!-- Grafik baru digambar setelah tema siap agar tidak berkedip -->
  <div :style="{ height }" class="w-full">
    <VChart
      v-if="theme"
      ref="chart"
      :option="option"
      :theme="theme"
      :loading="loading"
      :loading-options="{ text: 'Memuat…', maskColor: 'transparent' }"
      autoresize
      @click="params => emit('click', params)"
    />
  </div>
</template>
