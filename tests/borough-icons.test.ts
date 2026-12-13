import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const asset = (name: string) => readFileSync(new URL(`../${name}`, import.meta.url));

test('London favicon uses the Counties palette and a single silhouette', () => {
  const svg = asset('favicon.svg').toString('utf8');
  assert.match(svg, /viewBox="0 0 32 32"/);
  assert.match(svg, /<rect\b[^>]+rx="7"[^>]+fill="#244a3c"/);
  assert.match(svg, /<path\b[^>]+fill="#f7f7f4"[^>]+d="M[0-9. ]+Z"/);
  assert.equal(svg.match(/<path\b/g)?.length, 1);
});

test('Apple touch icon is a 180px square RGB PNG with no transparent colour', () => {
  const png = asset('apple-touch-icon.png');
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  assert.equal(png.toString('ascii', 12, 16), 'IHDR');
  assert.equal(png.readUInt32BE(16), 180);
  assert.equal(png.readUInt32BE(20), 180);
  assert.equal(png.readUInt8(25), 2);
  for (let offset = 8; offset < png.length; offset += 12 + png.readUInt32BE(offset)) {
    assert.notEqual(png.toString('ascii', offset + 4, offset + 8), 'tRNS');
  }
});

test('legacy favicon contains four common square icon sizes', () => {
  const ico = asset('favicon.ico');
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.equal(ico.readUInt16LE(4), 4);
  const sizes: number[] = [];
  for (let i = 0; i < 4; i++) {
    const offset = 6 + 16 * i;
    const size = ico.readUInt8(offset);
    assert.equal(ico.readUInt8(offset + 1), size);
    assert(ico.readUInt32LE(offset + 8) > 0);
    assert(ico.readUInt32LE(offset + 12) + ico.readUInt32LE(offset + 8) <= ico.length);
    sizes.push(size);
  }
  assert.deepEqual(sizes.sort((a, b) => a - b), [16, 32, 48, 64]);
});
