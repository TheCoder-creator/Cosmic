async function openCosmicBlank() {
  const popup = window.open('about:blank', '_blank')
  if (!popup || popup.closed) return false

  try {
    const app = new URL('/', document.baseURI)
    if (location.pathname === '/') app.search = location.search
    const response = await fetch(app)
    if (!response.ok) throw new Error('Could not load Cosmic')
    const html = await response.text()
    if (popup.closed) return false
    const base = '<base href="' + app.href.replaceAll('&', '&amp;').replaceAll('"', '&quot;') + '">'
    popup.document.open()
    popup.document.write(html.replace('<head>', '<head>' + base))
    popup.document.close()
    return true
  } catch {
    popup.close()
    return false
  }
}

document.addEventListener('DOMContentLoaded', () => {
  const button = document.getElementById('open-about-blank')
  if (!button || window !== top || location.protocol === 'about:') return
  button.hidden = false
  const message = document.getElementById('about-blank-status')
  const openBlank = async () => {
    button.disabled = true
    const opened = await openCosmicBlank()
    button.disabled = false
    message.hidden = opened
    return opened
  }
  button.addEventListener('click', openBlank)
  if (localStorage.getItem('ab') !== 'false') openBlank()
})
