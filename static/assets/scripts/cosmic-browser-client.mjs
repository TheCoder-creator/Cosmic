// Use a short-lived session from your server. Keep the session creation key server-side.
export function mountCosmicBrowser(container, { session, endpoint = new URL('/api', import.meta.url) }) {
  const image = document.createElement('img')
  image.tabIndex = 0
  image.alt = 'Remote browser viewport'
  image.style.cssText = 'display:block;width:100%;height:auto;'
  container.replaceChildren(image)
  let queue = Promise.resolve()

  function request(method, query, event) {
    const operation = queue.catch(() => {}).then(async () => {
      const url = new URL(endpoint, document.baseURI)
      url.searchParams.set('connection', 'http')
      if (query) url.searchParams.set('website', query)
      const response = await fetch(url, {
        method,
        headers: { 'Authorization': 'Bearer ' + session, ...(event && { 'Content-Type': 'application/json' }) },
        body: event && JSON.stringify(event),
      })
      const result = await response.json()
      if (!response.ok) {
        const error = new Error(result.error || 'Cosmic browser request failed.')
        error.status = response.status
        throw error
      }
      if (result.image) {
        image.src = result.image
        image.alt = result.title || 'Remote browser viewport'
        image.width = result.width
        image.height = result.height
        container.dispatchEvent(new CustomEvent('cosmic-snapshot', { detail: result }))
      }
      return result
    })
    queue = operation
    return operation
  }

  const send = event => request('POST', '', event)
  const report = operation => operation.catch(error => container.dispatchEvent(new CustomEvent('cosmic-error', { detail: error })))
  image.addEventListener('click', event => {
    const bounds = image.getBoundingClientRect()
    if (!bounds.width || !bounds.height || !image.naturalWidth) return
    image.focus({ preventScroll: true })
    report(send({
      type: 'click',
      x: (event.clientX - bounds.left) * image.naturalWidth / bounds.width,
      y: (event.clientY - bounds.top) * image.naturalHeight / bounds.height,
    }))
  })
  let lastScroll = 0
  image.addEventListener('wheel', event => {
    if (document.activeElement !== image) return
    event.preventDefault()
    const now = performance.now()
    if (now - lastScroll < 120) return
    lastScroll = now
    report(send({ type: 'scroll', dy: Math.max(-1500, Math.min(1500, event.deltaY)) }))
  }, { passive: false })
  image.addEventListener('keydown', event => {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    event.preventDefault()
    report(send(event.key.length === 1 ? { type: 'type', text: event.key } : { type: 'key', key: event.key }))
  })
  return {
    navigate: website => request('GET', website),
    snapshot: () => request('GET'),
    send,
    close: () => request('DELETE'),
  }
}
