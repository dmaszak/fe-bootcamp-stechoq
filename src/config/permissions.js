// Peta peran → izin, disalin dari usulan seeder BE (Modul Ajar Backend P5 dan P9).
//
// Halaman dan tombol TIDAK memeriksa nama peran, tetapi izin berbentuk
// 'modul:aksi'. Dengan begitu, bila BE menambah peran baru atau memindahkan
// izin, cukup data ini (atau respons /auth/me) yang berubah.
//
// Peta ini hanya CADANGAN: izin diutamakan dari field `permissions` pada
// respons GET /auth/me. Bila BE sudah mengirimkannya, berkas ini boleh
// dihapus (lihat docs/KEPUTUSAN.md, keputusan terbuka #2).
//
// Server tiruan (mock/server.cjs) membaca berkas yang sama, jadi isi FE dan
// mock tidak mungkin berbeda. Karena itu berkas ini tidak boleh mengimpor apa pun.

export const ROLE_PERMISSIONS = {
  Operator: [
    'masterdata:read',
    'workorder:read', // BE hanya mengirim work order mesin yang dipegang operator
    'production:operate'
  ],
  Supervisor: [
    'masterdata:read',
    'workorder:read',
    'workorder:write',
    'workorder:approve',
    'workorder:read_all',
    'analytics:read',
    'andon:read' // asumsi: modul BE baru menyebut Display untuk andon:read
  ],
  Admin: [
    'masterdata:read',
    'masterdata:write',
    'user:read',
    'workorder:read',
    'workorder:write',
    'workorder:approve',
    'workorder:read_all',
    'analytics:read',
    'andon:read' // asumsi, sama seperti Supervisor
  ],
  Display: [
    'andon:read'
  ]
}

/** Izin untuk satu peran; peran yang tidak dikenal tidak punya izin apa pun. */
export function permissionsForRole(role) {
  return ROLE_PERMISSIONS[role] ?? []
}
