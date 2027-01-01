# Lotería del Desierto — single-device party caller

An offline-first PWA that calls the 54 classic lotería cards: shuffles, draws
without repeats, announces each card in Mexican Spanish or English, and
auto-advances at a speed you set. Players use physical tablas — this is just the
caller, run on one device (a TV, a laptop, a phone propped on the snack table).

The theme is *Cantina del Desierto*: warm cantina light, desert dusk, big
display type. Everything is static and precached, so once it loads it runs with
no backend and no network.

## Features

- Shuffle → draw all 54 unique cards → "round over" → new round
- Bilingual ES/EN: one toggle switches the UI copy, the on-screen card names,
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

_Placeholder — add captures of the caller view, the called-cards strip, and the
settings panel here before handing the repo off._

| Caller | Settings |
|--------|----------|
| _TODO_ | _TODO_   |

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
focused: `deck.ts` (shuffle, seedable PRNG, card styles), `i18n.ts` (ES/EN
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
│   └── fonts/               self-hosted Alfa Slab One (display) + Archivo (UI)
├── src/
│   ├── App.tsx              the whole caller
│   ├── deck.ts              shuffle, mulberry32 PRNG, ?seed= parsing, STYLES
│   ├── i18n.ts              ES/EN UI strings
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
  `es_MX-claude-high` for Spanish and `en_US-lessac-high` for English — writing
  55 MP3s each to `public/audio/es/` and `public/audio/en/`. It uses the
  `.ttsvenv` virtualenv with voices staged in `.voices/`.
- `scripts/nosleep.sh` generates the tiny base64 muted-video wake-lock fallbacks
  baked into `src/nosleepAssets.ts`.

### Adding a new card style

1. Drop 54 images named `1.png … 54.png` into `public/cards/<newstyle>/`.
2. Add `{ id, name, dir }` to `STYLES` in `src/deck.ts`.

It then appears in the Settings style picker.

## Deployment

For always-on LAN hosting, the repo ships a Docker setup that serves the built
bundle behind nginx. The short version:

```bash
docker compose up -d     # serves on http://<host>:8080
```

See [DEPLOY.md](./DEPLOY.md) for the full walkthrough, how to update a running
container, the plain static-server alternative, and PWA cache caveats.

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

_TODO — add a license before publishing. Note that the classic Don Clemente card
art is trademarked and fine only for private use; a public release should ship
owned artwork._
