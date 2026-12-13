import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { access, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { Server } from 'node:http';
import { extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import type { TestContext } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import type { Browser, BrowserContextOptions, Locator, Page } from 'playwright-core';

type Mode = 'name' | 'find';
type Input = 'click' | 'tap';
type Point = { x: number; y: number };
const clock = new Date('2026-05-03T12:00:00.000Z');
export const today = { instant: clock.toISOString(), day: clock.toISOString().slice(0, 10) } as const;
export const phone = { viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true } satisfies BrowserContextOptions;

const mime: Record<string, string> = {
  '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon', '.png': 'image/png', '.json': 'application/json', '.md': 'text/markdown',
  '.woff2': 'font/woff2', '.webp': 'image/webp',
};
let server: Server | undefined;
let browser: Browser | undefined;
let url: URL;

export async function setup() {
  if (process.env.BOROUGH_TEST_URL) {
    url = new URL(process.env.BOROUGH_TEST_URL);
    assert.ok(url.protocol === 'https:' || url.protocol === 'http:', 'BOROUGH_TEST_URL must be an HTTP(S) Practice URL');
  } else {
    const dist = fileURLToPath(new URL('../dist/', import.meta.url));
    await access(join(dist, 'index.html')).catch(cause => {
      throw new Error(`Missing static build at ${dist}; run npm run build or set BOROUGH_TEST_URL`, { cause });
    });
    const local = createServer(async (req, res) => {
      try {
        const path = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname);
        const target = resolve(dist, /^\/(?:stats\/?)?$/.test(path) ? 'index.html' : `.${path}`);
        const rel = relative(dist, target);
        const contentType = mime[extname(target)];
        if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel) || !contentType) throw new Error('Not a site asset');
        const body = await readFile(target);
        res.writeHead(200, { 'Content-Type': contentType, 'Cache-Control': 'no-store' }).end(body);
      } catch {
        if (!res.headersSent) res.writeHead(404);
        res.end();
      }
    });
    server = local;
    await new Promise<void>((ready, fail) => {
      local.once('error', fail);
      local.listen(0, '127.0.0.1', ready);
    });
    const address = local.address();
    assert.ok(address && typeof address !== 'string');
    url = new URL(`http://127.0.0.1:${address.port}/`);
  }
  const systemChrome = '/usr/bin/google-chrome';
  try {
    browser = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH ?? (existsSync(systemChrome) ? systemChrome : undefined),
      headless: true,
      timeout: 10_000,
    });
  } catch (error) {
    await teardown();
    throw error;
  }
}

export async function teardown() {
  try { await browser?.close(); }
  finally {
    const local = server;
    if (local?.listening) await new Promise<void>((done, fail) => local.close(error => error ? fail(error) : done()));
  }
}

export async function open(t: TestContext, { context, draw = 0 }: { context?: BrowserContextOptions; draw?: number } = {}) {
  assert.ok(browser, 'Browser suite setup must run first');
  const session = await browser.newContext({ viewport: { width: 1100, height: 850 }, locale: 'en-GB', timezoneId: 'UTC', ...context });
  const errors: string[] = [];
  t.after(async () => {
    await session.close();
    assert.deepEqual(errors, [], 'Uncaught JavaScript errors');
  });
  const page = await session.newPage();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(3_000);
  page.setDefaultNavigationTimeout(10_000);
  await page.clock.setFixedTime(clock);
  await page.addInitScript(value => { Math.random = () => value; }, draw);
  const response = await page.goto(url.href, { waitUntil: 'domcontentloaded' });
  assert.ok(response?.ok(), `Practice returned HTTP ${response?.status()} at ${url.href}`);
  assert.equal(new URL(page.url()).origin, url.origin, 'Use the canonical Practice origin in BOROUGH_TEST_URL');
  return page;
}

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
export const heading = (page: Page, name: string | RegExp) => page.getByRole('heading', { name, exact: typeof name === 'string' });
export const link = (page: Page, name: string) => page.getByRole('link', { name, exact: true });
export const answer = (page: Page) => page.getByRole('combobox', { name: 'Borough', exact: true });
export const suggestions = (page: Page) => page.getByRole('listbox', { name: 'Borough suggestions', exact: true });
export const confirm = (page: Page) => button(page, 'Confirm');
const switcher = (page: Page, mode: Mode) => button(page, mode === 'name' ? 'Name it' : 'Find it');
const map = (page: Page) => page.locator('.county-map');
export const svg = (page: Page) => map(page).getByRole('group', { name: 'Borough map', exact: true });
const areas = (page: Page) => map(page).locator('path[data-code]');
function borough(page: Page, code: string) {
  assert.match(code, /^[a-z]+(?:-[a-z]+)*$/);
  return map(page).locator(`path[data-code="${code}"]`);
}
export const stage = (page: Page, count: number) => page.getByText(new RegExp(`^New\\s*[·:]\\s*${count} remaining$`, 'i'));

export async function visible(locator: Locator, because: string) {
  try { await locator.waitFor({ state: 'visible' }); }
  catch (cause) { throw new Error(because, { cause }); }
}

export async function focused(locator: Locator) {
  assert.ok(await locator.evaluate(el => el === document.activeElement), `${locator} must receive focus`);
}

export async function expectMode(page: Page, mode: Mode) {
  assert.equal(await switcher(page, mode).getAttribute('aria-pressed'), 'true');
  assert.equal(await switcher(page, mode === 'find' ? 'name' : 'find').getAttribute('aria-pressed'), 'false');
}

export async function setMode(page: Page, mode: Mode, input: Input = 'click') {
  const control = switcher(page, mode);
  await control[input]();
  await expectMode(page, mode);
}

export async function start(page: Page, input: Input = 'click') {
  const learn = button(page, 'Learn 5 boroughs');
  await visible(learn, 'Fresh Practice must offer “Learn 5 boroughs”');
  await learn[input]();
}

export async function recall(page: Page) {
  const input = answer(page);
  await visible(input, 'Name it must render a Borough combobox');
  assert.equal(await input.getAttribute('placeholder'), 'Borough name');
  assert.equal(await input.inputValue(), '');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  await focused(input);
  return input;
}

export async function typeAnswer(page: Page, name: string) {
  await answer(page).fill(name);
  await page.keyboard.press('Enter');
}

export async function findPrompt(page: Page, name: string) {
  await visible(heading(page, `Find ${name}`), `Find it must visibly ask for ${name}`);
  assert.equal(await answer(page).count(), 0, 'Find it must not show a naming field');
}

export async function feedback(page: Page, outcome: 'Correct' | 'Not quite', name: string) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const title = heading(page, new RegExp(`^${outcome}: ${escaped}(?:$|[ .])`));
  await visible(title, `Missing ${outcome} feedback identifying ${name}`);
  await focused(button(page, 'Next'));
  return title;
}

export const stored = (page: Page, mode: Mode) =>
  page.evaluate(key => localStorage.getItem(key), `borough-trainer:progress:v1:${mode}`);

type Card = { due: string; reps: number };
const record = (data: unknown): data is Record<string, unknown> => !!data && typeof data === 'object' && !Array.isArray(data);
const card = (data: unknown): data is Card => record(data) && typeof data.due === 'string' && typeof data.reps === 'number';
const reviewLog = (data: unknown): data is string[] => Array.isArray(data) && data.every(at => typeof at === 'string');
export async function saved(page: Page, mode: Mode) {
  const raw = await stored(page, mode);
  assert.ok(raw, `Missing borough-trainer progress for ${mode} it`);
  const data: unknown = JSON.parse(raw);
  assert.ok(record(data) && data.version === 1 && record(data.cards), 'Expected v1 progress with cards');
  const cards: Record<string, Card> = {};
  for (const [code, value] of Object.entries(data.cards)) {
    assert.ok(card(value), `Invalid progress card for ${code}`);
    cards[code] = value;
  }
  const log = data.reviewLog ?? [];
  assert.ok(reviewLog(log), 'Invalid review log');
  return { cards, reviewLog: log };
}

export async function mapCodes(page: Page): Promise<string[]> {
  return areas(page).evaluateAll(paths => {
    const geometry = new Set<string>();
    return paths.map(path => {
      if (!(path instanceof SVGPathElement)) throw new Error('Expected real SVG borough paths');
      const { code } = path.dataset;
      if (!code || !/^[a-z]+(?:-[a-z]+)*$/.test(code)) throw new Error(`Invalid data-code: ${code}`);
      const d = path.getAttribute('d');
      const { width, height } = path.getBBox();
      const { fill, display, visibility } = getComputedStyle(path);
      if (!d || geometry.has(d) || width <= 0 || height <= 0 || fill === 'none' || fill === 'rgba(0, 0, 0, 0)' ||
          display === 'none' || visibility !== 'visible') throw new Error(`Missing, duplicate or unpainted geometry for ${code}`);
      geometry.add(d);
      return code;
    });
  });
}

export async function noMapLabels(page: Page, codes: readonly string[]) {
  const component = map(page);
  const names = new RegExp(`\\b(?:${codes.map(code => code.replaceAll('-', '[\\s-]+')).join('|')})\\b`, 'i');
  assert.doesNotMatch(await component.ariaSnapshot(), names, 'The map must not disclose borough names to assistive technology');
  const labels = await component.evaluate(el => [el, ...el.querySelectorAll('svg title, svg text, [aria-label], [aria-description], [title]')]
    .flatMap(node => [node.getAttribute('aria-label'), node.getAttribute('aria-description'), node.getAttribute('title'), node.textContent])
    .join('\n'));
  assert.doesNotMatch(labels, names, 'The map must not disclose borough names in SVG labels or tooltips');
}

export const paints = (page: Page): Promise<Record<string, string>> => areas(page).evaluateAll(paths => {
  const overlays = new Map<string | null, Element[]>();
  for (const overlay of document.querySelectorAll('.county-map__highlight, .county-map__halo')) {
    const key = overlay.getAttribute('d');
    const layer = overlays.get(key);
    if (layer) layer.push(overlay);
    else overlays.set(key, [overlay]);
  }
  return Object.fromEntries(paths.map(path => {
    const layers = [path, ...overlays.get(path.getAttribute('d')) ?? []];
    return [path.getAttribute('data-code'), layers.map(el => {
      const style = getComputedStyle(el);
      return [style.fill, style.stroke, style.strokeWidth, style.strokeDasharray, style.opacity].join('/');
    }).join('|')];
  }));
});
export const paint = async (page: Page, code: string) => (await paints(page))[code];

export async function highlight(page: Page, kind: 'target' | 'guess', code: string) {
  const layer = map(page).locator(`.county-map__highlight--${kind}`);
  await layer.waitFor({ state: 'attached' });
  const d = await borough(page, code).getAttribute('d');
  assert.ok(d);
  assert.equal(await layer.getAttribute('d'), d, `Expected ${kind} paint on ${code}`);
}

export async function zoomScale(page: Page, code: string) {
  return borough(page, code).evaluate(el => {
    if (!(el instanceof SVGPathElement)) throw new Error('Expected a rendered SVG path');
    const matrix = el.getScreenCTM();
    if (!matrix) throw new Error('Missing SVG screen projection');
    return Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
  });
}

export async function hit(page: Page, code: string): Promise<Point> {
  const path = borough(page, code);
  const point = await path.evaluate(el => {
    if (!(el instanceof SVGPathElement) || !el.ownerSVGElement) throw new Error('Expected a rendered SVG borough path');
    const transform = el.getScreenCTM();
    if (!transform) throw new Error('Missing SVG screen projection');
    const inverse = transform.inverse();
    const { x, y, width, height } = el.getBBox();
    // Center first, then hunt for an interior point of concave or multipart shapes.
    const fractions = [0.5];
    for (let i = 1; i < 16; ++i) fractions.push((16 - i) / 32, (16 + i) / 32);
    for (const u of fractions) for (const v of fractions) {
      const local = new DOMPoint(x + width * u, y + height * v);
      if (!el.isPointInFill(local)) continue;
      const screen = local.matrixTransform(transform);
      const px = Math.round(screen.x), py = Math.round(screen.y);
      if (!el.isPointInFill(new DOMPoint(px, py).matrixTransform(inverse))) continue;
      if (document.elementFromPoint(px, py) === el) return { x: px, y: py };
    }
    return null;
  });
  assert.ok(point, `No on-screen hit point for ${code}; its geometry is clipped, obscured or not interactive`);
  return point;
}

export async function pick(page: Page, code: string, input: Input = 'click') {
  const { x, y } = await hit(page, code);
  if (input === 'tap') await page.touchscreen.tap(x, y);
  else await page.mouse.click(x, y);
}

export async function pinchOut(page: Page, code: string) {
  const stationary = await hit(page, code);
  const move = await borough(page, code).evaluate((path, point) => {
    const root = path instanceof SVGPathElement ? path.ownerSVGElement : null;
    if (!root) throw new Error('Missing map SVG');
    const directions = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const;
    for (const [dx, dy] of directions) {
      const start = { x: point.x + 36 * dx, y: point.y + 36 * dy };
      const end = { x: point.x + 60 * dx, y: point.y + 60 * dy };
      if ([start, end].every(p => root.contains(document.elementFromPoint(p.x, p.y)))) return { start, end };
    }
    return null;
  }, stationary);
  assert.ok(move, `Not enough visible map around ${code} for a two-finger pinch`);
  const cdp = await page.context().newCDPSession(page);
  const fixed = { ...stationary, id: 1 };
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [fixed, { ...move.start, id: 2 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [fixed, { ...move.end, id: 2 }] });
    // Release the moving finger first. The stationary finger is still on the same real path.
    // CDP touchEnd lists the contacts to release, not those that remain.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [{ ...move.end, id: 2 }] });
    assert.ok(await borough(page, code).evaluate((path, p) => document.elementFromPoint(p.x, p.y) === path, stationary),
      `The last finger must still be over ${code} to test suppression of the trailing tap`);
  } finally {
    try { await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); }
    finally { await cdp.detach(); }
  }
}
