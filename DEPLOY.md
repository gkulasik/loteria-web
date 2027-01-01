# Deploying Lotería del Desierto

This is a static PWA — once built, it's just files behind a web server. The
recommended setup for always-on LAN hosting is Docker Compose; a plain static
server works too.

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
