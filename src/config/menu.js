// Definisi menu sidebar beserta izin yang dibutuhkan untuk melihatnya.
// Menu tanpa `permission` tampil untuk semua pengguna yang sudah login.
//
// PENTING: menu hanya menyembunyikan tautan. Yang benar-benar menjaga halaman
// adalah meta.permission di definePage() setiap halaman (diperiksa
// router/guards.js), jadi isi keduanya dengan izin yang sama.

export const menuItems = [
  { label: 'Beranda', icon: 'i-lucide-house', to: '/' },
  { label: 'Operator Playground', icon: 'i-lucide-hand', to: '/playground', permission: 'production:operate' },
  { label: 'Work order', icon: 'i-lucide-clipboard-list', to: '/work-orders', permission: 'workorder:read' },
  { label: 'Rencana bulanan', icon: 'i-lucide-calendar-range', to: '/plans/upload', permission: 'workorder:write' },
  { label: 'Andon', icon: 'i-lucide-monitor', to: '/andon', permission: 'andon:read' },
  {
    label: 'Analitik',
    icon: 'i-lucide-chart-column',
    children: [
      { label: 'Produktivitas', to: '/analytics/productivity', permission: 'analytics:read' },
      { label: 'Pareto defect', to: '/analytics/defects', permission: 'analytics:read' },
      { label: 'Downtime', to: '/analytics/downtime', permission: 'analytics:read' },
      { label: 'OEE', to: '/analytics/oee', permission: 'analytics:read' }
    ]
  },
  {
    label: 'Masterdata',
    icon: 'i-lucide-database',
    defaultOpen: true,
    children: [
      { label: 'Role', to: '/masterdata/roles', permission: 'masterdata:read' },
      { label: 'User', to: '/masterdata/users', permission: 'user:read' },
      { label: 'Shift', to: '/masterdata/shifts', permission: 'masterdata:read' },
      { label: 'Mesin', to: '/masterdata/machines', permission: 'masterdata:read' },
      { label: 'Item', to: '/masterdata/items', permission: 'masterdata:read' },
      { label: 'Abnormality', to: '/masterdata/abnormalities', permission: 'masterdata:read' },
      { label: 'Setup Produksi', to: '/masterdata/production-setups', permission: 'masterdata:read' },
      { label: 'Defect', to: '/masterdata/defects', permission: 'masterdata:read' }
    ]
  },
  {
    label: 'Contoh',
    icon: 'i-lucide-flask-conical',
    children: [
      { label: 'Galeri grafik', to: '/contoh/grafik' },
      { label: 'Antrean event', to: '/contoh/antrean', permission: 'production:operate' }
    ]
  }
]

/**
 * Menu yang boleh dilihat pengguna, termasuk submenu.
 * `can` adalah fungsi pemeriksa izin, biasanya auth.can dari store auth.
 * Grup yang semua submenunya tersaring ikut disembunyikan.
 */
export function filterMenu(can, items = menuItems) {
  return items
    .filter(item => !item.permission || can(item.permission))
    .map((item) => {
      // Salin supaya menuItems asli tidak ikut berubah, lalu buang
      // `permission` yang tidak dibutuhkan UNavigationMenu
      const copy = { ...item }
      delete copy.permission
      if (copy.children) copy.children = filterMenu(can, copy.children)
      return copy
    })
    .filter(item => !item.children || item.children.length > 0)
}
