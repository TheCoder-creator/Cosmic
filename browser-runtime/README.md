# Cosmic browser API

Run the Chromium runtime on a persistent Node host. Install Chromium and set `CHROMIUM_PATH` to its executable. Set `COSMIC_BROWSER_KEY` to a server-only credential and `COSMIC_BROWSER_ORIGINS` to a comma-separated list of exact origins the operator has authorized for this browser. Install with `npm ci` and start with `npm start` from this directory. Give the runtime a network boundary appropriate to the configured sites. Its request handler serves configured origins and caps sessions at four.

Set `COSMIC_BROWSER_API_URL` in the Cosmic deployment to the runtime's HTTPS origin. Place the runtime behind its own TLS endpoint. The Vercel gateway forwards the existing bearer header to that fixed endpoint.

- `POST /api/create-session` uses the server-only key as a bearer credential. It returns an opaque session token. Keep the creation key on your backend and give the HTML client only the session token.
- `GET /api?website=https%3A%2F%2Fyour-site.example&connection=http` uses the session token as the bearer credential. It returns the browser URL, title, sanitized HTML, and a JPEG viewport. Omit `website` to get the current snapshot. The API also accepts `session` in the query for compatibility, though an Authorization header keeps it out of the URL.
- `POST /api` uses the same session credential. Send `{"type":"click","x":100,"y":200}`, `{"type":"type","text":"hello"}`, `{"type":"key","key":"Enter"}`, or `{"type":"scroll","dy":500}`.
- `DELETE /api` closes the session with the same credential. Idle sessions expire after ten minutes.

Import `mountCosmicBrowser` from `/assets/scripts/cosmic-browser-client.mjs` and call it with a container element and `{ session }`. Its `navigate(url)` method renders the viewport from the response in an image and sends clicks and keystrokes back over HTTP. The optional `html` field is a text-oriented snapshot for clients with their own renderer. Active scripts, redirects, and upstream WebSockets are disabled in this runtime. The connection transport is authenticated HTTP.

## Hosted Cosmic deployment

The production gateway uses the Cloudflare Chromium runtime in `cloudflare-worker.js`. The Worker uses the Browser Rendering binding named `BROWSER`, a Durable Object binding named `RUNTIME` for `BrowserRuntime`, and a secret named `COSMIC_BROWSER_KEY`. Bundle it with `@cloudflare/puppeteer@2.0.1` before uploading. The hosted runtime currently accepts `https://horizensearch.com`, supports one active session at a time, and expires idle sessions after one minute.

Open `/cosmic-browser.html` with a session token. For personal testing, select **API key for a new session** and enter the private production key. The HTML keeps credentials in memory. Never publish the creation key with an HTML file you plan to share.


## Embed a browser session

```html
<iframe
  src="https://cosmic-eight-nu.vercel.app/api/?website=https%3A%2F%2Fhorizensearch.com%2F&amp;fullscreen=true"
  title="Cosmic browser"
  width="960"
  height="720"
  allowfullscreen
></iframe>
```

Enter a short-lived session token to open the requested page. Your backend can create a session and append `#session=YOUR_SHORT_LIVED_TOKEN` to connect automatically. The embed clears the fragment after reading it. Keep the API key on your backend. Set `fullscreen=false` to hide the fullscreen control. The hosted runtime's website rules apply to embeds.
