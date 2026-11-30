import { onUnmounted, ref, shallowRef, toValue, watch } from 'vue'
import { fromAck } from '../api/errors'
import { useSocket } from './useSocket'

/*
 * Antrean event Operator Playground (Modul Ajar Backend P6–P7).
 *
 * Masalah: operator menekan Shoot saat Wi-Fi putus sebentar, atau halaman
 * dimuat ulang. Event itu tidak boleh hilang dan tidak boleh tercatat dua kali.
 *
 * Solusi:
 *   1. Event dibuat SAAT TOMBOL DITEKAN, lengkap dengan messageId unik dan
 *      occurredAt, lalu disimpan ke localStorage SEBELUM dikirim.
 *   2. Antrean dikirim satu per satu sesuai urutan, hanya saat socket
 *      tersambung, dan setiap kiriman menunggu ack dari server.
 *   3. Ack { ok: true }  → keluarkan dari antrean.
 *      Ack { ok: false } → keluarkan juga (mengirim ulang tidak akan mengubah
 *      hasilnya), simpan di `rejected`, dan beri tahu halaman.
 *      Timeout/terputus  → biarkan di kepala antrean, coba lagi dengan jeda
 *      1, 2, 4, … maksimal 30 detik, atau segera saat tersambung kembali.
 *   4. messageId tidak pernah diganti, dan server idempoten terhadap
 *      messageId, sehingga kiriman ulang tidak membuat data ganda.
 *
 * JANGAN memanggil socket.emit() saat terputus. Socket.IO memang punya buffer
 * sendiri, tetapi buffer itu hilang saat halaman dimuat ulang dan bisa
 * mengirim ganda setelah timeout. Antrean localStorage adalah satu-satunya
 * sumber kebenaran.
 */

const ACK_TIMEOUT_MS = 5000
const MAX_DELAY_MS = 30_000

/** Kunci localStorage antrean satu sesi shift. Dihapus setelah finish shift berhasil. */
export const queueKey = shiftSessionId => `andon.queue.${shiftSessionId}`

/** Jeda sebelum percobaan ulang ke-n: 1 s, 2 s, 4 s, 8 s, 16 s, lalu 30 s seterusnya. */
export function retryDelay(attempt) {
  return Math.min(1000 * 2 ** attempt, MAX_DELAY_MS)
}

/**
 * Logika antrean tanpa Vue dan tanpa socket, supaya bisa diuji dengan Vitest.
 *
 * @param {object} options
 * @param {Storage} options.storage           localStorage atau tiruannya
 * @param {string} options.key                kunci localStorage, satu per sesi shift
 * @param {number} options.shiftSessionId
 * @param {(event: string, payload: object) => Promise<object>} options.send
 *   mengirim satu event dan mengembalikan ack; melempar error bila timeout
 * @param {() => boolean} [options.isConnected]
 * @param {(event: string, res: object, payload: object) => void} [options.onAck]
 * @param {(event: string, error: import('../api/errors').ApiError, payload: object) => void} [options.onReject]
 * @param {(state: object) => void} [options.onChange]  dipanggil setiap keadaan berubah:
 *   { pendingCount, items, isFlushing, lastError, rejected }
 */
export function createQueue({
  storage,
  key,
  shiftSessionId,
  send,
  isConnected = () => true,
  onAck = () => {},
  onReject = () => {},
  onChange = () => {},
  newId = () => crypto.randomUUID(),
  now = () => new Date()
}) {
  let items = load()
  let rejected = []
  let isFlushing = false
  let lastError = null
  let attempt = 0
  let timer = null

  function load() {
    try {
      return JSON.parse(storage.getItem(key)) ?? []
    } catch {
      return []
    }
  }

  function save() {
    if (items.length === 0) storage.removeItem(key)
    else storage.setItem(key, JSON.stringify(items))
  }

  function notify() {
    onChange({ pendingCount: items.length, items, isFlushing, lastError, rejected })
  }

  function clearTimer() {
    clearTimeout(timer)
    timer = null
  }

  function scheduleRetry() {
    clearTimer()
    timer = setTimeout(flush, retryDelay(attempt))
    attempt++
  }

  // Keluarkan kepala antrean tanpa mengubah array lama
  function dropHead() {
    items = items.slice(1)
    save()
  }

  /** Mengirim isi antrean dari depan, satu per satu, sampai habis atau gagal. */
  async function flush() {
    if (isFlushing || items.length === 0 || !isConnected()) return
    clearTimer()
    isFlushing = true
    notify()

    try {
      while (items.length > 0 && isConnected()) {
        const { event, payload } = items[0]
        let res
        try {
          res = await send(event, payload)
        } catch (error) {
          // Timeout atau koneksi putus di tengah jalan: server mungkin sudah
          // menyimpan, mungkin belum. Kirim ulang nanti dengan messageId yang sama.
          lastError = error
          scheduleRetry()
          return
        }

        attempt = 0
        lastError = null
        dropHead()

        // Berhasil atau ditolak: event keluar dari antrean dan TIDAK dikirim
        // ulang. Halaman diberi tahu jumlah antrean terbaru DULU, baru onAck /
        // onReject, sehingga di dalam callback pendingCount sudah benar.
        if (!res?.ok) rejected = [...rejected, { event, payload, error: fromAck(res) }]
        notify()
        if (res?.ok) onAck(event, res, payload)
        else onReject(event, rejected.at(-1).error, payload)
      }
    } finally {
      isFlushing = false
      notify()
    }
  }

  /** Membuat event sekarang (waktu tombol ditekan), menyimpannya, lalu mencoba mengirim. */
  function push(event, data = {}) {
    const payload = {
      messageId: newId(),
      occurredAt: now().toISOString(), // selalu UTC
      shiftSessionId,
      ...data
    }
    items = [...items, { event, payload }]
    save()
    notify()
    flush()
    return payload
  }

  /** Dipanggil saat tersambung kembali: kirim sekarang tanpa menunggu jeda. */
  function retryNow() {
    attempt = 0
    clearTimer()
    flush()
  }

  function clearRejected() {
    rejected = []
    notify()
  }

  notify()

  return {
    push,
    flush,
    retryNow,
    clearRejected,
    dispose: clearTimer,
    get pendingCount() {
      return items.length
    },
    get items() {
      return [...items]
    }
  }
}

/**
 * Composable untuk halaman Playground: satu antrean per sesi shift
 * (kunci localStorage `andon.queue.<id sesi>`), memakai koneksi /production
 * yang sama untuk join, shoot, dan state.
 *
 * Contoh:
 *   const { push, pendingCount, connected } = useEventQueue({
 *     shiftSessionId,                       // ref; null bila shift belum dimulai
 *     onAck: (event, res) => { output.value = res.output ?? output.value },
 *     onReject: (event, error) => toast.add({ title: error.message, color: 'error' }),
 *     onJoin: res => { output.value = res.output },   // ack join: keadaan terkini sesi
 *     onJoinError: error => { ... }                   // misalnya SESSION_CLOSED
 *   })
 *   push('shoot')
 *   push('state', { event: 'ABNORMALITY_START', abnormalityId: 1 })
 */
export function useEventQueue({ shiftSessionId, onAck, onReject, onJoin = () => {}, onJoinError = () => {} }) {
  const pendingCount = ref(0)
  /** Isi antrean (salinan), misalnya untuk menampilkan keadaan yang diminta. */
  const pendingItems = shallowRef([])
  const isFlushing = ref(false)
  /** @type {import('vue').Ref<Error | null>} */
  const lastError = ref(null)
  /** @type {import('vue').Ref<{ event: string, payload: object, error: import('../api/errors').ApiError }[]>} */
  const rejected = ref([])
  /** @type {import('vue').ShallowRef<ReturnType<typeof createQueue> | null>} */
  const queue = shallowRef(null)

  const { socket, connected, error: socketError, connect, disconnect } = useSocket('/production', {
    onConnect: () => joinAndFlush()
  })

  // Room sesi hilang saat koneksi putus, jadi join dikirim setiap kali
  // tersambung. Antrean baru dikirim setelah join berhasil.
  async function joinAndFlush() {
    const id = toValue(shiftSessionId)
    if (!id || !socket.connected) return
    try {
      const res = await socket.timeout(ACK_TIMEOUT_MS).emitWithAck('join', { shiftSessionId: id })
      // Sesi sudah berganti selama menunggu ack: abaikan jawaban sesi lama
      if (id !== toValue(shiftSessionId)) return
      if (!res.ok) {
        lastError.value = fromAck(res)
        onJoinError(lastError.value)
        return
      }
      onJoin(res)
      // Room dulu, baru antrean: event yang tiba sebelum join bisa ditolak
      queue.value?.retryNow()
    } catch (err) {
      // Ack join tidak datang (timeout): dicoba lagi saat tersambung berikutnya
      lastError.value = err
    }
  }

  // Antrean dibuat ulang setiap kali sesi shift berganti
  watch(() => toValue(shiftSessionId), (id) => {
    queue.value?.dispose()
    queue.value = null
    pendingCount.value = 0
    pendingItems.value = []
    rejected.value = []
    if (!id) return

    queue.value = createQueue({
      storage: window.localStorage,
      key: queueKey(id),
      shiftSessionId: id,
      isConnected: () => socket.connected,
      send: (event, payload) => socket.timeout(ACK_TIMEOUT_MS).emitWithAck(event, payload),
      onAck,
      onReject,
      onChange: (state) => {
        pendingCount.value = state.pendingCount
        pendingItems.value = state.items
        isFlushing.value = state.isFlushing
        lastError.value = state.lastError
        rejected.value = state.rejected
      }
    })
    joinAndFlush()
  }, { immediate: true })

  onUnmounted(() => queue.value?.dispose())

  return {
    push: (event, data) => queue.value?.push(event, data),
    flush: () => queue.value?.retryNow(),
    // join ulang: mengambil keadaan terkini dari server (onJoin), lalu flush
    join: () => joinAndFlush(),
    clearRejected: () => queue.value?.clearRejected(),
    pendingCount,
    pendingItems,
    connected,
    isFlushing,
    lastError,
    rejected,
    socketError,
    connect,
    disconnect
  }
}
