import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import cardsData from "./cards.json";
import { STYLES, fisherYates, mulberry32, seedFromSearch, type Card } from "./deck";
import { UI, type Lang } from "./i18n";
import { useWakeLock } from "./useWakeLock";

const CARDS = cardsData as Card[];
const INTRO_MS = 1200;

/**
 * Card image that self-heals: if the request drops (flaky LAN / dev server /
 * resume-from-sleep), retry a couple of times with a cache-busting query
 * before giving up, so a transient miss never leaves a broken-image icon.
 */
function CardImg({ src, alt }: { src: string; alt: string }) {
  const tries = useRef(0);
  return (
    <img
      src={src}
      alt={alt}
      onError={(e) => {
        if (tries.current >= 3) return;
        tries.current += 1;
        const img = e.currentTarget;
        const base = src.split("?")[0];
        setTimeout(() => {
          img.src = `${base}?r=${tries.current}`;
        }, 250 * tries.current);
      }}
    />
  );
}

type Phase = "idle" | "playing" | "paused" | "done";

interface Persisted {
  lang: Lang;
  styleId: string;
  speed: number;
  sound: boolean;
  keepAwake: boolean;
}

const DEFAULTS: Persisted = {
  lang: "es",
  styleId: "papelpicado",
  speed: 4,
  sound: true,
  keepAwake: true,
};

function loadPrefs(): Persisted {
  try {
    const raw = JSON.parse(localStorage.getItem("loteria.prefs") || "{}");
    const merged = { ...DEFAULTS, ...raw };
    // validate / clamp so a corrupt store can't crash or stall the timer
    return {
      lang: merged.lang === "en" || merged.lang === "pl" ? merged.lang : "es",
      styleId: STYLES.some((s) => s.id === merged.styleId) ? merged.styleId : DEFAULTS.styleId,
      speed: Number.isFinite(merged.speed) ? Math.min(10, Math.max(2, Math.round(merged.speed))) : DEFAULTS.speed,
      sound: typeof merged.sound === "boolean" ? merged.sound : DEFAULTS.sound,
      keepAwake: typeof merged.keepAwake === "boolean" ? merged.keepAwake : DEFAULTS.keepAwake,
    };
  } catch {
    return DEFAULTS;
  }
}

export function App() {
  const [prefs, setPrefs] = useState<Persisted>(loadPrefs);
  const [phase, setPhase] = useState<Phase>("idle");
  const [order, setOrder] = useState<number[]>([]); // shuffled card ids
  const [pos, setPos] = useState(-1); // index into order; -1 = not started
  const [showSettings, setShowSettings] = useState(false);

  const wake = useWakeLock();
  const t = UI[prefs.lang];
  const style = STYLES.find((s) => s.id === prefs.styleId) ?? STYLES[0];

  const cardById = useMemo(() => {
    const m = new Map<number, Card>();
    CARDS.forEach((c) => m.set(c.id, c));
    return m;
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("loteria.prefs", JSON.stringify(prefs));
    } catch {
      /* storage unavailable (private mode / quota) — non-fatal */
    }
  }, [prefs]);

  // keep <html lang> in sync for screen-reader pronunciation
  useEffect(() => {
    document.documentElement.lang = prefs.lang;
  }, [prefs.lang]);

  // ---- audio ----
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playAudio = useCallback(
    (file: string) => {
      if (!prefs.sound) return;
      const a = audioRef.current;
      if (!a) return;
      a.pause();
      a.src = `${import.meta.env.BASE_URL}audio/${prefs.lang}/${file}.mp3`;
      a.currentTime = 0;
      // play() returns a Promise in browsers, but can be undefined in some
      // environments; guard so a rejected/absent promise never throws.
      a.play()?.catch(() => {
        /* AbortError on rapid swaps / autoplay gate — ignore */
      });
    },
    [prefs.sound, prefs.lang]
  );

  const currentId = pos >= 0 && pos < order.length ? order[pos] : null;
  const currentCard = currentId ? cardById.get(currentId) ?? null : null;

  // announce whenever the current card changes
  useEffect(() => {
    if (currentId != null) playAudio(String(currentId));
  }, [currentId, playAudio]);

  // ---- game control ----
  const introTimer = useRef<number | null>(null);
  const clearIntro = () => {
    if (introTimer.current != null) {
      window.clearTimeout(introTimer.current);
      introTimer.current = null;
    }
  };

  const startRound = useCallback(() => {
    clearIntro();
    const seed = seedFromSearch(window.location.search);
    const rng = seed === undefined ? Math.random : mulberry32(seed);
    const shuffled = fisherYates(CARDS.map((c) => c.id), rng);
    setOrder(shuffled);
    setPos(-1);
    if (prefs.sound) playAudio("intro");
    if (prefs.keepAwake) wake.enable();
    introTimer.current = window.setTimeout(() => {
      introTimer.current = null;
      setPos(0);
      setPhase("playing");
    }, prefs.sound ? INTRO_MS : 350);
  }, [prefs.sound, prefs.keepAwake, playAudio, wake]);

  const advance = useCallback(
    (dir: 1 | -1) => {
      setPos((p) => {
        const next = p + dir;
        if (next >= order.length) return p; // handled by effect below
        if (next < 0) return 0;
        return next;
      });
    },
    [order.length]
  );

  // derive done + release wake lock as an effect, not inside a setState updater
  const repeat = useCallback(() => {
    if (currentId != null) playAudio(String(currentId));
  }, [currentId, playAudio]);

  const togglePlay = useCallback(() => {
    setPhase((ph) => {
      if (ph === "playing") return "paused";
      if (ph === "paused") {
        if (prefs.keepAwake) wake.enable();
        return "playing";
      }
      return ph;
    });
  }, [prefs.keepAwake, wake]);

  const newRound = useCallback(() => {
    clearIntro();
    wake.disable();
    setPhase("idle");
    setOrder([]);
    setPos(-1);
  }, [wake]);

  const endRound = useCallback(() => {
    clearIntro();
    wake.disable();
    setPhase("done");
  }, [wake]);

  // ---- auto-advance timer ----
  useEffect(() => {
    if (phase !== "playing") return;
    const ms = prefs.speed * 1000;
    const id = window.setTimeout(() => {
      if (pos >= order.length - 1) endRound();
      else advance(1);
    }, ms);
    return () => window.clearTimeout(id);
  }, [phase, pos, prefs.speed, order.length, advance, endRound]);

  // manual next at the end ends the round
  const manualNext = useCallback(() => {
    if (pos >= order.length - 1) endRound();
    else advance(1);
  }, [pos, order.length, advance, endRound]);

  // cleanup on unmount
  useEffect(() => () => clearIntro(), []);

  // ---- keyboard shortcuts (across-the-room caller) ----
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showSettings) {
        if (e.key === "Escape") setShowSettings(false);
        return;
      }
      if (phase !== "playing" && phase !== "paused") return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
      switch (e.key) {
        case " ":
        case "Spacebar":
          e.preventDefault();
          togglePlay();
          break;
        case "ArrowRight":
          e.preventDefault();
          manualNext();
          break;
        case "ArrowLeft":
          e.preventDefault();
          advance(-1);
          break;
        case "r":
        case "R":
          e.preventDefault();
          repeat();
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [phase, showSettings, togglePlay, manualNext, advance, repeat]);

  // ---- settings modal focus management ----
  const panelRef = useRef<HTMLDivElement | null>(null);
  const gearRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!showSettings) return;
    const panel = panelRef.current;
    const first = panel?.querySelector<HTMLElement>("button, [href], input, select, [tabindex]");
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Tab" || !panel) return;
      const f = Array.from(
        panel.querySelectorAll<HTMLElement>('button, input, select, [tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.hasAttribute("disabled"));
      if (f.length === 0) return;
      const firstEl = f[0];
      const lastEl = f[f.length - 1];
      if (e.shiftKey && document.activeElement === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && document.activeElement === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      gearRef.current?.focus();
    };
  }, [showSettings]);

  const calledIds = pos >= 0 ? order.slice(0, pos + 1) : [];
  const remaining = order.length ? order.length - (pos + 1) : 54;
  const inRound = phase === "playing" || phase === "paused";

  // keep the called strip scrolled so the current card stays in view
  const stripRef = useRef<HTMLDivElement | null>(null);
  const curThumbRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!inRound) return;
    curThumbRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
  }, [currentId, inRound]);

  return (
    <div className="app">
      <audio ref={audioRef} preload="auto" />

      <header className="topbar">
        <button
          className="lang"
          aria-label="Change language"
          onClick={() =>
            setPrefs((p) => {
              const order: Lang[] = ["es", "en", "pl"];
              const next = order[(order.indexOf(p.lang) + 1) % order.length];
              return { ...p, lang: next };
            })
          }
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="12" cy="12" r="9" />
            <path d="M3 12h18" />
            <path d="M12 3a14 14 0 0 1 0 18a14 14 0 0 1 0-18Z" />
          </svg>
          <span>{prefs.lang.toUpperCase()}</span>
        </button>
        <div className="brandmark">{phase === "idle" ? "" : "LOTERÍA"}</div>
        <button
          className="gear"
          ref={gearRef}
          onClick={() => setShowSettings(true)}
          aria-label={t.settings}
          aria-haspopup="dialog"
        >
          <GearIcon />
        </button>
      </header>

      <div className="counter" aria-live="polite">
        {t.remaining}: {remaining}
      </div>

      <main className="stage">
        <section className="cardArea">
          {phase === "idle" && (
            <div className="placeholder">
              <h1 className="hero">LOTERÍA</h1>
              <p>{t.tapToStart}</p>
              <button className="bigbtn" onClick={startRound}>
                {t.start}
              </button>
            </div>
          )}

          {phase === "done" && (
            <div className="placeholder">
              <h2>{t.roundOver}</h2>
              <p>{t.allCalled}</p>
              <button className="bigbtn" onClick={startRound}>
                {t.newRound}
              </button>
            </div>
          )}

          {inRound && currentCard && (
            <div className="bigcard">
              <CardImg
                src={`${import.meta.env.BASE_URL}cards/${style.dir}/${currentCard.id}.${style.ext}`}
                alt={currentCard[prefs.lang]}
              />
              <div className="cardname" aria-live="assertive">
                {currentCard[prefs.lang]}
              </div>
            </div>
          )}
        </section>

        {inRound && (
          <aside className="strip" aria-label={t.called} ref={stripRef}>
            {calledIds.map((id) => {
              const c = cardById.get(id)!;
              const isCur = id === currentId;
              return (
                <button
                  key={id}
                  ref={isCur ? curThumbRef : undefined}
                  className={`thumb ${isCur ? "cur" : ""}`}
                  onClick={() => {
                    const idx = order.indexOf(id);
                    if (idx >= 0) {
                      setPhase("paused");
                      setPos(idx);
                    }
                  }}
                  aria-label={c[prefs.lang]}
                  title={c[prefs.lang]}
                >
                  <CardImg src={`${import.meta.env.BASE_URL}cards/${style.dir}/${id}.${style.ext}`} alt="" />
                </button>
              );
            })}
          </aside>
        )}
      </main>

      {inRound && (
        <footer className="controls">
          <button
            className="ctrl"
            onClick={() => advance(-1)}
            disabled={pos <= 0}
            aria-label={t.prev}
            data-tip={t.prev}
          >
            <PrevIcon />
          </button>
          <button
            className="ctrl primary"
            onClick={togglePlay}
            aria-label={phase === "playing" ? t.pause : t.play}
            data-tip={phase === "playing" ? t.pause : t.play}
          >
            {phase === "playing" ? <PauseIcon /> : <PlayIcon />}
          </button>
          <button className="ctrl" onClick={repeat} aria-label={t.repeat} data-tip={t.repeat}>
            <RepeatIcon />
          </button>
          <button className="ctrl" onClick={manualNext} aria-label={t.next} data-tip={t.next}>
            <NextIcon />
          </button>
        </footer>
      )}

      {showSettings && (
        <div className="modal" onClick={() => setShowSettings(false)}>
          <div
            className="panel"
            ref={panelRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="settings-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="panelhead">
              <h3 id="settings-title">{t.settings}</h3>
              <button className="closex" onClick={() => setShowSettings(false)} aria-label={t.close}>
                ✕
              </button>
            </div>

            <label className="row">
              <span>
                {t.speed}: {prefs.speed}
                {t.sec}
              </span>
              <input
                type="range"
                min={2}
                max={10}
                step={1}
                value={prefs.speed}
                onChange={(e) => setPrefs((p) => ({ ...p, speed: Number(e.target.value) }))}
              />
            </label>

            <label className="row">
              <span>{t.style}</span>
              <select value={prefs.styleId} onChange={(e) => setPrefs((p) => ({ ...p, styleId: e.target.value }))}>
                {STYLES.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="row">
              <span>{t.language}</span>
              <select value={prefs.lang} onChange={(e) => setPrefs((p) => ({ ...p, lang: e.target.value as Lang }))}>
                <option value="es">Español</option>
                <option value="en">English</option>
                <option value="pl">Polski</option>
              </select>
            </label>

            <label className="row toggle">
              <span>{t.sound}</span>
              <input type="checkbox" checked={prefs.sound} onChange={(e) => setPrefs((p) => ({ ...p, sound: e.target.checked }))} />
            </label>

            <label className="row toggle">
              <span>
                {t.keepAwake} {wake.supported ? "" : `(${prefs.lang === "es" ? "no disponible" : prefs.lang === "pl" ? "niedostępne" : "unavailable"})`}
              </span>
              <input
                type="checkbox"
                checked={prefs.keepAwake}
                disabled={!wake.supported}
                onChange={(e) => {
                  const v = e.target.checked;
                  setPrefs((p) => ({ ...p, keepAwake: v }));
                  if (v && phase === "playing") wake.enable();
                  else wake.disable();
                }}
              />
            </label>

            {(inRound || phase === "done") && (
              <button
                className="resetbtn"
                onClick={() => {
                  newRound();
                  setShowSettings(false);
                }}
              >
                {t.newRound}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

const icoProps = {
  viewBox: "0 0 24 24",
  width: 26,
  height: 26,
  "aria-hidden": true as const,
};

function PrevIcon() {
  return (
    <svg {...icoProps} fill="currentColor">
      <path d="M8 6a1 1 0 0 1 2 0v4.2l7.5-4.33A1 1 0 0 1 19 6.74v10.52a1 1 0 0 1-1.5.87L10 13.8V18a1 1 0 0 1-2 0V6z" />
    </svg>
  );
}
function NextIcon() {
  return (
    <svg {...icoProps} fill="currentColor">
      <path d="M16 6a1 1 0 0 0-2 0v4.2L6.5 5.87A1 1 0 0 0 5 6.74v10.52a1 1 0 0 0 1.5.87L14 13.8V18a1 1 0 0 0 2 0V6z" />
    </svg>
  );
}
function PlayIcon() {
  return (
    <svg {...icoProps} fill="currentColor">
      <path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.74-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14z" />
    </svg>
  );
}
function PauseIcon() {
  return (
    <svg {...icoProps} fill="currentColor">
      <rect x="6" y="5" width="4" height="14" rx="1.3" />
      <rect x="14" y="5" width="4" height="14" rx="1.3" />
    </svg>
  );
}
function RepeatIcon() {
  return (
    <svg {...icoProps} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
      <path d="M3 12a9 9 0 0 1 15.5-6.2L21 8" />
      <path d="M21 3v5h-5" />
      <path d="M21 12a9 9 0 0 1-15.5 6.2L3 16" />
      <path d="M3 21v-5h5" />
    </svg>
  );
}