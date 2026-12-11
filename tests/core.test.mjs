import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLocation, parseForecast, parseDanger, ratingsFor } from '../src/avy.js';
import { decodeTerrarium, slopeAspect, lon2x, lat2y, y2lat, bandOf } from '../src/tiles.js';

test('locations map to aspect and elevation band', () => {
  assert.deepEqual(parseLocation('northeast upper'), { asp: 'NE', band: 0 });
  assert.deepEqual(parseLocation('South lower'), { asp: 'S', band: 2 });
  assert.equal(parseLocation('nonsense'), null);
});

test('danger ratings come out as [above, near, below] for today and tomorrow', () => {
  const d = parseDanger([{ lower: 2, middle: 3, upper: 3, valid_day: 'current' }, { lower: 1, middle: 2, upper: 2, valid_day: 'tomorrow' }]);
  assert.deepEqual(d.current, [3, 3, 2]);
  assert.deepEqual(d.tomorrow, [2, 2, 1]);
});

test('forecast parsing handles problems and missing fields', () => {
  const f = parseForecast({
    published_time: '2026-12-10T14:00:00+00:00', bottom_line: '<p>Hi</p>',
    danger: [{ lower: 2, middle: 3, upper: 4, valid_day: 'current' }],
    forecast_avalanche_problems: [
      { name: 'Wind Slab', rank: 1, likelihood: 'likely', location: ['north upper', 'northeast upper', 'northeast middle'], size: ['1', '2'] },
      { name: 'Persistent Slab', rank: 2, likelihood: 'possible', location: ['north middle'], size: ['2', '3'] },
    ],
  });
  assert.equal(f.problems.length, 2);
  assert.deepEqual(f.problems[0].asp, ['N', 'NE']);
  assert.deepEqual(f.problems[0].el, [0, 1]);
  assert.ok(f.problems[0].cells.has('NE|1'));
  assert.equal(f.problems[0].likelihood, 2);
  assert.deepEqual(f.problems[1].size, [2, 3]);
  assert.deepEqual(f.danger.current, [4, 3, 2]);
  assert.equal(f.danger.tomorrow, null);
  const empty = parseForecast({});
  assert.equal(empty.problems.length, 0);
});

test('ratings fall back to the overall zone rating', () => {
  assert.deepEqual(ratingsFor({ overall: 3, forecast: null }, 'current'), [3, 3, 3]);
});

test('terrarium decoding', () => {
  // 1000 m = 33768 = 131*256 + 232
  const e = decodeTerrarium(new Uint8ClampedArray([131, 232, 0, 255]));
  assert.equal(Math.round(e[0]), 1000);
});

test('slope and aspect on a synthetic hillside', () => {
  // Ground rising toward the east at 1:1 (45°) -> the slope faces west.
  const z = 13, y = Math.floor(lat2y(44.1, z));
  const lat = y2lat(y + 0.5, z), mpp = 156543.03392 * Math.cos(lat * Math.PI / 180) / 2 ** z;
  const E = new Float32Array(256 * 256);
  for (let r = 0; r < 256; r++) for (let c = 0; c < 256; c++) E[r * 256 + c] = c * mpp;
  const { SL, AS } = slopeAspect(E, z, y);
  const i = 128 * 256 + 128;
  assert.equal(SL[i], 45);
  assert.equal(AS[i], 6); // W
  // Ground rising toward the south -> faces north
  for (let r = 0; r < 256; r++) for (let c = 0; c < 256; c++) E[r * 256 + c] = r * mpp * 0.5;
  const s2 = slopeAspect(E, z, y);
  assert.equal(s2.AS[i], 0); // N
  assert.equal(s2.SL[i], 27);
});

test('tile math round trip', () => {
  const z = 12, yy = lat2y(44.2, z);
  assert.ok(Math.abs(y2lat(yy, z) - 44.2) < 1e-9);
  assert.ok(lon2x(-121.7, z) > 0);
});

test('elevation bands', () => {
  assert.equal(bandOf(7000), 0); assert.equal(bandOf(6000), 1); assert.equal(bandOf(4000), 2);
});

import { snowOf, byDay } from '../src/weather.js';
test('weather: snow amounts and day pairing', () => {
  assert.equal(snowOf('Snow likely. New snow accumulation of 2 to 4 inches possible.'), '2–4 in');
  assert.equal(snowOf('New snow accumulation of less than one inch possible.'), '<1 in');
  assert.equal(snowOf('Sunny.'), '');
  const d = byDay([{ startTime: '2026-12-10T18:00:00-08:00', isDaytime: false, name: 'Tonight' }, { startTime: '2026-12-11T06:00:00-08:00', isDaytime: true, name: 'Friday' }, { startTime: '2026-12-11T18:00:00-08:00', isDaytime: false, name: 'Friday Night' }]);
  assert.equal(d.length, 2); assert.equal(d[1].day.name, 'Friday'); assert.equal(d[1].night.name, 'Friday Night');
});
