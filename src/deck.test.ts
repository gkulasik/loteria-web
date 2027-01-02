import { describe, it, expect } from "vitest";
import {
  fisherYates,
  mulberry32,
  seedFromSearch,
  STYLES,
  type Card,
} from "./deck";
import cardsData from "./cards.json";

const CARDS = cardsData as Card[];
const IDS = CARDS.map((c) => c.id);

describe("cards.json data integrity", () => {
  it("has exactly 54 cards", () => {
    expect(CARDS).toHaveLength(54);
  });

  it("has ids 1..54 with no gaps or dupes", () => {
    const sorted = [...IDS].sort((a, b) => a - b);
    expect(sorted).toEqual(Array.from({ length: 54 }, (_, i) => i + 1));
  });

  it("every card has non-empty es, en and pl names", () => {
    for (const c of CARDS) {
      expect(c.es.trim().length).toBeGreaterThan(0);
      expect(c.en.trim().length).toBeGreaterThan(0);
      expect(c.pl.trim().length).toBeGreaterThan(0);
    }
  });

  it("has no duplicate Spanish names", () => {
    const names = CARDS.map((c) => c.es);
    expect(new Set(names).size).toBe(54);
  });

  it("has no duplicate Polish names", () => {
    const names = CARDS.map((c) => c.pl);
    expect(new Set(names).size).toBe(54);
  });
});

describe("mulberry32 PRNG", () => {
  it("is deterministic for a given seed", () => {
    const a = mulberry32(12345);
    const b = mulberry32(12345);
    const seqA = Array.from({ length: 10 }, () => a());
    const seqB = Array.from({ length: 10 }, () => b());
    expect(seqA).toEqual(seqB);
  });

  it("produces different sequences for different seeds", () => {
    const a = mulberry32(1);
    const b = mulberry32(2);
    expect(a()).not.toEqual(b());
  });

  it("produces floats in [0, 1)", () => {
    const rng = mulberry32(99);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });
});

describe("fisherYates shuffle", () => {
  it("returns a permutation with the same members (no loss, no repeat)", () => {
    const out = fisherYates(IDS);
    expect(out).toHaveLength(54);
    expect([...out].sort((a, b) => a - b)).toEqual(
      [...IDS].sort((a, b) => a - b),
    );
  });

  it("no card id repeats within a shuffled deck", () => {
    const out = fisherYates(IDS);
    expect(new Set(out).size).toBe(54);
  });

  it("does not mutate the input array", () => {
    const input = [...IDS];
    fisherYates(input);
    expect(input).toEqual(IDS);
  });

  it("is deterministic given a seeded rng", () => {
    const a = fisherYates(IDS, mulberry32(777));
    const b = fisherYates(IDS, mulberry32(777));
    expect(a).toEqual(b);
  });

  it("produces a stable known order for a fixed seed (regression guard)", () => {
    // Snapshot of the first 8 ids for seed 42. If shuffle logic changes, this
    // breaks on purpose — update deliberately.
    const out = fisherYates(IDS, mulberry32(42));
    expect(out.slice(0, 8)).toMatchInlineSnapshot(`
      [
        43,
        12,
        41,
        21,
        28,
        37,
        34,
        53,
      ]
    `);
  });

  it("different seeds generally yield different orders", () => {
    const a = fisherYates(IDS, mulberry32(1));
    const b = fisherYates(IDS, mulberry32(2));
    expect(a).not.toEqual(b);
  });
});

describe("seedFromSearch", () => {
  it("returns undefined when no seed param", () => {
    expect(seedFromSearch("")).toBeUndefined();
    expect(seedFromSearch("?foo=bar")).toBeUndefined();
  });

  it("parses a numeric seed", () => {
    expect(seedFromSearch("?seed=42")).toBe(42);
    expect(seedFromSearch("?seed=0")).toBe(0);
    expect(seedFromSearch("?a=1&seed=99")).toBe(99);
  });

  it("returns undefined for a non-numeric seed", () => {
    expect(seedFromSearch("?seed=abc")).toBeUndefined();
  });

  // N6: edge cases for empty / missing seed values
  it("returns 0 for an empty seed value (documented behavior)", () => {
    expect(seedFromSearch("?seed=")).toBe(0);
  });

  it("returns undefined for an empty search string and a non-numeric seed", () => {
    expect(seedFromSearch("")).toBeUndefined();
    expect(seedFromSearch("?seed=abc")).toBeUndefined();
  });
});

describe("edge cases", () => {
  // N4: empty and singleton inputs
  it("fisherYates([]) returns []", () => {
    expect(fisherYates([])).toEqual([]);
  });

  it("fisherYates([7]) returns [7]", () => {
    expect(fisherYates([7])).toEqual([7]);
  });

  // N5: seed normalization via >>> 0 coercion
  it("mulberry32 normalizes seeds with >>> 0 (-1 === 4294967295)", () => {
    expect(mulberry32(-1)()).toBe(mulberry32(4294967295)());
  });
});

describe("STYLES registry", () => {
  it("ships both custom decks plus classic, with papel picado as the default", () => {
    expect(STYLES.map((s) => s.id)).toEqual([
      "papelpicado",
      "diademuertos",
      "classic",
    ]);
    // first entry is the default offered to new players
    expect(STYLES[0].id).toBe("papelpicado");
  });

  it("still offers the classic deck", () => {
    expect(STYLES.some((s) => s.id === "classic")).toBe(true);
  });

  it("every style has unique id, a dir, and an image extension", () => {
    const ids = STYLES.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of STYLES) {
      expect(s.dir.length).toBeGreaterThan(0);
      expect(["webp", "png"]).toContain(s.ext);
    }
  });
});
