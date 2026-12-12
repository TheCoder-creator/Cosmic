document.addEventListener('DOMContentLoaded', function () {
  const addTabButton = document.getElementById('add-tab')
  const tabList = document.getElementById('tab-list')
  const iframeContainer = document.getElementById('iframe-container')

  const address = document.getElementById('searchbar')
  const back = document.getElementById('tab-back')
  const forward = document.getElementById('tab-forward')
  const home = { src: '/index.html?tab=1', url: '' }
  const histories = new WeakMap()
  const activeFrame = () => iframeContainer.querySelector('iframe.active')

  function updateControls(frame) {
    const { entries, position } = histories.get(frame)
    address.value = entries[position].url
    back.disabled = position === 0
    forward.disabled = position === entries.length - 1
  }

  function showEntry(frame) {
    const { entries, position } = histories.get(frame)
    const entry = entries[position]
    frame.dataset.tabUrl = entry.url
    frame.src = entry.src
    if (frame === activeFrame()) updateControls(frame)
  }

  function openEntry(frame, entry) {
    if (!frame) return
    const history = histories.get(frame)
    if (history.entries[history.position].src === entry.src) return
    history.entries.splice(history.position + 1)
    history.entries.push(entry)
    history.position += 1
    showEntry(frame)
  }

  function moveHistory(offset) {
    const frame = activeFrame()
    if (!frame) return
    const history = histories.get(frame)
    const next = history.position + offset
    if (next < 0 || next >= history.entries.length) return
    history.position = next
    showEntry(frame)
  }

  back.addEventListener('click', () => moveHistory(-1))
  forward.addEventListener('click', () => moveHistory(1))
  document.getElementById('tab-home').addEventListener('click', () => openEntry(activeFrame(), home))
  document.getElementById('inpbox').addEventListener('submit', (event) => {
    event.preventDefault()
    navigate(activeFrame(), address.value)
  })

  function navigate(activeIframe, input) {
    if (!activeIframe) return
    const url = browserDestination(input)
    if (!url) return
    const engine = localStorage.getItem('dy')
    const prefix = engine === 'true' || engine === 'auto' ? '/a/q/' : '/a/'
    const src = url.startsWith(cosmicSearchEndpoint) ? url : prefix + __uv$config.encodeUrl(url)
    openEntry(activeIframe, { src, url })
  }

  let tabCounter = 1

  addTabButton.addEventListener('click', () => {
    const newTab = document.createElement('li')
    const tabTitle = document.createElement('button')
    const newIframe = document.createElement('iframe')

    tabTitle.type = 'button'
    tabTitle.textContent = 'New Tab'
    tabTitle.className = 'tab-title'
    newTab.dataset.tabId = tabCounter
    tabTitle.addEventListener('click', switchTab)
    newTab.setAttribute('draggable', true)

    const closeButton = document.createElement('button')
    closeButton.type = 'button'
    closeButton.classList.add('close-tab')
    closeButton.textContent = '×'
    closeButton.setAttribute('aria-label', 'Close tab')

    closeButton.addEventListener('click', (event) => {
      event.stopPropagation()

      const tabToRemove = tabList.querySelector(`[data-tab-id='${newTab.dataset.tabId}']`)
      const iframeToRemove = iframeContainer.querySelector(`[data-tab-id='${newTab.dataset.tabId}']`)

      if (tabToRemove && iframeToRemove) {
        const wasActive = tabToRemove.classList.contains('active')
        const removedTabId = parseInt(tabToRemove.dataset.tabId)
        tabToRemove.remove()
        iframeToRemove.remove()

        const remainingTabs = Array.from(tabList.querySelectorAll('li'))
        if (!remainingTabs.length) addTabButton.click()
        if (wasActive && remainingTabs.length > 0) {
          let indexToActivate = remainingTabs.findIndex((tab) => parseInt(tab.dataset.tabId) > removedTabId)
          if (indexToActivate === -1) {
            indexToActivate = remainingTabs.length - 1
          }
          const nextTabToActivate = remainingTabs[indexToActivate]
          const nextIframeToActivate = iframeContainer.querySelector(
            `[data-tab-id='${nextTabToActivate.dataset.tabId}']`
          )

          if (nextTabToActivate && nextIframeToActivate) {
            nextTabToActivate.classList.add('active')
            nextIframeToActivate.classList.add('active')
            updateControls(nextIframeToActivate)
          }
        }
      }
    })

    newTab.appendChild(tabTitle)
    newTab.appendChild(closeButton)
    tabList.appendChild(newTab)

    const allTabs = Array.from(tabList.querySelectorAll('li'))
    allTabs.forEach((tab) => tab.classList.remove('active'))
    const allIframes = Array.from(iframeContainer.querySelectorAll('iframe'))
    allIframes.forEach((iframe) => iframe.classList.remove('active'))

    newTab.classList.add('active')

    address.value = ''
    newIframe.title = 'Cosmic browser tab'
    histories.set(newIframe, { entries: [home], position: 0 })
    newIframe.src = home.src
    newIframe.addEventListener('cosmic-tab-search', (event) => navigate(newIframe, event.detail))
    newIframe.dataset.tabId = tabCounter
    newIframe.classList.add('active')
    iframeContainer.appendChild(newIframe)
    updateControls(newIframe)

    newIframe.addEventListener('load', () => {
      const title = newIframe.dataset.tabUrl ? newIframe.contentDocument?.title || newIframe.dataset.tabUrl : 'New Tab'
      tabTitle.textContent = title
    })

    tabCounter++
  })

  addTabButton.click()
  const initialQuery = new URLSearchParams(location.search).get('q')
  if (initialQuery?.trim()) navigate(activeFrame(), initialQuery)

  function switchTab(event) {
    const tabId = event.target.closest('li').dataset.tabId

    const allTabs = Array.from(tabList.querySelectorAll('li'))
    allTabs.forEach((tab) => tab.classList.remove('active'))
    const allIframes = Array.from(iframeContainer.querySelectorAll('iframe'))
    allIframes.forEach((iframe) => iframe.classList.remove('active'))

    const selectedTab = tabList.querySelector(`[data-tab-id='${tabId}']`)
    if (selectedTab) {
      selectedTab.classList.add('active')
    } else {
      console.log('No selected tab found with ID:', tabId)
    }

    const selectedIframe = iframeContainer.querySelector(`[data-tab-id='${tabId}']`)
    if (selectedIframe) {
      selectedIframe.classList.add('active')
      updateControls(selectedIframe)
    } else {
      console.log('No selected iframe found with ID:', tabId)
    }
  }

  let dragTab = null

  tabList.addEventListener('dragstart', (event) => {
    dragTab = event.target
  })

  tabList.addEventListener('dragover', (event) => {
    event.preventDefault()
    const targetTab = event.target
    if (dragTab && targetTab.tagName === 'LI' && targetTab !== dragTab) {
      const targetIndex = Array.from(tabList.children).indexOf(targetTab)
      const dragIndex = Array.from(tabList.children).indexOf(dragTab)
      if (targetIndex < dragIndex) {
        tabList.insertBefore(dragTab, targetTab)
      } else {
        tabList.insertBefore(dragTab, targetTab.nextSibling)
      }
    }
  })

  tabList.addEventListener('dragend', () => {
    dragTab = null
  })
})

function reload() {
  const iframeContainer = document.getElementById('iframe-container')
  const iframes = Array.from(iframeContainer.querySelectorAll('iframe'))
  const activeIframe = iframes.find((iframe) => iframe.classList.contains('active'))
  activeIframe.src = activeIframe.src
}

function expand() {
  const iframeContainer = document.getElementById('iframe-container')
  const iframes = Array.from(iframeContainer.querySelectorAll('iframe'))
  const activeIframe = iframes.find((iframe) => iframe.classList.contains('active'))
  activeIframe.requestFullscreen()
}

function erudaToggle() {
  const iframeContainer = document.getElementById('iframe-container')
  const iframes = Array.from(iframeContainer.querySelectorAll('iframe'))
  const activeIframe = iframes.find((iframe) => iframe.classList.contains('active'))

  const erudaWindow = activeIframe.contentWindow
  const erudaDocument = activeIframe.contentDocument

  if (!erudaWindow || !erudaDocument) return

  if (erudaWindow.eruda?._isInit) {
    erudaWindow.eruda.destroy()
  } else {
    let script = erudaDocument.createElement('script')
    script.src = 'https://cdn.jsdelivr.net/npm/eruda'
    script.onload = function () {
      if (!erudaWindow) return
      erudaWindow.eruda.init()
      erudaWindow.eruda.show()
    }
    erudaWindow.document?.head?.appendChild(script) || erudaDocument.head.appendChild(script)
  }
}
