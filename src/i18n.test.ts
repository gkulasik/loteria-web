import { describe, it, expect } from "vitest";
import { UI } from "./i18n";

const LANGS = ["es", "en", "pl"] as const;

describe("i18n UI string tables", () => {
  // M6: key parity across all languages
  it("all languages expose exactly the same keys", () => {
    const esKeys = Object.keys(UI.es).sort();
    for (const lang of LANGS) {
      expect(Object.keys(UI[lang]).sort(), `${lang} keys`).toEqual(esKeys);
    }
  });

  // M7: all values non-empty in every language
  it("every string value is non-empty in every language", () => {
    for (const lang of LANGS) {
      for (const [key, value] of Object.entries(UI[lang])) {
        expect(value.trim().length, `${lang}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  // NICE: content keys differ between languages (catch copy-paste)
  it("sample content keys differ between ES and EN", () => {
    expect(UI.es.start).not.toBe(UI.en.start);
    expect(UI.es.newRound).not.toBe(UI.en.newRound);
    expect(UI.es.settings).not.toBe(UI.en.settings);
  });

  it("Polish copy is localized (differs from ES/EN on key labels)", () => {
    expect(UI.pl.settings).not.toBe(UI.es.settings);
    expect(UI.pl.settings).not.toBe(UI.en.settings);
    expect(UI.pl.newRound).not.toBe(UI.es.newRound);
    expect(UI.pl.newRound).not.toBe(UI.en.newRound);
  });

  // NICE: inverted exclamation preserved
  it("es.roundOver starts with an inverted exclamation mark", () => {
    expect(UI.es.roundOver.startsWith("\u00a1")).toBe(true);
  });
});
