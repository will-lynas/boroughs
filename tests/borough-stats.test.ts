import assert from 'node:assert/strict';
import test from 'node:test';
import { createEmptyCard, fsrs, Rating } from 'ts-fsrs';
import { counties } from '../src/counties.ts';
import { getStats } from '../src/stats-data.ts';

const now = new Date('2026-05-03T12:00:00Z');

test('London statuses and due-now count use only the supplied mode snapshot and catalogued boroughs', () => {
  const yesterday = new Date('2026-05-02T12:00:00Z');
  const tomorrow = new Date('2026-05-04T12:00:00Z');
  const scheduler = fsrs({ enable_fuzz: false });
  const reviewed = scheduler.next(createEmptyCard(yesterday), yesterday, Rating.Good).card;
  const state = { cards: {
    camden: { ...reviewed, difficulty: 4.04, scheduled_days: 14, due: now },
    greenwich: { ...reviewed, difficulty: 4.01, scheduled_days: 13, due: tomorrow },
    harrow: createEmptyCard(yesterday),
    'city-of-london': { ...reviewed, stability: 1e-10, difficulty: 11, last_review: now, due: tomorrow },
    'outside-london': { ...reviewed, due: yesterday },
  } };
  const before = JSON.stringify(state);
  const stats = getStats(state, now);
  assert.equal(stats.total, counties.length);
  assert.deepEqual(stats.counts, { 'Not started': counties.length - 3, Learning: 2, Learnt: 1 });
  assert.equal(stats.dueNow, 1);
  assert.deepEqual(stats.rows.map(({ county }) => county.name), counties.map(({ name }) => name).sort((a, b) => a.localeCompare(b, 'en')));
  const rows = new Map(stats.rows.map(row => [row.county.code, row]));
  assert.deepEqual([rows.get('camden')?.status, rows.get('greenwich')?.status], ['Learnt', 'Learning']);
  assert.deepEqual([rows.get('harrow')?.status, rows.get('harrow')?.due, rows.get('harrow')?.difficulty, rows.get('harrow')?.recall], ['Not started', null, null, null]);
  assert.equal(rows.get('camden')?.due, now);
  assert.equal(rows.get('camden')?.difficulty, 4.04);
  assert.equal(rows.get('camden')?.recall, scheduler.get_retrievability(state.cards.camden, now, false));
  assert.equal(rows.get('city-of-london')?.difficulty, null);
  assert.equal(rows.get('city-of-london')?.recall, null);
  assert.equal(getStats({ cards: {} }, now).dueNow, 0);
  assert.equal(JSON.stringify(state), before);
});
