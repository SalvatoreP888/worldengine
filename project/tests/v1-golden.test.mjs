import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  newWorld, compileWorld, field, faceDirection, treeAt, terrainColor, makeStroke, validateWorld, unit
} from '../src/world.mjs';

const golden = JSON.parse(fs.readFileSync(new URL('./v1-golden.json', import.meta.url), 'utf8'));

function goldenDirections() {
  const dirs = [];
  for (let f = 0; f < 6; f++) for (const u of [-1, -.5, 0, .5, 1]) for (const v of [-1, -.5, 0, .5, 1]) dirs.push(faceDirection(f, u, v));
  let s = 12345;
  const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  for (let i = 0; i < 60; i++) {
    const y = rnd() * 2 - 1, a = rnd() * 2 * Math.PI, r = Math.sqrt(1 - y * y);
    dirs.push(unit(Math.cos(a) * r, y, Math.sin(a) * r));
  }
  return dirs;
}

function v1Worlds() {
  const blank = newWorld(13428, false, { generator: 1 });
  blank.strokes.push(makeStroke('land', [0, 0, 1], 20000, 1), makeStroke('raise', [0, 0, 1], 5000, 1), makeStroke('forest', [0, 0, 1], 5000, 1));
  const paintedFile = JSON.parse(fs.readFileSync(new URL('../../examples/painted-island.planet.json', import.meta.url), 'utf8'));
  return {
    generated17: compileWorld(newWorld(17, true, { generator: 1 })),
    generated2026: compileWorld(newWorld(2026, true, { generator: 1 })),
    painted: compileWorld(validateWorld(paintedFile)),
    blankStrokes: compileWorld(blank)
  };
}

test('v1 legacy worlds reproduce the pre-upgrade field, color and tree golden output', () => {
  const dirs = goldenDirections();
  const worlds = v1Worlds();
  const treeCells = [[4, 8190, 8190], [4, 8192, 8192], [0, 3000, 3000], [2, 9000, 12000], [5, 12000, 2000]];
  for (const [name, w] of Object.entries(worlds)) {
    assert.equal(w.generator, 1, `${name} must evaluate as generator 1`);
    const expected = golden[name];
    assert.equal(expected.samples.length, dirs.length);
    for (let i = 0; i < dirs.length; i++) {
      const s = field(w, dirs[i]);
      const [h, biome, color] = expected.samples[i];
      assert.ok(Math.abs(s.h - h) <= 1e-12, `${name} sample ${i} h ${s.h} vs ${h}`);
      assert.equal(s.biome, biome, `${name} sample ${i} biome`);
      assert.deepEqual(Object.keys(s), ['h', 'surface', 'biome', 'temperature', 'moisture', 'rough']);
      const c = terrainColor(s, w, dirs[i]);
      for (let k = 0; k < 3; k++) assert.ok(Math.abs(c[k] - color[k]) <= 1e-12, `${name} sample ${i} color ${k}`);
    }
    for (let i = 0; i < treeCells.length; i++) {
      const got = treeAt(w, ...treeCells[i]);
      assert.deepEqual(got, expected.trees[i], `${name} tree ${i}`);
    }
  }
});

test('v1 files migrate to canonical v2 records while preserving generator 1 and identity', () => {
  const paintedFile = JSON.parse(fs.readFileSync(new URL('../../examples/painted-island.planet.json', import.meta.url), 'utf8'));
  assert.equal(paintedFile.version, 1);
  const migrated = validateWorld(paintedFile);
  assert.equal(migrated.version, 2);
  assert.equal(migrated.generator, 1);
  assert.deepEqual(migrated.settings, { landFraction: 0.38, style: 'continents' });
  assert.equal(migrated.grid, null);
  assert.deepEqual(migrated.strokes.map(s => ({ tool: s.tool, d: s.d, r: s.r, s: s.s })), paintedFile.strokes);
  const again = validateWorld(JSON.parse(JSON.stringify(migrated)));
  assert.deepEqual(again, migrated);
  const a = compileWorld(migrated), b = compileWorld(again);
  for (const dir of goldenDirections().slice(0, 40)) assert.deepEqual(field(a, dir), field(b, dir));
});

test('blank v1 world golden fixture still matches when built through validateWorld', () => {
  const blank = newWorld(13428, false, { generator: 1 });
  blank.strokes.push(makeStroke('land', [0, 0, 1], 20000, 1), makeStroke('raise', [0, 0, 1], 5000, 1), makeStroke('forest', [0, 0, 1], 5000, 1));
  const exported = JSON.parse(JSON.stringify(blank));
  exported.version = 1;
  delete exported.generator; delete exported.settings; delete exported.grid;
  const recompiled = compileWorld(validateWorld(exported));
  assert.equal(recompiled.generator, 1);
  const expected = golden.blankStrokes;
  const dirs = goldenDirections();
  for (let i = 0; i < 50; i++) {
    const s = field(recompiled, dirs[i]);
    const [h, biome] = expected.samples[i];
    assert.ok(Math.abs(s.h - h) <= 1e-12);
    assert.equal(s.biome, biome);
  }
});
