const defaultWispRelay = 'wss://route.horizensearch.com'

let controllerPromise
const scramjetFrames = new WeakMap()

function loadScramjetScript(src) {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = src
    script.onload = resolve
    script.onerror = () => {
      script.remove()
      reject(new Error('Scramjet could not load.'))
    }
    document.head.append(script)
  })
}

async function startScramjet(relay) {
  if (location.protocol === 'about:') throw new Error('Scramjet needs the regular Cosmic page.')
  let endpoint
  try {
    endpoint = new URL(relay)
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname)
    if (endpoint.protocol !== 'wss:' && !(local && endpoint.protocol === 'ws:')) throw Error()
    if (endpoint.username || endpoint.password || endpoint.hash) throw Error()
  } catch {
    throw new Error('Set a valid Wisp relay URL in Settings.')
  }
  if (!window.$scramjetController) {
    await loadScramjetScript('/scramjet/core/scramjet.js')
    await loadScramjetScript('/scramjet/controller/controller.api.js')
    await loadScramjetScript('/scramjet/utils/scramjet-utils.js')
    await loadScramjetScript('/scramjet/epoxy/index.js')
  }
  await navigator.serviceWorker.register('/scramjet-sw.js', { updateViaCache: 'none' })
  const registration = await navigator.serviceWorker.ready
  const { Controller, config } = window.$scramjetController
  config.injectPath = '/scramjet/controller/controller.inject.js'
  config.wasmPath = '/scramjet/core/scramjet.wasm'
  config.scramjetPath = '/scramjet/core/scramjet.js'
  const transport = new window.EpoxyTransport.default({ wisp: endpoint.href })
  const controller = new Controller({ serviceworker: registration.active, transport })
  await controller.wait()
  return controller
}

async function prepareScramjetFrame(frame) {
  controllerPromise ||= startScramjet(localStorage.getItem('cosmic.wispRelay') || defaultWispRelay).catch(error => {
    controllerPromise = null
    throw error
  })
  const controller = await controllerPromise
  if (!scramjetFrames.has(frame)) scramjetFrames.set(frame, controller.createFrame(frame))
  return scramjetFrames.get(frame)
}
