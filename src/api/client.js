import axios from 'axios'
import { useAuthStore } from '../stores/auth'
import { normalizeError } from './errors'

// Alamat server dibaca dari berkas .env. Bila kosong, pakai port BE lokal.
// API tiruan dan BE sungguhan sama-sama memakai port 3000, jadi berpindah
// ke BE cukup dengan mengganti VITE_API_URL. Socket.IO memakai alamat yang sama.
export const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:3000'

// Satu instance Axios untuk seluruh aplikasi, supaya alamat server,
// token, dan penanganan error cukup diatur di satu tempat.
// Tanpa withCredentials: BE tidak memakai cookie, token dikirim lewat header.
const client = axios.create({
  baseURL: `${API_URL}/api/v1`,
  timeout: 15000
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

// TOKEN_EXPIRED dan USER_INACTIVE dikirim BE sungguhan (akun dinonaktifkan
// admin saat masih login); API tiruan hanya mengirim dua kode pertama
const SESSION_ENDED = ['UNAUTHENTICATED', 'TOKEN_INVALID', 'TOKEN_EXPIRED', 'USER_INACTIVE']

client.interceptors.response.use(
  response => response,
  (error) => {
    const apiError = normalizeError(error)

    // 401 dari /auth/login (INVALID_CREDENTIALS) cukup ditampilkan di form.
    // 401 lain berarti token habis: tidak ada refresh token, jadi login ulang.
    if (apiError.status === 401 && SESSION_ENDED.includes(apiError.code)) {
      handleExpiredSession()
    }

    // 403 sengaja tidak dialihkan: halaman yang menangkap error ini
    // menampilkan toast "Anda tidak berhak melakukan aksi ini"
    return Promise.reject(apiError)
  }
)

export default client
