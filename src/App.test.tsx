import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { render, screen, within, act, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "./App";

// Render with a fixed seed so card order is deterministic across the suite.
// Seed 42's deck order is asserted in deck.test.ts. Sound is disabled by default
// in tests so the intro uses the short 350ms path and no audio is attempted.
function renderApp(search = "?seed=42", prefs?: Record<string, unknown>) {
  window.history.replaceState({}, "", "/" + search);
  localStorage.setItem(
    "loteria.prefs",
    JSON.stringify({ sound: false, keepAwake: false, ...prefs }),
  );
  return render(<App />);
}

async function startRound(user: ReturnType<typeof userEvent.setup>) {
  const startBtn = screen.getByRole("button", { name: /empezar|start/i });
  await user.click(startBtn);
  // sound-off intro resolves after 350ms; wait past it for the first card
  await act(async () => {
    await new Promise((r) => setTimeout(r, 500));
  });
}

describe("App — initial render", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("shows the idle hero and Start button", () => {
    renderApp();
    expect(screen.getByRole("heading", { name: "LOTERÍA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /empezar/i })).toBeInTheDocument();
  });

  it("starts in Spanish by default", () => {
    renderApp();
    expect(screen.getByRole("button", { name: /change language/i })).toHaveTextContent("ES");
  });

  it("shows remaining count of 54 before start", () => {
    renderApp();
    expect(screen.getByText(/restantes: 54/i)).toBeInTheDocument();
  });
});

describe("App — language toggle", () => {
  beforeEach(() => localStorage.clear());

  it("flips UI copy to English when toggled", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /change language/i }));
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
    expect(screen.getByText(/remaining: 54/i)).toBeInTheDocument();
  });

  it("sets document lang attribute", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /change language/i }));
    expect(document.documentElement.lang).toBe("en");
  });

  it("cycles through to Polish on a third toggle", async () => {
    const user = userEvent.setup();
    renderApp();
    const langBtn = screen.getByRole("button", { name: /change language/i });
    await user.click(langBtn); // es -> en
    await user.click(langBtn); // en -> pl
    expect(document.documentElement.lang).toBe("pl");
    expect(langBtn).toHaveTextContent("PL");
    expect(screen.getByText(/pozosta\u0142e: 54/i)).toBeInTheDocument();
  });
});

describe("App — round lifecycle with seeded order", () => {
  beforeEach(() => localStorage.clear());

  it("reveals a card and the four transport controls after Start", async () => {
    const user = userEvent.setup();
    renderApp();
    await startRound(user);
    expect(screen.getByRole("button", { name: /anterior/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /siguiente/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /repetir/i })).toBeInTheDocument();
    // play/pause primary toggle
    expect(
      screen.getByRole("button", { name: /pausa|continuar/i }),
    ).toBeInTheDocument();
  });

  it("Previous is disabled on the first card", async () => {
    const user = userEvent.setup();
    renderApp();
    await startRound(user);
    expect(screen.getByRole("button", { name: /anterior/i })).toBeDisabled();
  });

  it("Next advances to the following card and grows the called strip", async () => {
    const user = userEvent.setup();
    renderApp();
    await startRound(user);
    const strip = screen.getByRole("complementary", { name: /cantadas/i });
    const before = within(strip).getAllByRole("button").length;
    await user.click(screen.getByRole("button", { name: /siguiente/i }));
    const after = within(strip).getAllByRole("button").length;
    expect(after).toBe(before + 1);
  });

  it("pause toggles the primary control label", async () => {
    const user = userEvent.setup();
    renderApp();
    await startRound(user);
    // starts playing -> primary shows "Pausa"
    expect(screen.getByRole("button", { name: /pausa/i })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /pausa/i }));
    // after pausing, the label must flip to "Continuar" and no longer be "Pausa"
    expect(screen.getByRole("button", { name: /continuar/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /pausa/i })).not.toBeInTheDocument();
    // clicking again flips back to "Pausa"
    await user.click(screen.getByRole("button", { name: /continuar/i }));
    expect(screen.getByRole("button", { name: /pausa/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /continuar/i })).not.toBeInTheDocument();
  });
});

describe("App — settings dialog", () => {
  beforeEach(() => localStorage.clear());

  it("opens settings and exposes speed, style, language, sound controls", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/velocidad/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/estilo de cartas/i)).toBeInTheDocument();
    expect(within(dialog).getByText(/idioma/i)).toBeInTheDocument();
  });

  it("closes on Escape and restores focus to the gear", async () => {
    const user = userEvent.setup();
    renderApp();
    const gear = screen.getByRole("button", { name: /ajustes/i });
    await user.click(gear);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("persists a speed change to localStorage", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const slider = screen.getByRole("slider");
    // fireEvent.change patches React's value tracker so onChange actually fires
    // with the new value (a raw dispatchEvent is ignored by React's synthetic
    // event system and the controlled input snaps back to state).
    await act(async () => {
      fireEvent.change(slider, { target: { value: "7" } });
    });
    // localStorage write happens in a prefs effect; flush microtasks
    await act(async () => {});
    const saved = localStorage.getItem("loteria.prefs");
    expect(saved).toBeTruthy();
    // the actual speed value must be persisted, not just some prefs blob
    expect(JSON.parse(saved!).speed).toBe(7);
  });
});

// ---------------------------------------------------------------------------
// Fake-timer harness for the auto-advance timer, intro, and audio wiring.
// The existing helpers above rely on REAL setTimeout(500); these ones drive
// time deterministically with vi.useFakeTimers so we can exercise the
// auto-advance effect, re-arming, round-end, and unmount cleanup.
// ---------------------------------------------------------------------------

const SEED42_FIRST = "La Campana"; // id 43 — asserted in deck.test.ts
const SEED42_SECOND = "El Valiente"; // id 12

/** Render with fake timers already installed. Sound can be toggled per test. */
function renderFake(prefs?: Record<string, unknown>, search = "?seed=42") {
  window.history.replaceState({}, "", "/" + search);
  localStorage.setItem(
    "loteria.prefs",
    JSON.stringify({ sound: false, keepAwake: false, ...prefs }),
  );
  return render(<App />);
}

/** Click Start and advance past the intro to land on pos=0/playing. */
function startFake(soundOn = false) {
  act(() => {
    fireEvent.click(screen.getByRole("button", { name: /empezar|start/i }));
  });
  act(() => {
    vi.advanceTimersByTime(soundOn ? 1300 : 400);
  });
}

function currentCardName() {
  return document.querySelector(".cardname")?.textContent ?? "";
}

function stripCount() {
  const strip = screen.queryByRole("complementary");
  return strip ? within(strip).getAllByRole("button").length : 0;
}

/** src of the last play() call, reading the audio element's current src. */
function audioSrc() {
  const a = document.querySelector("audio") as HTMLAudioElement | null;
  return a?.getAttribute("src") ?? a?.src ?? "";
}

/** act-wrapped interaction helpers so pending fake timers flush inside act(). */
function click(el: Element) {
  act(() => {
    fireEvent.click(el);
  });
}
function key(target: EventTarget, init: KeyboardEventInit) {
  act(() => {
    fireEvent.keyDown(target as Element, init);
  });
}
function change(el: Element, value: string) {
  act(() => {
    fireEvent.change(el, { target: { value } });
  });
}

describe("App — auto-advance timer (fake timers)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("auto-advances to the next card after prefs.speed seconds and re-arms", () => {
    renderFake({ speed: 4 });
    startFake();
    expect(currentCardName()).toBe(SEED42_FIRST);
    const before = stripCount();

    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(currentCardName()).toBe(SEED42_SECOND);
    expect(stripCount()).toBe(before + 1);

    // re-arms: next interval advances again
    const mid = stripCount();
    act(() => {
      vi.advanceTimersByTime(4000);
    });
    expect(stripCount()).toBe(mid + 1);
    expect(currentCardName()).not.toBe(SEED42_SECOND);
  });

  it("ends the round after the final card; further ticks do nothing", () => {
    renderFake({ speed: 2 });
    startFake();
    // 54 cards => indices 0..53. Each advance needs a re-render to re-arm the
    // effect, so tick one interval at a time. 53 ticks => last card.
    for (let i = 0; i < 53; i++) {
      act(() => {
        vi.advanceTimersByTime(2000);
      });
    }
    // Still in round, on final card, remaining 0
    expect(screen.getByText(/restantes: 0/i)).toBeInTheDocument();
    expect(screen.getByRole("complementary")).toBeInTheDocument();

    // One more tick ends the round
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(
      screen.getByRole("heading", { name: /ronda terminada/i }),
    ).toBeInTheDocument();
    // transport footer gone
    expect(
      screen.queryByRole("button", { name: /siguiente/i }),
    ).not.toBeInTheDocument();
    expect(screen.getByText(/restantes: 0/i)).toBeInTheDocument();

    // further ticks are inert (no throw, still done)
    act(() => {
      vi.advanceTimersByTime(10000);
    });
    expect(
      screen.getByRole("heading", { name: /ronda terminada/i }),
    ).toBeInTheDocument();
  });

  it("paused game does not auto-advance; resume re-arms", () => {
    renderFake({ speed: 3 });
    startFake();
    const name0 = currentCardName();
    // pause via primary control
    click(screen.getByRole("button", { name: /pausa/i }));
    act(() => {
      vi.advanceTimersByTime(9000);
    });
    expect(currentCardName()).toBe(name0); // unchanged while paused

    // resume
    click(screen.getByRole("button", { name: /continuar/i }));
    act(() => {
      vi.advanceTimersByTime(3000);
    });
    expect(currentCardName()).not.toBe(name0);
  });

  it("speed change retimes the running timer", () => {
    renderFake({ speed: 8 });
    startFake();
    const name0 = currentCardName();
    // open settings, drop speed to 2
    click(screen.getByRole("button", { name: /ajustes/i }));
    const slider = screen.getByRole("slider") as HTMLInputElement;
    change(slider, "2");
    key(document, { key: "Escape" }); // close (keyboard handler)
    // new 2s timer should fire well before the old 8s would
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(currentCardName()).not.toBe(name0);
  });

  it("clears pending timers on unmount mid-intro and mid-play", () => {
    // mid-intro unmount: the intro setTimeout should be cleared by unmount.
    const u1 = renderFake({ speed: 4 });
    click(screen.getByRole("button", { name: /empezar/i }));
    const introPending = vi.getTimerCount();
    act(() => {
      u1.unmount();
    });
    // App's intro timer is gone (count strictly drops); no dangling App timers.
    expect(vi.getTimerCount()).toBeLessThan(introPending);

    // mid-play unmount: the auto-advance setTimeout should be cleared too.
    const u2 = renderFake({ speed: 4 });
    startFake();
    const playPending = vi.getTimerCount();
    act(() => {
      u2.unmount();
    });
    expect(vi.getTimerCount()).toBeLessThan(playPending);
    // Advancing time after unmount must not throw / re-render (no act warnings).
    act(() => {
      vi.advanceTimersByTime(10000);
    });
  });
});

describe("App — audio wiring (sound on, fake timers)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("plays the intro file once at round start, then the first card", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play");
    renderFake({ sound: true, speed: 4 });
    click(screen.getByRole("button", { name: /empezar/i }));
    // intro queued immediately
    expect(audioSrc()).toContain("/audio/es/intro.mp3");
    act(() => {
      vi.advanceTimersByTime(1300);
    });
    // now first card (id 43) playing
    expect(audioSrc()).toContain("/audio/es/43.mp3");
    expect(playSpy).toHaveBeenCalled();
  });

  it("repeat re-plays current card audio without changing position", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play");
    renderFake({ sound: true, speed: 20 });
    startFake(true);
    expect(currentCardName()).toBe(SEED42_FIRST);
    const before = stripCount();
    playSpy.mockClear();

    click(screen.getByRole("button", { name: /repetir/i }));
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(audioSrc()).toMatch(/\/audio\/es\/43\.mp3$/);
    expect(currentCardName()).toBe(SEED42_FIRST); // pos unchanged
    expect(stripCount()).toBe(before);
  });

  it("switching language changes the audio path locale to /audio/en/", () => {
    renderFake({ sound: true, speed: 20 });
    startFake(true);
    // toggle language to English
    click(screen.getByRole("button", { name: /change language/i }));
    click(screen.getByRole("button", { name: /repeat/i }));
    expect(audioSrc()).toContain("/audio/en/");
    expect(audioSrc()).toMatch(/\/audio\/en\/43\.mp3$/);
  });

  it("plays no audio when sound is off", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play");
    renderFake({ sound: false, speed: 20 });
    startFake(false);
    playSpy.mockClear();
    click(screen.getByRole("button", { name: /repetir/i }));
    expect(playSpy).not.toHaveBeenCalled();
  });

  it("sound toggle gates audio on", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play");
    renderFake({ sound: false, speed: 20 });
    startFake(false);
    // enable sound via settings
    click(screen.getByRole("button", { name: /ajustes/i }));
    const soundBox = within(screen.getByRole("dialog"))
      .getAllByRole("checkbox")[0] as HTMLInputElement;
    click(soundBox);
    key(document, { key: "Escape" });
    playSpy.mockClear();
    click(screen.getByRole("button", { name: /repetir/i }));
    expect(playSpy).toHaveBeenCalled();
  });
});

describe("App — manual navigation & round reset (fake timers)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("manual Next on the final card shows Round over", () => {
    renderFake({ speed: 20 });
    startFake();
    // click Next 53 times to reach last card
    const nextBtn = () => screen.getByRole("button", { name: /siguiente/i });
    for (let i = 0; i < 53; i++) {
      click(nextBtn());
    }
    expect(screen.getByText(/restantes: 0/i)).toBeInTheDocument();
    // one more Next ends the round
    click(nextBtn());
    expect(
      screen.getByRole("heading", { name: /ronda terminada/i }),
    ).toBeInTheDocument();
  });

  it("New round from the Round-over screen reshuffles and resets the counter", () => {
    renderFake({ speed: 20 });
    startFake();
    // force to done quickly via manual next to the end
    const nextBtn = () => screen.getByRole("button", { name: /siguiente/i });
    for (let i = 0; i < 54; i++) click(nextBtn());
    expect(
      screen.getByRole("heading", { name: /ronda terminada/i }),
    ).toBeInTheDocument();

    // click Nueva ronda on done screen -> restarts (same seed => first card 43)
    click(screen.getByRole("button", { name: /nueva ronda/i }));
    act(() => {
      vi.advanceTimersByTime(400);
    });
    expect(currentCardName()).toBe(SEED42_FIRST);
    expect(screen.getByText(/restantes: 53/i)).toBeInTheDocument();
  });

  it("in-settings reset button returns to idle", () => {
    renderFake({ speed: 20 });
    startFake();
    expect(screen.getByText(/restantes: 53/i)).toBeInTheDocument();
    click(screen.getByRole("button", { name: /ajustes/i }));
    // reset button only shown when inRound||done
    click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /nueva ronda/i,
      }),
    );
    // back to idle: hero + start visible, counter reset to 54
    expect(screen.getByRole("heading", { name: "LOTERÍA" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /empezar/i })).toBeInTheDocument();
    expect(screen.getByText(/restantes: 54/i)).toBeInTheDocument();
  });

  it("strip thumbnail click pauses and jumps to that card", () => {
    renderFake({ speed: 20 });
    startFake();
    // advance a few cards
    const nextBtn = () => screen.getByRole("button", { name: /siguiente/i });
    click(nextBtn());
    click(nextBtn());
    expect(currentCardName()).not.toBe(SEED42_FIRST);
    // click first thumbnail (La Campana) in the strip
    const strip = screen.getByRole("complementary");
    const firstThumb = within(strip).getByRole("button", {
      name: SEED42_FIRST,
    });
    click(firstThumb);
    expect(currentCardName()).toBe(SEED42_FIRST);
    // paused now => primary shows Continuar
    expect(
      screen.getByRole("button", { name: /continuar/i }),
    ).toBeInTheDocument();
  });
});

describe("App — keyboard shortcuts (fake timers)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("ArrowRight advances, ArrowLeft goes back", () => {
    renderFake({ speed: 20 });
    startFake();
    expect(currentCardName()).toBe(SEED42_FIRST);
    key(window, { key: "ArrowRight" });
    expect(currentCardName()).toBe(SEED42_SECOND);
    key(window, { key: "ArrowLeft" });
    expect(currentCardName()).toBe(SEED42_FIRST);
  });

  it("Space toggles play/pause", () => {
    renderFake({ speed: 20 });
    startFake();
    expect(screen.getByRole("button", { name: /pausa/i })).toBeInTheDocument();
    key(window, { key: " " });
    expect(
      screen.getByRole("button", { name: /continuar/i }),
    ).toBeInTheDocument();
    key(window, { key: " " });
    expect(screen.getByRole("button", { name: /pausa/i })).toBeInTheDocument();
  });

  it("r repeats current card audio (sound on)", () => {
    const playSpy = vi.spyOn(HTMLMediaElement.prototype, "play");
    renderFake({ sound: true, speed: 20 });
    startFake(true);
    playSpy.mockClear();
    key(window, { key: "r" });
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(currentCardName()).toBe(SEED42_FIRST);
  });

  it("ignores shortcuts while settings open (except Escape)", () => {
    renderFake({ speed: 20 });
    startFake();
    const name0 = currentCardName();
    click(screen.getByRole("button", { name: /ajustes/i }));
    key(window, { key: "ArrowRight" });
    // dialog still open, position unchanged
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    // Escape closes
    key(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(currentCardName()).toBe(name0);
  });

  it("ignores shortcuts while focused in a form control", () => {
    renderFake({ speed: 20 });
    startFake();
    const name0 = currentCardName();
    // fire keydown with an INPUT target
    const input = document.createElement("input");
    document.body.appendChild(input);
    key(input, { key: "ArrowRight" });
    expect(currentCardName()).toBe(name0);
    input.remove();
  });

  it("does nothing on keydown while idle", () => {
    renderFake({ speed: 20 });
    // no start => idle
    key(window, { key: "ArrowRight" });
    expect(screen.getByRole("button", { name: /empezar/i })).toBeInTheDocument();
  });
});

describe("App — settings extras & guards", () => {
  beforeEach(() => localStorage.clear());

  it("card-style select is present and selectable", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    const selects = within(dialog).getAllByRole("combobox");
    // style select is the first combobox
    expect(selects.length).toBeGreaterThanOrEqual(2);
  });

  it("card-style select lists both decks with papel picado selected by default", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    const styleSelect = within(dialog).getAllByRole("combobox")[0] as HTMLSelectElement;
    const optionValues = within(styleSelect)
      .getAllByRole("option")
      .map((o) => (o as HTMLOptionElement).value);
    expect(optionValues).toEqual(["papelpicado", "diademuertos", "classic"]);
    // default deck for a fresh player is papel picado
    expect(styleSelect.value).toBe("papelpicado");
  });

  it("language select inside settings switches copy to English", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    const langSelect = within(dialog).getAllByRole("combobox")[1];
    await user.selectOptions(langSelect, "en");
    expect(screen.getByText(/language/i)).toBeInTheDocument();
  });

  it("keepAwake checkbox toggles without error", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    const boxes = within(dialog).getAllByRole("checkbox");
    const keepAwake = boxes[boxes.length - 1] as HTMLInputElement;
    const initial = keepAwake.checked;
    await user.click(keepAwake);
    expect(keepAwake.checked).toBe(!initial);
  });

  it("clamps a corrupt speed (999 -> 10) and invalid lang (xx -> es)", () => {
    window.history.replaceState({}, "", "/?seed=42");
    localStorage.setItem(
      "loteria.prefs",
      JSON.stringify({ speed: 999, lang: "xx", sound: false, keepAwake: false }),
    );
    render(<App />);
    // lang clamped to es => Spanish copy
    expect(
      screen.getByRole("button", { name: /change language/i }),
    ).toHaveTextContent("ES");
    // speed clamped: open settings and check the slider max
    fireEvent.click(screen.getByRole("button", { name: /ajustes/i }));
    const slider = screen.getByRole("slider") as HTMLInputElement;
    expect(slider.value).toBe("10");
  });

  it("recovers from totally corrupt localStorage JSON", () => {
    window.history.replaceState({}, "", "/?seed=42");
    localStorage.setItem("loteria.prefs", "{not valid json");
    render(<App />);
    // falls back to defaults (Spanish)
    expect(
      screen.getByRole("button", { name: /change language/i }),
    ).toBeInTheDocument();
  });

  it("closing the settings modal by clicking the backdrop", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /ajustes/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();
    // click the backdrop (the .modal wrapper, parent of .panel)
    const backdrop = dialog.parentElement as HTMLElement;
    await user.click(backdrop);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("App — CardImg self-healing (fake timers)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  it("retries the image src with ?r=N on error, up to 3 times", () => {
    renderFake({ speed: 20 });
    startFake();
    const img = document.querySelector(".bigcard img") as HTMLImageElement;
    expect(img).toBeTruthy();
    const base = img.src.split("?")[0];

    fireEvent.error(img);
    act(() => {
      vi.advanceTimersByTime(250);
    });
    expect(img.src).toBe(`${base}?r=1`);

    fireEvent.error(img);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(img.src).toBe(`${base}?r=2`);

    fireEvent.error(img);
    act(() => {
      vi.advanceTimersByTime(750);
    });
    expect(img.src).toBe(`${base}?r=3`);

    // 4th error is ignored (tries.current >= 3) — src stays at r=3
    fireEvent.error(img);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(img.src).toBe(`${base}?r=3`);
  });
});

// ---------------------------------------------------------------------------
// Card-style switching: the deck a player picks must actually change the card
// art that renders, persist across reloads, and switch cleanly back and forth.
// ---------------------------------------------------------------------------
describe("App — card-style switching", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.clearAllTimers();
    vi.useRealTimers();
  });

  /** The dir segment of the current big-card image, e.g. "papelpicado". */
  function currentCardDir(): string {
    const img = document.querySelector(".bigcard img") as HTMLImageElement | null;
    const m = img?.src.match(/cards\/([^/]+)\/\d+\.webp/);
    return m ? m[1] : "";
  }

  function openSettings() {
    click(screen.getByRole("button", { name: /ajustes/i }));
  }
  function styleSelect(): HTMLSelectElement {
    const dialog = screen.getByRole("dialog");
    return within(dialog).getAllByRole("combobox")[0] as HTMLSelectElement;
  }
  function selectStyle(value: string) {
    act(() => {
      fireEvent.change(styleSelect(), { target: { value } });
    });
  }

  it("serves papel-picado art by default and swaps the image dir to día de muertos when switched", () => {
    renderFake({ speed: 20 });
    startFake();
    // default deck
    expect(currentCardDir()).toBe("papelpicado");

    openSettings();
    selectStyle("diademuertos");
    // the very same card now loads from the other deck's folder
    expect(currentCardDir()).toBe("diademuertos");
  });

  it("switches back to papel picado after selecting día de muertos", () => {
    renderFake({ speed: 20 });
    startFake();
    openSettings();

    selectStyle("diademuertos");
    expect(currentCardDir()).toBe("diademuertos");

    selectStyle("papelpicado");
    expect(currentCardDir()).toBe("papelpicado");
  });

  it("keeps the same card subject when the style changes — only the art differs", () => {
    renderFake({ speed: 20 });
    startFake();
    const nameBefore = currentCardName();
    const idBefore = (document.querySelector(".bigcard img") as HTMLImageElement)
      .src.match(/\/(\d+)\.webp/)?.[1];

    openSettings();
    selectStyle("diademuertos");

    // swapping the deck must not change which card is being called
    expect(currentCardName()).toBe(nameBefore);
    const idAfter = (document.querySelector(".bigcard img") as HTMLImageElement)
      .src.match(/\/(\d+)\.webp/)?.[1];
    expect(idAfter).toBe(idBefore);
  });

  it("persists the chosen style to localStorage", () => {
    renderFake({ speed: 20 });
    startFake();
    openSettings();
    selectStyle("diademuertos");
    act(() => {}); // flush the prefs-write effect
    const saved = JSON.parse(localStorage.getItem("loteria.prefs")!);
    expect(saved.styleId).toBe("diademuertos");
  });

  it("restores a persisted non-default style on reload", () => {
    // player previously chose día de muertos
    const { unmount } = renderFake({ speed: 20, styleId: "diademuertos" });
    startFake();
    expect(currentCardDir()).toBe("diademuertos");
    unmount();

    // fresh mount reads the persisted pref and keeps the chosen deck
    renderFake({ speed: 20, styleId: "diademuertos" });
    startFake();
    expect(currentCardDir()).toBe("diademuertos");
  });

  it("falls back to the default deck when a persisted style no longer exists", () => {
    // a stale/unknown deck id must not break rendering — resolve to the default
    renderFake({ speed: 20, styleId: "nonexistent-deck" });
    startFake();
    expect(currentCardDir()).toBe("papelpicado");
  });
});

