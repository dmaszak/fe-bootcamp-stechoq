/*
 * Laporan Production Analytics tiruan (kontrak BE P10, docs/KONTRAK-API.md bagian 9).
 *
 * Tidak membaca transaksi produksi di db.json: setiap kombinasi
 * tanggal × shift × mesin (kecuali hari Minggu) dianggap satu sesi shift
 * terkunci dengan angka acak yang selalu sama untuk masukan yang sama.
 * Semua laporan dan drill-down dihitung dari sesi yang sama, jadi total di
 * grafik cocok dengan total di daftar drill-down.
 *
 * Rasio dikirim sebagai pecahan 4 desimal, kecuali cumulativePct pada
 * laporan defect yang berupa persen 0–100 (1 desimal), sama dengan BE.
 */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const MAX_RANGE_DAYS = 92
const DAY_MS = 86_400_000
const OEE_TARGET = 0.85

const round = (value, digits = 4) => (Number.isFinite(value) ? Number(value.toFixed(digits)) : null)
const ratio = (a, b) => (b > 0 ? round(a / b) : null)
const sum = (rows, key) => rows.reduce((total, row) => total + (typeof key === 'function' ? key(row) : row[key]), 0)

function addDays(date, days) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10)
}

function datesBetween(from, to) {
  const dates = []
  for (let date = from; date <= to; date = addDays(date, 1)) dates.push(date)
  return dates
}

// Angka acak yang selalu sama untuk masukan yang sama, agar laporan stabil
function seeded(text) {
  let hash = 0
  for (const char of text) hash = (hash * 31 + char.charCodeAt(0)) % 100_003
  return hash
}

function parseIds(value) {
  if (value === undefined || value === '') return []
  return String(value).split(',').map(Number)
}

function parseReportFilter(query) {
  const { from, to, groupBy = 'day' } = query
  if (!DATE_PATTERN.test(from ?? '') || !DATE_PATTERN.test(to ?? '')) {
    return { error: 'Parameter from dan to wajib berformat YYYY-MM-DD' }
  }
  const days = (Date.parse(to) - Date.parse(from)) / DAY_MS + 1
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

function paginate(rows, query) {
  const page = Math.max(Number(query.page) || 1, 1)
  const limit = Math.min(Math.max(Number(query.limit) || 20, 1), 100)
  return { rows: rows.slice((page - 1) * limit, page * limit), meta: { page, limit, total: rows.length, totalPages: Math.ceil(rows.length / limit) } }
}

module.exports = function setupReports({ api, db, requirePermission, sendError }) {
  const active = name => db.get(name).filter({ isActive: true }).value()

  function shiftSeconds(shift) {
    const [sh, sm] = shift.startTime.split(':').map(Number)
    const [eh, em] = shift.endTime.split(':').map(Number)
    const minutes = eh * 60 + em - (sh * 60 + sm)
    return (minutes < 0 ? minutes + 1440 : minutes) * 60
  }

  // ID sesi = yyyymmdd·shiftId·machineId, agar rincian bisa dibentuk ulang dari ID saja
  const sessionIdOf = (date, shiftId, machineId) => Number(date.replaceAll('-', '')) * 10_000 + shiftId * 100 + machineId

  function buildSession(date, shift, machine) {
    if (new Date(`${date}T00:00:00Z`).getUTCDay() === 0) return null // Minggu libur
    const key = `${date}-${shift.id}-${machine.id}`
    const seed = seeded(key)
    const items = db.get('items').value()
    const itemId = machine.itemIds?.length ? machine.itemIds[seed % machine.itemIds.length] : items[0].id
    const item = items.find(row => row.id === itemId) ?? items[0]
    const users = db.get('users').value()
    const operator = users[seed % users.length]

    const shiftSec = shiftSeconds(shift)
    const scheduledBreakSec = (shift.breakMinutes ?? 60) * 60
    const availableSec = shiftSec - scheduledBreakSec
    const abnormalitySec = seed % 1800
    const setupSec = seed % 3 === 0 ? 900 + (seed % 600) : 0
    const actualBreakSec = scheduledBreakSec + (seed % 5 === 0 ? seed % 600 : 0)
    const downtimeSec = abnormalitySec + setupSec + (actualBreakSec - scheduledBreakSec)
    const operatingSec = availableSec - downtimeSec
    const plannedCtSec = item.plannedCtSec
    const planQty = Math.floor(availableSec / plannedCtSec)
    const actual = Math.floor((operatingSec / plannedCtSec) * (0.85 + (seed % 13) / 100))
    const ng = Math.min(seed % 25, actual)

    const recomputed = {
      a: ratio(operatingSec, availableSec),
      p: ratio(actual * plannedCtSec, operatingSec),
      q: ratio(actual - ng, actual)
    }
    recomputed.oee = round(recomputed.a * recomputed.p * recomputed.q)
    // Sesekali angka tersimpan berbeda, untuk mencoba peringatan "tidak konsisten"
    const stored = seed % 17 === 0 ? { ...recomputed, q: round(recomputed.q - 0.01), oee: round(recomputed.oee - 0.01) } : recomputed

    const startedAt = Date.parse(`${date}T${shift.startTime}:00+07:00`)
    return {
      sessionId: sessionIdOf(date, shift.id, machine.id),
      seed,
      productionDate: date,
      shift,
      machine,
      item,
      operatorName: operator?.name ?? null,
      workOrderNumber: `PROD-${date.replaceAll('-', '')}-${String(shift.id * 10 + machine.id).padStart(4, '0')}`,
      startedAt,
      components: { shiftSec, scheduledBreakSec, actualBreakSec, abnormalitySec, setupSec, plannedCtSec, actual, ng, planQty, availableSec, downtimeSec, operatingSec },
      stored,
      recomputed,
      lockedAt: new Date(startedAt + shiftSec * 1000).toISOString()
    }
  }

  function sessionsFor(filter, from = filter.from, to = filter.to) {
    const shifts = active('shifts').filter(shift => !filter.shiftIds.length || filter.shiftIds.includes(shift.id))
    const machines = active('machines').filter(machine => !filter.machineIds.length || filter.machineIds.includes(machine.id))
    const sessions = []
    for (const date of datesBetween(from, to)) {
      for (const shift of shifts) {
        for (const machine of machines) {
          const session = buildSession(date, shift, machine)
          if (session && (!filter.itemIds.length || filter.itemIds.includes(session.item.id))) sessions.push(session)
        }
      }
    }
    return sessions
  }

  // Filter tambahan drill-down: date, shiftId, machineId
  function narrow(sessions, query) {
    return sessions.filter(session =>
      (!query.date || session.productionDate === query.date)
      && (!query.shiftId || session.shift.id === Number(query.shiftId))
      && (!query.machineId || session.machine.id === Number(query.machineId)))
  }

  function oeeOf(sessions) {
    const available = sum(sessions, s => s.components.availableSec)
    const operating = sum(sessions, s => s.components.operatingSec)
    const ideal = sum(sessions, s => s.components.actual * s.components.plannedCtSec)
    const actual = sum(sessions, s => s.components.actual)
    const good = sum(sessions, s => s.components.actual - s.components.ng)
    const availability = ratio(operating, available)
    const performance = ratio(ideal, operating)
    const quality = ratio(good, actual)
    const oee = availability === null || performance === null || quality === null ? null : round(availability * performance * quality)
    return { oee, availability, performance, quality }
  }

  function defectLogsOf(session) {
    const defects = active('defects')
    const logs = []
    let left = session.components.ng
    for (let k = 0; left > 0 && k < 3; k++) {
      const qty = k === 2 ? left : Math.ceil(left / 2)
      const defect = defects[(session.seed + k * 3) % defects.length]
      logs.push({
        id: `${session.sessionId}-${k}`,
        occurredAt: new Date(session.startedAt + (k + 1) * 7_200_000).toISOString(),
        productionDate: session.productionDate,
        machineCode: session.machine.code,
        workOrderNumber: session.workOrderNumber,
        operatorName: session.operatorName,
        defectId: defect.id,
        defectCode: defect.code,
        defectName: defect.name,
        qty,
        note: k === 0 ? 'Dicek QC' : null
      })
      left -= qty
    }
    return logs
  }

  function downtimeOf(session) {
    const c = session.components
    const events = []
    const at = offsetSec => new Date(session.startedAt + offsetSec * 1000).toISOString()
    const push = (type, start, durationSec, reason, targetSec) => events.push({
      id: `${session.sessionId}-${type}`,
      type,
      productionDate: session.productionDate,
      startedAt: at(start),
      endedAt: at(start + durationSec),
      durationSec,
      machineCode: session.machine.code,
      workOrderNumber: session.workOrderNumber,
      reasonCode: reason?.code ?? null,
      reasonName: reason?.name ?? null,
      targetSec,
      overTargetSec: targetSec === null ? null : Math.max(0, durationSec - targetSec)
    })
    if (c.setupSec > 0) {
      const setups = active('productionSetups')
      const setup = setups[session.seed % setups.length]
      push('SETUP', 0, c.setupSec, setup, setup.standardMinutes * 60)
    }
    if (c.abnormalitySec > 0) {
      const abnormalities = active('abnormalities')
      push('ABNORMALITY', 7200, c.abnormalitySec, abnormalities[session.seed % abnormalities.length], null)
    }
    push('BREAK', 14_400, c.actualBreakSec, null, c.scheduledBreakSec)
    return events
  }

  const minutes = seconds => round(seconds / 60, 1)

  function report(handler) {
    return (req, res) => {
      const { filter, error } = parseReportFilter(req.query)
      if (error) return sendError(res, 400, 'INVALID_FILTER', error)
      handler({ req, res, filter, sessions: sessionsFor(filter) })
    }
  }

  function sendReport(res, filter, data) {
    res.json({ data, meta: { filter, generatedAt: new Date().toISOString() } })
  }

  // -------------------------------------------------------------------------
  // Produktivitas
  // -------------------------------------------------------------------------

  api.get('/reports/productivity', requirePermission('analytics:read'), report(({ res, filter, sessions }) => {
    const groups = new Map()
    for (const session of sessions) {
      const byShift = filter.groupBy === 'shift'
      const key = byShift ? `${session.productionDate} · ${session.shift.name}` : session.productionDate
      if (!groups.has(key)) {
        groups.set(key, {
          period: key,
          productionDate: session.productionDate,
          shiftId: byShift ? session.shift.id : null,
          shiftName: byShift ? session.shift.name : null,
          sessions: []
        })
      }
      groups.get(key).sessions.push(session)
    }
    const totals = rows => ({
      actual: sum(rows, s => s.components.actual),
      plan: sum(rows, s => s.components.planQty),
      ng: sum(rows, s => s.components.ng)
    })
    const series = [...groups.values()].map(({ sessions: rows, ...group }) => {
      const t = totals(rows)
      return { ...group, ...t, okRatio: ratio(t.actual - t.ng, t.actual) }
    })
    const t = totals(sessions)
    sendReport(res, filter, {
      summary: { totalActual: t.actual, totalPlan: t.plan, totalNg: t.ng, achievement: ratio(t.actual, t.plan), okRatio: ratio(t.actual - t.ng, t.actual) },
      series
    })
  }))

  api.get('/reports/productivity/cycles', requirePermission('analytics:read'), report(({ req, res, sessions }) => {
    const selected = narrow(sessions, req.query)
    const cycles = []
    for (const session of selected) {
      for (let i = 0; i < session.components.actual; i++) {
        cycles.push({ session, i })
      }
    }
    const { rows, meta } = paginate(cycles, req.query)
    res.json({
      data: rows.map(({ session, i }) => ({
        id: `${session.sessionId}-${i}`,
        occurredAt: new Date(session.startedAt + (i + 1) * session.components.plannedCtSec * 1000).toISOString(),
        productionDate: session.productionDate,
        machineId: session.machine.id,
        machineCode: session.machine.code,
        shiftName: session.shift.name,
        workOrderNumber: session.workOrderNumber,
        operatorName: session.operatorName,
        // Shoot pertama tidak punya pembanding
        ctActualSec: i === 0 ? null : session.components.plannedCtSec + ((session.seed + i) % 5) - 2
      })),
      meta: { ...meta, ngQty: sum(selected, s => s.components.ng) }
    })
  }))

  // -------------------------------------------------------------------------
  // Defect
  // -------------------------------------------------------------------------

  api.get('/reports/defects', requirePermission('analytics:read'), report(({ res, filter, sessions }) => {
    const byDefect = new Map()
    for (const log of sessions.flatMap(defectLogsOf)) {
      const row = byDefect.get(log.defectId) ?? { defectId: log.defectId, code: log.defectCode, name: log.defectName, qty: 0 }
      row.qty += log.qty
      byDefect.set(log.defectId, row)
    }
    const rows = [...byDefect.values()].sort((a, b) => b.qty - a.qty || a.defectId - b.defectId)
    const totalNg = sum(rows, 'qty')
    let running = 0
    const series = rows.map((row) => {
      running += row.qty
      return { ...row, cumulativePct: round((running / totalNg) * 100, 1) }
    })
    sendReport(res, filter, { summary: { totalNg, defectTypes: series.length }, series })
  }))

  api.get('/reports/defects/:defectId/logs', requirePermission('analytics:read'), report(({ req, res, sessions }) => {
    const defectId = Number(req.params.defectId)
    if (!Number.isInteger(defectId)) return sendError(res, 400, 'INVALID_FILTER', 'defectId harus angka')
    const logs = narrow(sessions, req.query).flatMap(defectLogsOf).filter(log => log.defectId === defectId)
    const { rows, meta } = paginate(logs, req.query)
    res.json({
      data: rows.map(({ defectId: _id, defectCode: _code, defectName: _name, ...log }) => log),
      meta: { ...meta, totalQty: sum(logs, 'qty') }
    })
  }))

  // -------------------------------------------------------------------------
  // Downtime
  // -------------------------------------------------------------------------

  api.get('/reports/downtime', requirePermission('analytics:read'), report(({ res, filter, sessions }) => {
    const byDate = new Map()
    for (const session of sessions) {
      const c = session.components
      const row = byDate.get(session.productionDate) ?? { productionDate: session.productionDate, unplanned: 0, planned: 0, break: 0 }
      row.unplanned += c.abnormalitySec
      row.planned += c.setupSec
      row.break += c.actualBreakSec
      byDate.set(session.productionDate, row)
    }
    const series = [...byDate.values()].map(row => ({
      productionDate: row.productionDate,
      unplannedMin: minutes(row.unplanned),
      plannedMin: minutes(row.planned),
      breakMin: minutes(row.break)
    }))
    const unplanned = sum(sessions, s => s.components.abnormalitySec)
    const planned = sum(sessions, s => s.components.setupSec)
    sendReport(res, filter, {
      summary: {
        unplannedMin: minutes(unplanned),
        plannedMin: minutes(planned),
        breakMin: minutes(sum(sessions, s => s.components.actualBreakSec)),
        downtimeMin: minutes(unplanned + planned)
      },
      series
    })
  }))

  api.get('/reports/downtime/events', requirePermission('analytics:read'), report(({ req, res, sessions }) => {
    const { type } = req.query
    if (!['ABNORMALITY', 'SETUP', 'BREAK'].includes(type)) {
      return sendError(res, 400, 'INVALID_FILTER', 'type harus ABNORMALITY, SETUP, atau BREAK')
    }
    const events = narrow(sessions, req.query).flatMap(downtimeOf).filter(event => event.type === type)
    const { rows, meta } = paginate(events, req.query)
    const totalSec = sum(events, 'durationSec')
    res.json({ data: rows, meta: { ...meta, totalSec, totalMin: minutes(totalSec) } })
  }))

  // -------------------------------------------------------------------------
  // OEE
  // -------------------------------------------------------------------------

  api.get('/reports/oee', requirePermission('analytics:read'), report(({ res, filter, sessions }) => {
    const current = oeeOf(sessions)
    // Periode pembanding: rentang sama panjang tepat sebelum `from`
    const days = (Date.parse(filter.to) - Date.parse(filter.from)) / DAY_MS + 1
    const previous = { from: addDays(filter.from, -days), to: addDays(filter.from, -1) }
    const previousSessions = sessionsFor(filter, previous.from, previous.to)
    const before = previousSessions.length ? oeeOf(previousSessions) : null
    const delta = key => (before && current[key] !== null && before[key] !== null ? round(current[key] - before[key]) : null)

    const dates = [...new Set(sessions.map(s => s.productionDate))]
    let previousOee = before?.oee ?? null
    const series = dates.map((date) => {
      const day = oeeOf(sessions.filter(s => s.productionDate === date))
      const row = { productionDate: date, ...day, deltaOee: previousOee === null || day.oee === null ? null : round(day.oee - previousOee) }
      previousOee = day.oee
      return row
    })

    const machines = [...new Map(sessions.map(s => [s.machine.id, s.machine])).values()]
      .map(machine => ({ machineId: machine.id, machineCode: machine.code, machineName: machine.name, ...oeeOf(sessions.filter(s => s.machine.id === machine.id)) }))
      .sort((a, b) => a.oee - b.oee)
      .map((row, index) => ({ ...row, rank: index + 1 }))

    sendReport(res, filter, {
      summary: {
        ...current,
        oeeDelta: delta('oee'),
        availabilityDelta: delta('availability'),
        performanceDelta: delta('performance'),
        qualityDelta: delta('quality'),
        target: OEE_TARGET,
        insufficientData: sessions.length === 0,
        shiftCount: sessions.length,
        previous: before ? previous : null
      },
      series,
      machines
    })
  }))

  api.get('/reports/oee/sessions', requirePermission('analytics:read'), report(({ req, res, sessions }) => {
    const { rows, meta } = paginate(narrow(sessions, req.query), req.query)
    res.json({
      data: rows.map(s => ({
        sessionId: s.sessionId,
        productionDate: s.productionDate,
        machineId: s.machine.id,
        machineCode: s.machine.code,
        shiftName: s.shift.name,
        workOrderNumber: s.workOrderNumber,
        partNumber: s.item.partNumber,
        actual: s.components.actual,
        ng: s.components.ng,
        oee: s.stored.oee,
        availability: s.stored.a,
        performance: s.stored.p,
        quality: s.stored.q,
        lockedAt: s.lockedAt
      })),
      meta
    })
  }))

  api.get('/reports/oee/sessions/:sessionId/breakdown', requirePermission('analytics:read'), (req, res) => {
    const id = Number(req.params.sessionId)
    const digits = String(id)
    const date = `${digits.slice(0, 4)}-${digits.slice(4, 6)}-${digits.slice(6, 8)}`
    const shift = db.get('shifts').find({ id: Math.floor(id / 100) % 100 }).value()
    const machine = db.get('machines').find({ id: id % 100 }).value()
    const session = Number.isInteger(id) && DATE_PATTERN.test(date) && shift && machine ? buildSession(date, shift, machine) : null
    if (!session) return sendError(res, 404, 'NOT_FOUND', 'Sesi tidak ditemukan atau belum dikunci')

    const consistent = ['a', 'p', 'q', 'oee'].every(key => session.stored[key] === session.recomputed[key])
    res.json({
      data: {
        sessionId: session.sessionId,
        productionDate: session.productionDate,
        machineCode: session.machine.code,
        shiftName: session.shift.name,
        workOrderNumber: session.workOrderNumber,
        stored: session.stored,
        recomputed: session.recomputed,
        consistent,
        components: session.components,
        events: {
          downtime: downtimeOf(session).map(({ id, type, startedAt, endedAt, durationSec, reasonName }) => ({ id, type, startedAt, endedAt, durationSec, reasonName })),
          defects: defectLogsOf(session).map(({ id, occurredAt, qty, defectCode, defectName, note }) => ({ id, occurredAt, qty, defectCode, defectName, note }))
        }
      }
    })
  })
}
