import http from 'node:http'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { chromium } from 'playwright-core'

const key = process.env.COSMIC_BROWSER_KEY
const executablePath = process.env.CHROMIUM_PATH
const origins = new Set((process.env.COSMIC_BROWSER_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean))
if (!key || !executablePath || !origins.size) {
  throw new Error('Set COSMIC_BROWSER_KEY, CHROMIUM_PATH and COSMIC_BROWSER_ORIGINS.')
}

const sessions = new Map()
const ttl = 10 * 60 * 1000
let starting = 0
const browser = await chromium.launch({ executablePath })

function matchesKey(value) {
  const a = Buffer.from(value || '')
  const b = Buffer.from(key)
  return a.length === b.length && timingSafeEqual(a, b)
}

function allowed(value) {
  try {
    const url = new URL(value)
    return ['http:', 'https:'].includes(url.protocol) && origins.has(url.origin) && !url.username && !url.password
  } catch {
    return false
  }
}

function send(res, status, data) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'referrer-policy': 'no-referrer',
    'x-content-type-options': 'nosniff',
  })
  res.end(JSON.stringify(data))
}

async function closeSession(id) {
  const session = sessions.get(id)
  if (!session) return
  sessions.delete(id)
  await session.context.close()
}

setInterval(() => {
  for (const [id, session] of sessions) {
    if (!session.busy && session.expires <= Date.now()) closeSession(id).catch(() => {})
  }
}, 30000).unref()

async function readEvent(req) {
  let body = ''
  for await (const chunk of req) {
    body += chunk
    if (Buffer.byteLength(body) > 4096) return null
  }
  try {
    return JSON.parse(body)
  } catch {
    return null
  }
}

async function input(page, event) {
  if (event?.type === 'type' && typeof event.text === 'string' && event.text.length <= 2000) {
    await page.keyboard.insertText(event.text)
  } else if (event?.type === 'key' && typeof event.key === 'string' &&
      /^(?:[a-z0-9]|Enter|Tab|Escape|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/i.test(event.key)) {
    await page.keyboard.press(event.key)
  } else if (event?.type === 'click' && Number.isFinite(event.x) && Number.isFinite(event.y) &&
      event.x >= 0 && event.x < 1280 && event.y >= 0 && event.y < 720) {
    await page.mouse.click(event.x, event.y)
  } else if (event?.type === 'scroll' && Number.isFinite(event.dy) && Math.abs(event.dy) <= 1500) {
    await page.mouse.wheel(0, event.dy)
  } else {
    return false
  }
  return true
}

async function snapshot(page) {
  await page.waitForLoadState('domcontentloaded', { timeout: 4000 }).catch(() => {})
  const url = page.url()
  if (url !== 'about:blank' && !allowed(url)) throw new Error('Host is outside the allowed origins.')
  const html = await page.locator('body').evaluate(body => {
    const copy = body.cloneNode(true)
    for (const node of copy.querySelectorAll('script, style, link, iframe, object, embed, meta, svg, template')) node.remove()
    for (const node of copy.querySelectorAll('*')) {
      for (const attr of [...node.attributes]) node.removeAttribute(attr.name)
    }
    return copy.innerHTML.slice(0, 100000)
  })
  const image = await page.screenshot({ type: 'jpeg', quality: 70, timeout: 6000 })
  return { url, title: await page.title(), html, image: 'data:image/jpeg;base64,' + image.toString('base64'), width: 1280, height: 720 }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const token = req.headers.authorization?.replace(/^Bearer /i, '')
  try {
    if (url.pathname === '/api/create-session' && req.method === 'POST') {
      if (!matchesKey(token)) return send(res, 401, { error: 'Browser API key required.' })
      if (sessions.size + starting >= 4) return send(res, 429, { error: 'Browser capacity reached.' })
      starting += 1
      let context
      try {
        context = await browser.newContext({ viewport: { width: 1280, height: 720 }, serviceWorkers: 'block', acceptDownloads: false })
        await context.routeWebSocket('**/*', socket => socket.close())
        await context.route('**/*', async route => {
          if (!allowed(route.request().url())) return route.abort()
          try {
            const upstream = await route.fetch({ maxRedirects: 0, maxRetries: 0, timeout: 8000 })
            if (upstream.status() >= 300 && upstream.status() < 400 && upstream.headers().location) {
              return route.abort()
            }
            return route.fulfill({ response: upstream })
          } catch {
            return route.abort().catch(() => {})
          }
        })
        const page = await context.newPage()
        context.on('page', popup => popup.close().catch(() => {}))
        page.setDefaultTimeout(6000)
        const id = randomBytes(32).toString('base64url')
        sessions.set(id, { context, page, expires: Date.now() + ttl, busy: false })
        return send(res, 201, { session: id, expiresIn: ttl / 1000, connection: 'http' })
      } catch (error) {
        await context?.close().catch(() => {})
        throw error
      } finally {
        starting -= 1
      }
    }

    if (url.pathname !== '/api') return send(res, 404, { error: 'Unknown route.' })
    const connection = url.searchParams.get('connection')
    if (connection && connection !== 'http') return send(res, 400, { error: 'Use connection=http.' })
    const id = token || url.searchParams.get('session')
    const session = sessions.get(id)
    if (!session || session.expires <= Date.now()) return send(res, 401, { error: 'Invalid or expired browser session.' })
    if (session.busy) return send(res, 409, { error: 'Wait for the current browser action.' })
    if (req.method === 'DELETE') {
      await closeSession(id)
      return send(res, 200, { closed: true })
    }
    if (!['GET', 'POST'].includes(req.method)) return send(res, 405, { error: 'Use GET, POST, or DELETE.' })
    const website = url.searchParams.get('website')
    if (website && !allowed(website)) return send(res, 403, { error: 'Website is outside the allowed origins.' })
    session.busy = true
    session.expires = Date.now() + ttl
    try {
      if (req.method === 'GET' && website) {
        await session.page.goto(website, { waitUntil: 'domcontentloaded', timeout: 10000 })
      }
      if (req.method === 'POST' && !await input(session.page, await readEvent(req))) {
        return send(res, 400, { error: 'Invalid input event.' })
      }
      return send(res, 200, await snapshot(session.page))
    } finally {
      session.busy = false
    }
  } catch {
    return send(res, 502, { error: 'The browser could not complete the request.' })
  }
})
server.requestTimeout = 15000
server.listen(Number(process.env.PORT || 8081), '0.0.0.0')
