import { afterEach, describe, expect, it, vi } from 'vitest'
import { createQueue, retryDelay } from '../src/composables/useEventQueue'

// localStorage tiruan berbasis Map
function fakeStorage() {
  const map = new Map()
  return {
    getItem: key => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    removeItem: key => map.delete(key)
  }
}

// Server /production tiruan: idempoten per messageId seperti BE.
//   connected = false   → socket terputus
//   dropAcks  = n       → n ack berikutnya hilang SETELAH data tersimpan (timeout)
function fakeServer() {
  const server = {
    connected: true,
    dropAcks: 0,
    stored: [],
    send: vi.fn(async (event, payload) => {
      if (!server.connected) throw new Error('socket has been disconnected')

      const duplicate = server.stored.find(row => row.messageId === payload.messageId)
      if (duplicate) return { ok: true, output: duplicate.output, duplicate: true }

      if (event === 'state' && payload.event === 'ABNORMALITY_END') {
        return { ok: false, error: { code: 'INVALID_TRANSITION', message: 'ABNORMALITY_END tidak bisa dikirim saat mesin Berjalan' } }
      }

      const output = server.stored.filter(row => row.event === event).length + 1
      server.stored.push({ ...payload, event, output })
      if (server.dropAcks > 0) {
        server.dropAcks--
        throw new Error('operation has timed out')
      }
      return { ok: true, output }
    })
  }
  return server
}

function setup({ storage = fakeStorage(), server = fakeServer() } = {}) {
  const onAck = vi.fn()
  const onReject = vi.fn()
  let counter = 0
  const queue = createQueue({
    storage,
    key: 'andon.queue.7',
    shiftSessionId: 7,
    send: server.send,
    isConnected: () => server.connected,
    onAck,
    onReject,
    newId: () => `m-${++counter}`
  })
  return { queue, server, storage, onAck, onReject }
}

afterEach(() => {
  vi.useRealTimers()
})

describe('retryDelay', () => {
  it('jeda bertahap 1, 2, 4 … maksimal 30 detik', () => {
    expect([0, 1, 2, 3, 4, 5, 10].map(retryDelay)).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000])
  })
})

describe('createQueue', () => {
  it('push membuat messageId, occurredAt UTC, dan shiftSessionId saat tombol ditekan', () => {
    const { queue, server } = setup()
    server.connected = false

    const payload = queue.push('state', { event: 'ABNORMALITY_START', abnormalityId: 2 })
    expect(payload).toMatchObject({ messageId: 'm-1', shiftSessionId: 7, event: 'ABNORMALITY_START', abnormalityId: 2 })
    expect(payload.occurredAt).toMatch(/Z$/)
  })

  it('ack berhasil: event keluar dari antrean dan onAck menerima output', async () => {
    const { queue, server, onAck } = setup()

    queue.push('shoot')
    await vi.waitFor(() => expect(queue.pendingCount).toBe(0))

    expect(server.stored).toHaveLength(1)
    expect(onAck).toHaveBeenCalledWith('shoot', { ok: true, output: 1 }, expect.objectContaining({ messageId: 'm-1' }))
  })

  it('ack ditolak: keluar dari antrean, tidak dikirim ulang, dan onReject menerima ApiError', async () => {
    const { queue, server, onReject } = setup()

    queue.push('state', { event: 'ABNORMALITY_END' })
    await vi.waitFor(() => expect(onReject).toHaveBeenCalledTimes(1))

    expect(queue.pendingCount).toBe(0)
    expect(server.send).toHaveBeenCalledTimes(1)
    const [event, error] = onReject.mock.calls[0]
    expect(event).toBe('state')
    expect(error).toMatchObject({ code: 'INVALID_TRANSITION' })
  })

  it('tidak memanggil send saat terputus', () => {
    const { queue, server } = setup()
    server.connected = false

    queue.push('shoot')
    queue.push('shoot')

    expect(server.send).not.toHaveBeenCalled()
    expect(queue.pendingCount).toBe(2)
  })

  it('timeout: dikirim ulang dengan messageId yang sama dan tidak tersimpan ganda', async () => {
    vi.useFakeTimers()
    const { queue, server, onAck } = setup()
    server.dropAcks = 1

    queue.push('shoot')
    await vi.advanceTimersByTimeAsync(0)
    // Data sudah tersimpan di server, tetapi ack hilang → tetap di antrean
    expect(server.stored).toHaveLength(1)
    expect(queue.pendingCount).toBe(1)

    // Percobaan ulang setelah jeda 1 detik
    await vi.advanceTimersByTimeAsync(1000)
    expect(queue.pendingCount).toBe(0)
    expect(server.send).toHaveBeenCalledTimes(2)
    expect(server.send.mock.calls[0][1].messageId).toBe(server.send.mock.calls[1][1].messageId)
    expect(server.stored).toHaveLength(1)
    expect(onAck).toHaveBeenCalledWith('shoot', { ok: true, output: 1, duplicate: true }, expect.anything())
  })

  it('urutan terjaga: dikirim satu per satu sesuai urutan push', async () => {
    const { queue, server } = setup()
    server.connected = false

    queue.push('shoot')
    queue.push('state', { event: 'BREAK_START' })
    queue.push('shoot')

    server.connected = true
    queue.retryNow()
    await vi.waitFor(() => expect(queue.pendingCount).toBe(0))

    expect(server.send.mock.calls.map(([event, payload]) => `${event}:${payload.messageId}`))
      .toEqual(['shoot:m-1', 'state:m-2', 'shoot:m-3'])
  })

  it('bertahan setelah muat ulang: antrean dibaca lagi dari localStorage', async () => {
    const storage = fakeStorage()
    const server = fakeServer()
    server.connected = false

    // Sebelum muat ulang: lima Shoot saat terputus
    const before = setup({ storage, server }).queue
    for (let i = 0; i < 5; i++) before.push('shoot')
    expect(before.pendingCount).toBe(5)

    // Sesudah muat ulang: antrean baru dengan storage yang sama
    const { queue: after, onAck } = setup({ storage, server })
    expect(after.pendingCount).toBe(5)

    server.connected = true
    after.retryNow()
    await vi.waitFor(() => expect(after.pendingCount).toBe(0))

    expect(server.stored).toHaveLength(5)
    expect(onAck).toHaveBeenLastCalledWith('shoot', { ok: true, output: 5 }, expect.anything())
    expect(storage.getItem('andon.queue.7')).toBe(null)
  })

  it('dua kali timeout lalu berhasil: jeda 1 s lalu 2 s, messageId tetap, tidak tersimpan ganda', async () => {
    vi.useFakeTimers()
    const server = fakeServer()
    // Dua ack pertama hilang, termasuk ack kiriman ulang
    let lostAcks = 2
    const send = vi.fn(async (event, payload) => {
      const res = await server.send(event, payload)
      if (lostAcks-- > 0) throw new Error('operation has timed out')
      return res
    })
    let counter = 0
    const queue = createQueue({ storage: fakeStorage(), key: 'andon.queue.9', shiftSessionId: 9, send, newId: () => `m-${++counter}` })

    queue.push('shoot')
    await vi.advanceTimersByTimeAsync(0)
    await vi.advanceTimersByTimeAsync(1000)
    expect(queue.pendingCount).toBe(1)
    await vi.advanceTimersByTimeAsync(1999)
    expect(send).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)

    expect(queue.pendingCount).toBe(0)
    expect(send.mock.calls.map(([, payload]) => payload.messageId)).toEqual(['m-1', 'm-1', 'm-1'])
    expect(server.stored).toHaveLength(1)
  })

  it('saat onAck dan onReject dipanggil, pendingCount dan items sudah tanpa event itu', async () => {
    const seen = []
    const server = fakeServer()
    server.connected = false
    const queue = createQueue({
      storage: fakeStorage(),
      key: 'andon.queue.8',
      shiftSessionId: 8,
      send: server.send,
      isConnected: () => server.connected,
      onAck: event => seen.push([event, queue.pendingCount, queue.items.length]),
      onReject: event => seen.push([event, queue.pendingCount, queue.items.length])
    })
    queue.push('shoot')
    queue.push('state', { event: 'ABNORMALITY_END' })
    server.connected = true
    queue.retryNow()
    await vi.waitFor(() => expect(seen).toHaveLength(2))

    expect(seen).toEqual([['shoot', 1, 1], ['state', 0, 0]])
  })
})
