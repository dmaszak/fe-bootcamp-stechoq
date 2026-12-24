import { defineStore } from 'pinia'

/*
 * Filter laporan terakhir yang dipakai, agar pindah dari Produktivitas ke
 * Downtime tidak mengulang pilihan tanggal dan mesin. Isinya bentuk filter
 * dari utils/reportFilter.js, atau null sebelum halaman analitik dibuka.
 *
 * URL tetap sumber utama: bila query URL membawa from dan to, URL yang menang
 * (lihat composables/useSharedFilter.js).
 */
export const useSharedFilterStore = defineStore('sharedFilter', {
  state: () => ({ filter: null })
})
