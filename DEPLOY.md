# Deploying Lotería del Desierto

This is a static PWA — once built, it's just files behind a web server. There
are two deploy targets set up, and the difference that matters is offline reach:

| Target        | Access            | Works offline                         | Wake Lock        |
|---------------|-------------------|---------------------------------------|------------------|
| GitHub Pages  | Public HTTPS URL  | Yes, anywhere once loaded             | Native API       |
| Docker on LAN | Private, on-network only | Only while you're on that network | Video fallback   |

If you want "load it at home, then use it anywhere with no network," use the
Pages deploy. The LAN Docker host is great for an always-on caller in the house,
but it can't become a carry-it-anywhere offline app — more on why below.

## GitHub Pages (HTTPS, offline anywhere)

A push to `main` triggers `deploy.yml`, which builds the app and publishes it at
<https://gkulasik.github.io/loteria-web/>.

One-time setup in the repo: go to **Settings → Pages** and set the source to
**GitHub Actions**. After that, every push to `main` redeploys on its own.

The build uses a base path of `/loteria-web/` so asset URLs resolve correctly
under the project-pages subpath. That's already wired in the build config — just
keep the published repo name matching the base path.

Why this one works offline anywhere: the origin is a stable public HTTPS URL, so
a browser will register the service worker and cache the whole app against that
origin. Open it once, add it to the home screen, and it runs with no network on
that device from then on. HTTPS is also a secure context, so the native Screen
Wake Lock API is available and no video fallback is needed.

## Docker (always-on LAN host)

The repo ships a `Dockerfile` and `docker-compose.yml`. The image builds the app
and serves `dist/` with nginx. On the host that will run the caller (a NAS, a
spare box, a Pi — anything always-on on the LAN):

```bash
docker compose up -d
```

That starts the container detached, publishes it on **host port 8080**, and sets
`restart: unless-stopped` so it comes back after reboots or crashes. Point any
device on the network at `http://<host-ip>:8080` and it's ready.

| Setting     | Value            |
|-------------|------------------|
| Host port   | `8080`           |
| Restart     | `unless-stopped` |
| Server      | nginx (static)   |

The downside, stated plainly: this only works while you're on the same network,
and it can't become a true offline-anywhere app. Two reasons. A service worker
caches per origin, so a cache built against `http://192.168.1.20:8080` is tied
to that address and means nothing off the LAN. And browsers refuse to register a
service worker at all over plain HTTP on a non-`localhost` host, so the LAN build
never gets to cache itself for offline use the way the HTTPS Pages build does.
For a persistent carry-anywhere install, use Pages.

### Updating the running container

After pulling new code, rebuild the image and recreate the container:

```bash
git pull
docker compose up -d --build
```

Compose rebuilds, swaps in the new container, and leaves the port mapping and
restart policy intact. To check on it or stop it:

```bash
docker compose logs -f     # follow logs
docker compose ps          # status
docker compose down        # stop and remove
```

## Plain static server (alternative)

There's nothing Docker-specific about the output. Build once and serve `dist/`
with whatever static server you have:

```bash
npm run build
npx serve dist             # or: python3 -m http.server --directory dist 8080
```

Any static host — nginx, Caddy, Netlify, GitHub Pages — will do. Just serve the
contents of `dist/` at the web root.

## Service-worker / PWA cache caveats

The app registers a service worker (`vite-plugin-pwa`, `registerType:
autoUpdate`) that precaches the full asset set so it runs offline. A couple of
things to know when deploying:

- **Updates land on the next visit, not instantly.** After you deploy a new
  build, an already-open or installed instance keeps running the cached version
  until the service worker fetches the update and the page is reloaded. With
  `autoUpdate` this happens on the next navigation; a hard refresh forces it.
- **Serve the whole `dist/` as-is.** The precache manifest references hashed
  filenames, so don't rename, strip, or rewrite asset paths at the server.
- **Don't long-cache `sw.js` or `index.html` at the server/CDN.** Let those
  revalidate so clients can discover new builds. The hashed `assets/` files are
  safe to cache forever.
- If a client ever gets wedged on a stale version, clearing the site's data
  (or uninstalling the installed PWA) resets the cache cleanly.

## Wake lock and secure context

The keep-screen-awake feature prefers the native Screen Wake Lock API, which
browsers only expose over HTTPS or `localhost`. A plain-HTTP LAN deployment like
`http://<host-ip>:8080` is **not** a secure context, so the native API won't be
available there — the app automatically falls back to a looping muted video to
hold the screen awake, and the toggle works either way.

If you'd rather use the native API (and pick up other secure-context niceties),
put the container behind a TLS-terminating reverse proxy (Caddy makes this
nearly automatic) and serve it over HTTPS.
