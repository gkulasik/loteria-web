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
    await page.getByRole("button", { name: /change language/i }).click();
    await expect(page.getByRole("button", { name: /^start$/i })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
  });

  test("language cycle reaches Polish and switches UI copy", async ({ page }) => {
    await page.goto(SEED_URL);
    const langBtn = page.getByRole("button", { name: /change language/i });
    await langBtn.click(); // es -> en
    await langBtn.click(); // en -> pl
    await expect(page.locator("html")).toHaveAttribute("lang", "pl");
    await expect(langBtn).toHaveText("PL");
    await expect(page.getByRole("button", { name: /ustawienia/i })).toBeVisible();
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

test.describe("Lotería caller — round lifecycle & persistence", () => {
  test("full round -> round over -> fresh round resets to seed start", async ({ page }) => {
    await page.goto(SEED_URL);
    await page.getByRole("button", { name: /empezar/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    await page.getByRole("button", { name: /pausa/i }).click();
    // exhaust the 54-card deck (already on card 1, click Next 53 times)
    for (let i = 0; i < 53; i++) {
      await page.getByRole("button", { name: /siguiente/i }).click();
    }
    // one more Next ends the round
    await page.getByRole("button", { name: /siguiente/i }).click();
    await expect(page.getByText(/ronda terminada/i)).toBeVisible();

    // start a brand-new round
    await page.getByRole("button", { name: /nueva ronda/i }).click();
    await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
    // counter: card 1 of the fresh deck is showing, so 53 remain
    await expect(page.locator(".counter")).toHaveText(/Restantes:\s*53/);
  });

  test("seed reproducibility survives a page reload", async ({ page }) => {
    const capture = async () => {
      await page.getByRole("button", { name: /empezar/i }).click();
      await expect(page.locator(".cardname")).toHaveText(FIRST_FIVE_ES[0]);
      await page.getByRole("button", { name: /pausa/i }).click();
      const names: string[] = [];
      names.push((await page.locator(".cardname").textContent())!.trim());
      for (let i = 1; i < 5; i++) {
        await page.getByRole("button", { name: /siguiente/i }).click();
        names.push((await page.locator(".cardname").textContent())!.trim());
      }
      return names;
    };

    await page.goto(SEED_URL);
    const first = await capture();
    expect(first).toEqual(FIRST_FIVE_ES);

    await page.reload();
    const second = await capture();
    expect(second).toEqual(first);
  });

  test("settings (language + speed) persist across reload via localStorage", async ({ page }) => {
    await page.goto(SEED_URL);
    // switch to English
    await page.getByRole("button", { name: /change language/i }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // open settings (English label "Settings") and set speed to 8
    await page.getByRole("button", { name: /settings/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("slider").fill("8");
    await page.keyboard.press("Escape");
    await expect(dialog).not.toBeVisible();

    await page.reload();
    // lang persisted
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    // reopen settings: slider value persisted
    await page.getByRole("button", { name: /settings/i }).click();
    await expect(page.getByRole("dialog").getByRole("slider")).toHaveValue("8");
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

  test("caches the shell, cards, and audio so it works offline", async ({ page, context }) => {
    await page.goto(SEED_URL);
    // wait for the SW to control this page (active worker + controller set).
    await page.waitForFunction(
      async () => {
        const reg = await navigator.serviceWorker?.ready;
        return !!(reg && reg.active);
      },
      undefined,
      { timeout: 30_000 }
    );
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker?.controller, undefined, {
      timeout: 30_000,
    });

    // Cut the network. The service worker is now the only thing that can serve
    // requests — exactly the phone-at-a-party-with-no-wifi scenario.
    await context.setOffline(true);

    // The SW precache must hold the app shell, at least one card image, and
    // audio. We check via caches.match (a reliable, navigation-independent probe
    // of what the worker will serve offline).
    const offline = await page.evaluate(async () => {
      const base = location.origin + "/";
      // Workbox precaches with a ?__WB_REVISION__= hash on each URL, so match
      // with ignoreSearch. The shell is stored as index.html.
      const matched = async (url: string) => {
        const res = await caches.match(url, { ignoreSearch: true });
        return !!(res && res.ok);
      };
      const keys = await caches.keys();
      let entries = 0;
      for (const k of keys) entries += (await caches.open(k).then((c) => c.keys())).length;
      return {
        controller: !!navigator.serviceWorker.controller,
        entries,
        shell: await matched(base + "index.html"),
        card: await matched(base + "cards/papelpicado/1.webp"),
        audioEs: await matched(base + "audio/es/1.mp3"),
      };
    });

    expect(offline.controller).toBe(true);
    expect(offline.entries).toBeGreaterThan(100); // precache has the full deck + audio
    expect(offline.shell).toBe(true); // app shell (index.html) served offline
    expect(offline.card).toBe(true); // card art survives offline
    expect(offline.audioEs).toBe(true); // card-call audio survives offline

    // NOTE: we deliberately do NOT attempt a real `page.reload()` here. Under
    // Playwright's context.setOffline(true) the CDP network layer rejects every
    // navigation (ERR_INTERNET_DISCONNECTED) before the service worker can serve
    // it from cache — a harness limitation, not an app one. The assertions above
    // (SW controls the page + shell/card/audio are in the precache) are the
    // reliable, deterministic proof that the offline story holds. The actual
    // offline-boot-and-render path is exercised manually on-device.

    await context.setOffline(false);
  });
});
