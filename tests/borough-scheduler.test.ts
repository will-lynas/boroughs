import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEmptyCard, fsrs, Rating, State } from 'ts-fsrs';
import * as engine from '../src/engine.ts';
import type { Progress } from '../src/engine.ts';

const now = new Date('2026-01-01T12:00:00Z');
const empty: Progress = { version: 1, cards: {} };
const codes = ['camden', 'camden', 'greenwich', 'city-of-london', 'harrow', 'islington', 'southwark', 'westminster'];
const firstFive = ['camden', 'greenwich', 'city-of-london', 'harrow', 'islington'];

function card(state: Progress, code: string) {
  const result = state.cards[code];
  assert.ok(result, `Missing FSRS card for ${code}`);
  return result;
}

test('enrolls up to five unseen boroughs in order, due immediately (Flags parity)', () => {
  assert.equal(typeof engine.addFive, 'function', 'Enrollment not implemented');
  const first = engine.addFive(empty, codes, now);
  assert.deepEqual(engine.knownCodes(empty), []);
  assert.deepEqual(engine.getDue(empty, now), []);
  assert.equal(engine.nextDue(empty), null);
  assert.deepEqual(engine.knownCodes(first), firstFive);
  assert.deepEqual(engine.getDue(first, now), firstFive);
  assert.deepEqual(engine.getDue(first, new Date(+now - 1)), []);
  assert.deepEqual(engine.nextDue(first), now);
  assert.deepEqual(card(first, 'camden'), createEmptyCard(now));

  const later = new Date('2026-01-02T12:00:00Z');
  const second = engine.addFive(first, codes, later);
  assert.deepEqual(engine.knownCodes(second), [...firstFive, 'southwark', 'westminster']);
  assert.deepEqual(engine.getDue(second, now), firstFive);
  assert.deepEqual(engine.getDue(second, later), engine.knownCodes(second));
  assert.deepEqual(engine.addFive(second, codes, later), second);
  const allowed = new Set(['southwark', 'westminster']);
  assert.deepEqual(engine.getDue(second, later, allowed), ['southwark', 'westminster']);
  assert.deepEqual(engine.nextDue(second, allowed), later);
});

test('a first correct answer enters Review in two days, not in ten minutes', () => {
  const enrolled = engine.addFive(empty, ['camden'], now);
  const reviewed = engine.recordAttempt(enrolled, 'camden', true, now);
  assert.equal(card(reviewed, 'camden').due.toISOString(), '2026-01-03T12:00:00.000Z');
  assert.equal(card(reviewed, 'camden').state, State.Review);
  assert.deepEqual(engine.getDue(reviewed, new Date('2026-01-01T12:10:00Z')), []);
  assert.deepEqual(engine.getDue(reviewed, new Date('2026-01-03T12:00:00Z')), ['camden']);
});

test('a miss waits ten minutes and every due Again adds one grade and ten minutes', () => {
  const enrolled = engine.addFive(empty, ['camden'], now);
  const missed = engine.recordAttempt(enrolled, 'camden', false, now);
  const due = new Date('2026-01-01T12:10:00Z');
  assert.deepEqual(card(missed, 'camden').due, due);
  assert.equal(card(missed, 'camden').state, State.Learning);
  assert.deepEqual(engine.getDue(missed, new Date(+due - 1)), []);
  assert.deepEqual(engine.getDue(missed, due), ['camden']);
  const missedAgain = engine.recordAttempt(missed, 'camden', false, due);
  assert.equal(card(missedAgain, 'camden').due.toISOString(), '2026-01-01T12:20:00.000Z');
  assert.equal(card(missedAgain, 'camden').reps, 2);
  assert.deepEqual(missedAgain.reviewLog, [now.toISOString(), due.toISOString()]);
  assert.deepEqual(missedAgain.reviewCountries, { 0: 'camden', 1: 'camden' });
  assert.equal(missedAgain.retryQueue, undefined);
  assert.strictEqual(engine.recordAttempt(missedAgain, 'southwark', false, now), missedAgain);
});

test('a due Good after one miss graduates to Review in one day', () => {
  const enrolled = engine.addFive(empty, ['camden'], now);
  const missed = engine.recordAttempt(enrolled, 'camden', false, now);
  const due = card(missed, 'camden').due;
  const corrected = engine.recordAttempt(missed, 'camden', true, due);
  assert.equal(card(corrected, 'camden').due.toISOString(), '2026-01-02T12:10:00.000Z');
  assert.equal(card(corrected, 'camden').state, State.Review);
  assert.equal(card(corrected, 'camden').reps, 2);
  assert.deepEqual(corrected.reviewLog, [now.toISOString(), due.toISOString()]);
});

test('an old learning cursor is normalized only on the graded card, for Again and Good', () => {
  const old = fsrs({ enable_fuzz: false });
  const legacy = Object.freeze(old.next(createEmptyCard(now), now, Rating.Good).card);
  assert.equal(legacy.state, State.Learning);
  assert.equal(legacy.learning_steps, 1);
  const state: Progress = { ...empty, cards: { camden: legacy, greenwich: legacy }, retryQueue: ['camden'] };
  const expected = fsrs({ enable_fuzz: false, request_retention: 0.9, learning_steps: ['10m'], relearning_steps: ['10m'] });
  for (const [correct, rating] of [[false, Rating.Again], [true, Rating.Good]] as const) {
    const updated = engine.recordAttempt(state, 'camden', correct, legacy.due);
    assert.deepEqual(card(updated, 'camden'), expected.next({ ...legacy, learning_steps: 0 }, legacy.due, rating).card);
    assert.equal(card(updated, 'camden').reps, legacy.reps + 1);
    assert.deepEqual(updated.reviewLog, [legacy.due.toISOString()]);
    assert.strictEqual(card(updated, 'greenwich'), legacy);
    assert.equal(legacy.learning_steps, 1);
  }
});

test('mature review intervals and the ten-minute relearning step stay unchanged', () => {
  const old = fsrs({ enable_fuzz: false });
  const learning = old.next(createEmptyCard(now), now, Rating.Good).card;
  const review = old.next(learning, learning.due, Rating.Good).card;
  const state: Progress = { ...empty, cards: { camden: review } };
  const good = engine.recordAttempt(state, 'camden', true, review.due);
  assert.deepEqual(card(good, 'camden'), old.next(review, review.due, Rating.Good).card);
  const lapsed = engine.recordAttempt(state, 'camden', false, review.due);
  const relearning = card(lapsed, 'camden');
  assert.deepEqual(relearning, old.next(review, review.due, Rating.Again).card);
  assert.equal(relearning.state, State.Relearning);
  assert.equal(+relearning.due - +review.due, 600_000);
  const missedAgain = engine.recordAttempt(lapsed, 'camden', false, relearning.due);
  assert.deepEqual(card(missedAgain, 'camden'), old.next(relearning, relearning.due, Rating.Again).card);
});

test('heatmap counts every attempt but displays only the latest scheduled due for each reviewed borough', () => {
  assert.equal(typeof engine.getHeatmapData, 'function', 'Calendar projection not implemented');
  const enrolled = engine.addFive(empty, firstFive, now);
  assert.deepEqual(engine.getHeatmapData(enrolled), { reviews: [], due: [] });
  const missed = engine.recordAttempt(enrolled, 'camden', false, now);
  const reviewedGreenwich = engine.recordAttempt(missed, 'greenwich', true, now);
  const reviewTime = card(missed, 'camden').due;
  const corrected = engine.recordAttempt(reviewedGreenwich, 'camden', true, reviewTime);
  const nextReview = card(corrected, 'camden').due;
  const rescheduled = engine.recordAttempt(corrected, 'camden', true, nextReview);
  assert.deepEqual(engine.getHeatmapData(rescheduled), {
    reviews: [now, now, reviewTime, nextReview].map(at => ({ at: at.toISOString() })),
    due: [{ at: card(rescheduled, 'camden').due }, { at: card(rescheduled, 'greenwich').due }],
  });
  assert.deepEqual(engine.getHeatmapData(rescheduled, new Set(['greenwich'])), {
    reviews: [{ at: now.toISOString() }], due: [{ at: card(rescheduled, 'greenwich').due }],
  });
});

test('recall is absent for new cards and uses the Flags FSRS retrievability for reviewed cards', () => {
  assert.equal(typeof engine.getRecallNow, 'function', 'Recall projection not implemented');
  const enrolled = engine.addFive(empty, firstFive, now);
  const first = engine.recordAttempt(enrolled, 'camden', true, now);
  const graduated = engine.recordAttempt(first, 'camden', true, card(first, 'camden').due);
  const learned = card(graduated, 'camden');
  assert.equal(engine.getRecallNow(card(enrolled, 'camden'), now), null);
  assert.equal(engine.getRecallNow(learned, learned.due), fsrs({ enable_fuzz: false }).get_retrievability(learned, learned.due, false));
});
