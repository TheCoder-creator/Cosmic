import { connect } from 'cloudflare:sockets'

const ORIGIN = 'https://cosmic-eight-nu.vercel.app'
const WINDOW = 24
const MAX_STREAMS = 6
const CONNECT = 1
const DATA = 2
const CONTINUE = 3
const CLOSE = 4

function validHostname(hostname) {
  return hostname.length <= 253 &&
    /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/i.test(hostname) &&
    !/\.(?:local|localhost|internal|test|invalid|example|onion|arpa)$/i.test(hostname)
}

function serveWisp(ws) {
  const streams = new Map()
  let closed = false
  ws.binaryType = 'arraybuffer'
  ws.accept()

  function send(type, id, data) {
    if (closed || ws.readyState !== WebSocket.OPEN) return
    const packet = new Uint8Array(5 + data.length)
    packet[0] = type
    new DataView(packet.buffer).setUint32(1, id, true)
    packet.set(data, 5)
    ws.send(packet)
  }

  function credit(id, total) {
    const bytes = new Uint8Array(4)
    new DataView(bytes.buffer).setUint32(0, total, true)
    send(CONTINUE, id, bytes)
  }

  function finish(id, reason) {
    const stream = streams.get(id)
    if (!stream) return
    streams.delete(id)
    stream.socket.close().catch(() => {})
    if (reason) send(CLOSE, id, Uint8Array.of(reason))
  }

  async function pump(id, stream) {
    try {
      await stream.socket.opened
      const reader = stream.socket.readable.getReader()
      try {
        while (streams.get(id) === stream) {
          const { done, value } = await reader.read()
          if (done) break
          send(DATA, id, value)
        }
      } finally {
        reader.releaseLock()
      }
      finish(id, 0x02)
    } catch {
      finish(id, 0x42)
    }
  }

  function onMessage(event) {
    if (!(event.data instanceof ArrayBuffer) || event.data.byteLength < 5 ||
        event.data.byteLength > 262149) {
      ws.close(1003, 'Invalid Wisp packet')
      return
    }
    const data = new Uint8Array(event.data)
    const view = new DataView(event.data)
    const id = view.getUint32(1, true)
    if (!id) return

    if (data[0] === CONNECT) {
      if (streams.has(id)) return
      if (data.length < 9 || data[5] !== 1) {
        send(CLOSE, id, Uint8Array.of(0x41))
        return
      }
      const port = view.getUint16(6, true)
      const hostname = new TextDecoder().decode(data.subarray(8))
      if (![80, 443].includes(port) || !validHostname(hostname)) {
        send(CLOSE, id, Uint8Array.of(0x48))
        return
      }
      if (streams.size >= MAX_STREAMS) {
        send(CLOSE, id, Uint8Array.of(0x49))
        return
      }
      try {
        const socket = connect({ hostname, port })
        socket.closed.catch(() => {})
        const stream = { socket, writer: socket.writable.getWriter(), queue: Promise.resolve(), pending: 0, completed: 0 }
        streams.set(id, stream)
        pump(id, stream)
      } catch {
        send(CLOSE, id, Uint8Array.of(0x42))
      }
      return
    }

    const stream = streams.get(id)
    if (!stream) return
    if (data[0] === CLOSE) {
      finish(id)
    } else if (data[0] === DATA) {
      if (stream.pending >= WINDOW) {
        finish(id, 0x49)
        return
      }
      stream.pending += 1
      stream.queue = stream.queue.then(async () => {
        if (streams.get(id) !== stream) return
        await stream.writer.write(data.subarray(5))
        stream.pending -= 1
        stream.completed += 1
        if (stream.completed >= WINDOW / 2 || stream.pending === 0) {
          stream.completed = 0
          credit(id, WINDOW - stream.pending)
        }
      }).catch(() => finish(id, 0x03))
    }
  }

  function stop() {
    closed = true
    for (const id of streams.keys()) finish(id)
  }

  ws.addEventListener('message', onMessage)
  ws.addEventListener('close', stop)
  ws.addEventListener('error', stop)
  credit(0, WINDOW)
}

export default {
  fetch(request) {
    const pathname = new URL(request.url).pathname
    if (!['/', '/wisp/', '/healthz'].includes(pathname)) {
      return new Response('Not found', { status: 404 })
    }
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Cosmic Wisp relay\n', { headers: { 'cache-control': 'no-store' } })
    }
    if (pathname === '/healthz' || request.headers.get('Origin') !== ORIGIN) {
      return new Response('Forbidden', { status: 403 })
    }
    const { 0: client, 1: server } = new WebSocketPair()
    serveWisp(server)
    return new Response(null, { status: 101, webSocket: client })
  },
}
