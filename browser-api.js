export async function browserApi(req, res) {
  res.set('Cache-Control', 'no-store')
  res.set('Referrer-Policy', 'no-referrer')
  const upstream = process.env.COSMIC_BROWSER_API_URL
  if (!upstream) return res.status(503).json({ error: 'The browser runtime is not configured.' })

  try {
    const target = new URL(req.path === '/api/create-session' ? '/api/create-session' : '/api', upstream)
    target.search = req.originalUrl.slice(req.originalUrl.indexOf('?') + 1)
    if (!req.originalUrl.includes('?')) target.search = ''
    const response = await fetch(target, {
      method: req.method,
      headers: {
        authorization: req.get('authorization') || '',
        'content-type': 'application/json',
      },
      body: req.method === 'POST' ? JSON.stringify(req.body || {}) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(20000),
    })
    return res.status(response.status).type('application/json').send(await response.text())
  } catch {
    return res.status(502).json({ error: 'The browser runtime did not respond.' })
  }
}
