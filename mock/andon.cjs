/*
 * Namespace Socket.IO /andon tiruan, meniru BE P9 (docs/KONTRAK-API.md bagian 8).
 *
 *   klien → andon:subscribe 'MC-01'      ack <keadaan penuh> { ok: true, machine, workOrder, ... }
 *                                         atau { ok: false, error: { code: 'MACHINE_NOT_FOUND', message } }
 *   server → andon:change                 { machineCode, type, ...nilai mutlak, serverTime }
 *            type cycle      { output, lastCtSec, occurredAt }
 *            type state      { state, since }
 *            type hourly     { rows, downtimeSec, planning }  tiap 60 detik (BE: cron 5 menit) dan setelah input NG
 *            type connection { isConnected }            Playground tersambung atau tidak
 *   server → alert:line                   { machineCode, machineName, abnormalityCode, abnormalityName, since, serverTime }
 *                                         ke semua layar
 *
 * Rumus OEE per jam sama dengan BE (src/services/oee.calc.js), tetapi rencana
 * per jam dan downtime dibaca dari segmen tiruan. Idle (> 2 × CT tanpa Shoot)
 * tidak ditiru.
 */

const HOUR_MS = 3_600_000
const HOURLY_INTERVAL_MS = 60_000
const PLANNED_SHIFT_MS = 8 * HOUR_MS
const PLANNED_SETUP_MS = 30 * 60_000

// Keadaan mesin → jenis segmen pada grafik Planning
const SEGMENT_KIND = { RUNNING: 'production', STOP: 'abnormality', BREAK: 'break', SETUP: 'setup', IDLE: 'idle' }

module.exports = function setupAndon({ io, db, auth, connectedMachines }) {
  const nsp = io.of('/andon')

  const iso = time => new Date(time).toISOString()

  // -------------------------------------------------------------------------
  // Keadaan penuh satu mesin
  // -------------------------------------------------------------------------

  /** Riwayat keadaan sesi: [{ state, start, end }] dalam milidetik. */
  function timeline(session) {
    const events = db.get('stateEvents').filter({ shiftSessionId: session.id }).sortBy('occurredAt').value()
    const end = session.finishedAt ? Date.parse(session.finishedAt) : Date.now()
    const changes = [{ state: 'RUNNING', at: Date.parse(session.startedAt) }, ...events.map(event => ({ state: event.stateAfter, at: Date.parse(event.occurredAt) }))]
    return changes.map((change, index) => ({
      state: change.state,
      start: change.at,
      end: changes[index + 1]?.at ?? end
    }))
  }

  /** Lama (detik) keadaan tertentu di dalam rentang [from, to). */
  function secondsIn(segments, state, from, to) {
    return segments
      .filter(segment => segment.state === state)
      .reduce((sum, segment) => sum + Math.max(0, Math.min(segment.end, to) - Math.max(segment.start, from)), 0) / 1000
  }

  function planning(session, segments) {
    const start = Date.parse(session.startedAt)
    return {
      teiji: iso(start + PLANNED_SHIFT_MS),
      segments: [
        { row: 'monthly', start: iso(start), end: iso(start + PLANNED_SHIFT_MS), kind: 'production' },
        { row: 'daily', start: iso(start), end: iso(start + PLANNED_SETUP_MS), kind: 'setup' },
        { row: 'daily', start: iso(start + PLANNED_SETUP_MS), end: iso(start + PLANNED_SHIFT_MS), kind: 'production' },
        // Keadaan yang masih berjalan tidak punya end
        ...segments.map((segment, index) => ({
          row: 'actual',
          start: iso(segment.start),
          ...(index < segments.length - 1 || session.finishedAt ? { end: iso(segment.end) } : {}),
          kind: SEGMENT_KIND[segment.state]
        }))
      ]
    }
  }

  // Rumus sama dengan computeOee BE (src/services/oee.calc.js) untuk satu jam:
  // tersedia = kerja − break, operasi = tersedia − (abnormality + dandori),
  // A = operasi / tersedia, P = CT × actual / operasi, Q = (actual − NG) / actual.
  // Pembagi nol → 0 dan insufficientData: true.
  function hourly(session, segments, item) {
    const cycles = db.get('cycles').filter({ shiftSessionId: session.id }).value()
    const defects = db.get('sessionDefects').filter({ shiftSessionId: session.id }).value()
    const start = Date.parse(session.startedAt)
    const end = session.finishedAt ? Date.parse(session.finishedAt) : Date.now()
    const ratio = (a, b) => (b > 0 ? a / b : 0)
    const round4 = value => Math.round(value * 10000) / 10000
    const rows = []

    for (let hourStart = Math.floor(start / HOUR_MS) * HOUR_MS; hourStart < end; hourStart += HOUR_MS) {
      const hourEnd = hourStart + HOUR_MS
      const inHour = time => Date.parse(time) >= hourStart && Date.parse(time) < hourEnd
      const actualQty = cycles.filter(cycle => inHour(cycle.occurredAt)).length
      const ngQty = defects.filter(defect => inHour(defect.createdAt)).reduce((sum, defect) => sum + defect.qty, 0)
      const workSec = Math.max(0, Math.min(hourEnd, end) - Math.max(hourStart, start)) / 1000
      const breakSec = secondsIn(segments, 'BREAK', hourStart, hourEnd)
      const setupSec = secondsIn(segments, 'SETUP', hourStart, hourEnd)
      const abnormalitySec = secondsIn(segments, 'STOP', hourStart, hourEnd)
      const availableSec = workSec - breakSec
      const operatingSec = Math.max(availableSec - setupSec - abnormalitySec, 0)
      const availability = ratio(operatingSec, availableSec)
      const performance = ratio(item.plannedCtSec * actualQty, operatingSec)
      const quality = ratio(actualQty - ngQty, actualQty)
      rows.push({
        hourStart: iso(hourStart),
        planQty: Math.floor(Math.max(workSec - breakSec, 0) / item.plannedCtSec),
        actualQty,
        ngQty,
        setupSec: Math.round(setupSec),
        abnormalitySec: Math.round(abnormalitySec),
        oee: round4(availability * performance * quality),
        availability: round4(availability),
        performance: round4(performance),
        quality: round4(quality),
        insufficientData: availableSec <= 0 || operatingSec <= 0 || actualQty === 0
      })
    }
    return rows
  }

  // Abnormality + dandori; break tidak ikut (kelebihan break di atas jadwal shift, yang di BE
  // ikut dihitung, tidak ditiru)
  function downtimeSec(segments) {
    return Math.round(secondsIn(segments, 'STOP', 0, Number.MAX_SAFE_INTEGER) + secondsIn(segments, 'SETUP', 0, Number.MAX_SAFE_INTEGER))
  }

  function snapshot(machine) {
    const session = db.get('shiftSessions').find({ machineId: machine.id, finishedAt: null }).value()
    const base = {
      ok: true,
      machine: { code: machine.code, name: machine.name, line: machine.line },
      isConnected: connectedMachines.has(machine.code),
      serverTime: new Date().toISOString()
    }

    if (!session) {
      const last = db.get('shiftSessions').filter({ machineId: machine.id }).maxBy('finishedAt').value()
      return {
        ...base,
        workOrder: null,
        state: { state: 'IDLE', since: last?.finishedAt ?? null, abnormality: null },
        output: 0,
        lastCtSec: null,
        planning: { teiji: null, segments: [] },
        hourly: [],
        downtimeSec: 0
      }
    }

    const workOrder = db.get('workOrders').find({ id: session.workOrderId }).value()
    const item = db.get('items').find({ id: workOrder.itemId }).value()
    const cycles = db.get('cycles').filter({ shiftSessionId: session.id }).sortBy('occurredAt').value()
    const [previous, last] = cycles.slice(-2)
    const segments = timeline(session)

    let abnormality = null
    if (session.state === 'STOP') {
      const start = db.get('stateEvents').filter({ shiftSessionId: session.id, event: 'ABNORMALITY_START' }).maxBy('occurredAt').value()
      const found = db.get('abnormalities').find({ id: start?.abnormalityId }).value()
      abnormality = found ? { id: found.id, code: found.code, name: found.name, since: start.occurredAt } : null
    }

    return {
      ...base,
      workOrder: {
        number: workOrder.number,
        partNumber: item.partNumber,
        partName: item.partName,
        plannedQty: workOrder.planQty,
        plannedCtSec: item.plannedCtSec
      },
      state: { state: session.state, since: session.stateSince, abnormality },
      output: cycles.length,
      lastCtSec: previous && last ? Math.round((Date.parse(last.occurredAt) - Date.parse(previous.occurredAt)) / 100) / 10 : null,
      planning: planning(session, segments),
      hourly: hourly(session, segments, item),
      downtimeSec: downtimeSec(segments)
    }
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
    if (!socket.data.user.permissions.includes('andon:read')) return next(new Error('FORBIDDEN'))
    next()
  })

  nsp.on('connection', (socket) => {
    // Room hilang saat koneksi putus, jadi layar mengirim subscribe setiap kali tersambung
    socket.on('andon:subscribe', (machineCode, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {}
      const code = String(machineCode ?? '').trim().toUpperCase()
      const machine = db.get('machines').find({ code }).value()
      if (!machine) return reply({ ok: false, error: { code: 'MACHINE_NOT_FOUND', message: `Mesin ${code} tidak ditemukan` } })

      // Satu layar satu mesin: keluar dari room mesin sebelumnya
      for (const room of socket.rooms) {
        if (room.startsWith('andon:') && room !== `andon:${code}`) socket.leave(room)
      }
      socket.join(`andon:${code}`)
      reply(snapshot(machine))
    })
  })

  function emitChange(machineCode, change) {
    nsp.to(`andon:${machineCode}`).emit('andon:change', { machineCode, ...change, serverTime: new Date().toISOString() })
  }

  /** Tabel KPI per jam, total downtime, dan grafik Planning terbaru ke layar mesin itu. */
  function publishHourly(machine) {
    if (!machine || !nsp.adapter.rooms.get(`andon:${machine.code}`)?.size) return
    const { hourly: rows, downtimeSec, planning } = snapshot(machine)
    emitChange(machine.code, { type: 'hourly', rows, downtimeSec, planning })
  }

  // Dikirim berkala ke mesin yang sedang ditonton (BE: cron 5 menit)
  setInterval(() => {
    for (const machine of db.get('machines').value()) publishHourly(machine)
  }, HOURLY_INTERVAL_MS)

  return {
    emitChange,
    // Setelah input NG, seperti BE: kolom NG dan OEE tidak menunggu kiriman berkala
    publishHourlyFor: machineId => publishHourly(db.get('machines').find({ id: machineId }).value()),
    alertLine: payload => nsp.emit('alert:line', { ...payload, serverTime: new Date().toISOString() })
  }
}
