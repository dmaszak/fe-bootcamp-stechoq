<script setup>
import { useRoute } from 'vue-router'
import KioskClock from '../components/KioskClock.vue'

// Layout layar penuh tanpa sidebar untuk Operator Playground dan Andon.
// Dipakai lewat definePage({ meta: { layout: 'kiosk' } }).
//
// Bilah atas punya dua tempat kosong yang diisi halaman dengan <Teleport>:
//   #kiosk-title   nama mesin atau judul halaman
//   #kiosk-status  ConnectionBadge milik halaman (hanya halaman yang tahu
//                  socket mana yang dipakai dan berapa antreannya)
// Contoh di halaman:
//   <Teleport defer to="#kiosk-status">
//     <ConnectionBadge :connected="connected" size="xl" />
//   </Teleport>
//
// Kaidah layar sentuh:
//   - tombol minimal size="xl" dengan tinggi sentuh ≥ 64 px (kelas min-h-16)
//   - angka terbesar minimal 48 px pada layar 1080p (kelas text-5xl ke atas)
//   - tidak ada konfirmasi berlapis; satu tekan = satu aksi
//   - jam per detik ada di KioskClock, agar yang dirender ulang hanya jam

const route = useRoute()
</script>

<template>
  <div class="flex min-h-svh flex-col bg-default">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b border-default px-6 py-3">
      <div class="flex min-w-0 items-center gap-3">
        <UButton
          to="/"
          icon="i-lucide-arrow-left"
          size="xl"
          color="neutral"
          variant="ghost"
          aria-label="Kembali ke beranda"
          class="min-h-16 min-w-16 justify-center"
        />
        <div id="kiosk-title" class="min-w-0 truncate text-3xl font-bold text-highlighted" />
      </div>

      <div class="flex flex-wrap items-center gap-6">
        <KioskClock class="text-2xl font-semibold text-highlighted" />
        <div id="kiosk-status" />
      </div>
    </header>

    <main class="flex flex-1 flex-col p-6">
      <!-- key: pindah dari /andon/MC-01 ke /andon/MC-02 membuat halaman baru,
           sehingga langganan mesin lama ditutup dan yang baru dibuka -->
      <RouterView :key="route.path" />
    </main>
  </div>
</template>
