import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shapes, viewBox } from '../src/geometry.ts';

const codes = `barking-and-dagenham barnet bexley brent bromley camden city-of-london croydon ealing enfield greenwich hackney hammersmith-and-fulham haringey harrow havering hillingdon hounslow islington kensington-and-chelsea kingston-upon-thames lambeth lewisham merton newham redbridge richmond-upon-thames southwark sutton tower-hamlets waltham-forest wandsworth westminster`.split(' ');

test('all 32 boroughs and the separate City have one shape under their canonical codes', () => {
  assert.deepEqual(shapes.map(({ code }) => code).sort(), codes.slice().sort());
});

type Point = readonly [x: number, y: number];

function ringFor(d: string): Point[] {
  // Boundary-Line has one exterior ring per London authority in this release.
  const number = String.raw`\d+(?:\.\d{1,4})?`;
  assert.match(d, new RegExp(`^M${number} ${number}(?: ${number} ${number}){2,}Z$`));
  const numbers = d.slice(1, -1).split(' ').map(Number);
  return Array.from({ length: numbers.length / 2 }, (_, i) => [numbers[2 * i], numbers[2 * i + 1]]);
}

function contains(ring: readonly Point[], [x, y]: Point): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xa, ya] = ring[i];
    const [xb, yb] = ring[j];
    if ((ya > y) !== (yb > y) && x < (xb - xa) * (y - ya) / (yb - ya) + xa) inside = !inside;
  }
  return inside;
}

test('the viewBox pads the north-up London bounds by six whole grid units like Counties', () => {
  assert.deepEqual(viewBox, [422, 463, 71, 58]);
  const points = shapes.flatMap(({ d }) => ringFor(d));
  const xs = points.map(([x]) => x);
  const ys = points.map(([, y]) => y);
  const x = Math.floor(Math.min(...xs)) - 6;
  const y = Math.floor(Math.min(...ys)) - 6;
  assert.deepEqual(viewBox, [x, y, Math.ceil(Math.max(...xs)) + 6 - x, Math.ceil(Math.max(...ys)) + 6 - y]);
});

test('every anchor and its immediate surroundings exclusively hit their own authority', () => {
  const polygons = shapes.map(({ code, d, x, y }) => ({ code, ring: ringFor(d), x, y }));
  assert.equal(polygons.length, codes.length);
  const offsets: readonly Point[] = [[0, 0], [.1, 0], [-.1, 0], [0, .1], [0, -.1]];
  for (const { code, x, y } of polygons) {
    assert(Number.isFinite(x) && Number.isFinite(y), code);
    for (const [dx, dy] of offsets) {
      assert.deepEqual(polygons.filter(({ ring }) => contains(ring, [x + dx, y + dy])).map(p => p.code), [code]);
    }
  }
});

test('landmarks locate the City and neighbouring authorities separately', () => {
  const polygons = shapes.map(({ code, d }) => ({ code, ring: ringFor(d) }));
  const landmarks: readonly [name: string, point: Point, code: string | null][] = [
    ['Guildhall', [457.496, 488.627], 'city-of-london'],
    ['Westminster Abbey', [455.1, 490.519], 'westminster'],
    ['Tower of London', [458.628, 489.438], 'tower-hamlets'],
    ['Southwark Cathedral', [457.662, 489.685], 'southwark'],
    ['Heathrow Terminal 5', [430.183, 494.133], 'hillingdon'],
    ['Upminster Station', [481.138, 483.142], 'havering'],
    ['Forty Hall', [458.975, 471.334], 'enfield'],
    ['Down House', [468.146, 508.898], 'bromley'],
    ['Hampton Court Palace', [440.718, 501.515], 'richmond-upon-thames'],
    ['Wimbledon Centre Court', [449.226, 497.966], 'merton'],
    ['Windsor Castle', [422.032, 492.971], null],
  ];
  for (const [name, point, code] of landmarks) {
    assert.deepEqual(polygons.filter(({ ring }) => contains(ring, point)).map(p => p.code), code ? [code] : [], name);
  }
});

test('every internal edge is shared exactly and only one outer London ring remains', () => {
  type Edge = { from: string; to: string; code: string };
  const edges = new Map<string, Edge>();
  const key = ([x, y]: Point) => `${x},${y}`;
  for (const { code, d } of shapes) {
    const ring = ringFor(d);
    for (let i = 0; i < ring.length; i++) {
      const from = key(ring[i]);
      const to = key(ring[(i + 1) % ring.length]);
      assert.notEqual(from, to, `${code} has a zero-length edge`);
      assert(!edges.has(`${from}:${to}`), `${code} duplicates a directed edge`);
      edges.set(`${from}:${to}`, { from, to, code });
    }
  }
  const outer = new Map<string, string>();
  const cityNeighbours = new Set<string>();
  for (const { from, to, code } of edges.values()) {
    const reverse = edges.get(`${to}:${from}`);
    if (reverse) {
      assert.notEqual(code, reverse.code, `${code} doubles back`);
      if (code === 'city-of-london') cityNeighbours.add(reverse.code);
    } else {
      assert(!outer.has(from), `unexpected boundary branch at ${from}`);
      outer.set(from, to);
    }
  }
  assert(cityNeighbours.size >= 5, 'the City shares edges with the surrounding authorities');
  const start = outer.keys().next().value;
  assert(start, 'the exterior must exist');
  let current = start;
  let twiceArea = 0;
  do {
    const next = outer.get(current);
    assert(next, `open boundary at ${current}`);
    outer.delete(current);
    const [xa, ya] = current.split(',').map(Number);
    const [xb, yb] = next.split(',').map(Number);
    twiceArea += xa * yb - xb * ya;
    current = next;
  } while (current !== start);
  assert.equal(outer.size, 0, 'unpaired edges form a second ring or an internal seam');
  // The same-release OS London region is 1,594.6267 km², including tidal water.
  assert(Math.abs(Math.abs(twiceArea) / 2 - 1594.6267) < 1);
});
