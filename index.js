import express from 'express'
import basicAuth from 'express-basic-auth'
import http from 'node:http'
import { createBareServer } from '@tomphttp/bare-server-node'
import path from 'node:path'
import cors from 'cors'
import config from './config.js'
import { browserApi } from './browser-api.js'
const __dirname = process.cwd()
const server = http.createServer()
const app = express(server)
const bareServer = createBareServer('/o/')
const PORT = process.env.PORT || 8080
if (config.challenge) {
  console.log('Password protection is enabled. Usernames are: ' + Object.keys(config.users))
  console.log('Passwords are: ' + Object.values(config.users))

  app.use(
    basicAuth({
      users: config.users,
      challenge: true,
    })
  )
}
app.use(express.json())
app.use(express.urlencoded({ extended: true }))
app.use(cors())
app.get('/api', (req, res, next) => {
  const embed = req.query.fullscreen === 'true' || req.query.fullscreen === 'false' ||
    req.get('Sec-Fetch-Dest') === 'iframe'
  if (!embed || typeof req.query.website !== 'string' || req.query.session || req.get('Authorization')) return next()
  res.set('Cache-Control', 'no-store')
  return res.sendFile(path.join(__dirname, 'static', 'cosmic-browser.html'))
})
app.all(['/api', '/api/create-session'], browserApi)
app.get(['/g', '/ap', '/games.html', '/apps.html'], (req, res) => res.redirect('/'))
if (config.routes !== false) {
  app.get(['/', '/tabs.html'], (req, res) => {
    if (req.path !== '/') return res.redirect('/')
    res.sendFile(path.join(__dirname, 'static', 'tabs.html'))
  })
  app.get('/t', (req, res) => res.redirect('/'))
  app.get(['/emu', '/emu.html'], (req, res) => res.redirect('https://demo.emulatorjs.org/'))
}
const proxyAssets = {
  core: '@mercuryworkshop/scramjet',
  controller: '@mercuryworkshop/scramjet-controller',
  utils: '@mercuryworkshop/scramjet-utils',
  epoxy: '@mercuryworkshop/epoxy-transport',
}
for (const [route, packageName] of Object.entries(proxyAssets)) {
  app.use('/scramjet/' + route, express.static(path.join(__dirname, 'node_modules', packageName, 'dist')))
}
app.use(express.static(path.join(__dirname, 'static')))

if (config.routes !== false) {
  const routes = [
    { path: '/s', file: 'settings.html' },
    { path: '/p', file: 'go.html' },
    { path: '/tos', file: 'tos.html' },
  ]

  routes.forEach((route) => {
    app.get(route.path, (req, res) => {
      res.sendFile(path.join(__dirname, 'static', route.file))
    })
  })
}

if (config.local !== false) {
  app.get('/e/*', (req, res, next) => {
    const baseUrls = [
      'https://raw.githubusercontent.com/v-5x/x/fixy',
      'https://raw.githubusercontent.com/ypxa/y/main',
      'https://raw.githubusercontent.com/ypxa/w/master',
    ]
    fetchData(req, res, next, baseUrls)
  })
}

const fetchData = async (req, res, next, baseUrls) => {
  try {
    const reqTarget = baseUrls.map((baseUrl) => `${baseUrl}/${req.params[0]}`)
    let data
    let asset

    for (const target of reqTarget) {
      asset = await fetch(target)
      if (asset.ok) {
        data = await asset.arrayBuffer()
        break
      }
    }

    if (data) {
      res.end(Buffer.from(data))
    } else {
      next()
    }
  } catch (error) {
    console.error('Error fetching:', error)
    next(error)
  }
}

server.on('request', (req, res) => {
  if (bareServer.shouldRoute(req)) {
    bareServer.routeRequest(req, res)
  } else {
    app(req, res)
  }
})

server.on('upgrade', (req, socket, head) => {
  if (bareServer.shouldRoute(req)) {
    bareServer.routeUpgrade(req, socket, head)
  } else {
    socket.end()
  }
})

server.on('listening', () => {
  console.log(`Running at http://localhost:${PORT}`)
})

server.listen({
  port: PORT,
})
