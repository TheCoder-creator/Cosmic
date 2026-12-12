document.addEventListener('DOMContentLoaded', function () {
  const addTabButton = document.getElementById('add-tab')
  const tabList = document.getElementById('tab-list')
  const iframeContainer = document.getElementById('iframe-container')

  const address = document.getElementById('searchbar')
  document.getElementById('inpbox').addEventListener('submit', (event) => {
    event.preventDefault()
    navigate(iframeContainer.querySelector('iframe.active'), address.value)
  })

  function navigate(activeIframe, input) {
    if (!activeIframe) return
    const url = browserDestination(input)
    if (!url) return
    const engine = localStorage.getItem('dy')
    const prefix = engine === 'true' || engine === 'auto' ? '/a/q/' : '/a/'
    activeIframe.dataset.tabUrl = url
    activeIframe.src = prefix + __uv$config.encodeUrl(url)
    address.value = url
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
            address.value = nextIframeToActivate.dataset.tabUrl || ''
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
    newIframe.src = '/?tab=1'
    newIframe.addEventListener('cosmic-tab-search', (event) => navigate(newIframe, event.detail))
    newIframe.dataset.tabId = tabCounter
    newIframe.classList.add('active')
    iframeContainer.appendChild(newIframe)

    newIframe.addEventListener('load', () => {
      const title = newIframe.dataset.tabUrl ? newIframe.contentDocument?.title || newIframe.dataset.tabUrl : 'New Tab'
      tabTitle.textContent = title
    })

    tabCounter++
  })

  addTabButton.click()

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
      address.value = selectedIframe.dataset.tabUrl || ''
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

function goBack() {
  const iframeContainer = document.getElementById('iframe-container')
  const iframes = Array.from(iframeContainer.querySelectorAll('iframe'))
  const activeIframe = iframes.find((iframe) => iframe.classList.contains('active'))
  activeIframe.contentWindow.history.back()
}

function goForward() {
  const iframeContainer = document.getElementById('iframe-container')
  const iframes = Array.from(iframeContainer.querySelectorAll('iframe'))
  const activeIframe = iframes.find((iframe) => iframe.classList.contains('active'))
  activeIframe.contentWindow.history.forward()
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
