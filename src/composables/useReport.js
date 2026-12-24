import { ref } from 'vue'
import { fetchReport } from '../api/reports'
import { normalizeError } from '../api/errors'
import { toParams } from '../utils/reportFilter'

/**
 * Memuat satu laporan analitik: 'productivity', 'defects', 'downtime', 'oee'.
 *
 * Filter bisa berubah cepat (preset diklik berturut-turut), sehingga respons
 * lama bisa datang setelah respons baru. Setiap permintaan diberi nomor
 * `seq`; hanya permintaan terakhir yang boleh mengisi data, error, dan loading.
 *
 * Contoh:
 *   const { data, meta, loading, error, load, reload } = useReport('oee')
 *   // data.value → { summary, series, ... } dari BE, tanpa diolah
 */
export function useReport(name) {
  const data = ref(null)
  const meta = ref(null)
  const loading = ref(false)
  const error = ref(null)
  let seq = 0
  let lastFilter = null

  async function load(filter) {
    const current = ++seq
    lastFilter = filter
    loading.value = true
    error.value = null
    try {
      const result = await fetchReport(name, toParams(filter))
      if (current !== seq) return
      data.value = result.data
      meta.value = result.meta
    } catch (err) {
      if (current === seq) error.value = normalizeError(err)
    } finally {
      if (current === seq) loading.value = false
    }
  }

  // Tombol "Coba lagi" memakai filter terakhir
  function reload() {
    if (lastFilter) return load(lastFilter)
  }

  return { data, meta, loading, error, load, reload }
}
