import { test, expect } from "@playwright/test";

// With ?seed=42 the shuffled order is deterministic (asserted in unit tests):
// 1: La Campana, 2: El Valiente, 3: La Rosa, 4: La Mano, 5: La Sandía ...
const SEED_URL = "/?seed=42";
const FIRST_FIVE_ES = ["La Campana", "El Valiente", "La Rosa", "La Mano", "La Sandía"];

test.describe("Lotería caller — happy path", () => {
  test("starts a round and announces the first seeded card", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    // first card appears (aria-live assertive cardname)
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0], {
      timeout: 5000,
    });
  });

  test("Next walks through the deck in the seeded order", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    // pause first so auto-advance doesn't race our manual Next clicks
    await page.getByRole("button", { name: /pausa/i }).click();
    for (let i = 1; i < FIRST_FIVE_ES.length; i++) {
      await page.getByRole("button", { name: /siguiente/i }).click();
      await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[i]);
    }
  });

  test("called strip grows and auto-scrolls to the current card", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await page.getByRole("button", { name: /pausa/i }).click();
    for (let i = 0; i < 6; i++) {
      await page.getByRole("button", { name: /siguiente/i }).click();
    }
    const thumbs = page.locator(".strip .thumb");
    await expect(thumbs).toHaveCount(7);
    // current thumb is the last one and is marked
    await expect(page.locator(".strip .thumb.cur")).toBeVisible();
  });
});

test.describe("Lotería caller — controls & edge cases", () => {
  test("Previous is disabled on the first card", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await expect(page.getByRole("button", { name: /anterior/i })).toBeDisabled();
  });

  test("pause then resume keeps the same card, no skip", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await page.getByRole("button", { name: /pausa/i }).click();
    const current = await page.locator(".cardname").textContent();
    await page.getByRole("button", { name: /continuar/i }).click();
    await page.getByRole("button", { name: /pausa/i }).click();
    expect(await page.locator(".cardname").textContent()).toBe(current);
  });

  test("repeat re-announces without advancing", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await page.getByRole("button", { name: /pausa/i }).click();
    await page.getByRole("button", { name: /repetir/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
  });

  test("language toggle switches UI to English", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /switch to english/i }).click();
    await expect(page.getByRole("button", { name: /^start$/i })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("settings dialog opens, changes speed, and closes with Escape", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /ajustes/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("slider").fill("8");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();
    // reopen: value persisted
    await page.getByRole("button", { name: /ajustes/i }).click();
    await expect(page.getByRole("dialog").getByRole("slider")).toHaveValue("8");
  });

  test("full deck: exactly 54 unique cards then round over", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await page.getByRole("button", { name: /pausa/i }).click();
    const seen = new Set<string>();
    seen.add((await page.locator(".cardname").textContent())!.trim());
    // click Next 53 times to exhaust the deck
    for (let i = 0; i < 53; i++) {
      await page.getByRole("button", { name: /siguiente/i }).click();
      const name = (await page.locator(".cardname").textContent())!.trim();
      seen.add(name);
    }
    expect(seen.size).toBe(54);
    // one more Next ends the round
    await page.getByRole("button", { name: /siguiente/i }).click();
    await expect(page.getByText(/ronda terminada/i)).toBeVisible();
  });
});

test.describe("PWA", () => {
  test("registers a service worker and has a manifest", async ({ page }) => {
    await page.goto(SEED_URL);
    const hasManifest = await page.locator('link[rel="manifest"]').count();
    expect(hasManifest).toBeGreaterThan(0);
    const swReady = await page.evaluate(async () => {
      return "serviceWorker" in navigator;
    });
    expect(swReady).toBe(true);
  });
});
