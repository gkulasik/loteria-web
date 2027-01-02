export interface Card {
  id: number;
  es: string;
  en: string;
  pl: string;
}

export interface CardStyle {
  id: string;
  name: string;
  dir: string; // under /cards/
  ext: "webp" | "png"; // image format for this deck's folder
}

// Add new styles here. Each folder must contain 1.<ext> .. 54.<ext> keyed to card id.
// Order matters: the first entry is the default for new players.
export const STYLES: CardStyle[] = [
  { id: "papelpicado", name: "Papel Picado", dir: "papelpicado", ext: "webp" },
  { id: "diademuertos", name: "Día de Muertos", dir: "diademuertos", ext: "webp" },
  { id: "classic", name: "Clásico", dir: "classic", ext: "png" },
];

/**
 * A tiny seedable PRNG (mulberry32). Returns a function producing floats in
 * [0, 1). Deterministic for a given seed — used by tests and the optional
 * `?seed=` URL param so card order is reproducible.
 */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Fisher–Yates shuffle. Pass a custom `rng` (e.g. a seeded mulberry32) for
 * deterministic output; defaults to Math.random.
 */
export function fisherYates<T>(arr: T[], rng: () => number = Math.random): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Parse an optional numeric `seed` query param from a URL search string.
 * Returns undefined when absent or invalid, so production runs stay random.
 */
export function seedFromSearch(search: string): number | undefined {
  const raw = new URLSearchParams(search).get("seed");
  if (raw === null) return undefined;
  const n = Number(raw);
  return Number.isFinite(n) ? n : undefined;
}
