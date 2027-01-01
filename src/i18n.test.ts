import { describe, it, expect } from "vitest";
import { UI } from "./i18n";

describe("i18n UI string tables", () => {
  // M6: key parity between languages
  it("es and en expose exactly the same keys", () => {
    expect(Object.keys(UI.en).sort()).toEqual(Object.keys(UI.es).sort());
  });

  // M7: all values non-empty in both languages
  it("every string value is non-empty in both languages", () => {
    for (const [key, value] of Object.entries(UI.es)) {
      expect(value.trim().length, `es.${key}`).toBeGreaterThan(0);
    }
    for (const [key, value] of Object.entries(UI.en)) {
      expect(value.trim().length, `en.${key}`).toBeGreaterThan(0);
    }
  });

  // NICE: content keys differ between languages (catch copy-paste)
  it("sample content keys differ between ES and EN", () => {
    expect(UI.es.start).not.toBe(UI.en.start);
    expect(UI.es.newRound).not.toBe(UI.en.newRound);
    expect(UI.es.settings).not.toBe(UI.en.settings);
  });

  // NICE: inverted exclamation preserved
  it("es.roundOver starts with an inverted exclamation mark", () => {
    expect(UI.es.roundOver.startsWith("\u00a1")).toBe(true);
  });
});
