const cosmicSearchEndpoint = 'https://horizensearch.com/API/cosmic-respones?q='

window.addEventListener('load', () => {
  navigator.serviceWorker.register(new URL('/sw.js?v=4', document.baseURI), {
    scope: '/a/',
  }).catch(() => {})
})
document.querySelectorAll('#fs, [data-address-form]').forEach((form) => {
  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const input = form.querySelector('input').value
    if (window.frameElement && new URLSearchParams(window.location.search).get('tab') === '1') {
      window.frameElement.dispatchEvent(new CustomEvent('cosmic-tab-search', { detail: input }))
      return
    }
    processUrl(input, '/p')
  })
})

function processUrl(value, path) {
  const url = browserDestination(value)
  if (!url) return
  if (url.startsWith(cosmicSearchEndpoint)) {
    location.href = '/?q=' + encodeURIComponent(new URL(url).searchParams.get('q'))
    return
  }
  sessionStorage.setItem('GoUrl', __uv$config.encodeUrl(url))
  const dy = localStorage.getItem('dy')
  if (path) {
    location.href = path
  } else if (dy === 'true') {
    window.location.href = '/a/q/' + __uv$config.encodeUrl(url)
  } else {
    window.location.href = '/a/' + __uv$config.encodeUrl(url)
  }
}

function browserDestination(value) {
  const text = value.trim()
  if (!text) return ''
  if (isUrl(text)) return /^https?:\/\//i.test(text) ? text : 'https://' + text

  const savedEngine = localStorage.getItem('engine')
  const engine = savedEngine && savedEngine !== 'https://horizensearch.com/?q='
    ? savedEngine
    : cosmicSearchEndpoint
  return engine + encodeURIComponent(text)
}

function go(value) {
  processUrl(value, '/p')
}

function blank(value) {
  processUrl(value)
}
function dy(value) {
  processUrl(value, '/a/q/' + __uv$config.encodeUrl(value))
}
function isUrl(value) {
  if (/\s/.test(value)) return false
  const hasScheme = /^https?:\/\//i.test(value)
  const host = value.split(/[/?#]/, 1)[0]
  if (!hasScheme && !/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?::\d+)?$/u.test(host)) return false
  try {
    return Boolean(new URL(hasScheme ? value : 'https://' + value).hostname)
  } catch {
    return false
  }
}
