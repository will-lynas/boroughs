import assert from 'node:assert/strict';
import test from 'node:test';
import type { Locator, Page } from 'playwright-core';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import {
  answer, button, confirm, expectMode, feedback, findPrompt, focused, heading, highlight, hit,
  link, mapCodes, noMapLabels, open, paint, paints, phone, pick, pinchOut, recall,
  saved, setMode, setup, stage, start, stored, suggestions, svg, teardown, today, typeAnswer,
  visible, zoomScale,
} from './boroughs-browser.fixture.ts';

// Expected catalogue order with Math.random() = 0, not imported from the app.
const first = [
  ['barking-and-dagenham', 'Barking and Dagenham'], ['barnet', 'Barnet'], ['bexley', 'Bexley'],
  ['brent', 'Brent'], ['bromley', 'Bromley'],
] as const;
const second = [
  ['camden', 'Camden'], ['city-of-london', 'City of London'], ['croydon', 'Croydon'],
  ['ealing', 'Ealing'], ['enfield', 'Enfield'],
] as const;
const codes = (batch: readonly (readonly [string, string])[]) => batch.map(([code]) => code);
const firstCodes = codes(first);
const secondCodes = codes(second);
const next = (page: Page) => button(page, 'Next');
const advance = (page: Page) => page.keyboard.press('Enter');

async function selectedOption(input: Locator, list: Locator, index: number) {
  const option = list.getByRole('option').nth(index);
  assert.equal(await list.getByRole('option', { selected: true }).count(), 1);
  assert.equal(await option.getAttribute('aria-selected'), 'true');
  const id = await option.getAttribute('id');
  assert.ok(id?.trim());
  assert.equal(await input.getAttribute('aria-activedescendant'), id);
}

async function noSelection(page: Page) {
  const control = confirm(page);
  if (await control.isVisible()) assert.ok(await control.isDisabled(), 'Confirm must not be usable before a pick');
  assert.equal(await next(page).count(), 0, 'No feedback before a confirmed pick');
}

async function canConfirm(page: Page) {
  const control = confirm(page);
  await visible(control, 'A map pick must offer Confirm without grading the answer');
  assert.ok(await control.isEnabled(), 'Confirm must become enabled after a pick');
  return control;
}

async function confirmPoint(page: Page) {
  return (await canConfirm(page)).evaluate(el => {
    const { x, y, height } = el.getBoundingClientRect();
    const point = { x: Math.ceil(x) + 16, y: Math.round(y + height / 2) };
    if (document.elementFromPoint(point.x, point.y) !== el) throw new Error('Expected to hit Confirm');
    return point;
  });
}

const row = (table: Locator, name: string) => table.getByRole('row').filter({
  has: table.page().getByRole('rowheader', { name, exact: true }),
});

test.before(setup);
test.after(teardown);

test('Thames is a single decorative stroke that follows the map without taking borough picks', async t => {
  for (const context of [undefined, phone]) {
    const page = await open(t, { context });
    const input = context ? 'tap' : 'click';
    const river = svg(page).locator('path.county-map__thames');
    const inspect = async () => {
      assert.equal(await river.count(), 1, 'Expected one Thames path');
      return river.evaluate(node => {
        if (!(node instanceof SVGPathElement)) throw new Error('Expected real SVG Thames geometry');
        const { fill, stroke, strokeWidth, strokeDasharray, pointerEvents, vectorEffect } = getComputedStyle(node);
        const path = node.getAttribute('d') ?? '';
        return { fill, stroke, strokeWidth, strokeDasharray, pointerEvents, vectorEffect, path,
          hidden: node.getAttribute('aria-hidden'), length: node.getTotalLength(), scale: node.getScreenCTM()?.a ?? 0 };
      });
    };

    await start(page, input);
    await recall(page);
    const initial = await inspect();
    assert.equal(initial.hidden, 'true');
    assert.equal(initial.pointerEvents, 'none');
    assert.equal(initial.fill, 'none');
    assert.equal(initial.strokeDasharray, 'none');
    assert.equal(initial.vectorEffect, 'non-scaling-stroke');
    assert.ok(parseFloat(initial.strokeWidth) >= 2.5);
    assert.notEqual(initial.stroke, await svg(page).locator('path[data-code]').first().evaluate(node => getComputedStyle(node).stroke));
    assert.notEqual(initial.stroke, await svg(page).locator('.county-map__highlight--target').evaluate(node => getComputedStyle(node).fill));
    assert.doesNotMatch(await svg(page).ariaSnapshot(), /Thames/i);
    assert.equal(initial.path.match(/[Mm]/g)?.length, 1, 'The main channel is one continuous path');
    assert.doesNotMatch(initial.path, /[Zz]/, 'The river must not close into a loop');
    assert.ok(initial.length > 55 && initial.length < 85, 'Expected Greater London river length in km');
    // British National Grid checkpoints from the OS data: Hampton, the Kingston bend,
    // Richmond's interior, Westminster, Greenwich and the mouth of the Darent.
    const checkpoints = [[512536, 168963], [516597, 167156], [517742, 173564],
      [530477, 179905], [537712, 178088], [554504, 178269]];
    const distances = await river.evaluate((node, positions) => {
      if (!(node instanceof SVGPathElement)) throw new Error('Expected real SVG Thames geometry');
      const length = node.getTotalLength();
      const samples = Array.from({ length: Math.ceil(length / 0.05) + 1 }, (_, index) => node.getPointAtLength(index * 0.05));
      return positions.map(([easting, northing]) => Math.min(...samples.map(({ x, y }) =>
        Math.hypot(x - (easting - 75000) / 1000, y - (670000 - northing) / 1000))));
    }, checkpoints);
    assert.ok(distances.every(distance => distance < 0.09), `Thames must follow the verified reaches: ${distances}`);

    const casing = svg(page).locator('path.county-map__thames-casing');
    assert.equal(await casing.count(), 1, 'A fine casing keeps the river visible across the dark target');
    assert.equal(await casing.getAttribute('d'), initial.path, 'The casing follows the same line, not a second course');
    const edge = await casing.evaluate(node => {
      const { strokeWidth, pointerEvents, vectorEffect } = getComputedStyle(node);
      return { strokeWidth, pointerEvents, vectorEffect };
    });
    const extraWidth = parseFloat(edge.strokeWidth) - parseFloat(initial.strokeWidth);
    assert.ok(extraWidth > 0 && extraWidth <= 1.5, 'The casing must be subtle');
    assert.equal(edge.pointerEvents, 'none');
    assert.equal(edge.vectorEffect, 'non-scaling-stroke');

    await button(page, 'Zoom in')[input]();
    const zoomed = await inspect();
    assert.ok(zoomed.scale > initial.scale);
    assert.equal(zoomed.path, initial.path);
    assert.equal(zoomed.strokeWidth, initial.strokeWidth);
    await button(page, 'Reset map view')[input]();
    await setMode(page, 'find', input);
    await start(page, input);
    await findPrompt(page, second[0][1]);
    const find = await inspect();
    assert.equal(find.path, initial.path);
    assert.equal(find.pointerEvents, 'none');
    const point = await river.evaluate(node => {
      if (!(node instanceof SVGPathElement)) throw new Error('Expected a Thames path');
      const matrix = node.getScreenCTM();
      if (!matrix) throw new Error('Expected projected Thames geometry');
      const controls = document.querySelector('.county-map__controls');
      const rect = node.ownerSVGElement?.getBoundingClientRect();
      for (let fraction = 0.1; fraction < 0.9; fraction += 0.01) {
        const { x, y } = node.getPointAtLength(fraction * node.getTotalLength()).matrixTransform(matrix);
        const top = document.elementFromPoint(x, y);
        if (rect && x > rect.left + 5 && x < rect.right - 5 && y > rect.top + 5 && y < rect.bottom - 5 &&
          !controls?.contains(top) && top?.matches('path[data-code]')) return { x, y };
      }
      return null;
    });
    assert.ok(point, 'A visible point on the stroke must resolve to a borough below');
    const before = await stored(page, 'find');
    if (context) await page.touchscreen.tap(point.x, point.y);
    else await page.mouse.click(point.x, point.y);
    await canConfirm(page);
    assert.equal(await stored(page, 'find'), before, 'A pick must not grade');
    await confirm(page)[input]();
    await visible(next(page), 'Confirm still produces feedback');
    const graded = await inspect();
    assert.equal(graded.path, initial.path);
    assert.equal(graded.pointerEvents, 'none');
    assert.equal((await saved(page, 'find')).reviewLog.length, 1);
  }
});

test('Boroughs contract: Borough map with 33 distinct areas and no answer labels', async t => {
  const page = await open(t);
  await visible(svg(page), 'Practice must expose the accessible Borough map');
  await visible(link(page, 'Practice'), 'Missing Practice navigation');
  await visible(link(page, 'Stats'), 'Missing Stats navigation');
  await expectMode(page, 'name');
  assert.doesNotMatch(await page.locator('body').innerText(), /\bcount(?:y|ies)\b/i);
  const allCodes = await mapCodes(page);
  assert.equal(allCodes.length, 33);
  assert.equal(new Set(allCodes).size, 33);
  for (const code of [...firstCodes, ...secondCodes, 'westminster']) assert.ok(allCodes.includes(code), `Missing map path: ${code}`);
  await noMapLabels(page, allCodes);
  const neutral = await paints(page);
  assert.deepEqual([await stored(page, 'name'), await stored(page, 'find')], [null, null]);

  await start(page);
  await recall(page);
  await stage(page, 5).waitFor();
  await heading(page, 'Which borough is highlighted?').waitFor({ state: 'attached' });
  await noMapLabels(page, allCodes);
  const current = await paints(page);
  assert.deepEqual(allCodes.filter(code => current[code] !== neutral[code]), [firstCodes[0]]);
  assert.equal(await page.getByText(first[0][1]).count(), 0, 'Name it must not print its answer');
  const progress = await saved(page, 'name');
  assert.deepEqual(Object.keys(progress.cards), firstCodes);
  assert.deepEqual(progress.reviewLog, [], 'Enrolling five boroughs must not record a guess');
  assert.equal(await stored(page, 'find'), null);
});

test('Name it: Give up for now on feedback keeps grades and returns untouched boroughs to Learn more', async t => {
  const page = await open(t);
  const giveUp = button(page, 'Give up for now');
  await start(page);
  await stage(page, 5).waitFor();
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  await advance(page);
  await stage(page, 4).waitFor();
  await typeAnswer(page, 'Westminster');
  await feedback(page, 'Not quite', first[1][1]);
  const before = await saved(page, 'name');

  await visible(giveUp, 'New-card feedback must offer Give up for now');
  assert.ok(await stage(page, 4).evaluate((el, label) =>
    [...(el.parentElement?.querySelectorAll('button') ?? [])].some(control => control.textContent === label),
  'Give up for now'), 'Give up for now must be beside the new-card count');
  await giveUp.click();
  const learn = button(page, 'Learn 5 more');
  await visible(learn, 'Ending new cards must return to the Learn more screen');
  await focused(learn);
  const after = await saved(page, 'name');
  assert.deepEqual(after, {
    cards: { [firstCodes[0]]: before.cards[firstCodes[0]], [firstCodes[1]]: before.cards[firstCodes[1]] },
    reviewLog: before.reviewLog,
  });
  assert.deepEqual(after.reviewLog, [today.instant, today.instant]);
  assert.equal(await giveUp.count(), 0);
  const stopped = await stored(page, 'name');
  assert.ok(stopped);
  assert.deepEqual(JSON.parse(stopped).reviewCountries, { 0: firstCodes[0], 1: firstCodes[1] });

  await page.reload();
  await visible(learn, 'Reload must not resume the abandoned batch');
  assert.equal(await giveUp.count(), 0);
  assert.equal(await stored(page, 'name'), stopped);
  await page.keyboard.press('Enter');
  await stage(page, 5).waitFor();
  await highlight(page, 'target', firstCodes[2]);
  assert.deepEqual(Object.keys((await saved(page, 'name')).cards), [...firstCodes, ...secondCodes.slice(0, 2)]);
});

test('Find it: Give up for now on a map preview leaves due reviews and the other mode intact', async t => {
  const page = await open(t, { context: { ...phone, viewport: { width: 320, height: 680 } } });
  const giveUp = button(page, 'Give up for now');
  await start(page, 'tap');
  await stage(page, 5).waitFor();
  const nameBefore = await stored(page, 'name');
  await setMode(page, 'find', 'tap');
  await start(page, 'tap');
  const [firstCode, firstName] = second[0];
  await findPrompt(page, firstName);
  await button(page, 'Don’t know').tap();
  await heading(page, `Skipped: ${firstName}`).waitFor();
  await visible(giveUp, 'New-card Find it feedback must also allow ending the batch');
  await next(page).tap();
  await findPrompt(page, second[1][1]);

  const before = await saved(page, 'find');
  await pick(page, 'westminster', 'tap');
  await canConfirm(page);
  const due = new Date(before.cards[firstCode].due);
  await page.clock.setFixedTime(due);
  await giveUp.tap();
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  await findPrompt(page, firstName);
  await noSelection(page);
  assert.equal(await giveUp.count(), 0, 'The stop action must not appear on reviews');
  assert.deepEqual(await saved(page, 'find'), { cards: { [firstCode]: before.cards[firstCode] }, reviewLog: [today.instant] });
  assert.equal(await stored(page, 'name'), nameBefore);
  const findStopped = await stored(page, 'find');

  await setMode(page, 'name', 'tap');
  await stage(page, 5).waitFor();
  await highlight(page, 'target', firstCodes[0]);
  await setMode(page, 'find', 'tap');
  await page.reload();
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  assert.equal(await stored(page, 'find'), findStopped);
  await pick(page, firstCode, 'tap');
  await (await canConfirm(page)).tap();
  await feedback(page, 'Correct', firstName);
  assert.equal(await giveUp.count(), 0, 'The stop action must not appear on review feedback');
  await next(page).tap();
  await visible(button(page, 'Learn 5 more'), 'Completing the due review must not resume the abandoned batch');
});

test('Name it keyboard: partial answer, arrow override, Escape and fresh Enter to advance', async t => {
  const page = await open(t);
  await start(page);
  const input = await recall(page);
  await input.fill('Barking and Dag');
  const list = suggestions(page);
  await visible(list, 'A partial borough name must open the suggestions list');
  assert.deepEqual(await list.getByRole('option').allTextContents(), [first[0][1]]);
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  await advance(page);
  await feedback(page, 'Correct', first[0][1]);
  await advance(page);

  await recall(page);
  const before = await stored(page, 'name');
  await input.fill('Bar');
  await visible(list, 'An ambiguous prefix must show matching boroughs');
  assert.deepEqual(await list.getByRole('option').allTextContents(), [first[0][1], first[1][1]]);
  const listId = await list.getAttribute('id');
  assert.ok(listId?.trim());
  assert.equal(await input.getAttribute('aria-controls'), listId);
  assert.equal(await input.getAttribute('aria-expanded'), 'true');
  assert.equal(await input.getAttribute('aria-autocomplete'), 'list');
  await selectedOption(input, list, 0);
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 1);
  await page.keyboard.press('ArrowUp');
  await selectedOption(input, list, 0);
  await page.keyboard.press('Escape');
  assert.equal(await input.getAttribute('aria-expanded'), 'false');
  assert.equal(await input.getAttribute('aria-activedescendant'), null);
  assert.equal(await list.isVisible(), false);
  await advance(page);
  assert.equal(await input.getAttribute('aria-invalid'), 'true');
  assert.equal(await stored(page, 'name'), before, 'Enter on a dismissed ambiguous prefix must not grade');
  await page.keyboard.press('Escape');
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 0);
  await page.keyboard.press('ArrowDown');
  await selectedOption(input, list, 1);
  await focused(input);
  await page.keyboard.down('Enter');
  try {
    await feedback(page, 'Correct', first[1][1]);
    const graded = await stored(page, 'name');
    await page.keyboard.down('Enter');
    await feedback(page, 'Correct', first[1][1]);
    assert.equal(await stored(page, 'name'), graded, 'A held Enter must not submit or advance again');
  } finally { await page.keyboard.up('Enter'); }
  assert.equal((await saved(page, 'name')).reviewLog.length, 2);
  await advance(page);
  await recall(page);
  await stage(page, 3).waitFor();
  await highlight(page, 'target', first[2][0]);
});

test('a different draw randomizes learning without sacrificing unseen priority in the reverse direction', async t => {
  const page = await open(t, { draw: 0.5 });
  await setMode(page, 'find');
  await start(page);
  await stage(page, 5).waitFor();
  const find = Object.keys((await saved(page, 'find')).cards);
  assert.equal(find.length, 5);
  assert.notDeepEqual(find, firstCodes, 'A different draw must not reproduce catalogue order');
  const findBytes = await stored(page, 'find');
  await setMode(page, 'name');
  await start(page);
  await recall(page);
  const name = Object.keys((await saved(page, 'name')).cards);
  assert.equal(name.length, 5);
  assert.equal(new Set([...find, ...name]).size, 10, 'Name it must prefer boroughs not yet enrolled in Find it');
  await highlight(page, 'target', name[0]);
  assert.equal(await stored(page, 'find'), findBytes);
});

test('switching and reload preserve independent progress and prefer unseen boroughs', async t => {
  const page = await open(t);
  await start(page);
  const input = await recall(page);
  const enrolled = await stored(page, 'name');
  await input.fill('Barking and Dag');
  await page.reload();
  await recall(page);
  await stage(page, 5).waitFor();
  await highlight(page, 'target', first[0][0]);
  assert.equal(await stored(page, 'name'), enrolled, 'Reloading a draft must not re-enrol or grade');
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  const nameBytes = await stored(page, 'name');
  assert.notEqual(nameBytes, enrolled);
  assert.equal((await saved(page, 'name')).cards[first[0][0]].due, '2026-05-05T12:00:00.000Z');

  await setMode(page, 'find');
  assert.equal(await stored(page, 'find'), null);
  await start(page);
  await findPrompt(page, second[0][1]);
  await stage(page, 5).waitFor();
  assert.deepEqual(Object.keys((await saved(page, 'find')).cards), secondCodes, 'Defer all Name cards, including enrolled cards that have not yet been graded');
  await pick(page, second[0][0]);
  await (await canConfirm(page)).click();
  await feedback(page, 'Correct', second[0][1]);
  const findBytes = await stored(page, 'find');
  assert.equal(await stored(page, 'name'), nameBytes);
  assert.deepEqual((await saved(page, 'find')).reviewLog, [today.instant]);
  assert.equal((await saved(page, 'find')).cards[second[0][0]].due, '2026-05-05T12:00:00.000Z');

  await page.reload(); // Reload directly from feedback, without Next.
  await findPrompt(page, second[1][1]);
  await expectMode(page, 'find');
  await stage(page, 4).waitFor();
  await noSelection(page);
  assert.deepEqual([await stored(page, 'name'), await stored(page, 'find')], [nameBytes, findBytes]);
  await setMode(page, 'name');
  await recall(page);
  await stage(page, 4).waitFor();
  await highlight(page, 'target', first[1][0]);
  await typeAnswer(page, first[1][1]);
  await feedback(page, 'Correct', first[1][1]);
  assert.equal(await stored(page, 'find'), findBytes, 'Grading Name it must not write Find it progress');
});

test('Find it defers grading and answer reveal until Confirm, using the latest pick', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  const neutral = await paints(page);
  await start(page);
  const [target, name] = first[0];
  await findPrompt(page, name);
  const allCodes = await mapCodes(page);
  await noMapLabels(page, allCodes);
  assert.deepEqual(await paints(page), neutral, 'Find it must not mark the target before a pick');
  await noSelection(page);
  const before = await stored(page, 'find');
  assert.deepEqual(Object.keys((await saved(page, 'find')).cards), firstCodes);

  await pick(page, 'westminster');
  await findPrompt(page, name);
  await canConfirm(page);
  assert.equal(await next(page).count(), 0);
  assert.equal(await stored(page, 'find'), before, 'Picking the wrong borough must not grade');
  assert.equal(await paint(page, target), neutral[target], 'A wrong preview must not reveal the correct shape');
  await noMapLabels(page, [target]);

  await pick(page, target);
  await findPrompt(page, name);
  assert.equal(await stored(page, 'find'), before, 'Repicking the right borough must not grade either');
  assert.equal(await next(page).count(), 0);
  await focused(svg(page));
  await page.keyboard.down('Enter');
  try {
    await feedback(page, 'Correct', name);
    await page.keyboard.down('Enter');
    assert.ok(await next(page).isVisible(), 'Held Enter must not activate Next after focus moves to it');
  } finally { await page.keyboard.up('Enter'); }
  await highlight(page, 'target', target);
  let progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant]);
  assert.equal(progress.cards[target].reps, 1);

  await advance(page);
  const [nextTarget, nextName] = first[1];
  await findPrompt(page, nextName);
  await noSelection(page);
  await page.mouse.move(0, 0);
  assert.deepEqual(await paints(page), neutral, 'The next prompt must clear selection and reveal styles');
  const after = await stored(page, 'find');
  await pick(page, 'westminster');
  await findPrompt(page, nextName);
  assert.equal(await stored(page, 'find'), after);
  await (await canConfirm(page)).click();
  const wrong = await feedback(page, 'Not quite', nextName);
  assert.match(await wrong.innerText(), /Westminster/);
  await highlight(page, 'target', nextTarget);
  await highlight(page, 'guess', 'westminster');
  assert.notEqual(await paint(page, nextTarget), await paint(page, 'westminster'));
  progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant, today.instant]);
  assert.equal(progress.cards[nextTarget].reps, 1);
  assert.equal(progress.cards[nextTarget].due, '2026-05-03T12:10:00.000Z');
  assert.equal(await stored(page, 'name'), null);
});

test('a miss is not shown early, even after reload, and the due correction counts as a grade', async t => {
  const page = await open(t);
  await start(page);
  const [missCode, missName] = first[0];
  await recall(page);
  await typeAnswer(page, 'Westminster');
  await feedback(page, 'Not quite', missName);
  const missed = (await saved(page, 'name')).cards[missCode];
  const due = '2026-05-03T12:10:00.000Z';
  assert.equal(missed.due, due);
  assert.equal(missed.reps, 1);
  await advance(page);
  for (const [code, name] of first.slice(1)) {
    await recall(page);
    await highlight(page, 'target', code);
    await typeAnswer(page, name);
    await feedback(page, 'Correct', name);
    await advance(page);
  }
  await heading(page, 'No reviews due').waitFor({ state: 'attached' });
  const completed = await saved(page, 'name');
  assert.deepEqual(completed.cards[missCode], missed);
  assert.deepEqual(completed.reviewLog, Array(5).fill(today.instant));
  assert.equal(await answer(page).count(), 0);
  const before = await stored(page, 'name');
  await page.clock.setFixedTime(new Date('2026-05-03T12:09:59.999Z'));
  await page.reload();
  await heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal(await page.locator('.idle-detail time').getAttribute('datetime'), due);
  assert.equal(await stored(page, 'name'), before);
  await page.clock.setFixedTime(new Date(due));
  await page.reload();
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  await highlight(page, 'target', missCode);
  assert.equal(await stored(page, 'name'), before, 'Becoming due alone must not write progress');
  await typeAnswer(page, missName);
  await feedback(page, 'Correct', missName);
  const reviewed = await saved(page, 'name');
  assert.equal(reviewed.cards[missCode].due, '2026-05-04T12:10:00.000Z');
  assert.equal(reviewed.cards[missCode].reps, 2);
  assert.deepEqual(reviewed.reviewLog, [...completed.reviewLog, due]);
  assert.equal(await stored(page, 'find'), null);
});

test('legacy queued cards wait for their saved due time and join the normal Review pool', async t => {
  const page = await open(t);
  const oldScheduler = fsrs({ enable_fuzz: false });
  const previous = new Date(today.instant);
  const legacy = oldScheduler.next(createEmptyCard(previous), previous, Rating.Good).card;
  const raw = JSON.stringify({
    version: 1,
    cards: { camden: legacy, barnet: legacy },
    reviewLog: [today.instant, today.instant],
    reviewCountries: { 0: 'camden', 1: 'barnet' },
    retryQueue: ['camden'],
  }, null, 2);
  await page.evaluate(bytes => localStorage.setItem('borough-trainer:progress:v1:name', bytes), raw);
  await page.clock.setFixedTime(new Date(+legacy.due - 1));
  await page.reload();
  await heading(page, 'No reviews due').waitFor({ state: 'attached' });
  assert.equal(await answer(page).count(), 0);
  assert.equal(await stored(page, 'name'), raw);

  await page.clock.setFixedTime(legacy.due);
  await page.reload();
  await page.getByText('Review · 2 due', { exact: true }).waitFor();
  await highlight(page, 'target', 'camden');
  assert.equal(await stored(page, 'name'), raw);
  await button(page, 'Don’t know').click();
  await heading(page, 'Skipped: Camden').waitFor();
  const skipped = await saved(page, 'name');
  assert.equal(skipped.cards.camden.due, '2026-05-03T12:20:00.000Z');
  assert.equal(skipped.cards.camden.reps, 2);
  assert.deepEqual(skipped.cards.barnet, JSON.parse(JSON.stringify(legacy)));
  assert.deepEqual(skipped.reviewLog, [today.instant, today.instant, legacy.due.toISOString()]);
  const bytes = await stored(page, 'name');
  await page.reload();
  await page.getByText('Review · 1 due', { exact: true }).waitFor();
  await highlight(page, 'target', 'barnet');
  assert.equal(await stored(page, 'name'), bytes);
});

test('wheel zoom while pressing a borough does not select on release', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const code = 'barnet';
  const { x, y } = await hit(page, code);
  const scale = await zoomScale(page, code);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.wheel(0, -120);
  await page.waitForFunction(({ code, scale }) =>
    (document.querySelector<SVGPathElement>(`path[data-code="${code}"]`)?.getScreenCTM()?.a ?? 0) > scale, { code, scale });
  await page.mouse.up();
  assert.equal(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-code'), { x, y }), code);
  await noSelection(page);
  await page.mouse.click(x, y);
  await canConfirm(page);
});

test('a double-click on Cancel cannot skip the question', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  await findPrompt(page, first[0][1]);
  const before = await stored(page, 'find');
  await pick(page, 'westminster');
  const cancel = await button(page, 'Cancel').boundingBox();
  assert.ok(cancel);
  const x = Math.ceil(cancel.x) + 1, y = Math.round(cancel.y + cancel.height / 2);
  await page.mouse.click(x, y);
  const skip = button(page, 'Don’t know');
  assert.ok(await skip.evaluate((el, pt) => document.elementFromPoint(pt.x, pt.y) === el, { x, y }));
  await page.mouse.down({ clickCount: 2 });
  await page.mouse.up({ clickCount: 2 });
  await page.reload();
  assert.equal(await stored(page, 'find'), before);
  await findPrompt(page, first[0][1]);
  await skip.click();
  await next(page).waitFor();
  assert.equal((await saved(page, 'find')).reviewLog.length, 1);
});

for (const input of ['mouse', 'touch'] as const) {
  test(`Find it: rapid same-position ${input} activation advances from Confirm to Next`, async t => {
    const touch = input === 'touch';
    const gesture = touch ? 'tap' : 'click';
    const page = await open(t, { context: touch ? phone : undefined });
    await setMode(page, 'find', gesture);
    await start(page, gesture);
    const [target, name] = first[0];
    const [, nextName] = first[1];
    await findPrompt(page, name);
    await pick(page, target, gesture);
    const point = await confirmPoint(page);
    await page.evaluate(() => {
      const data = document.documentElement.dataset;
      data.actionClicks = '';
      data.gradeIntents = '0';
      data.gradeWrites = '0';
      const setItem = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key.startsWith('borough-trainer:pending:')) data.gradeIntents = String(Number(data.gradeIntents) + 1);
        if (key === 'borough-trainer:progress:v1:find') data.gradeWrites = String(Number(data.gradeWrites) + 1);
        setItem.call(this, key, value);
      };
      document.addEventListener('click', event => {
        if (event.isTrusted && event.target instanceof HTMLButtonElement) {
          data.actionClicks += `${event.target.textContent}:${event.detail};`;
        }
      }, true);
    });
    const activate = async (clickCount: number) => {
      if (touch) await page.touchscreen.tap(point.x, point.y);
      else {
        if (clickCount === 1) await page.mouse.move(point.x, point.y);
        await page.mouse.down({ clickCount });
        await page.mouse.up({ clickCount });
      }
    };
    const hitLabel = () => page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('button')?.textContent, point);
    const html = page.locator('html');

    await activate(1);
    await page.waitForFunction(() => document.querySelector('#trainer')?.getAttribute('data-screen') === 'feedback');
    assert.equal(await hitLabel(), 'Next', 'Next must replace Confirm under the same point');
    await activate(2);
    const clicks = await html.getAttribute('data-action-clicks');
    t.diagnostic(`Trusted click sequence: ${clicks}`);
    assert.equal(clicks, 'Confirm:1;Next:2;');
    assert.equal(await hitLabel(), 'Don’t know', 'The second click must advance immediately to the next question');
    await activate(3);
    const trailing = await html.getAttribute('data-action-clicks');
    t.diagnostic(`Trusted click sequence after trailing activation: ${trailing}`);
    assert.equal(trailing, 'Confirm:1;Next:2;Don’t know:3;');
    await page.evaluate(() => navigator.locks.request('borough-trainer:progress:v1:find', () => undefined));
    await findPrompt(page, nextName);
    await noSelection(page);
    assert.equal(await html.getAttribute('data-grade-intents'), '1');
    assert.equal(await html.getAttribute('data-grade-writes'), '1');
    const graded = await stored(page, 'find');
    const progress = await saved(page, 'find');
    assert.deepEqual(progress.reviewLog, [today.instant]);
    assert.equal(progress.cards[target].reps, 1);
    assert.equal(progress.cards[first[1][0]].reps, 0);
    await page.reload();
    await findPrompt(page, nextName);
    await noSelection(page);
    assert.equal(await stored(page, 'find'), graded);
  });
}

test('Find it: a pending save ignores duplicate Confirm and a press begun on Confirm cannot activate Next', async t => {
  const page = await open(t);
  await setMode(page, 'find');
  await start(page);
  const [target, name] = first[0];
  await findPrompt(page, name);
  const initial = await stored(page, 'find');
  await pick(page, target);
  const point = await confirmPoint(page);
  await page.evaluate(() => new Promise<void>(acquired => {
    void navigator.locks.request('borough-trainer:progress:v1:find', () => new Promise<void>(release => {
      document.addEventListener('release-test-save-lock', () => release(), { once: true });
      acquired();
    }));
  }));
  try {
    await page.mouse.click(point.x, point.y);
    await page.mouse.click(point.x, point.y);
    assert.equal(await stored(page, 'find'), initial, 'The held lock blocks the durable write');
    assert.equal(await next(page).count(), 0, 'Next must not exist before the save completes');
    assert.equal(await page.evaluate(() => Object.keys(localStorage)
      .filter(key => key.startsWith('borough-trainer:pending:')).length), 1, 'Only one save may start');
    await page.mouse.down();
  } finally {
    await page.evaluate(() => document.dispatchEvent(new Event('release-test-save-lock')));
  }
  await feedback(page, 'Correct', name);
  assert.ok(await next(page).evaluate((el, { x, y }) => document.elementFromPoint(x, y) === el, point));
  await page.mouse.up();
  assert.ok(await next(page).isVisible(), 'Releasing a press begun on Confirm must not activate Next');
  const graded = await stored(page, 'find');
  assert.deepEqual((await saved(page, 'find')).reviewLog, [today.instant]);
  await page.mouse.click(point.x, point.y);
  await findPrompt(page, first[1][1]);
  assert.equal(await stored(page, 'find'), graded);
});

test('phone: native pinch zoom is not a pick; City of London tap waits for Confirm', async t => {
  const page = await open(t, { context: phone });
  // Enrol the first five in Name it so Find it reaches the City via real UI, not seeded cards.
  await start(page, 'tap');
  await recall(page);
  await setMode(page, 'find', 'tap');
  await start(page, 'tap');
  await findPrompt(page, second[0][1]);
  await pick(page, second[0][0], 'tap');
  await findPrompt(page, second[0][1]);
  await (await canConfirm(page)).tap();
  await feedback(page, 'Correct', second[0][1]);
  await next(page).tap();

  const [code, name] = second[1];
  await findPrompt(page, name);
  await noSelection(page);
  const before = await stored(page, 'find');
  const fit = await zoomScale(page, code);
  await pinchOut(page, code);
  const zoomed = await zoomScale(page, code);
  assert.ok(zoomed > fit * 1.15, 'A native two-finger gesture must magnify the map geometry');
  await findPrompt(page, name);
  await noSelection(page);
  assert.equal(await stored(page, 'find'), before, 'A pinch ending on the map must not select or grade');
  await button(page, 'Reset map view').tap();
  assert.ok(Math.abs((await zoomScale(page, code)) / fit - 1) < 0.001, 'Reset should restore the full-map scale');
  await button(page, 'Zoom in').tap();
  assert.ok((await zoomScale(page, code)) > fit * 1.05, 'Touch zoom button must change the SVG projection');
  await pick(page, code, 'tap');
  await findPrompt(page, name);
  assert.equal(await stored(page, 'find'), before, 'A native tap alone must not grade');
  await (await canConfirm(page)).tap();
  await feedback(page, 'Correct', name);
  const progress = await saved(page, 'find');
  assert.deepEqual(progress.reviewLog, [today.instant, today.instant]);
  assert.equal(progress.cards[code].reps, 1);
  await next(page).tap();
  await findPrompt(page, second[2][1]);
  await noSelection(page);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), phone.viewport.width);
});

test('Stats shows 33 boroughs and actual attempts only in the mode that earned them', async t => {
  const page = await open(t);
  await start(page);
  await recall(page);
  await typeAnswer(page, first[0][1]);
  await feedback(page, 'Correct', first[0][1]);
  const progress = await saved(page, 'name');
  const nameBytes = await stored(page, 'name');
  const stats = link(page, 'Stats');
  await stats.click();
  const title = heading(page, 'Stats');
  await title.waitFor();
  await focused(title);
  assert.equal(await stats.getAttribute('aria-current'), 'page');
  const table = page.getByRole('table', { name: 'Boroughs', exact: true });
  await visible(table, 'Stats must show its accessible Boroughs table');
  await table.getByRole('columnheader', { name: 'Borough', exact: true }).waitFor();
  const names = await table.getByRole('rowheader').allTextContents();
  assert.equal(names.length, 33);
  assert.equal(new Set(names).size, 33);
  assert.ok(names.includes('Westminster') && names.includes('City of London'));
  const learned = row(table, first[0][1]);
  assert.equal(await learned.locator('.stats-status').textContent(), 'Learning');
  assert.equal(await learned.locator('time').getAttribute('datetime'), progress.cards[first[0][0]].due);
  const unstarted = row(table, 'Westminster');
  assert.match(await unstarted.innerText(), /Not started/i);
  assert.equal(await unstarted.locator('time').count(), 0);
  const completed = page.getByRole('grid', { name: 'Completed reviews', exact: true });
  const tile = completed.locator(`button[data-date="${today.day}"]`);
  await tile.waitFor();
  assert.match(await tile.getAttribute('aria-label') ?? '', /\b1 attempt\b/i);

  await setMode(page, 'find');
  await title.waitFor();
  assert.match(await learned.innerText(), /Not started/i);
  assert.equal(await completed.count(), 0, 'Name it attempts must not appear in untouched Find it Stats');
  const response = await page.reload(); // The production host must also serve the Stats route directly.
  assert.ok(response?.ok(), `Stats reload failed with HTTP ${response?.status()}`);
  await title.waitFor();
  await expectMode(page, 'find');
  await setMode(page, 'name');
  assert.equal(await learned.locator('.stats-status').textContent(), 'Learning');
  assert.deepEqual([await stored(page, 'name'), await stored(page, 'find')], [nameBytes, null], 'Stats navigation must not write progress');
  await link(page, 'Practice').click();
  await recall(page);
  await highlight(page, 'target', first[1][0]);
});
