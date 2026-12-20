document.addEventListener('DOMContentLoaded', () => {
  const tabList = document.getElementById('tab-list')
  const frames = document.getElementById('iframe-container')
  const address = document.getElementById('searchbar')
  const pageUrl = new URL(document.baseURI)
  const embedded = /^\/api\/?$/.test(pageUrl.pathname)
  const sessionKey = embedded ? 'cosmic.embed.tabs' : 'cosmic.tabs'
  if (embedded && pageUrl.searchParams.get('fullscreen') === 'false') {
    document.querySelector('button[aria-label="Fullscreen"]').style.display = 'none'
  }
  const back = document.getElementById('tab-back')
  const forward = document.getElementById('tab-forward')
  const reopen = document.getElementById('reopen-tab')
  const status = document.getElementById('tab-status')
  const statusText = document.getElementById('tab-status-text')
  const retry = document.getElementById('tab-retry')
  const home = { url: '', engine: 'home' }
  const searchOrigin = new URL(cosmicSearchEndpoint).origin
  const engines = ['home', 'search', 'uv', 'dy', 'sj']
  const tabs = new Map()
  const closed = []
  let active
  let dragged

  function webUrl(value) {
    try {
      const url = new URL(value)
      return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
    } catch {
      return ''
    }
  }

  function validEntry(entry) {
    if (!entry || !engines.includes(entry.engine)) return false
    if (entry.engine === 'home') return entry.url === ''
    if (entry.engine === 'search' && !entry.url?.startsWith(cosmicSearchEndpoint)) return false
    return Boolean(webUrl(entry.url))
  }

  function snapshot(tab) {
    return { entries: tab.entries, position: tab.position }
  }

  function saveSession() {
    try {
      const order = Array.from(tabList.children, item => tabs.get(item))
      sessionStorage.setItem(sessionKey, JSON.stringify({
        active: order.indexOf(active),
        tabs: order.map(snapshot),
        closed,
      }))
    } catch {
      // Tabs can still be used when storage is unavailable.
    }
  }

  function updateToolbar() {
    if (!active) return
    address.value = active.entries[active.position].url
    back.disabled = active.position === 0
    forward.disabled = active.position === active.entries.length - 1
    reopen.disabled = !closed.length
    status.hidden = !active.loading && !active.error
    statusText.textContent = active.loading ? 'Loading…' : active.error
    retry.hidden = !active.error
  }

  function selectTab(tab) {
    if (active) {
      active.item.classList.remove('active')
      active.frame.classList.remove('active')
      active.label.removeAttribute('aria-current')
    }
    active = tab
    tab.item.classList.add('active')
    tab.frame.classList.add('active')
    tab.label.setAttribute('aria-current', 'page')
    updateToolbar()
    if (!tab.started) showEntry(tab)
    saveSession()
  }

  function finishLoad(tab, error = '') {
    clearTimeout(tab.timer)
    tab.loading = false
    tab.error = error
    if (tab === active) updateToolbar()
  }

  async function showEntry(tab) {
    const entry = tab.entries[tab.position]
    const attempt = ++tab.attempt
    tab.started = true
    tab.preparing = entry.engine === 'sj'
    tab.loading = true
    tab.error = ''
    clearTimeout(tab.timer)
    tab.timer = setTimeout(() => {
      finishLoad(tab, 'This page is taking too long. Check your connection or relay, then retry.')
    }, 15000)
    if (tab === active) updateToolbar()

    try {
      if (entry.engine === 'sj') {
        const frame = await prepareScramjetFrame(tab.frame)
        if (tab.attempt !== attempt || !tabs.has(tab.item)) return
        tab.preparing = false
        frame.go(entry.url)
      } else if (entry.engine === 'home') {
        tab.frame.src = '/index.html?tab=1'
      } else if (entry.engine === 'search') {
        tab.frame.src = entry.url
      } else {
        if (embedded) {
          tab.preparing = true
          const registration = await navigator.serviceWorker.register('/sw.js?v=4', { scope: '/a/' })
          if (!registration.active) {
            const worker = registration.installing || registration.waiting
            if (!worker) throw new Error('Cosmic could not start the proxy in this frame.')
            await new Promise((resolve, reject) => {
              const check = () => {
                if (worker.state === 'activated' || worker.state === 'redundant') {
                  worker.removeEventListener('statechange', check)
                  if (worker.state === 'activated') resolve()
                  else reject(new Error('Cosmic could not start the proxy in this frame.'))
                }
              }
              worker.addEventListener('statechange', check)
              check()
            })
          }
          if (tab.attempt !== attempt || !tabs.has(tab.item)) return
          tab.preparing = false
        }
        const prefix = entry.engine === 'dy' ? '/a/q/' : '/a/'
        tab.frame.src = prefix + __uv$config.encodeUrl(entry.url)
      }
    } catch (error) {
      if (tab.attempt === attempt) {
        tab.preparing = false
        const blocked = embedded && (error.name === 'SecurityError' || /denied permission to use Service Worker/.test(error.message))
        finishLoad(tab, blocked
          ? 'Your browser blocks Cosmic’s service worker in this frame.'
          : error.message || 'This page could not load.')
      }
    }
  }

  function remember(tab, entry) {
    if (tab.entries[tab.position].url === entry.url && tab.entries[tab.position].engine === entry.engine) return false
    tab.entries.splice(tab.position + 1, Infinity, entry)
    if (tab.entries.length > 30) tab.entries.shift()
    tab.position = tab.entries.length - 1
    saveSession()
    return true
  }

  function openEntry(tab, entry) {
    if (tab && remember(tab, entry)) showEntry(tab)
  }

  function moveHistory(offset) {
    if (!active) return
    const next = active.position + offset
    if (next < 0 || next >= active.entries.length) return
    active.position = next
    showEntry(active)
    saveSession()
  }

  function navigate(tab, input) {
    const url = webUrl(browserDestination(input))
    if (!url) return
    const engine = url.startsWith(cosmicSearchEndpoint)
      ? 'search'
      : localStorage.getItem('cosmic.proxy') ||
        (['true', 'auto'].includes(localStorage.getItem('dy')) ? 'dy' : 'uv')
    if (engines.includes(engine)) openEntry(tab, { url, engine })
  }

  function observedEntry(tab) {
    try {
      const locationInTab = new URL(tab.frame.contentWindow.location.href)
      if (locationInTab.origin !== window.origin) return
      const parts = locationInTab.pathname + locationInTab.search + locationInTab.hash
      const scramjet = scramjetFrames.get(tab.frame)
      if (scramjet && parts.startsWith(scramjet.prefix)) {
        const url = webUrl(decodeURIComponent(locationInTab.pathname.slice(scramjet.prefix.length)) + locationInTab.hash)
        if (url) return { url, engine: 'sj' }
      }
      const engine = parts.startsWith('/a/q/') ? 'dy' : 'uv'
      const prefix = engine === 'dy' ? '/a/q/' : '/a/'
      if (parts.startsWith(prefix)) {
        const url = webUrl(__uv$config.decodeUrl(parts.slice(prefix.length)))
        if (url) return { url, engine }
      }
    } catch {
      // Cross-origin results are tracked through their verified messages.
    }
  }

  function createTab(state = { entries: [home], position: 0 }, activate = true) {
    const item = document.createElement('li')
    item.draggable = true
    const label = document.createElement('button')
    label.type = 'button'
    label.className = 'tab-title'
    label.textContent = state.entries[state.position].url || 'New Tab'
    const close = document.createElement('button')
    close.type = 'button'
    close.className = 'close-tab'
    close.textContent = '×'
    close.setAttribute('aria-label', 'Close tab')
    const frame = document.createElement('iframe')
    frame.title = 'Cosmic browser tab'
    frame.referrerPolicy = 'origin'
    const tab = { ...state, item, label, frame, attempt: 0, loading: false, error: '' }

    label.addEventListener('click', () => selectTab(tab))
    close.addEventListener('click', () => {
      const next = item.nextElementSibling || item.previousElementSibling
      closed.push(snapshot(tab))
      if (closed.length > 10) closed.shift()
      clearTimeout(tab.timer)
      tabs.delete(item)
      frame.remove()
      item.remove()
      if (tab === active) {
        if (next) selectTab(tabs.get(next))
        else createTab()
      }
      updateToolbar()
      saveSession()
    })
    frame.addEventListener('cosmic-tab-search', (event) => navigate(tab, event.detail))
    frame.addEventListener('error', () => finishLoad(tab, 'This page could not load.'))
    frame.addEventListener('load', () => {
      if (!tab.started || tab.preparing) return
      const documentUrl = frame.contentDocument?.URL
      if (documentUrl === 'about:blank') return
      if (documentUrl === window.origin + '/index.html?tab=1' && tab.entries[tab.position].engine !== 'home') return
      const entry = observedEntry(tab)
      if (entry && tab.loading) {
        tab.entries[tab.position] = entry
        saveSession()
      } else if (entry) {
        remember(tab, entry)
      }
      const current = tab.entries[tab.position]
      const title = frame.contentDocument?.title
      const errorPage = title && /^(proxy error|ultraviolet error|scramjet error|error loading page)/i.test(title)
      label.textContent = current.url ? title || new URL(current.url).hostname : 'New Tab'
      finishLoad(tab, errorPage ? 'The proxy could not load this page.' : '')
    })
    item.append(label, close)
    tabs.set(item, tab)
    tabList.append(item)
    frames.append(frame)
    if (activate) selectTab(tab)
    return tab
  }

  function validState(state) {
    return state && Array.isArray(state.entries) && state.entries.length <= 30 &&
      Number.isInteger(state.position) && state.position >= 0 && state.position < state.entries.length &&
      state.entries.every(validEntry)
  }

  try {
    const session = JSON.parse(sessionStorage.getItem(sessionKey))
    const restored = Array.isArray(session?.tabs) ? session.tabs.filter(validState).slice(0, 12) : []
    const recentlyClosed = Array.isArray(session?.closed) ? session.closed.filter(validState).slice(-10) : []
    closed.push(...recentlyClosed)
    const restoredTabs = restored.map(state => createTab(state, false))
    if (restoredTabs.length) selectTab(restoredTabs[session.active] || restoredTabs[0])
  } catch {
    // An invalid or older session starts with a fresh tab.
  }

  if (!active) createTab()
  if (embedded) {
    const url = webUrl(pageUrl.searchParams.get('website'))
    if (url) openEntry(active, { url, engine: 'uv' })
  }

  const initialQuery = embedded ? null : pageUrl.searchParams.get('q')
  if (initialQuery?.trim()) {
    if (location.protocol !== 'about:') history.replaceState(null, '', '/')
    navigate(active, initialQuery)
  }

  document.getElementById('add-tab').addEventListener('click', () => createTab())
  reopen.addEventListener('click', () => {
    if (closed.length) createTab(closed.pop())
  })
  document.getElementById('tab-home').addEventListener('click', () => openEntry(active, home))
  back.addEventListener('click', () => moveHistory(-1))
  forward.addEventListener('click', () => moveHistory(1))
  document.getElementById('tab-reload').addEventListener('click', () => showEntry(active))
  retry.addEventListener('click', () => showEntry(active))
  document.getElementById('inpbox').addEventListener('submit', (event) => {
    event.preventDefault()
    navigate(active, address.value)
  })

  window.addEventListener('message', (event) => {
    if (event.origin !== searchOrigin || event.data?.type !== 'cosmic:search-navigation') return
    const tab = Array.from(tabs.values()).find(candidate => candidate.frame.contentWindow === event.source)
    if (tab?.entries[tab.position].engine !== 'search') return
    const url = webUrl(event.data.url)
    if (!url) return
    navigate(event.data.newTab === true ? createTab() : tab, url)
  })

  tabList.addEventListener('dragstart', (event) => {
    dragged = event.target.closest('li')
  })
  tabList.addEventListener('dragover', (event) => {
    const target = event.target.closest('li')
    if (!dragged || !target || target === dragged) return
    event.preventDefault()
    const after = event.clientX > target.getBoundingClientRect().left + target.offsetWidth / 2
    tabList.insertBefore(dragged, after ? target.nextSibling : target)
  })
  tabList.addEventListener('dragend', () => {
    dragged = null
    saveSession()
  })

  // Push-state and hash changes do not fire an iframe load event.
  setInterval(() => {
    if (active.loading || active.error) return
    const entry = observedEntry(active)
    if (entry && remember(active, entry)) updateToolbar()
  }, 750)
})

function expand() {
  document.querySelector('#iframe-container iframe.active')?.requestFullscreen()
}

function erudaToggle() {
  const frame = document.querySelector('#iframe-container iframe.active')
  const page = frame?.contentDocument
  if (!page) return
  const eruda = frame.contentWindow.eruda
  if (eruda?._isInit) {
    eruda.destroy()
    return
  }
  const script = page.createElement('script')
  script.src = 'https://cdn.jsdelivr.net/npm/eruda'
  script.onload = () => {
    frame.contentWindow.eruda.init()
    frame.contentWindow.eruda.show()
  }
  page.head.append(script)
}
