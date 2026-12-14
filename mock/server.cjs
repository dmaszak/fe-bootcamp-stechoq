/*
 * API tiruan sesuai kontrak Modul Ajar Backend (lihat docs/KONTRAK-API.md).
 *
 * Satu proses di port 3000, sama dengan BE, berisi:
 *   - REST di /api/v1: json-server 0.17.4 sebagai modul, ditambah login JWT,
 *     pemeriksaan izin, amplop { data, meta }, dan error { error: { code, message, details } }
 *   - Socket.IO namespace /production (mock/production.cjs) dan /andon (mock/andon.cjs)
 *
 * Variabel lingkungan (semuanya opsional):
 *   MOCK_PORT=3001       port API tiruan (bawaan 3000)
 *   MOCK_TOKEN_TTL=60     umur token dalam detik (bawaan 28800 = 8 jam)
 *   MOCK_DROP_ACK=0.2     20% ack /production sengaja tidak dikirim setelah data tersimpan
 *   MOCK_AUTO_SHOOT=1     simulator otomatis untuk MC-03
 *   MOCK_DELAY=0          jeda buatan setiap permintaan REST (bawaan 300 ms)
 *   MOCK_PORT=3100        port lain bila 3000 dipakai BE lokal (bawaan 3000)
 *
 * Hanya untuk belajar: kata sandi disimpan apa adanya dan kunci token tertulis di kode.
 */
const fs = require('node:fs')
const path = require('node:path')
const http = require('node:http')
const crypto = require('node:crypto')
const jsonServer = require('json-server')
const { Server } = require('socket.io')
const { z } = require('zod')
const multer = require('multer')
const { FileError, readRows, validateRows } = require('./monthlyPlans.cjs')
const setupProduction = require('./production.cjs')
const setupAndon = require('./andon.cjs')

// Sama dengan port BE. MOCK_PORT hanya untuk menjalankan mock berdampingan dengan BE lokal.
const PORT = Number(process.env.MOCK_PORT ?? 3000)
const ALLOWED_ORIGIN = 'http://localhost:5173'
const TOKEN_TTL_S = Number(process.env.MOCK_TOKEN_TTL ?? 28800)
const DROP_ACK_RATE = Number(process.env.MOCK_DROP_ACK ?? 0)
const AUTO_SHOOT = process.env.MOCK_AUTO_SHOOT === '1'
const DELAY_MS = Number(process.env.MOCK_DELAY ?? 300)
const TOKEN_SECRET = 'rahasia-server-tiruan'

// db.json adalah data awal yang disimpan di Git. Perubahan ditulis ke
// salinannya, db.runtime.json (di-.gitignore), supaya data awal tetap bersih.
// Jalankan `pnpm mock:reset` untuk kembali ke data awal.
const SEED_FILE = path.join(__dirname, 'db.json')
const RUNTIME_FILE = process.env.MOCK_DB_FILE ?? path.join(__dirname, 'db.runtime.json')
if (!fs.existsSync(RUNTIME_FILE)) fs.copyFileSync(SEED_FILE, RUNTIME_FILE)

const router = jsonServer.router(RUNTIME_FILE)
const db = router.db
// Data yang dibuat sebelum P05 tetap dapat ditampilkan dan diubah.
const legacyDefaults = {
  roles: () => ({ isActive: true }),
  users: row => ({ nik: `LEGACY-${row.id}` }),
  machines: () => ({ itemIds: [] }),
  abnormalities: () => ({ causeGroup: 'MACHINE' }),
  productionSetups: () => ({ standardMinutes: 15 }),
  defects: () => ({ action: 'SCRAP' })
}
const seed = JSON.parse(fs.readFileSync(SEED_FILE, 'utf8'))
for (const [collection, defaults] of Object.entries(legacyDefaults)) {
  const rows = db.get(collection).value()
  const normalized = rows.map((row) => {
    const initial = seed[collection].find(item => item.id === row.id)
    const missing = Object.entries(defaults(row)).filter(([field]) => row[field] == null)
    return { ...row, ...Object.fromEntries(missing.map(([field, value]) => [field, initial?.[field] ?? value])) }
  })
  if (JSON.stringify(rows) !== JSON.stringify(normalized)) db.set(collection, normalized).write()
}

// ---------------------------------------------------------------------------
// Error dan respons
// ---------------------------------------------------------------------------

const MESSAGES = {
  UNAUTHENTICATED: 'Silakan masuk terlebih dahulu',
  TOKEN_INVALID: 'Sesi berakhir, silakan masuk lagi',
  FORBIDDEN: 'Anda tidak berhak melakukan aksi ini',
  NOT_FOUND: 'Data tidak ditemukan',
  VALIDATION_ERROR: 'Data tidak valid'
}

function sendError(res, status, code, message = MESSAGES[code], details = null) {
  res.status(status).json({ error: { code, message, details } })
}

// Isu Zod dikirim apa adanya di `details`, sama seperti BE
function zodDetails(error) {
  return error.issues.map(issue => ({ path: issue.path, message: issue.message, code: issue.code }))
}

function validate(schema, body, res) {
  const result = schema.safeParse(body ?? {})
  if (!result.success) {
    sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, zodDetails(result.error))
    return null
  }
  return result.data
}

// ---------------------------------------------------------------------------
// Token (bentuk JWT HS256 sederhana)
// ---------------------------------------------------------------------------
// Token tidak disimpan di server, jadi tetap berlaku setelah mock dinyalakan
// ulang. Ini penting agar layar Andon bisa tersambung lagi tanpa login ulang.

const base64url = value => Buffer.from(JSON.stringify(value)).toString('base64url')
const signature = data => crypto.createHmac('sha256', TOKEN_SECRET).update(data).digest('base64url')

function signToken(user) {
  const now = Math.floor(Date.now() / 1000)
  const data = `${base64url({ alg: 'HS256', typ: 'JWT' })}.${base64url({ sub: user.id, iat: now, exp: now + TOKEN_TTL_S })}`
  return `${data}.${signature(data)}`
}

// Melempar Error dengan message = kode error, dipakai REST dan socket
function authenticate(token, { permissions }) {
  if (!token) throw new Error('UNAUTHENTICATED')

  const [header, payload, sig] = String(token).split('.')
  if (!sig || signature(`${header}.${payload}`) !== sig) throw new Error('TOKEN_INVALID')

  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
  if (claims.exp * 1000 < Date.now()) throw new Error('TOKEN_INVALID')

  const user = db.get('users').find({ id: claims.sub }).value()
  if (!user || !user.isActive) throw new Error('TOKEN_INVALID')

  const roleRecord = db.get('roles').find({ id: user.roleId }).value()
  if (!roleRecord || roleRecord.isActive === false) throw new Error('TOKEN_INVALID')
  const role = roleRecord.name
  return {
    id: user.id,
    name: user.name,
    role,
    machineIds: user.machineIds ?? [],
    permissions: permissions(role)
  }
}

// ---------------------------------------------------------------------------
// Shift
// ---------------------------------------------------------------------------

const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/
const MINUTES_PER_DAY = 1440

function timeToMinutes(time) {
  const [hours, minutes] = time.split(':').map(Number)
  return hours * 60 + minutes
}

function shiftDuration(startTime, endTime) {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime)
  return diff < 0 ? diff + MINUTES_PER_DAY : diff
}

const shiftSchema = z.object({
  name: z.string({ error: 'Nama shift wajib diisi' }).trim().min(1, 'Nama shift wajib diisi'),
  startTime: z.string({ error: 'Jam mulai wajib diisi' }).regex(TIME_PATTERN, 'Format jam harus HH:mm'),
  endTime: z.string({ error: 'Jam selesai wajib diisi' }).regex(TIME_PATTERN, 'Format jam harus HH:mm'),
  breakMinutes: z.number({ error: 'Istirahat wajib diisi' }).int('Harus bilangan bulat').min(0, 'Istirahat minimal 0 menit'),
  isActive: z.boolean().default(true)
}).superRefine((shift, ctx) => {
  if (shift.startTime === shift.endTime) {
    ctx.addIssue({ code: 'custom', path: ['endTime'], message: 'Jam selesai tidak boleh sama dengan jam mulai' })
  } else if (shift.breakMinutes >= shiftDuration(shift.startTime, shift.endTime)) {
    ctx.addIssue({ code: 'custom', path: ['breakMinutes'], message: 'Istirahat harus lebih singkat dari durasi shift' })
  }
})

// Jam shift berulang setiap hari, jadi rentangnya dibandingkan pada lingkaran
// 24 jam: shift 22:00–06:00 juga dibandingkan dengan hari sebelum dan sesudahnya
function shiftsOverlap(a, b) {
  const aStart = timeToMinutes(a.startTime)
  const aEnd = aStart + shiftDuration(a.startTime, a.endTime)
  const bStart = timeToMinutes(b.startTime)
  const bEnd = bStart + shiftDuration(b.startTime, b.endTime)
  return [-MINUTES_PER_DAY, 0, MINUTES_PER_DAY].some(offset => aStart < bEnd + offset && bStart + offset < aEnd)
}

// Aturan yang butuh data lain dijawab 409 dengan kode khusus
function shiftConflict(shift, selfId) {
  const others = db.get('shifts').filter(other => other.id !== selfId).value()

  if (others.some(other => other.name.trim().toLowerCase() === shift.name.toLowerCase())) {
    return { code: 'SHIFT_NAME_TAKEN', message: `Nama shift "${shift.name}" sudah dipakai` }
  }
  // Shift nonaktif tidak dianggap bentrok
  const clash = shift.isActive && others.find(other => other.isActive && shiftsOverlap(shift, other))
  if (clash) {
    return {
      code: 'SHIFT_OVERLAP',
      message: `Jam shift bertumpang tindih dengan shift ${clash.name} (${clash.startTime}–${clash.endTime})`
    }
  }
  return null
}

// ---------------------------------------------------------------------------
// Laporan tiruan
// ---------------------------------------------------------------------------

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_RANGE_DAYS = 92

function parseIds(value) {
  if (value === undefined || value === '') return []
  return String(value).split(',').map(Number)
}

function parseReportFilter(query) {
  const { from, to, groupBy = 'day' } = query
  if (!DATE_PATTERN.test(from ?? '') || !DATE_PATTERN.test(to ?? '')) {
    return { error: 'Parameter from dan to wajib berformat YYYY-MM-DD' }
  }
  const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1
  if (Number.isNaN(days) || days < 1) return { error: 'Tanggal akhir tidak boleh sebelum tanggal awal' }
  if (days > MAX_RANGE_DAYS) return { error: `Rentang tanggal maksimal ${MAX_RANGE_DAYS} hari` }
  if (!['day', 'shift'].includes(groupBy)) return { error: 'groupBy harus day atau shift' }

  const filter = {
    from,
    to,
    machineIds: parseIds(query.machineIds),
    shiftIds: parseIds(query.shiftIds),
    itemIds: parseIds(query.itemIds),
    groupBy
  }
  if ([...filter.machineIds, ...filter.shiftIds, ...filter.itemIds].some(id => !Number.isInteger(id))) {
    return { error: 'ID pada machineIds, shiftIds, dan itemIds harus angka dipisah koma' }
  }
  return { filter }
}

// Angka acak yang selalu sama untuk masukan yang sama, agar laporan stabil
function seeded(text) {
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) % 100_003
  return hash
}

function productivityRow(key, scale) {
  const seed = seeded(key)
  // Hari Minggu tanpa produksi: rasio tidak bisa dihitung
  if (new Date(`${key.slice(0, 10)}T00:00:00Z`).getUTCDay() === 0) {
    return { planQty: 0, output: 0, okQty: 0, ngQty: 0, okRatio: null, achievementRatio: null, insufficientData: true }
  }
  const planQty = Math.round(2400 * scale)
  const output = Math.round((1900 + (seed % 600)) * scale)
  const ngQty = Math.round((seed % 45) * scale)
  return {
    planQty,
    output,
    okQty: output - ngQty,
    ngQty,
    okRatio: (output - ngQty) / output,
    achievementRatio: output / planQty,
    insufficientData: false
  }
}

function sumRows(rows) {
  const total = rows.reduce((sum, row) => ({
    planQty: sum.planQty + row.planQty,
    output: sum.output + row.output,
    okQty: sum.okQty + row.okQty,
    ngQty: sum.ngQty + row.ngQty
  }), { planQty: 0, output: 0, okQty: 0, ngQty: 0 })
  const insufficientData = total.output === 0
  return {
    ...total,
    okRatio: insufficientData ? null : total.okQty / total.output,
    achievementRatio: total.planQty === 0 ? null : total.output / total.planQty,
    insufficientData
  }
}

function productivityReport(filter) {
  const machineCount = filter.machineIds.length || db.get('machines').filter({ isActive: true }).size().value()
  const shifts = db.get('shifts').filter(shift => shift.isActive && (filter.shiftIds.length === 0 || filter.shiftIds.includes(shift.id))).value()
  const series = []

  for (let time = Date.parse(filter.from); time <= Date.parse(filter.to); time += 86_400_000) {
    const date = new Date(time).toISOString().slice(0, 10)
    if (filter.groupBy === 'day') {
      series.push({ productionDate: date, ...productivityRow(date, machineCount) })
    } else {
      for (const shift of shifts) {
        series.push({ productionDate: date, shiftId: shift.id, shiftName: shift.name, ...productivityRow(`${date}-${shift.id}`, machineCount / 2) })
      }
    }
  }
  return { summary: sumRows(series), series }
}

// ---------------------------------------------------------------------------
// Work order: bentuk data dan perpindahan status
// ---------------------------------------------------------------------------

function nextId(collection) {
  return (db.get(collection).maxBy('id').value()?.id ?? 0) + 1
}

// Bentuk work order dengan mesin, item, dan shift (lihat KONTRAK-API.md bagian 4)
function presentWorkOrder(workOrder) {
  const machine = db.get('machines').find({ id: workOrder.machineId }).value()
  const item = db.get('items').find({ id: workOrder.itemId }).value()
  const shift = workOrder.shiftId ? db.get('shifts').find({ id: workOrder.shiftId }).value() : null
  return {
    ...workOrder,
    machine: machine ? { id: machine.id, code: machine.code, name: machine.name } : null,
    item: item ? { id: item.id, partNumber: item.partNumber, partName: item.partName, plannedCtSec: item.plannedCtSec } : null,
    shift: shift ? { id: shift.id, name: shift.name, startTime: shift.startTime, endTime: shift.endTime } : null
  }
}

function addHistory(workOrderId, action, fromStatus, toStatus, userId, reason = null) {
  db.get('workOrderHistory').push({
    id: nextId('workOrderHistory'),
    workOrderId,
    action,
    fromStatus,
    toStatus,
    reason,
    userId: userId ?? null,
    createdAt: new Date().toISOString()
  }).write()
}

/** Ubah status satu WO dan catat riwayatnya. */
function transitionWorkOrder(workOrder, toStatus, action, userId, reason = null) {
  const fromStatus = workOrder.status
  const updated = db.get('workOrders').find({ id: workOrder.id }).assign({
    status: toStatus,
    // Alasan hanya untuk tolak dan batal; aksi lain mengosongkannya
    statusReason: reason,
    updatedAt: new Date().toISOString()
  }).write()
  addHistory(workOrder.id, action, fromStatus, toStatus, userId, reason)
  return updated
}

// Nomor WO PROD-YYYYMMDD-NNNN, berurutan per tanggal produksi
function nextWorkOrderNumber(productionDate) {
  const prefix = `PROD-${productionDate.replaceAll('-', '')}-`
  const last = db.get('workOrders')
    .filter(row => row.number.startsWith(prefix))
    .map(row => Number(row.number.slice(prefix.length)))
    .max()
    .value()
  return `${prefix}${String((Number.isFinite(last) ? last : 0) + 1).padStart(4, '0')}`
}

function createWorkOrder(fields, action, userId) {
  const now = new Date().toISOString()
  const workOrder = {
    id: nextId('workOrders'),
    number: nextWorkOrderNumber(fields.productionDate),
    productionDate: fields.productionDate,
    shiftId: fields.shiftId,
    machineId: fields.machineId,
    itemId: fields.itemId,
    monthlyPlanId: fields.monthlyPlanId ?? null,
    planQty: fields.planQty,
    plannedCtSec: fields.plannedCtSec,
    plannedDandoriMin: fields.plannedDandoriMin ?? 0,
    status: 'DRAFT',
    statusReason: null,
    createdAt: now,
    updatedAt: now
  }
  db.get('workOrders').push(workOrder).write()
  addHistory(workOrder.id, action, null, 'DRAFT', userId)
  return workOrder
}

// Tabel perpindahan status milik server. Sengaja TIDAK membaca
// src/config/workOrder.js: server yang menentukan, FE hanya menyalin.
const WO_TRANSITIONS = {
  submit: { from: ['DRAFT'], to: 'WAITING_APPROVAL', permission: 'workorder:write', history: 'SUBMIT', verb: 'diajukan' },
  approve: { from: ['WAITING_APPROVAL'], to: 'APPROVED', permission: 'workorder:approve', history: 'APPROVE', verb: 'disetujui' },
  reject: { from: ['WAITING_APPROVAL'], to: 'REJECTED', permission: 'workorder:approve', history: 'REJECT', verb: 'ditolak', needsReason: true },
  cancel: { from: ['DRAFT', 'WAITING_APPROVAL', 'APPROVED', 'IN_PROGRESS'], to: 'CANCELLED', permission: 'workorder:approve', history: 'CANCEL', verb: 'dibatalkan', needsReason: true }
}

const WO_STATUS_LABELS = {
  DRAFT: 'Draft',
  WAITING_APPROVAL: 'Menunggu persetujuan',
  APPROVED: 'Disetujui',
  REJECTED: 'Ditolak',
  IN_PROGRESS: 'Berjalan',
  FINISHED: 'Selesai',
  CANCELLED: 'Dibatalkan'
}

// ---------------------------------------------------------------------------
// Aplikasi HTTP
// ---------------------------------------------------------------------------

async function main() {
  // Peta izin diambil dari berkas FE yang sama (modul ES), supaya mock dan FE
  // tidak mungkin berbeda. Impor dinamis dipakai karena berkas ini CommonJS.
  const { MASTERDATA_CONFIG } = await import('../src/config/masterdata.js')
  const { permissionsForRole } = await import('../src/config/permissions.js')
  const auth = token => authenticate(token, { permissions: permissionsForRole })

  const app = jsonServer.create()
  const api = jsonServer.create()

  // CORS untuk aplikasi Vite dengan konfigurasi Axios yang sama seperti BE
  app.use((req, res, next) => {
    if (req.headers.origin === ALLOWED_ORIGIN) {
      res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN)
      res.setHeader('Access-Control-Allow-Credentials', 'true')
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, PUT, DELETE, OPTIONS')
      res.setHeader('Vary', 'Origin')
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204)
    next()
  })
  // noCors: CORS sudah diatur di atas; static diarahkan ke folder yang tidak ada
  app.use(jsonServer.defaults({ noCors: true, static: path.join(__dirname, 'static') }))
  app.use(jsonServer.bodyParser)

  // Socket.IO dipasang di server HTTP yang sama dengan REST
  const httpServer = http.createServer(app)
  const io = new Server(httpServer, { cors: { origin: ALLOWED_ORIGIN } })

  // Kode mesin yang Playground-nya sedang tersambung, dipakai bersama
  // /production (yang mengisi) dan /andon (yang membaca)
  const connectedMachines = new Set()
  const andon = setupAndon({ io, db, auth, connectedMachines })
  const production = setupProduction({
    io, db, auth, andon, connectedMachines, dropAckRate: DROP_ACK_RATE,
    workOrders: { present: presentWorkOrder, transition: transitionWorkOrder }
  })

  // Khusus demo, di luar kontrak: jumlah Shoot yang tersimpan per sesi
  app.get('/__mock/cycles', (req, res) => {
    const shiftSessionId = Number(req.query.shiftSessionId)
    const rows = db.get('cycles').filter(row => !shiftSessionId || row.shiftSessionId === shiftSessionId).value()
    res.json({ data: rows, meta: { total: rows.length } })
  })

  app.use('/api/v1', (req, res, next) => setTimeout(next, DELAY_MS), api)

  // -------------------------------------------------------------------------
  // Auth
  // -------------------------------------------------------------------------

  const loginSchema = z.object({
    email: z.email('Masukkan email yang valid'),
    password: z.string({ error: 'Kata sandi wajib diisi' }).min(1, 'Kata sandi wajib diisi')
  })

  api.post('/auth/login', (req, res) => {
    const body = validate(loginSchema, req.body, res)
    if (!body) return

    const user = db.get('users').find({ email: body.email.toLowerCase() }).value()
    const role = user && db.get('roles').find({ id: user.roleId }).value()
    if (!user || user.password !== body.password || !user.isActive || !role || role.isActive === false) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah')
    }
    res.json({ data: { token: signToken(user), user: { id: user.id, name: user.name, role: role.name } } })
  })

  api.post('/auth/logout', (_req, res) => res.sendStatus(204))

  // Semua rute di bawah ini wajib membawa token yang masih berlaku
  api.use((req, res, next) => {
    const header = req.headers.authorization ?? ''
    try {
      req.user = auth(header.startsWith('Bearer ') ? header.slice(7) : null)
      next()
    } catch (error) {
      sendError(res, 401, error.message)
    }
  })

  const requirePermission = (...anyOf) => (req, res, next) => {
    if (anyOf.some(permission => req.user.permissions.includes(permission))) return next()
    sendError(res, 403, 'FORBIDDEN')
  }

  // `permissions` adalah usulan ke BE; FE tetap punya cadangan bila tidak ada
  api.get('/auth/me', (req, res) => {
    const { id, name, role, permissions } = req.user
    res.json({ data: { id, name, role, permissions } })
  })

  // -------------------------------------------------------------------------
  // Shift (validasi dan bentrok data)
  // -------------------------------------------------------------------------

  api.post('/shifts', requirePermission('masterdata:write'), (req, res, next) => {
    const shift = validate(shiftSchema, req.body, res)
    if (!shift) return
    const conflict = shiftConflict(shift)
    if (conflict) return sendError(res, 409, conflict.code, conflict.message)
    req.body = shift
    next()
  })

  const roleSchema = z.object({
    name: z.string().trim().min(1, 'Nama role wajib diisi'),
    description: z.string().trim().max(200).nullish(),
    isActive: z.boolean().default(true)
  })

  api.post('/roles', requirePermission('masterdata:write'), (req, res, next) => {
    const role = validate(roleSchema, req.body, res)
    if (!role) return
    const exists = db.get('roles').find(row => row.name.toLowerCase() === role.name.toLowerCase()).value()
    if (exists) return sendError(res, 409, 'ROLE_NAME_TAKEN', 'Nama role sudah digunakan')
    req.body = role
    next()
  })

  api.patch('/roles/:id', requirePermission('masterdata:write'), (req, res, next) => {
    const id = Number(req.params.id)
    const current = db.get('roles').find({ id }).value()
    if (!current) return sendError(res, 404, 'NOT_FOUND', 'Role tidak ditemukan')

    const role = validate(roleSchema, { ...current, ...req.body }, res)
    if (!role) return
    const exists = db.get('roles').find(row => row.id !== id && row.name.toLowerCase() === role.name.toLowerCase()).value()
    if (exists) return sendError(res, 409, 'ROLE_NAME_TAKEN', 'Nama role sudah digunakan')
    if (current.isActive !== false && !role.isActive) {
      const assigned = db.get('users').find({ roleId: id, isActive: true }).value()
      if (assigned) return sendError(res, 409, 'ROLE_IN_USE', 'Pindahkan atau nonaktifkan user dengan role ini terlebih dahulu')
    }
    req.body = role
    next()
  })

  const userSchema = z.object({
    nik: z.string().trim().regex(/^[A-Za-z0-9-]{1,20}$/, 'Format NIK tidak valid').transform(value => value.toUpperCase()),
    name: z.string().trim().min(1, 'Nama wajib diisi'),
    email: z.email('Masukkan email yang valid').transform(value => value.toLowerCase()),
    password: z.string().min(8, 'Kata sandi minimal 8 karakter'),
    roleId: z.number().int().positive('Role wajib dipilih'),
    machineIds: z.array(z.number().int().positive()),
    isActive: z.boolean().default(true)
  })
  const userUpdateSchema = userSchema.extend({
    password: z.string().min(8, 'Kata sandi minimal 8 karakter').optional()
  })

  function saveUser(req, res, next, current) {
    const user = validate(current ? userUpdateSchema : userSchema, { ...current, ...req.body }, res)
    if (!user) return
    const relations = [
      ['roleId', 'roles', [user.roleId]],
      ['machineIds', 'machines', user.machineIds]
    ]
    for (const [field, collection, ids] of relations) {
      if (ids.some(id => !db.get(collection).find({ id }).value())) {
        return sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, [
          { path: [field], message: 'Data rujukan tidak ditemukan' }
        ])
      }
    }
    const users = db.get('users').value().filter(row => row.id !== current?.id)
    if (users.some(row => row.nik.toUpperCase() === user.nik)) return sendError(res, 409, 'USER_NIK_TAKEN', 'NIK sudah digunakan')
    if (users.some(row => row.email.toLowerCase() === user.email)) return sendError(res, 409, 'USER_EMAIL_TAKEN', 'Email sudah digunakan')
    req.body = user
    next()
  }

  api.post('/users', requirePermission('masterdata:write'), (req, res, next) => saveUser(req, res, next))
  api.patch('/users/:id', requirePermission('masterdata:write'), (req, res, next) => {
    const current = db.get('users').find({ id: Number(req.params.id) }).value()
    if (!current) return sendError(res, 404, 'NOT_FOUND', 'User tidak ditemukan')
    saveUser(req, res, next, current)
  })

  const masters = [
    ['machines', 'machines', 'code', 'MACHINE_CODE_TAKEN'],
    ['items', 'items', 'partNumber', 'ITEM_PART_NUMBER_TAKEN'],
    ['abnormalities', 'abnormalities', 'code', 'ABNORMALITY_CODE_TAKEN'],
    ['production-setups', 'productionSetups', 'code', 'PRODUCTION_SETUP_CODE_TAKEN'],
    ['defects', 'defects', 'code', 'DEFECT_CODE_TAKEN']
  ]
  for (const [resource, collection, uniqueField, conflictCode] of masters) {
    const fields = MASTERDATA_CONFIG[resource].fields.map((field) => {
      if (field.options) return [field.key, z.enum(field.options)]
      if (field.type === 'multi-select') return [field.key, z.array(z.number().int()).default([])]
      if (field.type === 'number') {
        const number = z.number().positive()
        return [field.key, field.integer ? number.int() : number]
      }
      const value = z.string().trim().min(1)
      return [field.key, field.pattern ? value.regex(field.pattern) : value]
    })
    const schema = z.object({ ...Object.fromEntries(fields), isActive: z.boolean().default(true) })
    const save = (req, res, next) => {
      const id = Number(req.params.id)
      const current = id ? db.get(collection).find({ id }).value() : undefined
      if (req.method === 'PATCH' && !current) return sendError(res, 404, 'NOT_FOUND')
      const data = validate(schema, { ...current, ...req.body }, res)
      if (!data) return
      const duplicate = db.get(collection).some(row => row.id !== id && row[uniqueField].toLowerCase() === data[uniqueField].toLowerCase()).value()
      if (duplicate) return sendError(res, 409, conflictCode, `${data[uniqueField]} sudah digunakan`)
      if (data.itemIds?.some(itemId => !db.get('items').find({ id: itemId }).value())) {
        return sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, [
          { path: ['itemIds'], message: 'Ada item yang tidak ditemukan' }
        ])
      }
      req.body = data
      next()
    }
    api.post(`/${resource}`, requirePermission('masterdata:write'), save)
    api.patch(`/${resource}/:id`, requirePermission('masterdata:write'), save)
  }

  api.patch('/shifts/:id', requirePermission('masterdata:write'), (req, res, next) => {
    const id = Number(req.params.id)
    const current = db.get('shifts').find({ id }).value()
    if (!current) return sendError(res, 404, 'NOT_FOUND', 'Shift tidak ditemukan')

    // PATCH boleh mengirim sebagian field, jadi yang divalidasi hasil gabungannya.
    // Zod membuang field yang tidak ada di schema (termasuk id).
    const shift = validate(shiftSchema, { ...current, ...req.body }, res)
    if (!shift) return
    const conflict = shiftConflict(shift, id)
    if (conflict) return sendError(res, 409, conflict.code, conflict.message)
    req.body = shift
    next()
  })

  // -------------------------------------------------------------------------
  // Work order
  // -------------------------------------------------------------------------

  // Operator hanya melihat work order mesin yang dipegangnya
  function visibleWorkOrders(user) {
    return db.get('workOrders').filter(row => user.permissions.includes('workorder:read_all') || user.machineIds.includes(row.machineId))
  }

  const DATE_ONLY = z.string({ error: 'Tanggal produksi wajib diisi' }).regex(DATE_PATTERN, 'Tanggal produksi wajib berformat YYYY-MM-DD')

  api.get('/work-orders', requirePermission('workorder:read'), (req, res) => {
    const page = Math.max(Number(req.query.page) || 1, 1)
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100)
    const search = String(req.query.search ?? '').trim().toLowerCase()
    const rows = visibleWorkOrders(req.user)
      .filter(row => !req.query.status || row.status === req.query.status)
      .filter(row => !req.query.productionDate || row.productionDate === req.query.productionDate)
      .filter((row) => {
        if (!search) return true
        const { number, machine, item } = presentWorkOrder(row)
        return [number, machine?.code, machine?.name, item?.partNumber, item?.partName]
          .some(value => value?.toLowerCase().includes(search))
      })
      // Sama dengan BE: tanggal terbaru dulu, lalu nomor
      .orderBy(['productionDate', 'number'], ['desc', 'asc'])
      .value()
    res.json({
      data: rows.slice((page - 1) * limit, page * limit).map(presentWorkOrder),
      meta: { page, limit, total: rows.length }
    })
  })

  api.get('/work-orders/:id', requirePermission('workorder:read'), (req, res) => {
    const workOrder = visibleWorkOrders(req.user).find({ id: Number(req.params.id) }).value()
    if (!workOrder) return sendError(res, 404, 'NOT_FOUND', 'Work order tidak ditemukan')
    const history = db.get('workOrderHistory').filter({ workOrderId: workOrder.id }).sortBy('id').value()
      .map(({ userId, workOrderId: _workOrderId, ...entry }) => {
        const user = userId ? db.get('users').find({ id: userId }).value() : null
        return { ...entry, user: user ? { id: user.id, name: user.name } : null }
      })
    res.json({ data: { ...presentWorkOrder(workOrder), history } })
  })

  const workOrderSchema = z.object({
    productionDate: DATE_ONLY,
    shiftId: z.number({ error: 'Shift wajib dipilih' }).int(),
    machineId: z.number({ error: 'Mesin wajib dipilih' }).int(),
    itemId: z.number({ error: 'Part wajib dipilih' }).int(),
    planQty: z.number({ error: 'Rencana wajib diisi' }).int('Rencana harus bilangan bulat').min(1, 'Rencana minimal 1'),
    plannedCtSec: z.number().positive('CT harus lebih dari 0 detik').optional(),
    plannedDandoriMin: z.number().int('Dandori harus bilangan bulat').min(0, 'Dandori minimal 0 menit').optional()
  })

  api.post('/work-orders', requirePermission('workorder:write'), (req, res) => {
    const body = validate(workOrderSchema, req.body, res)
    if (!body) return

    // Rujukan masterdata tidak valid → VALIDATION_ERROR pada field terkait, sama dengan BE
    const issue = (field, message) => sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, [{ path: [field], message, code: 'custom' }])
    const machine = db.get('machines').find({ id: body.machineId, isActive: true }).value()
    if (!machine) return issue('machineId', 'Mesin tidak ditemukan atau nonaktif')
    const item = db.get('items').find({ id: body.itemId, isActive: true }).value()
    if (!item) return issue('itemId', 'Part tidak ditemukan atau nonaktif')
    if (!(machine.itemIds ?? []).includes(item.id)) return issue('itemId', `Part ${item.partNumber} tidak terdaftar di mesin ${machine.code}`)
    if (!db.get('shifts').find({ id: body.shiftId, isActive: true }).value()) return issue('shiftId', 'Shift tidak ditemukan atau nonaktif')

    const workOrder = createWorkOrder({ ...body, plannedCtSec: body.plannedCtSec ?? item.plannedCtSec }, 'CREATE', req.user.id)
    res.status(201).json({ data: presentWorkOrder(workOrder) })
  })

  api.post('/work-orders/generate', requirePermission('workorder:write'), (req, res) => {
    const body = validate(z.object({ productionDate: DATE_ONLY }), req.body, res)
    if (!body) return

    const plans = db.get('monthlyPlans').filter({ productionDate: body.productionDate }).sortBy(['machineId', 'shiftId']).value()
    const created = []
    let skipped = 0
    for (const plan of plans) {
      // Baris rencana yang sudah punya WO aktif tidak dibentuk lagi
      const exists = db.get('workOrders').find(row => row.productionDate === plan.productionDate && row.machineId === plan.machineId
        && row.shiftId === plan.shiftId && row.itemId === plan.itemId && !['REJECTED', 'CANCELLED'].includes(row.status)).value()
      if (exists) {
        skipped += 1
        continue
      }
      created.push(createWorkOrder({
        productionDate: plan.productionDate,
        shiftId: plan.shiftId,
        machineId: plan.machineId,
        itemId: plan.itemId,
        monthlyPlanId: plan.id,
        planQty: plan.plannedQty,
        plannedCtSec: plan.plannedCtSec,
        plannedDandoriMin: plan.plannedDandoriMin
      }, 'GENERATE', req.user.id))
    }
    res.status(201).json({ data: created.map(presentWorkOrder), meta: { created: created.length, skipped } })
  })

  // Aksi status: POST /work-orders/:id/submit|approve|reject|cancel
  api.post('/work-orders/:id/:action', (req, res) => {
    const transition = WO_TRANSITIONS[req.params.action]
    if (!transition) return sendError(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan')
    if (!req.user.permissions.includes(transition.permission)) return sendError(res, 403, 'FORBIDDEN')

    const workOrder = visibleWorkOrders(req.user).find({ id: Number(req.params.id) }).value()
    if (!workOrder) return sendError(res, 404, 'NOT_FOUND', 'Work order tidak ditemukan')

    // Alasan diperiksa sebelum status, sama dengan BE
    let reason = null
    if (transition.needsReason) {
      reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : ''
      if (!reason) return sendError(res, 400, 'REASON_REQUIRED', 'Alasan wajib diisi')
      if (reason.length > 500) {
        return sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, [{ path: ['reason'], message: 'Alasan maksimal 500 karakter', code: 'too_big' }])
      }
    }

    if (!transition.from.includes(workOrder.status)) {
      return sendError(res, 409, 'INVALID_TRANSITION',
        `Work order berstatus ${WO_STATUS_LABELS[workOrder.status] ?? workOrder.status} tidak bisa ${transition.verb}`,
        { status: workOrder.status, action: req.params.action })
    }

    // Membatalkan WO yang sedang berjalan sekaligus menutup sesi shift-nya
    if (req.params.action === 'cancel' && workOrder.status === 'IN_PROGRESS') {
      const open = db.get('shiftSessions').find({ workOrderId: workOrder.id, finishedAt: null }).value()
      if (open) production.finishSession(open, { userId: req.user.id, finishWorkOrder: false })
    }

    const updated = transitionWorkOrder(workOrder, transition.to, transition.history, req.user.id, reason)
    res.json({ data: presentWorkOrder(updated) })
  })

  // -------------------------------------------------------------------------
  // Rencana bulanan (unggah Excel dua langkah)
  // -------------------------------------------------------------------------

  const MAX_FILE_BYTES = 2 * 1024 * 1024
  const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES, files: 1 } }).single('file')
  const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/

  // Membaca multipart lalu memvalidasi berkas; hasilnya baris + error per baris
  function readPlanUpload(req, res, next) {
    upload(req, res, (error) => {
      if (error) {
        const message = error.code === 'LIMIT_FILE_SIZE' ? 'Ukuran berkas maksimal 2 MB' : 'Berkas tidak bisa dibaca; kirim satu berkas pada field "file"'
        return sendError(res, 400, 'INVALID_FILE', message)
      }
      const month = String(req.body?.month ?? '')
      const issues = []
      if (!req.file) issues.push({ path: ['file'], message: 'Berkas rencana wajib diunggah', code: 'custom' })
      if (!MONTH_PATTERN.test(month)) issues.push({ path: ['month'], message: 'Bulan wajib berformat YYYY-MM', code: 'custom' })
      if (issues.length) return sendError(res, 400, 'VALIDATION_ERROR', MESSAGES.VALIDATION_ERROR, issues)

      try {
        res.locals.month = month
        res.locals.rows = validateRows(readRows(req.file.buffer), month, db)
        next()
      } catch (err) {
        if (err instanceof FileError) return sendError(res, 400, 'INVALID_FILE', err.message)
        next(err)
      }
    })
  }

  // `resolved` hanya untuk penyimpanan, tidak dikirim ke FE
  const previewRow = ({ resolved: _resolved, ...row }) => row

  api.post('/monthly-plans/preview', requirePermission('workorder:write'), readPlanUpload, (req, res) => {
    const { rows, month } = res.locals
    res.json({
      data: rows.map(previewRow),
      meta: { month, total: rows.length, errorCount: rows.filter(row => row.errors.length > 0).length }
    })
  })

  api.post('/monthly-plans/commit', requirePermission('workorder:write'), readPlanUpload, (req, res) => {
    const { rows, month } = res.locals
    const invalid = rows.filter(row => row.errors.length > 0)
    if (invalid.length) {
      return sendError(res, 422, 'PLAN_HAS_ERRORS', `${invalid.length} baris bermasalah, tidak ada yang disimpan`, {
        errorCount: invalid.length,
        rows: invalid.map(({ line, errors }) => ({ line, errors }))
      })
    }

    // Semua atau tidak sama sekali: rencana lama bulan ini diganti seluruhnya.
    // WO yang sudah dibentuk dari rencana lama tetap ada, rujukannya dikosongkan.
    const inMonth = row => row.productionDate.startsWith(`${month}-`)
    const old = db.get('monthlyPlans').filter(inMonth).value()
    const oldIds = new Set(old.map(row => row.id))
    db.get('workOrders').filter(row => oldIds.has(row.monthlyPlanId)).each((row) => { row.monthlyPlanId = null }).value()
    db.get('monthlyPlans').remove(inMonth).write()

    let id = nextId('monthlyPlans')
    const now = new Date().toISOString()
    for (const row of rows) {
      db.get('monthlyPlans').push({
        id: id++,
        productionDate: row.date,
        ...row.resolved,
        plannedQty: row.plannedQty,
        plannedCtSec: row.plannedCtSec,
        plannedDandoriMin: row.plannedDandoriMin,
        createdAt: now
      }).value()
    }
    db.write()
    res.status(201).json({ data: { month, rowCount: rows.length, replacedCount: old.length } })
  })

  api.get('/monthly-plans', requirePermission('workorder:write'), (req, res) => {
    const page = Math.max(Number(req.query.page) || 1, 1)
    const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100)
    const month = String(req.query.month ?? '')
    if (month && !MONTH_PATTERN.test(month)) return sendError(res, 400, 'INVALID_FILTER', 'Parameter month wajib berformat YYYY-MM')

    const rows = db.get('monthlyPlans')
      .filter(row => !month || row.productionDate.startsWith(`${month}-`))
      .sortBy(['productionDate', 'machineId', 'shiftId'])
      .value()
    const present = (plan) => {
      const machine = db.get('machines').find({ id: plan.machineId }).value()
      const item = db.get('items').find({ id: plan.itemId }).value()
      const shift = db.get('shifts').find({ id: plan.shiftId }).value()
      return {
        ...plan,
        machine: machine && { id: machine.id, code: machine.code, name: machine.name },
        item: item && { id: item.id, partNumber: item.partNumber, partName: item.partName },
        shift: shift && { id: shift.id, name: shift.name }
      }
    }
    res.json({ data: rows.slice((page - 1) * limit, page * limit).map(present), meta: { page, limit, total: rows.length } })
  })

  // -------------------------------------------------------------------------
  // Sesi shift (start, finish, NG)
  // -------------------------------------------------------------------------

  const startSchema = z.object({ workOrderId: z.number({ error: 'workOrderId wajib diisi' }).int() })
  const defectSchema = z.object({
    defectId: z.number({ error: 'Jenis defect wajib dipilih' }).int(),
    qty: z.number({ error: 'Jumlah wajib diisi' }).int('Harus bilangan bulat').min(1, 'Jumlah minimal 1'),
    note: z.string().trim().max(500, 'Catatan maksimal 500 karakter').nullish()
  })

  // Sesi di mesin yang dipegang pengguna; mesin lain dijawab 404 seperti BE
  function findOwnSession(req, res, { open = true } = {}) {
    const session = db.get('shiftSessions').find({ id: Number(req.params.id) }).value()
    if (!session || !req.user.machineIds.includes(session.machineId)) {
      sendError(res, 404, 'NOT_FOUND', 'Sesi shift tidak ditemukan')
      return null
    }
    if (open && session.finishedAt) {
      sendError(res, 409, 'SESSION_CLOSED', 'Sesi shift sudah diakhiri')
      return null
    }
    return session
  }

  api.post('/shift-sessions', requirePermission('production:operate'), (req, res) => {
    const body = validate(startSchema, req.body, res)
    if (!body) return

    const workOrder = visibleWorkOrders(req.user).find({ id: body.workOrderId }).value()
    if (!workOrder) return sendError(res, 404, 'NOT_FOUND', 'Work order tidak ditemukan')
    if (workOrder.status !== 'APPROVED') {
      return sendError(res, 409, 'INVALID_TRANSITION',
        `Work order berstatus ${WO_STATUS_LABELS[workOrder.status] ?? workOrder.status} tidak bisa dimulai`,
        { status: workOrder.status, action: 'start' })
    }

    const result = production.startSession(workOrder, req.user.id)
    if (result.error) {
      return sendError(res, 409, result.error.code, result.error.message, result.error.details)
    }
    res.status(201).json({ data: result.session })
  })

  api.post('/shift-sessions/:id/finish', requirePermission('production:operate'), (req, res) => {
    const session = findOwnSession(req, res)
    if (!session) return
    res.json({ data: production.finishSession(session, { userId: req.user.id }) })
  })

  // ?open=true: sesi yang masih terbuka di mesin pengguna (untuk melanjutkan sesi, P07)
  api.get('/shift-sessions', requirePermission('production:operate'), (req, res) => {
    const rows = db.get('shiftSessions')
      .filter(row => req.user.machineIds.includes(row.machineId))
      .filter(row => req.query.open !== 'true' || row.finishedAt === null)
      .orderBy(['startedAt'], ['desc'])
      .take(100)
      .value()
    res.json({ data: rows.map(production.publicSession), meta: { page: 1, limit: 100, total: rows.length } })
  })

  api.get('/shift-sessions/:id', requirePermission('production:operate'), (req, res) => {
    const session = findOwnSession(req, res, { open: false })
    if (!session) return
    res.json({ data: production.publicSession(session) })
  })

  api.post('/shift-sessions/:id/defects', requirePermission('production:operate'), (req, res) => {
    const session = findOwnSession(req, res)
    if (!session) return
    const body = validate(defectSchema, req.body, res)
    if (!body) return

    const defect = db.get('defects').find({ id: body.defectId, isActive: true }).value()
    if (!defect) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'Jenis defect tidak ditemukan atau nonaktif',
        [{ path: ['defectId'], message: 'Jenis defect tidak ditemukan atau nonaktif' }])
    }
    const actual = db.get('cycles').filter({ shiftSessionId: session.id }).size().value()
    const ng = db.get('sessionDefects').filter({ shiftSessionId: session.id }).sumBy('qty').value() ?? 0
    if (ng + body.qty > actual) {
      const maxQty = Math.max(0, actual - ng)
      return sendError(res, 422, 'NG_EXCEEDS_ACTUAL', `NG melebihi actual. NG maksimal ${maxQty} pcs (actual ${actual}, NG tercatat ${ng})`,
        { actual, ng, maxQty })
    }

    const now = new Date().toISOString()
    const record = {
      id: crypto.randomUUID(),
      shiftSessionId: session.id,
      defectId: body.defectId,
      qty: body.qty,
      note: body.note || null,
      occurredAt: now,
      createdAt: now
    }
    db.get('sessionDefects').push(record).write()
    andon.publishHourlyFor(session.machineId)
    res.status(201).json({ data: { ...record, ngTotal: ng + body.qty, defect: { id: defect.id, code: defect.code, name: defect.name } } })
  })

  // -------------------------------------------------------------------------
  // Laporan
  // -------------------------------------------------------------------------

  api.get('/reports/productivity', requirePermission('analytics:read'), (req, res) => {
    const { filter, error } = parseReportFilter(req.query)
    if (error) return sendError(res, 400, 'INVALID_FILTER', error)
    res.json({
      data: productivityReport(filter),
      meta: { filter, generatedAt: new Date().toISOString() }
    })
  })

  // -------------------------------------------------------------------------
  // Masterdata generik lewat json-server
  // -------------------------------------------------------------------------

  // Alamat REST memakai kebab-case, nama koleksi di db.json camelCase
  const COLLECTIONS = {
    'roles': 'roles',
    'users': 'users',
    'shifts': 'shifts',
    'machines': 'machines',
    'items': 'items',
    'abnormalities': 'abnormalities',
    'production-setups': 'productionSetups',
    'defects': 'defects'
  }

  api.use((req, res, next) => {
    const [, segment, id, ...rest] = req.path.split('/')
    const collection = COLLECTIONS[segment]
    // Tabel transaksi (cycles, stateEvents, ...) tidak dibuka lewat REST generik
    if (!collection || rest.length > 0) return sendError(res, 404, 'NOT_FOUND', 'Endpoint tidak ditemukan')

    if (req.method === 'GET') {
      // Layar Andon (peran Display) butuh daftar mesin untuk memilih layar
      const readPermissions = {
        machines: ['masterdata:read', 'andon:read'],
        users: ['user:read']
      }
      const allowed = readPermissions[collection] ?? ['masterdata:read']
      if (!allowed.some(permission => req.user.permissions.includes(permission))) return sendError(res, 403, 'FORBIDDEN')
    } else if (req.method === 'DELETE') {
      return sendError(res, 405, 'METHOD_NOT_ALLOWED', 'Data tidak dihapus. Nonaktifkan dengan PATCH { "isActive": false }')
    } else if (!req.user.permissions.includes('masterdata:write')) {
      return sendError(res, 403, 'FORBIDDEN')
    }

    // Parameter kontrak BE diterjemahkan ke parameter json-server
    if (req.method === 'GET' && !id) {
      const { search, active, page, limit, ...filters } = req.query
      res.locals.page = Math.max(Number(page) || 1, 1)
      res.locals.limit = Math.min(Math.max(Number(limit) || 20, 1), 100)
      req.query = {
        ...filters,
        ...(search ? { q: search } : {}),
        ...(active === 'true' || active === 'false' ? { isActive: active } : {}),
        _page: String(res.locals.page),
        _limit: String(res.locals.limit)
      }
    }
    req.url = req.url.replace(`/${segment}`, `/${collection}`)
    next()
  })

  // Semua respons json-server dibungkus amplop { data, meta }
  router.render = (req, res) => {
    const data = res.locals.data
    // Kata sandi pengguna tidak pernah dikirim balik
    const present = (item) => {
      if (!item || !('password' in item)) return item
      const copy = { ...item }
      delete copy.password
      return copy
    }

    if (res.statusCode === 404) return sendError(res, 404, 'NOT_FOUND')
    if (req.method === 'GET' && Array.isArray(data)) {
      return res.json({
        data: data.map(present),
        meta: { page: res.locals.page, limit: res.locals.limit, total: Number(res.getHeader('X-Total-Count') ?? data.length) }
      })
    }
    res.json({ data: present(data) })
  }

  api.use(router)

  httpServer.listen(PORT, () => {
    console.log(`API tiruan:  http://localhost:${PORT}/api/v1`)
    console.log(`Socket.IO:   http://localhost:${PORT}/production dan /andon`)
    console.log('Akun contoh: admin@, supervisor@, operator@, display@contoh.id (kata sandi password123)')
    console.log(`Umur token ${TOKEN_TTL_S} detik${DROP_ACK_RATE > 0 ? `, ${DROP_ACK_RATE * 100}% ack dibuang` : ''}`)
  })

  if (AUTO_SHOOT) production.startAutoShoot('MC-03')
}

main()
