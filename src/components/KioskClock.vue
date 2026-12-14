<script setup>
/*
 * Jam layar kiosk (header 4.1), selalu WIB apa pun zona waktu perangkat.
 * Hanya komponen ini yang dirender ulang tiap detik, bukan grafik dan tabel
 * di halaman.
 */
import { computed } from 'vue'
import { useNow } from '@vueuse/core'

const now = useNow({ interval: 1000 })
// Dibuat sekali di luar computed: membuat Intl.DateTimeFormat tiap detik boros
const fmt = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'full', timeStyle: 'medium' })
const text = computed(() => fmt.format(now.value))
</script>

<template>
  <span class="tabular-nums">{{ text }} WIB</span>
</template>
