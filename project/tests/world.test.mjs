import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RADIUS, VERSION, GENERATOR, newWorld, generateWorld, compileWorld, field, faceDirection, faceUV,
  treeAt, makeStroke, validateWorld, tileBounds, unit, terrainColor
} from '../src/world.mjs';

const d = [0, 0, 1];

test('100 km radius and ocean-covered blank world', () => {
  assert.equal(RADIUS, 100000);
  const w = compileWorld(newWorld());
  assert.equal(w.version, VERSION);
  assert.equal(w.generator, GENERATOR);
  for (let f = 0; f < 6; f++) for (let i = 0; i < 10; i++) {
    const s = field(w, faceDirection(f, i / 5 - 1, i / 5 - 1));
    assert.ok(s.h < 0);
    assert.equal(s.surface, 0);
    assert.equal(s.biome, 'ocean');
    assert.equal(s.water, 0);
  }
  assert.ok(Math.abs(4 * Math.PI * (RADIUS / 1000) ** 2 - 125663.706) < .001);
});

test('painting changes geography and can restore ocean', () => {
  const w = newWorld();
  w.strokes.push(makeStroke('land', d, 20000, 1));
  const a = field(compileWorld(w), d);
  assert.ok(a.h > 100);
  w.strokes.push(makeStroke('raise', d, 5000, 1));
  const b = field(compileWorld(w), d);
  assert.ok(b.h > a.h + 840);
  w.strokes.push(makeStroke('forest', d, 5000, 1));
  assert.equal(field(compileWorld(w), d).biome, 'forest');
  w.strokes.push(makeStroke('ocean', d, 5000, 1));
  assert.equal(field(compileWorld(w), d).biome, 'ocean');
});

test('paint stroke is localized on a sphere', () => {
  const w = newWorld();
  const before = field(compileWorld(w), [0, 0, -1]);
  w.strokes.push(makeStroke('land', d, 25000, 1));
  assert.deepEqual(field(compileWorld(w), [0, 0, -1]), before);
});

test('seeded terrain deterministic and contains land and sea', () => {
  const a = compileWorld(newWorld(17, true, { gridN: 48 }));
  const b = compileWorld(newWorld(17, true, { gridN: 48 }));
  assert.deepEqual(a.grid, b.grid);
  let land = 0, water = 0;
  for (let f = 0; f < 6; f++) for (let x = 0; x < 15; x++) for (let y = 0; y < 15; y++) {
    const dir = faceDirection(f, -1 + 2 * x / 14, -1 + 2 * y / 14);
    const s = field(a, dir);
    assert.deepEqual(s, field(b, dir));
    if (s.h > 0) land++; else water++;
  }
  assert.ok(land > 30 && water > 30, `land ${land} water ${water}`);
});

test('neighbor cube faces use the same global surface and agree at shared vertices', () => {
  const w = compileWorld(newWorld(354, true, { gridN: 48 }));
  for (let i = 0; i <= 20; i++) {
    const t = i / 10 - 1;
    const edges = [
      [faceDirection(0, -1, t), faceDirection(4, 1, t)],
      [faceDirection(0, 1, t), faceDirection(5, -1, t)],
      [faceDirection(2, t, 1), faceDirection(5, -t, 1)],
      [faceDirection(4, t, 1), faceDirection(2, t, -1)]
    ];
    for (const [a, b] of edges) {
      assert.deepEqual(a, b);
      assert.deepEqual(field(w, a), field(w, b));
    }
  }
});

test('coarse and fine tiles share exact common sample coordinates', () => {
  const [u, v, s] = tileBounds(3, 2, 4), [u2, v2, s2] = tileBounds(4, 4, 8);
  for (let x = 0; x <= 10; x++) for (let y = 0; y <= 10; y++) {
    assert.deepEqual(faceDirection(4, u + s * x / 20, v + s * y / 20), faceDirection(4, u2 + s2 * x / 10, v2 + s2 * y / 10));
  }
});

test('face projection inverts the cube sphere', () => {
  for (let f = 0; f < 6; f++) for (const uv of [[.11, .33], [-.45, .95], [0, 0]]) {
    const actual = faceUV(f, faceDirection(f, ...uv));
    assert.ok(Math.abs(actual[0] - uv[0]) < 1e-10 && Math.abs(actual[1] - uv[1]) < 1e-10);
  }
});

test('versioned save round trip keeps terrain and tree identity', () => {
  const w = newWorld(44);
  w.strokes.push(makeStroke('land', d, 15000, 1), makeStroke('forest', d, 12000, 1));
  const before = compileWorld(w);
  const after = compileWorld(validateWorld(JSON.parse(JSON.stringify(w))));
  let trees = 0;
  for (let x = 8185; x < 8199; x++) for (let y = 8185; y < 8199; y++) {
    const a = treeAt(before, 4, x, y), b = treeAt(after, 4, x, y);
    assert.deepEqual(a, b);
    if (a) trees++;
  }
  assert.ok(trees > 0, 'expected forest trees');
  for (let i = 0; i < 8; i++) {
    const q = unit(i * .01, 0, 1);
    assert.deepEqual(field(before, q), field(after, q));
  }
});

test('invalid or unsupported save rejected', () => {
  const w = newWorld();
  assert.throws(() => validateWorld({ ...w, radius: 90000 }), /Unsupported or damaged planet file/);
  assert.throws(() => validateWorld({ ...w, version: 3 }), /Unsupported or damaged planet file/);
  assert.throws(() => validateWorld({ ...w, generator: 7 }), /Unsupported or damaged planet file/);
  assert.throws(() => validateWorld({ ...w, strokes: [{ tool: 'oops' }] }), /Invalid terrain stroke/);
  assert.throws(() => validateWorld({ ...w, settings: { landFraction: 0.4, style: 'nope' } }), /Unsupported or damaged planet file/);
  assert.throws(() => validateWorld({ ...w, generated: true, grid: null }), /Unsupported or damaged planet file/);
  assert.throws(() => validateWorld({ ...w, grid: { n: 16 } }), /Unsupported or damaged planet file/);

  // A structurally sized grid whose elevation buffer uses the water sentinel code must be rejected up front.
  const g = generateWorld(3, {}, { gridN: 16 });
  const bytes = Buffer.from(g.grid.elevation, 'base64');
  bytes[0] = 0xff; bytes[1] = 0xff;
  const badGrid = { ...g.grid, elevation: bytes.toString('base64') };
  assert.throws(() => validateWorld({ ...g, grid: badGrid }), /Unsupported or damaged planet file/);
});

test('generated world can be saved, validated and rebuilt identically', () => {
  const w = generateWorld(42, { landFraction: 0.5, style: 'archipelago' }, { gridN: 32, name: 'Isles' });
  const v = validateWorld(JSON.parse(JSON.stringify(w)));
  assert.deepEqual(v, w);
  const a = compileWorld(w), b = compileWorld(v);
  for (let i = 0; i < 30; i++) {
    const q = unit(Math.sin(i * 1.7), Math.cos(i * 0.9), Math.sin(i * 2.3 + 0.4));
    assert.deepEqual(field(a, q), field(b, q));
    assert.deepEqual(terrainColor(field(a, q), a, q), terrainColor(field(b, q), b, q));
  }
  for (let x = 200; x < 210; x++) for (let y = 400; y < 410; y++) {
    assert.deepEqual(treeAt(a, 4, x, y), treeAt(b, 4, x, y));
  }
});
