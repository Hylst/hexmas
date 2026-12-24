import { expect, test } from "@playwright/test";

type DebugState = {
  state: string;
  x: number;
  y: number;
  z: number;
  hp: number;
  hearts: number;
  shots: number;
  hitCount: number;
  muted: boolean;
  difficulty: string;
  maxHp: number;
  hpFloor: number;
  quartier: number;
  score: number;
};

type DebugApi = {
  debug: DebugState;
  debugHit: () => boolean;
  debugJump: (progress: number) => void;
};

declare global {
  interface Window {
    __hexmas?: DebugApi;
  }
}

async function trackErrors(page: import("@playwright/test").Page) {
  const errors: string[] = [];
  const external: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  page.on("request", (request) => {
    const url = request.url();
    if (/^https?:/i.test(url) && !url.startsWith("http://127.0.0.1:4173/")) external.push(url);
  });
  return { errors, external };
}

test("menu, credits et depart de partie au clavier", async ({ page }) => {
  const tracker = await trackErrors(page);
  await page.goto("./?debug");
  await expect(page.getByRole("heading", { name: "HEXMAS" })).toBeVisible();
  await expect(page.getByText("Geoffroy Streit (Hylst)")).toBeVisible();
  await expect(page.getByText("Prototype 100 % vibe codé")).toBeVisible();
  await page.getByRole("button", { name: "ENVOLER" }).click();
  await page.waitForFunction(() => {
    const api = (window as unknown as { __hexmas?: { debug: DebugState } }).__hexmas;
    return api?.debug.state === "playing";
  });
  const start = await page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug);
  await page.keyboard.down("ArrowRight");
  await expect.poll(
    async () => {
      const state = await page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug);
      return Math.abs(state.x - start.x);
    },
    { timeout: 20_000, intervals: [250, 500] },
  ).toBeGreaterThan(0.2);
  await page.keyboard.up("ArrowRight");
  await page.keyboard.down("Enter");
  await expect.poll(
    async () => page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug.shots),
    { timeout: 20_000, intervals: [250, 500] },
  ).toBeGreaterThan(0);
  await page.keyboard.up("Enter");
  const after = await page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug);
  expect(after.z).toBeLessThan(start.z);
  expect(Math.abs(after.x - start.x)).toBeGreaterThan(0.2);
  expect(after.shots).toBeGreaterThan(0);
  await page.getByRole("button", { name: "Mettre en pause" }).click();
  await expect(page.getByRole("heading", { name: "PAUSE" })).toBeVisible();
  await page.getByRole("button", { name: "Reprendre" }).click();
  await expect.poll(async () => page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug.state)).toBe("playing");
  expect(tracker.errors).toEqual([]);
  expect(tracker.external).toEqual([]);
});

test("mobile 390 x 844 : commandes tactiles nommees et utilisables", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const tracker = await trackErrors(page);
  await page.goto("./?debug");
  await page.getByRole("button", { name: "ENVOLER" }).tap();
  await page.waitForFunction(() => (window as unknown as { __hexmas?: { debug: DebugState } }).__hexmas?.debug.state === "playing");
  const controls = await page.evaluate(() => {
    const names = ["Monter", "Aller a gauche", "Aller a droite", "Descendre", "Tirer", "Boost magique"];
    return names.map((name) => {
      const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`);
      if (!button) return { name, found: false, width: 0, height: 0 };
      const box = button.getBoundingClientRect();
      return { name, found: true, width: box.width, height: box.height };
    });
  });
  for (const control of controls) {
    expect(control.found).toBe(true);
    expect(control.width).toBeGreaterThanOrEqual(44);
    expect(control.height).toBeGreaterThanOrEqual(44);
  }
  const layout = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(layout.scroll).toBeLessThanOrEqual(layout.inner + 1);
  const fire = page.locator('button[aria-label="Tirer"]');
  await fire.dispatchEvent("pointerdown", { pointerId: 11, pointerType: "touch", isPrimary: true, button: 0 });
  await expect.poll(
    async () => page.evaluate(() => (window as unknown as { __hexmas: { debug: DebugState } }).__hexmas.debug.shots),
    { timeout: 20_000, intervals: [250, 500] },
  ).toBeGreaterThan(0);
  await fire.dispatchEvent("pointerup", { pointerId: 11, pointerType: "touch", isPrimary: true, button: 0 });
  expect(tracker.errors).toEqual([]);
  expect(tracker.external).toEqual([]);
  await context.close();
});

test("mobile 320 x 568 : menu et partie sans debordement horizontal", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const tracker = await trackErrors(page);
  await page.goto("./?debug");
  const menuLayout = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(menuLayout.scroll).toBeLessThanOrEqual(menuLayout.inner + 1);
  await page.getByRole("button", { name: "ENVOLER" }).tap();
  await page.waitForFunction(() => (window as unknown as { __hexmas?: { debug: DebugState } }).__hexmas?.debug.state === "playing");
  const gameLayout = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    inner: window.innerWidth,
  }));
  expect(gameLayout.scroll).toBeLessThanOrEqual(gameLayout.inner + 1);
  expect(tracker.errors).toEqual([]);
  expect(tracker.external).toEqual([]);
  await context.close();
});

test("difficulte choisie, persistee et record par difficulte", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  const tracker = await trackErrors(page);
  await page.goto("./?debug");
  await expect(page.getByRole("button", { name: "Sorcière" })).toHaveAttribute("aria-pressed", "true");
  const boxes = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLButtonElement>(".hx-diff-btn")).map((button) => {
      const rect = button.getBoundingClientRect();
      return { name: button.textContent?.trim() ?? "", width: rect.width, height: rect.height };
    }),
  );
  expect(boxes).toHaveLength(3);
  for (const box of boxes) {
    expect(box.width, `${box.name} largeur`).toBeGreaterThanOrEqual(44);
    expect(box.height, `${box.name} hauteur`).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: "Lutin" }).tap();
  await expect(page.getByRole("button", { name: "Lutin" })).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("hexmas-v2") ?? "{}").difficulte))
    .toBe("lutin");
  await expect.poll(() => page.evaluate(() => window.__hexmas?.debug.difficulty)).toBe("lutin");
  await page.evaluate(() => {
    const state = JSON.parse(localStorage.getItem("hexmas-v2") ?? "{}");
    state.records.lutin = 4200;
    localStorage.setItem("hexmas-v2", JSON.stringify(state));
  });
  await page.reload();
  await expect(page.getByRole("button", { name: "Lutin" })).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => page.locator(".hx-best").innerText()).toMatch(/4\s?200/);
  await page.getByRole("button", { name: "Tempête" }).tap();
  await expect(page.locator(".hx-best")).toHaveCount(0);
  await page.getByRole("button", { name: "Lutin" }).tap();
  await expect.poll(() => page.locator(".hx-best").innerText()).toMatch(/4\s?200/);
  await page.getByRole("button", { name: "ENVOLER" }).tap();
  await page.waitForFunction(() => window.__hexmas?.debug.state === "playing");
  const start = await page.evaluate(() => window.__hexmas?.debug);
  expect(start?.difficulty).toBe("lutin");
  expect(start?.maxHp).toBe(300);
  expect(start?.hp).toBe(300);
  expect(start?.hpFloor).toBe(225);
  expect(tracker.errors).toEqual([]);
  expect(tracker.external).toEqual([]);
  await context.close();
});

test("plancher de la ville, deblocage en foret et victoire au lac", async ({ page }) => {
  test.slow();
  const tracker = await trackErrors(page);
  await page.goto("./?debug");
  await page.getByRole("button", { name: "ENVOLER" }).click();
  await page.waitForFunction(() => window.__hexmas?.debug.state === "playing");
  const city = await page.evaluate(() => {
    const api = window.__hexmas!;
    for (let i = 0; i < 40; i++) api.debugHit();
    return api.debug;
  });
  expect(city.hp).toBe(300);
  expect(city.hpFloor).toBe(300);
  expect(city.quartier).toBe(0);
  expect(city.score).toBe(0);
  expect(city.hitCount).toBe(0);
  expect(city.state).toBe("playing");
  const blockedToast = page.locator(".hx-toast", { hasText: "Le traîneau file vers la forêt" });
  await expect(blockedToast).toHaveCount(1);
  await page.evaluate(() => {
    const api = window.__hexmas!;
    api.debugHit();
    api.debugHit();
  });
  await expect(page.locator(".hx-toast", { hasText: "Le traîneau file vers la forêt" })).toHaveCount(1);
  await page.evaluate(() => window.__hexmas?.debugJump(0.51));
  await expect.poll(() => page.evaluate(() => window.__hexmas?.debug.quartier)).toBe(2);
  const mountain = await page.evaluate(() => {
    const api = window.__hexmas!;
    const floor = api.debug.hpFloor;
    for (let i = 0; i < 40; i++) api.debugHit();
    return { floor, ...api.debug };
  });
  expect(mountain.floor).toBe(100);
  expect(mountain.hp).toBe(100);
  expect(mountain.state).not.toBe("victory");
  await page.evaluate(() => window.__hexmas?.debugJump(0.76));
  await expect.poll(() => page.evaluate(() => window.__hexmas?.debug.quartier)).toBe(3);
  await page.evaluate(() => {
    const api = window.__hexmas!;
    for (let i = 0; i < 25; i++) api.debugHit();
  });
  // L'animation de chute dure 3 s de jeu, plafonnee a 50 ms par image : sous WebGL logiciel CI, compter plusieurs dizaines de secondes.
  await expect.poll(() => page.evaluate(() => window.__hexmas?.debug.state), { timeout: 45_000 }).toBe("victory");
  expect(tracker.errors).toEqual([]);
  expect(tracker.external).toEqual([]);
});

test("mobile 320 x 568 : toast de blocage lisible et dans l ecran", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    viewport: { width: 320, height: 568 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 2,
  });
  const page = await context.newPage();
  await page.goto("./?debug");
  await page.getByRole("button", { name: "ENVOLER" }).tap();
  await page.waitForFunction(() => window.__hexmas?.debug.state === "playing");
  await page.evaluate(() => {
    const api = window.__hexmas!;
    for (let i = 0; i < 40; i++) api.debugHit();
  });
  const toast = page.locator(".hx-toast", { hasText: "Le traîneau file vers la forêt" });
  await expect(toast).toBeVisible();
  const metrics = await toast.evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      width: rect.width,
      scrollWidth: element.scrollWidth,
      clientWidth: element.clientWidth,
      whiteSpace: getComputedStyle(element).whiteSpace,
    };
  });
  expect(metrics.left).toBeGreaterThanOrEqual(-1);
  expect(metrics.right).toBeLessThanOrEqual(321);
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
  expect(metrics.whiteSpace).not.toBe("nowrap");
  await context.close();
});

test("l'aube fait echapper le traineau", async ({ page }) => {
  await page.goto("./?debug");
  await page.getByRole("button", { name: "ENVOLER" }).click();
  await page.waitForFunction(() => window.__hexmas?.debug.state === "playing");
  await page.evaluate(() => window.__hexmas?.debugJump(0.9999));
  await expect.poll(() => page.evaluate(() => window.__hexmas?.debug.state), { timeout: 10_000 }).toBe("defeat");
});
