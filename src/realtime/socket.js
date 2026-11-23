import { io } from 'socket.io-client'
import { API_URL, handleExpiredSession } from '../api/client'
import { useAuthStore } from '../stores/auth'

/*
 * Satu koneksi Socket.IO per namespace ('/production', '/andon') untuk
 * seluruh aplikasi. Halaman tidak memanggil io() sendiri, tetapi memakai
 * composables/useSocket.js yang mengambil koneksi dari sini.
 *
 * Socket.IO memakai alamat server yang sama dengan REST (VITE_API_URL).
 */

const sockets = new Map() // namespace → socket
const users = new Map() // namespace → jumlah komponen yang sedang memakai

// Pesan connect_error dari middleware BE yang berarti token harus diganti
const SESSION_ENDED = ['UNAUTHENTICATED', 'TOKEN_INVALID', 'TOKEN_EXPIRED', 'USER_INACTIVE']

function createSocket(namespace) {
  const socket = io(`${API_URL}${namespace}`, {
    // Bentuk fungsi: dibaca ulang setiap kali menyambung (termasuk reconnect),
    // sehingga selalu memakai token terbaru setelah login ulang
    auth: callback => callback({ token: useAuthStore().token }),
    // Baru tersambung saat ada halaman yang memakainya
    autoConnect: false
  })

  socket.on('connect_error', (error) => {
    // Koneksi yang ditolak middleware TIDAK disambung ulang otomatis oleh
    // Socket.IO. useSocket memanggil connect() lagi saat halaman dibuka
    // setelah login. Error FORBIDDEN ditampilkan halaman lewat useSocket.
    if (SESSION_ENDED.includes(error.message)) handleExpiredSession()
  })

  return socket
}

/** Koneksi untuk satu namespace; dibuat saat pertama kali diminta. */
export function getSocket(namespace) {
  if (!sockets.has(namespace)) sockets.set(namespace, createSocket(namespace))
  return sockets.get(namespace)
}

/** Menandai satu komponen mulai memakai namespace, lalu menyambung bila perlu. */
export function acquireSocket(namespace) {
  const socket = getSocket(namespace)
  users.set(namespace, (users.get(namespace) ?? 0) + 1)
  if (!socket.connected) socket.connect()
  return socket
}

/** Komponen terakhir yang memakai namespace selesai → koneksi ditutup. */
export function releaseSocket(namespace) {
  const count = (users.get(namespace) ?? 1) - 1
  users.set(namespace, count)
  if (count === 0) sockets.get(namespace)?.disconnect()
}

/** Dipanggil saat logout: koneksi lama membawa token pengguna sebelumnya. */
export function disconnectAll() {
  for (const socket of sockets.values()) socket.disconnect()
}
