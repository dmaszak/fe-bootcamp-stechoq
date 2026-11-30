import axios from 'axios'
import { useAuthStore } from '../stores/auth'
import { normalizeError } from './errors'

// Alamat server dibaca dari berkas .env. Bila kosong, pakai port BE lokal.
// API tiruan dan BE sungguhan sama-sama memakai port 3000, jadi berpindah
// ke BE cukup dengan mengganti VITE_API_URL. Socket.IO memakai alamat yang sama.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

// Satu instance Axios untuk seluruh aplikasi, supaya alamat server,
// token, dan penanganan error cukup diatur di satu tempat.
// Cookie httpOnly hanya dikirim ke endpoint autentikasi di BE.
const client = axios.create({
  baseURL: `${API_URL}/api/v1`,
  timeout: 15000,
  withCredentials: true
})

// Router dipasang dari main.ts. Tidak diimpor langsung supaya berkas ini
// tidak bergantung pada urutan pembuatan router.
let router = null

export function setRouter(instance) {
  router = instance
}

/**
 * Token habis atau tidak valid: keluarkan pengguna lalu arahkan ke login,
 * sambil mengingat halaman asal agar bisa kembali setelah login.
 * Dipakai juga oleh realtime/socket.js.
 */
export function handleExpiredSession() {
  useAuthStore().logout('expired')

  if (!router) return
  const current = router.currentRoute.value
  if (current.path === '/login') return
  router.push({ path: '/login', query: { redirect: current.fullPath } })
}

// ---------------------------------------------------------------------------
// Membuka amplop respons BE { data, meta }
// ---------------------------------------------------------------------------

/** Detail, buat, dan ubah: kembalikan objeknya langsung. */
export function unwrap(response) {
  return response.data.data
}

/** Daftar: kembalikan { rows, meta } dengan meta = { page, limit, total }. */
export function unwrapList(response) {
  return { rows: response.data.data, meta: response.data.meta }
}

// ---------------------------------------------------------------------------
// Interceptor
// ---------------------------------------------------------------------------

client.interceptors.request.use((config) => {
  const auth = useAuthStore()
  if (auth.token) {
    config.headers.Authorization = `Bearer ${auth.token}`
  }
  return config
})

const SESSION_ENDED = ['UNAUTHENTICATED', 'TOKEN_INVALID', 'TOKEN_EXPIRED', 'USER_INACTIVE']
const sessionClient = axios.create(client.defaults)
let refreshing = null

// Semua request yang memakai token lama berbagi satu rotasi cookie.
export async function refreshSession(expiredToken) {
  const auth = useAuthStore()
  if (!auth.token) return false
  if (auth.token !== expiredToken) return true
  if (!refreshing) {
    refreshing = sessionClient.post('/auth/refresh')
      .then((response) => {
        if (auth.token !== expiredToken) return false
        auth.setToken(unwrap(response).accessToken)
        return true
      })
      .finally(() => { refreshing = null })
  }
  return refreshing
}

client.interceptors.response.use(
  response => response,
  async (error) => {
    const apiError = normalizeError(error)
    const request = error.config
    if (apiError.status === 401 && apiError.code === 'TOKEN_EXPIRED' && request && !request._retry) {
      const expiredToken = request.headers.Authorization?.slice(7)
      request._retry = true
      try {
        if (await refreshSession(expiredToken)) return client(request)
      } catch (refreshError) {
        if (!refreshError.response || refreshError.response.status >= 500) {
          return Promise.reject(normalizeError(refreshError))
        }
      }
    }

    if (apiError.status === 401 && SESSION_ENDED.includes(apiError.code)) {
      const sent = request?.headers?.Authorization
      if (sent === `Bearer ${useAuthStore().token}`) handleExpiredSession()
    }
    return Promise.reject(apiError)
  }
)

export default client
