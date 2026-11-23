/*
 * Namespace Socket.IO /production tiruan (Modul Ajar Backend P6–P7).
 *
 *   join  { shiftSessionId }                                → { ok: true, output, state, since }
 *   shoot { messageId, shiftSessionId, occurredAt }         → { ok: true, output }
 *   state { messageId, shiftSessionId, event, occurredAt,
 *           abnormalityId?, productionSetupId? }            → { ok: true, state, since, duplicate? }
 *   gagal                                                   → { ok: false, error: { code, message } }
 *
 * Aturan yang ditiru dari BE:
 *   - idempoten per messageId: kiriman ulang dijawab sama seperti kiriman pertama
 *   - ack baru dikirim setelah data tersimpan
 *   - Shoot hanya saat RUNNING; transisi keadaan mengikuti TRANSITIONS di bawah
 *   - event yang terjadi sebelum keadaan berjalan dimulai ditolak LATE_EVENT
 *   - event satu mesin diproses berurutan (antrean per mesin)
 */
const crypto = require('node:crypto')
const { z } = require('zod')

// Tabel transisi (asumsi, cocokkan dengan tabel BE P7): keadaan → event → keadaan baru
const TRANSITIONS = {
  RUNNING: { ABNORMALITY_START: 'STOP', BREAK_START: 'BREAK', SETUP_START: 'SETUP' },
  STOP: { ABNORMALITY_END: 'RUNNING' },
  BREAK: { BREAK_END: 'RUNNING' },
  SETUP: { SETUP_END: 'RUNNING' },
  IDLE: {}
}

const STATE_LABELS = { IDLE: 'Menunggu', RUNNING: 'Berjalan', STOP: 'Berhenti', BREAK: 'Istirahat', SETUP: 'Setup' }

// Toleransi selisih jam perangkat operator dan server
const FUTURE_TOLERANCE_MS = 60_000

const isoTime = z.string().refine(value => !Number.isNaN(Date.parse(value)), 'occurredAt harus waktu ISO 8601')

const joinSchema = z.object({ shiftSessionId: z.number().int() })
const shootSchema = z.object({
  messageId: z.string().min(1),
  shiftSessionId: z.number().int(),
  occurredAt: isoTime
})
const stateSchema = z.object({
  messageId: z.string().min(1),
  shiftSessionId: z.number().int(),
  event: z.enum(['ABNORMALITY_START', 'ABNORMALITY_END', 'BREAK_START', 'BREAK_END', 'SETUP_START', 'SETUP_END']),
  occurredAt: isoTime,
  abnormalityId: z.number().int().optional(),
  productionSetupId: z.number().int().optional()
}).superRefine((value, ctx) => {
  if (value.event === 'ABNORMALITY_START' && value.abnormalityId === undefined) {
    ctx.addIssue({ code: 'custom', path: ['abnormalityId'], message: 'abnormalityId wajib untuk ABNORMALITY_START' })
  }
  if (value.event === 'SETUP_START' && value.productionSetupId === undefined) {
    ctx.addIssue({ code: 'custom', path: ['productionSetupId'], message: 'productionSetupId wajib untuk SETUP_START' })
  }
})

const fail = (code, message) => ({ ok: false, error: { code, message } })

// workOrders: { present(wo), transition(wo, toStatus, action, userId) } dari server.cjs,
// karena start dan finish shift juga memindahkan status work order
module.exports = function setupProduction({ io, db, auth, andon, connectedMachines, dropAckRate, workOrders }) {
  const nsp = io.of('/production')

  const machineById = id => db.get('machines').find({ id }).value()

  // -------------------------------------------------------------------------
  // Sesi shift (dipakai juga oleh REST di server.cjs)
  // -------------------------------------------------------------------------

  function nextId(collection) {
    return (db.get(collection).maxBy('id').value()?.id ?? 0) + 1
  }

  function startSession(workOrder, userId) {
    const open = db.get('shiftSessions').find({ machineId: workOrder.machineId, finishedAt: null }).value()
    if (open) {
      // details berisi sesi yang masih terbuka agar Playground bisa melanjutkannya (asumsi)
      return { error: { code: 'MACHINE_BUSY', message: 'Mesin masih punya sesi shift yang belum diakhiri', details: { shiftSessionId: open.id } } }
    }

    const now = new Date().toISOString()
    // Keadaan awal RUNNING: Shoot langsung bisa dikirim setelah start shift
    const session = {
      id: nextId('shiftSessions'),
      workOrderId: workOrder.id,
      machineId: workOrder.machineId,
      operatorId: userId,
      startedAt: now,
      finishedAt: null,
      state: 'RUNNING',
      stateSince: now
    }
    db.get('shiftSessions').push(session).write()
    // Work order APPROVED → IN_PROGRESS
    workOrders.transition(workOrder, 'IN_PROGRESS', 'START', userId)
    andon.emitChange(machineById(session.machineId).code, { type: 'state', state: session.state, since: session.stateSince })
    return { session: publicSession(session) }
  }

  // finishWorkOrder: false dipakai saat WO dibatalkan (status WO diatur pemanggil)
  function finishSession(session, { userId = null, finishWorkOrder = true } = {}) {
    const now = new Date().toISOString()
    const finished = db.get('shiftSessions').find({ id: session.id })
      .assign({ finishedAt: now, state: 'IDLE', stateSince: now })
      .write()
    if (finishWorkOrder) {
      const workOrder = db.get('workOrders').find({ id: session.workOrderId }).value()
      // Work order IN_PROGRESS → FINISHED
      if (workOrder?.status === 'IN_PROGRESS') workOrders.transition(workOrder, 'FINISHED', 'FINISH', userId)
    }
    andon.emitChange(machineById(session.machineId).code, { type: 'state', state: 'IDLE', since: now })
    return publicSession(finished)
  }

  const outputOf = shiftSessionId => db.get('cycles').filter({ shiftSessionId }).size().value()

  // Bentuk sesi sesuai kontrak: output dihitung server, WO ikut dikirim
  function publicSession({ id, workOrderId, machineId, operatorId, startedAt, finishedAt, state, stateSince }) {
    const workOrder = db.get('workOrders').find({ id: workOrderId }).value()
    return {
      id,
      workOrderId,
      machineId,
      operatorId: operatorId ?? null,
      startedAt,
      finishedAt,
      state,
      stateSince,
      output: outputOf(id),
      workOrder: workOrder ? workOrders.present(workOrder) : null
    }
  }

  // -------------------------------------------------------------------------
  // Pemrosesan event
  // -------------------------------------------------------------------------

  // machineIds null = boleh semua mesin (dipakai simulator otomatis)
  function loadSession(shiftSessionId, machineIds) {
    const session = db.get('shiftSessions').find({ id: shiftSessionId }).value()
    if (!session || (machineIds && !machineIds.includes(session.machineId))) {
      return { error: fail('NOT_FOUND', 'Sesi shift tidak ditemukan') }
    }
    if (session.finishedAt) return { error: fail('SESSION_CLOSED', 'Sesi shift sudah diakhiri') }
    return { session }
  }

  function checkTime(session, occurredAt) {
    const time = Date.parse(occurredAt)
    if (time > Date.now() + FUTURE_TOLERANCE_MS) return fail('INVALID_TIME', 'Waktu kejadian berada di masa depan')
    if (time < Date.parse(session.startedAt)) return fail('INVALID_TIME', 'Waktu kejadian sebelum shift dimulai')
    if (time < Date.parse(session.stateSince)) {
      return fail('LATE_EVENT', `Kejadian terjadi sebelum mesin ${STATE_LABELS[session.state]} sejak ${session.stateSince}`)
    }
    return null
  }

  function processShoot(payload, machineIds) {
    const parsed = shootSchema.safeParse(payload)
    if (!parsed.success) return fail('VALIDATION_ERROR', parsed.error.issues[0].message)
    const { messageId, shiftSessionId, occurredAt } = parsed.data

    // Kiriman ulang: jawab sama seperti kiriman pertama, tanpa menyimpan lagi
    const existing = db.get('cycles').find({ messageId }).value()
    if (existing) return { ok: true, output: existing.outputAfter, duplicate: true }

    const { session, error } = loadSession(shiftSessionId, machineIds)
    if (error) return error
    if (session.state !== 'RUNNING') {
      return fail('MACHINE_NOT_RUNNING', `Shoot tidak bisa dicatat saat mesin ${STATE_LABELS[session.state]}`)
    }
    const timeError = checkTime(session, occurredAt)
    if (timeError) return timeError

    const previous = db.get('cycles').filter({ shiftSessionId }).maxBy('occurredAt').value()
    const output = db.get('cycles').filter({ shiftSessionId }).size().value() + 1
    const lastCtSec = previous ? Math.round((Date.parse(occurredAt) - Date.parse(previous.occurredAt)) / 100) / 10 : null

    db.get('cycles').push({
      id: crypto.randomUUID(),
      shiftSessionId,
      messageId,
      occurredAt,
      receivedAt: new Date().toISOString(),
      outputAfter: output
    }).write()

    andon.emitChange(machineById(session.machineId).code, { type: 'cycle', output, lastCtSec, occurredAt })
    return { ok: true, output }
  }

  function processState(payload, machineIds) {
    const parsed = stateSchema.safeParse(payload)
    if (!parsed.success) return fail('VALIDATION_ERROR', parsed.error.issues[0].message)
    const { messageId, shiftSessionId, event, occurredAt, abnormalityId, productionSetupId } = parsed.data

    const existing = db.get('stateEvents').find({ messageId }).value()
    if (existing) return { ok: true, state: existing.stateAfter, since: existing.sinceAfter, duplicate: true }

    const { session, error } = loadSession(shiftSessionId, machineIds)
    if (error) return error

    const next = TRANSITIONS[session.state]?.[event]
    if (!next) {
      return fail('INVALID_TRANSITION', `${event} tidak bisa dikirim saat mesin ${STATE_LABELS[session.state]}`)
    }
    const timeError = checkTime(session, occurredAt)
    if (timeError) return timeError

    const abnormality = abnormalityId !== undefined && db.get('abnormalities').find({ id: abnormalityId }).value()
    if (event === 'ABNORMALITY_START' && !abnormality) return fail('NOT_FOUND', 'Jenis abnormality tidak ditemukan')
    if (event === 'SETUP_START' && !db.get('productionSetups').find({ id: productionSetupId }).value()) {
      return fail('NOT_FOUND', 'Jenis setup tidak ditemukan')
    }

    db.get('stateEvents').push({
      id: crypto.randomUUID(),
      shiftSessionId,
      messageId,
      event,
      occurredAt,
      receivedAt: new Date().toISOString(),
      abnormalityId: abnormalityId ?? null,
      productionSetupId: productionSetupId ?? null,
      stateAfter: next,
      sinceAfter: occurredAt
    }).write()
    db.get('shiftSessions').find({ id: shiftSessionId }).assign({ state: next, stateSince: occurredAt }).write()

    const code = machineById(session.machineId).code
    andon.emitChange(code, { type: 'state', state: next, since: occurredAt })
    if (event === 'ABNORMALITY_START') {
      andon.alertLine({ machineCode: code, abnormality: { id: abnormality.id, code: abnormality.code, name: abnormality.name }, since: occurredAt })
    }
    return { ok: true, state: next, since: occurredAt }
  }

  // Event satu mesin diproses satu per satu sesuai urutan datang
  const machineQueues = new Map()

  function runInOrder(shiftSessionId, task) {
    const session = db.get('shiftSessions').find({ id: shiftSessionId }).value()
    const key = session?.machineId ?? 'tanpa-mesin'
    const run = (machineQueues.get(key) ?? Promise.resolve()).then(task)
    machineQueues.set(key, run.catch(() => {}))
    return run
  }

  // -------------------------------------------------------------------------
  // Socket
  // -------------------------------------------------------------------------

  nsp.use((socket, next) => {
    try {
      socket.data.user = auth(socket.handshake.auth?.token)
    } catch {
      return next(new Error('UNAUTHENTICATED'))
    }
    if (!socket.data.user.permissions.includes('production:operate')) return next(new Error('FORBIDDEN'))
    next()
  })

  function refreshConnection(machineCode) {
    const stillConnected = [...nsp.sockets.values()].some(socket => socket.data.machineCode === machineCode)
    if (stillConnected === connectedMachines.has(machineCode)) return
    if (stillConnected) connectedMachines.add(machineCode)
    else connectedMachines.delete(machineCode)
    andon.emitChange(machineCode, { type: 'connection', isConnected: stillConnected })
  }

  nsp.on('connection', (socket) => {
    const { user } = socket.data
    const reply = ack => (typeof ack === 'function' ? ack : () => {})

    // Room hilang saat koneksi putus, jadi klien mengirim join setiap kali tersambung
    socket.on('join', (payload, ack) => {
      const parsed = joinSchema.safeParse(payload)
      if (!parsed.success) return reply(ack)(fail('VALIDATION_ERROR', 'shiftSessionId wajib berupa angka'))

      const { session, error } = loadSession(parsed.data.shiftSessionId, user.machineIds)
      if (error) return reply(ack)(error)

      socket.join(`session:${session.id}`)
      socket.data.machineCode = machineById(session.machineId).code
      refreshConnection(socket.data.machineCode)
      // Angka dan keadaan terkini, agar Playground yang tersambung ulang langsung benar
      reply(ack)({ ok: true, output: outputOf(session.id), state: session.state, since: session.stateSince })
    })

    for (const [event, processor] of [['shoot', processShoot], ['state', processState]]) {
      socket.on(event, (payload, ack) => {
        runInOrder(payload?.shiftSessionId, () => processor(payload, user.machineIds)).then((result) => {
          // MOCK_DROP_ACK: data sudah tersimpan, tetapi ack sengaja tidak dikirim
          // supaya klien mengirim ulang dengan messageId yang sama
          if (result.ok && !result.duplicate && Math.random() < dropAckRate) {
            console.log(`[production] ack ${event} ${payload.messageId} sengaja dibuang`)
            return
          }
          reply(ack)(result)
        }).catch((error) => {
          console.error(`[production] ${event} gagal diproses`, error)
          reply(ack)(fail('INTERNAL_ERROR', 'Terjadi kesalahan di server tiruan'))
        })
      })
    }

    socket.on('disconnect', () => {
      if (socket.data.machineCode) refreshConnection(socket.data.machineCode)
    })
  })

  // -------------------------------------------------------------------------
  // Simulator otomatis (MOCK_AUTO_SHOOT=1)
  // -------------------------------------------------------------------------

  function startAutoShoot(machineCode) {
    const machine = db.get('machines').find({ code: machineCode }).value()
    const openSession = () => machine && db.get('shiftSessions').find({ machineId: machine.id, finishedAt: null }).value()
    // Sesi terbuka dari jalankan sebelumnya dipakai lagi; bila tidak ada, butuh WO APPROVED
    const approved = () => machine && db.get('workOrders').find({ machineId: machine.id, status: 'APPROVED' }).value()
    if (!openSession() && !approved()) {
      console.log(`[simulator] tidak ada sesi terbuka atau work order APPROVED untuk ${machineCode}`)
      return
    }

    const currentSession = () => {
      const open = openSession()
      if (open) return open
      const workOrder = approved()
      return workOrder ? startSession(workOrder, null).session : null
    }
    const random = (min, max) => min + Math.random() * (max - min)
    const send = (processor, payload) => processor({ messageId: crypto.randomUUID(), occurredAt: new Date().toISOString(), ...payload }, null)

    // Simulator dianggap Playground yang selalu tersambung
    connectedMachines.add(machineCode)
    console.log(`[simulator] ${machineCode}: Shoot tiap 3–5 detik, sesekali abnormality`)

    function tick() {
      const current = currentSession()
      if (!current) {
        console.log(`[simulator] ${machineCode} berhenti: work order APPROVED habis`)
        return
      }
      const session = db.get('shiftSessions').find({ id: current.id }).value()

      if (session.state === 'RUNNING' && Math.random() < 0.05) {
        const abnormalities = db.get('abnormalities').filter({ isActive: true }).value()
        const abnormality = abnormalities[Math.floor(Math.random() * abnormalities.length)]
        send(processState, { shiftSessionId: session.id, event: 'ABNORMALITY_START', abnormalityId: abnormality.id })
        setTimeout(() => send(processState, { shiftSessionId: session.id, event: 'ABNORMALITY_END' }), random(15_000, 30_000))
      } else if (session.state === 'RUNNING') {
        send(processShoot, { shiftSessionId: session.id })
      }
      setTimeout(tick, random(3000, 5000))
    }
    tick()
  }

  return { startSession, finishSession, publicSession, startAutoShoot }
}
