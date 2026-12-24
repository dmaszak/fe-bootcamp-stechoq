import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { watchDebounced } from '@vueuse/core'
import { useSharedFilterStore } from '../stores/sharedFilter'
import { parseFilter, toParams, validateFilter } from '../utils/reportFilter'
import { todayWib } from '../utils/date'

/**
 * Filter bersama halaman analitik, tersinkron ke URL dan store.
 *
 * Urutan sumber saat halaman dibuka:
 *   1. query URL, bila membawa from dan to (tautan yang dibagikan)
 *   2. filter terakhir di store (pindah antarhalaman analitik)
 *   3. 7 hari terakhir
 *
 * Setiap perubahan ditunggu 400 ms (beberapa klik dropdown cukup satu
 * permintaan), lalu URL diganti dan `load(filter)` dipanggil. Filter yang
 * tidak valid tidak dikirim; pesannya ada di `error`.
 *
 * Contoh:
 *   const report = useReport('productivity')
 *   const { filter, error } = useSharedFilter(report.load)
 */
// Salinan polos: filter di ref dan store berupa proxy reaktif, yang tidak bisa
// di-structuredClone dan tidak boleh dipakai bersama (ubah satu, ikut berubah)
function copyFilter(filter) {
  return {
    ...filter,
    machineIds: [...filter.machineIds],
    shiftIds: [...filter.shiftIds],
    itemIds: [...filter.itemIds]
  }
}

export function useSharedFilter(load) {
  const route = useRoute()
  const router = useRouter()
  const store = useSharedFilterStore()

  const urlHasRange = Boolean(route.query.from && route.query.to)
  const initial = urlHasRange || !store.filter
    ? parseFilter(route.query, todayWib())
    : copyFilter(store.filter)

  const filter = ref(initial)
  const error = ref(null)
  const path = route.path

  watchDebounced(filter, (value) => {
    // Pengguna sudah pindah halaman sebelum jeda 400 ms habis: jangan
    // menempelkan query laporan ke halaman lain
    if (router.currentRoute.value.path !== path) return

    error.value = validateFilter(value)
    if (error.value) return

    store.filter = copyFilter(value)
    router.replace({ query: toParams(value) })
    load(value)
  }, { debounce: 400, deep: true, immediate: true })

  return { filter, error }
}
