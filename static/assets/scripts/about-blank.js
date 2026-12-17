async function openCosmicBlank(pathname = '/') {
  const popup = window.open('about:blank', '_blank')
  if (!popup || popup.closed) return false

  try {
    const url = new URL(pathname, document.baseURI)
    const response = await fetch(url)
    if (!response.ok || popup.closed) throw new Error('Could not load Cosmic')
    const doc = popup.document
    const page = new DOMParser().parseFromString(await response.text(), 'text/html')
    const scripts = [...page.querySelectorAll('script')]
    for (const script of scripts) script.remove()
    const base = page.createElement('base')
    base.href = url.href
    page.head.prepend(base)
    page.body.style.visibility = 'hidden'
    doc.documentElement.replaceChildren(doc.importNode(page.head, true), doc.importNode(page.body, true))

    for (const source of scripts) {
      const script = doc.createElement('script')
      for (const attribute of source.attributes) script.setAttribute(attribute.name, attribute.value)
      script.textContent = source.textContent
      if (source.hasAttribute('src') && !source.hasAttribute('async')) {
        await new Promise(resolve => {
          script.onload = resolve
          script.onerror = resolve
          doc.head.append(script)
        })
      } else {
        doc.head.append(script)
      }
    }

    doc.dispatchEvent(new popup.Event('DOMContentLoaded', { bubbles: true }))
    popup.dispatchEvent(new popup.Event('load'))
    doc.body.style.removeProperty('visibility')
    return true
  } catch {
    popup.close()
    return false
  }
}

document.addEventListener('DOMContentLoaded', () => {
  if (window !== top) return
  if (location.protocol === 'about:') {
    for (const link of document.querySelectorAll('[data-blank-page]')) {
      link.addEventListener('click', async (event) => {
        if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
        event.preventDefault()
        if (!await openCosmicBlank(link.dataset.blankPage)) alert('Allow popups to open this page.')
      })
    }
    return
  }
  const button = document.getElementById('open-about-blank')
  if (!button) return
  button.hidden = false
  button.addEventListener('click', async () => {
    button.disabled = true
    await openCosmicBlank()
    button.disabled = false
  })
})
