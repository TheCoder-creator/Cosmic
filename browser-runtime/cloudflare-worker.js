import puppeteer from '@cloudflare/puppeteer'

const width = 1280
const height = 720
const lifetime = 60000
const assetOrigins = new Set([
  'https://fonts.googleapis.com', 'https://fonts.gstatic.com', 'https://cdnjs.cloudflare.com',
  'https://home.horizensearch.com', 'https://wzfdomantqeaedfexpgq.supabase.co',
  'https://xlisbmtenekjmundxbcn.supabase.co', 'https://api.open-meteo.com',
  'https://api.pexels.com', 'https://images.pexels.com', 'https://www.googleapis.com',
  'https://i.ytimg.com', 'https://icons.duckduckgo.com',
])

function allowedResource(request) {
  const address = request.url()
  if (allowed(address)) return true
  if (request.isNavigationRequest()) return false
  const url = new URL(address)
  return assetOrigins.has(url.origin) ||
    (url.origin === 'https://cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@supabase/supabase-js@2'))
}

const allowed = value => {
  try {
    const url = new URL(value)
    return url.origin === 'https://horizensearch.com' && !url.username && !url.password
  } catch {
    return false
  }
}

const json = (data, status = 200) => Response.json(data, { status, headers: { 'cache-control': 'no-store' } })

export class BrowserRuntime {
  constructor(state, env) {
    this.state = state
    this.env = env
    this.session = null
    this.busy = false
  }

  async close() {
    const session = this.session
    this.session = null
    if (session) await session.browser.close().catch(() => {})
  }

  async alarm() {
    if (this.busy) {
      await this.state.storage.setAlarm(Date.now() + 10000)
      return
    }
    await this.close()
  }

  async fetch(request) {
    const url = new URL(request.url)
    const token = request.headers.get('authorization')?.replace(/^Bearer /i, '')
    const create = url.pathname === '/api/create-session' && request.method === 'POST'
    if (create && token !== this.env.COSMIC_BROWSER_KEY) return json({ error: 'Browser API key required.' }, 401)
    if (!create && url.pathname !== '/api') return json({ error: 'Unknown route.' }, 404)
    if (!create && (!this.session || (token || url.searchParams.get('session')) !== this.session.id)) {
      return json({ error: 'Invalid or expired browser session.' }, 401)
    }
    if (this.busy) return json({ error: 'Wait for the current browser action.' }, 409)
    if (create && this.session) return json({ error: 'A browser session is already active.' }, 429)

    this.busy = true
    try {
      if (create) {
        const browser = await puppeteer.launch(this.env.BROWSER)
        try {
          const page = await browser.newPage()
          await page.setViewport({ width, height })
          await page.setBypassServiceWorker(true)
          await page.setRequestInterception(true)
          page.on('request', intercepted => {
            if (intercepted.isInterceptResolutionHandled()) return
            const permitted = allowedResource(intercepted)
            return (permitted ? intercepted.continue() : intercepted.abort()).catch(() => {})
          })
          // Keep web content on the owner's site, including connections that bypass HTTP interception.
          await page.evaluateOnNewDocument(() => {
            const NativeWebSocket = window.WebSocket
            class HorizenWebSocket extends NativeWebSocket {
              constructor(address, protocols) {
                const url = new URL(address, location.href)
                const permitted = url.protocol === 'wss:' && url.pathname === '/realtime/v1/websocket' &&
                  ['wzfdomantqeaedfexpgq.supabase.co', 'xlisbmtenekjmundxbcn.supabase.co'].includes(url.hostname)
                if (!permitted) throw new DOMException('WebSocket origin is outside Horizen.', 'SecurityError')
                super(url, protocols)
              }
            }
            Object.defineProperties(window, {
              WebSocket: { value: HorizenWebSocket },
              WebTransport: { value: undefined },
              RTCPeerConnection: { value: undefined },
            })
          })
          const id = crypto.randomUUID() + crypto.randomUUID()
          this.session = { id, browser, page }
          browser.on('disconnected', () => {
            if (this.session?.id === id) this.session = null
          })
          await this.state.storage.setAlarm(Date.now() + lifetime)
          return json({ session: id, expiresIn: lifetime / 1000, connection: 'http' }, 201)
        } catch (error) {
          await browser.close().catch(() => {})
          throw error
        }
      }

      if (request.method === 'DELETE') {
        await this.close()
        return json({ closed: true })
      }
      const connection = url.searchParams.get('connection')
      if (connection && connection !== 'http') return json({ error: 'Use connection=http.' }, 400)
      const { page } = this.session
      const website = url.searchParams.get('website')
      let inputSettle
      if (request.method === 'GET' && website) {
        if (!allowed(website)) return json({ error: 'This runtime currently allows https://horizensearch.com.' }, 403)
        await page.goto(website, { waitUntil: 'domcontentloaded', timeout: 12000 })
      } else if (request.method === 'POST') {
        const raw = await request.text()
        if (raw.length > 4096) return json({ error: 'Input event is too large.' }, 400)
        const event = JSON.parse(raw)
        if (event?.type === 'type' && typeof event.text === 'string' && event.text.length <= 2000) {
          await page.keyboard.sendCharacter(event.text)
        } else if (event?.type === 'click' && Number.isFinite(event.x) && Number.isFinite(event.y) &&
            event.x >= 0 && event.x < width && event.y >= 0 && event.y < height) {
          await page.mouse.click(event.x, event.y)
          inputSettle = { idleTime: 80, timeout: 350 }
        } else if (event?.type === 'key' &&
            /^(?:[a-z0-9]|Enter|Tab|Escape|Backspace|Delete|ArrowUp|ArrowDown|ArrowLeft|ArrowRight)$/i.test(event.key || '')) {
          await page.keyboard.press(event.key)
          if (event.key === 'Enter') inputSettle = { idleTime: 150, timeout: 900 }
        } else if (event?.type === 'scroll' && Number.isFinite(event.dy) && Math.abs(event.dy) <= 1500) {
          await page.mouse.wheel({ deltaY: event.dy })
        } else {
          return json({ error: 'Invalid input event.' }, 400)
        }
      } else if (request.method !== 'GET') {
        return json({ error: 'Use GET, POST, or DELETE.' }, 405)
      }
      if (page.url() !== 'about:blank' && !allowed(page.url())) {
        await this.close()
        return json({ error: 'The page moved outside the allowed site.' }, 403)
      }
      if (inputSettle) await page.waitForNetworkIdle(inputSettle).catch(() => {})
      const html = await page.evaluate(() => {
        const copy = document.body.cloneNode(true)
        for (const node of copy.querySelectorAll('script, style, iframe, object, embed, meta, link, svg, template')) node.remove()
        for (const node of copy.querySelectorAll('*')) {
          for (const attr of [...node.attributes]) node.removeAttribute(attr.name)
        }
        return copy.innerHTML.slice(0, 100000)
      })
      const image = await page.screenshot({ type: 'jpeg', quality: 65, encoding: 'base64' })
      await this.state.storage.setAlarm(Date.now() + lifetime)
      return json({ url: page.url(), title: await page.title(), width, height, html, image: 'data:image/jpeg;base64,' + image })
    } catch (error) {
      const message = String(error?.message || '')
      return json({ error: /limit|quota|429/i.test(message) ? 'The browser host reached its usage limit.' : 'The browser could not complete the request.' }, 502)
    } finally {
      this.busy = false
    }
  }
}

export default {
  fetch(request, env) {
    return env.RUNTIME.getByName('cosmic').fetch(request)
  },
}
