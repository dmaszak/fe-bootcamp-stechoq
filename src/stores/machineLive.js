import { ref } from 'vue'
import { defineStore } from 'pinia'
import { ApiError, fromAck } from '../api/errors'
import { acquireSocket, getSocket, releaseSocket } from '../realtime/socket'
import { applyChange, latencyMs } from './andonLive'

/*
 * Keadaan realtime satu layar Andon (P09). Satu store yang berlangganan ke
 * /andon, menerapkan perubahan, dan tahu kapan datanya bisa dipercaya.
 *
 *   watchMachine('MC-01') → andon:subscribe → ack berisi keadaan penuh (snapshot)
 *   andon:change          → applyChange (nilai mutlak, lihat stores/andonLive.js)
 *   alert:line            → alert (abnormality baru di mesin mana pun)
 *
 * Dua penanda yang berbeda:
 *   connected = false             layar terputus dari server: "Data tidak mutakhir"
 *   snapshot.isConnected = false  Playground mesin ini terputus: "Simulator terputus"
 * Lama tidak ada pesan BUKAN tanda data basi: server hanya mengirim saat ada
 * perubahan, dan mesin yang break bisa diam 60 menit.
 *
 * Pendengar socket dipasang sekali saat store dibuat. Koneksi memakai
 * realtime/socket.js (acquire/release), sehingga TOKEN_EXPIRED tetap
 * di-refresh lalu disambung ulang seperti di Playground.
 */
export const useMachineLiveStore = defineStore('machineLive', () => {
  const snapshot = ref(null)
  const connected = ref(false) // layar tersambung ke server
  const lastUpdatedAt = ref(null)
  const lastLatencyMs = ref(null)
  const alert = ref(null)
  /** @type {import('vue').Ref<ApiError | null>} */
  const error = ref(null)
  // Bukan ref: tidak ditampilkan, hanya dipakai saat berlangganan
  let code = null
  let acquired = false
  const socket = getSocket('/andon')

  async function subscribe() {
    const requested = code
    try {
      const res = await socket.timeout(5000).emitWithAck('andon:subscribe', requested)
      if (requested !== code) return // layar sudah pindah mesin selama menunggu ack
      if (res.ok === false) { // misalnya MACHINE_NOT_FOUND
        error.value = fromAck(res)
        return
      }
      snapshot.value = res
      error.value = null
      lastUpdatedAt.value = res.serverTime ?? new Date().toISOString()
    } catch {
      // Ack tidak datang dalam 5 detik; event connect berikutnya berlangganan ulang
    }
  }

  // Room di server hilang saat koneksi putus, jadi berlangganan ulang di
  // SETIAP connect (termasuk sambung ulang otomatis). Keadaan penuh yang
  // diterima memperbaiki semua perubahan yang terlewat selama putus.
  socket.on('connect', () => {
    connected.value = true
    if (code) subscribe()
  })
  socket.on('disconnect', () => {
    connected.value = false
  })
  socket.on('connect_error', (err) => {
    // Akun tanpa andon:read; kegagalan jaringan biasa dicoba ulang Socket.IO
    if (err.message === 'FORBIDDEN') error.value = new ApiError({ code: 'FORBIDDEN' })
  })

  socket.on('andon:change', (change) => {
    // Sisa perubahan mesin sebelumnya saat layar berpindah mesin
    if (change.machineCode && snapshot.value && change.machineCode !== snapshot.value.machine.code) return
    snapshot.value = applyChange(snapshot.value, change)
    lastUpdatedAt.value = change.serverTime ?? lastUpdatedAt.value
    // Perubahan tanpa waktu Shoot (misalnya hourly) tidak menghapus angka terakhir
    lastLatencyMs.value = latencyMs(change) ?? lastLatencyMs.value
    // Perubahan state tidak membawa nama abnormality, total downtime, dan WO
    // baru (start/finish shift); minta keadaan penuh lagi. Jarang terjadi,
    // jadi murah.
    if (change.type === 'state') subscribe()
  })

  socket.on('alert:line', (payload) => {
    alert.value = payload
  })

  function watchMachine(machineCode) {
    code = machineCode
    // Dikosongkan dulu, agar layar MC-02 tidak sempat menampilkan data MC-01
    snapshot.value = null
    error.value = null
    lastLatencyMs.value = null
    if (!acquired) {
      acquired = true
      acquireSocket('/andon') // menyambung bila belum; subscribe di event connect
    }
    if (socket.connected) subscribe()
  }

  /**
   * Halaman Andon ditinggalkan: koneksi diputus agar peramban tidak terus
   * menerima data mesin yang tidak dilihat. `machineCode` mencegah halaman
   * lama (MC-01) memutus langganan halaman baru (MC-02): onUnmounted halaman
   * lama berjalan SETELAH halaman baru memanggil watchMachine.
   */
  function stop(machineCode = code) {
    if (machineCode !== code) return
    code = null
    if (acquired) {
      acquired = false
      releaseSocket('/andon')
    }
  }

  return { snapshot, connected, lastUpdatedAt, lastLatencyMs, alert, error, watchMachine, stop }
})
