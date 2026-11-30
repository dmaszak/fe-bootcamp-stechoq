import { io } from 'socket.io-client'
import { API_URL, handleExpiredSession, refreshSession } from '../api/client'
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
  let connectionToken = null
  const socket = io(`${API_URL}${namespace}`, {
    // Bentuk fungsi: dibaca ulang setiap kali menyambung (termasuk reconnect),
    // sehingga selalu memakai token terbaru setelah login ulang
    auth: (callback) => {
      connectionToken = useAuthStore().token
      callback({ token: connectionToken })
    },
    // Baru tersambung saat ada halaman yang memakainya
    autoConnect: false
  })

  socket.on('connect_error', async (error) => {
    const expiredToken = connectionToken
    if (error.message === 'TOKEN_EXPIRED') {
      try {
        if (await refreshSession(expiredToken)) {
          if (users.get(namespace) > 0) socket.connect()
          return
        }
      } catch (refreshError) {
        if (!refreshError.response || refreshError.response.status >= 500) return
      }
    }
    if (SESSION_ENDED.includes(error.message) && useAuthStore().token === expiredToken) {
      handleExpiredSession()
    }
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
