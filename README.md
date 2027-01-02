# Lotería del Desierto — single-device party caller

An offline-first PWA that calls the 54 classic lotería cards: shuffles, draws
without repeats, announces each card in Mexican Spanish, English, or Polish, and
auto-advances at a speed you set. Players use physical tablas — this is just the
caller, run on one device (a TV, a laptop, a phone propped on the snack table).

The theme is *Cantina del Desierto*: warm cantina light, desert dusk, big
display type. Everything is static and precached, so once it loads it runs with
no backend and no network.

## Features

- Shuffle → draw all 54 unique cards → "round over" → new round
- Trilingual ES/EN/PL: one toggle cycles the UI copy, the on-screen card names,
  and the announcer voice together
- Transport controls (Prev / Pause–Play / Repeat / Next) as labelled SVG icons
  with tooltips, plus keyboard shortcuts
- Auto-advance from 2–10s, adjustable in Settings
- Called-cards strip that auto-scrolls to keep the latest draw in view
  (vertical rail on wide screens, bottom rail on phones)
- Keep-screen-awake toggle so the device doesn't sleep mid-round
- Seedable deck via `?seed=` for reproducible card order
- Multiple card styles, selectable in Settings (only "Clásico" ships today)
- Settings and preferences persist in `localStorage`

### Keyboard shortcuts

| Key       | Action             |
|-----------|--------------------|
| `→`       | Next card          |
| `←`       | Previous card      |
| `Space`   | Pause / resume     |
| `R`       | Repeat current call|
| `Esc`     | Close settings     |

## Screenshots

| Start | Playing | Settings |
|-------|---------|----------|
| ![Start screen](docs/screenshots/start.png) | ![Calling a card](docs/screenshots/playing.png) | ![Settings panel](docs/screenshots/settings.png) |

Shown in Spanish; the whole interface (and the announcer's voice) switches to
English or Polish from the language toggle.

## Quick start

```bash
npm install
npm run dev        # http://localhost:5173  (and your LAN IP, printed on start)
```

`npm run dev` runs Vite with `--host`, so the caller is reachable from any
device on the same network at `http://<lan-ip>:5173` — handy for testing on the
phone or TV you'll actually run the party on.

Production / offline PWA:

```bash
npm run build                 # → dist/
npm run preview -- --host     # http://<lan-ip>:4173
```

The built app in `dist/` precaches every card image and audio clip (~8 MB of
static assets), so it works fully offline once loaded — good for spotty
gathering wifi. Install it to the home screen on a phone or tablet for a
fullscreen caller.

## Development

| Command                     | What it does                                  |
|-----------------------------|-----------------------------------------------|
| `npm run dev`               | Vite dev server on LAN (`:5173`)              |
| `npm run build`             | Type-check + production build to `dist/`      |
| `npm run preview -- --host` | Serve the built bundle on LAN (`:4173`)       |
| `npx vitest run`            | Unit + component tests                        |
| `npx playwright test`       | End-to-end tests                              |

The whole game lives in `src/App.tsx`. The supporting modules are small and
focused: `deck.ts` (shuffle, seedable PRNG, card styles), `i18n.ts` (ES/EN/PL
strings), `useWakeLock.ts` (keep-awake logic), and `nosleepAssets.ts` (the
base64 fallback videos).

## Testing

Two suites, both run against real behaviour rather than mocks.

- **Unit / component** — 33 tests via Vitest + Testing Library (jsdom). Covers
  the deck (determinism, no-repeat draws, seed parsing), the wake-lock hook, and
  the app's round lifecycle. Run with `npx vitest run`.
- **End-to-end** — 20 tests via Playwright across Chromium and an emulated
  Pixel 5. The config auto-builds and previews the production bundle, then pins
  card order with `?seed=` for deterministic assertions, so e2e exercises the
  same bundle and service worker that ship. Run with `npx playwright test`.

## Project structure

```
loteria/
├── data/cards.json          canonical deck: {id, es, en} for 1–54 (source of truth)
├── public/
│   ├── cards/classic/       54 card PNGs (248×404), keyed by id
│   ├── audio/es/            55 Spanish clips (54 cards + intro)
│   ├── audio/en/            55 English clips (54 cards + intro)
│   ├── audio/pl/            55 Polish clips (54 cards + intro)
│   └── fonts/               self-hosted Alfa Slab One (display) + Archivo (UI)
├── src/
│   ├── App.tsx              the whole caller
│   ├── deck.ts              shuffle, mulberry32 PRNG, ?seed= parsing, STYLES
│   ├── i18n.ts              ES/EN/PL UI strings
│   ├── useWakeLock.ts       Screen Wake Lock + NoSleep fallback
│   ├── nosleepAssets.ts     base64 muted fallback videos
│   ├── cards.json           app copy of data/cards.json
│   └── styles.css           Cantina del Desierto theme
├── scripts/                 asset-generation scripts (see below)
├── e2e/                     Playwright specs
├── vite.config.ts           Vite + vite-plugin-pwa (manifest, precache globs)
└── playwright.config.ts
```

## Asset pipeline

The card art and audio are generated offline and committed, so a normal
`npm install` build needs none of the tooling below. Everything is reproducible
if you need to regenerate it; each script has its own Python virtualenv.

- `scripts/slice.py` crops the 54 cards from a source sheet (black-keyline
  detection plus a 3px white border) and writes 248×404 PNGs to
  `public/cards/classic/`. Edit the grid constants for a different sheet.
- `scripts/tts.py` renders the announcer audio with Piper offline TTS —
  `es_MX-claude-high` for Spanish, `en_US-lessac-high` for English, and
  `pl_PL-gosia-medium` for Polish — writing 55 MP3s each to `public/audio/es/`,
  `public/audio/en/`, and `public/audio/pl/`. It uses the `.ttsvenv` virtualenv
  with voices staged in `.voices/`.
- `scripts/nosleep.sh` generates the tiny base64 muted-video wake-lock fallbacks
  baked into `src/nosleepAssets.ts`.

### Adding a new card style

1. Drop 54 images named `1.png … 54.png` into `public/cards/<newstyle>/`.
2. Add `{ id, name, dir }` to `STYLES` in `src/deck.ts`.

It then appears in the Settings style picker.

## Deployment

There are two ways to run this, and they're good at different things. Pick based
on whether you need it to work away from home.

### GitHub Pages (HTTPS, works offline anywhere)

Pushing to `main` triggers the Pages workflow, which builds and publishes the
app at <https://gkulasik.github.io/loteria-web/>. Because that's a stable public
HTTPS URL, you can open it once, add it to your home screen, and from then on it
runs fully offline on that device — at a park, on a plane, wherever. The service
worker caches everything against that one origin and keeps serving it with no
network.

HTTPS also means the native Screen Wake Lock API is available, so keep-awake
uses that directly with no video fallback needed.

### Docker on the home LAN (private, but only on-network)

The repo also ships a Docker setup that serves the built bundle behind nginx on
a host port, with `restart: unless-stopped` so it survives reboots.

```bash
docker compose up -d     # serves on http://<host>:8080
```

The catch worth understanding: a LAN Docker deploy only works while you're on
that network. A service worker caches per origin, and browsers won't even
register a service worker over plain HTTP on a non-`localhost` address — so the
LAN build can't turn into a true carry-it-anywhere offline app. If what you want
is "load it at home, then use it anywhere with no network," that's the HTTPS
Pages deploy, not the LAN one.

See [DEPLOY.md](./DEPLOY.md) for both paths in full: Pages setup and base path,
the Docker update flow, the static-server alternative, and PWA cache caveats.

## Offline / install as an app

On a stable HTTPS origin (the Pages deploy), open the app, then use your
browser's "Add to Home Screen" or "Install." After that it launches fullscreen
and runs fully offline on any device, anywhere. On iOS you have to do the "Add
to Home Screen" step manually in Safari, and iOS may evict the cache if the app
sits unused for a long stretch — just open it once with a connection to refill
it before a party.

## Browser support and the wake-lock note

Targets current evergreen browsers (Chrome/Edge, Firefox, Safari) on desktop
and mobile. The install-to-home-screen PWA experience is best in
Chromium-based browsers.

Keep-screen-awake uses the native **Screen Wake Lock API**, which the browser
only exposes in a *secure context* — HTTPS or `localhost`. Over a plain-HTTP LAN
IP (e.g. `http://192.168.1.20:8080`) the native API is unavailable, so the app
falls back to a looping muted video (NoSleep). Either way the toggle works; the
fallback is just how it keeps the screen on when there's no secure context.

## License

Released under the PolyForm Noncommercial License 1.0.0 — see [LICENSE](./LICENSE).
You're free to use, copy, change, and share it for any noncommercial purpose:
personal, family, community. Just not for commercial gain.

## Credits and attribution

The classic card art, the Piper voices, and the fonts all come from other
people's work. See [CREDITS.md](./CREDITS.md) for who and what.
