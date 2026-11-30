import client, { unwrap } from './client'

// Semua endpoint autentikasi. Bila bentuk respons BE berbeda dari
// docs/KONTRAK-API.md, sesuaikan di berkas ini saja.

/** @returns {Promise<{ token: string, user: { id: number, name: string, role: string } }>} */
export async function login(email, password) {
  return unwrap(await client.post('/auth/login', { email, password }))
}

/**
 * Pengguna yang sedang login.
 * @returns {Promise<{ id: number, name: string, role: string, permissions?: string[] }>}
 */
export async function me() {
  return unwrap(await client.get('/auth/me'))
}

/** Cabut keluarga refresh token dan hapus cookie pada browser ini. */
export async function logout() {
  await client.post('/auth/logout')
}
