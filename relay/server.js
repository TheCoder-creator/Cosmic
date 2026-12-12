import http from 'node:http'
import { logging, server as wisp } from '@mercuryworkshop/wisp-js/server'

const allowedOrigins = new Set(
  (process.env.COSMIC_ORIGINS || 'https://cosmic-eight-nu.vercel.app').split(',').map(origin => origin.trim())
)
const maxConnections = 48
let connections = 0

logging.set_level(logging.WARN)
Object.assign(wisp.options, {
  allow_udp_streams: false,
  allow_direct_ip: false,
  allow_private_ips: false,
  allow_loopback_ips: false,
  port_whitelist: [80, 443],
})

const server = http.createServer((req, res) => {
  const healthy = req.url === '/' || req.url === '/healthz'
  res.writeHead(healthy ? 200 : 404, { 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' })
  res.end(healthy ? 'Cosmic Wisp relay\n' : 'Not found\n')
})

function reject(socket, status) {
  socket.end('HTTP/1.1 ' + status + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n')
}

server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/' && req.url !== '/wisp/') return reject(socket, '404 Not Found')
  if (!allowedOrigins.has(req.headers.origin)) return reject(socket, '403 Forbidden')
  if (connections >= maxConnections) return reject(socket, '503 Service Unavailable')

  connections += 1
  socket.once('close', () => { connections -= 1 })
  wisp.routeRequest(req, socket, head)
})

server.listen(Number(process.env.PORT || 8081), '0.0.0.0')
