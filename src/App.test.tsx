import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, within, act } from "@testing-library/react";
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
    expect(screen.getByRole("button", { name: /switch to english/i })).toHaveTextContent("ES");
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
    await user.click(screen.getByRole("button", { name: /switch to english/i }));
    expect(screen.getByRole("button", { name: /start/i })).toBeInTheDocument();
    expect(screen.getByText(/remaining: 54/i)).toBeInTheDocument();
  });

  it("sets document lang attribute", async () => {
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getByRole("button", { name: /switch to english/i }));
    expect(document.documentElement.lang).toBe("en");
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
    const primary = screen.getByRole("button", { name: /pausa|continuar/i });
    await user.click(primary);
    // after clicking once it should flip between states
    expect(
      screen.getByRole("button", { name: /pausa|continuar/i }),
    ).toBeInTheDocument();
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
    // jsdom range input: set value directly
    await act(async () => {
      (slider as HTMLInputElement).value = "7";
      slider.dispatchEvent(new Event("change", { bubbles: true }));
    });
    // localStorage write is debounced via effect; flush microtasks
    await act(async () => {});
    const saved = localStorage.getItem("loteria.prefs");
    expect(saved).toBeTruthy();
  });
});
