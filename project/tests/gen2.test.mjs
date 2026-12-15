import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RADIUS, newWorld, generateWorld, compileWorld, field, terrainColor, treeAt, makeStroke,
  validateWorld, faceDirection, unit, clamp, dot, terrainColor as color
} from '../src/world.mjs';
import { treeDensity } from '../src/gen2.mjs';
import { sampleGrid, NO_WATER } from '../src/grid.mjs';

const D = [0, 0, 1];
let rngState = 987654321;
function rnd() { rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0; return rngState / 4294967296; }
function randomDir() {
  const y = rnd() * 2 - 1, a = rnd() * 2 * Math.PI, r = Math.sqrt(1 - y * y);
  return unit(Math.cos(a) * r, y, Math.sin(a) * r);
}

function weightedLandShare(compiled, samples = 28) {
  let land = 0, total = 0;
  for (let f = 0; f < 6; f++) for (let x = 0; x < samples; x++) for (let y = 0; y < samples; y++) {
    const u = -1 + 2 * (x + .5) / samples, v = -1 + 2 * (y + .5) / samples;
    const d = faceDirection(f, u, v);
    const wt = Math.pow(1 + u * u + v * v, -1.5);
    total += wt;
    if (field(compiled, d).h > compiled.sea) land += wt;
  }
  return land / total;
}

test('gen2 landFraction setting is honoured across styles and seeds', () => {
  for (const [seed, style] of [[17, 'continents'], [42, 'archipelago'], [2026, 'highlands']]) {
    for (const landFraction of [0.25, 0.5, 0.7]) {
      const w = compileWorld(generateWorld(seed, { landFraction, style }, { gridN: 40 }));
      const share = weightedLandShare(w);
      assert.ok(Math.abs(share - landFraction) < 0.055, `${style} seed ${seed} target ${landFraction} got ${share.toFixed(3)}`);
    }
  }
});

test('gen2 generation is deterministic and varies by seed and style', () => {
  const a = generateWorld(17, { style: 'continents' }, { gridN: 32 });
  const b = generateWorld(17, { style: 'continents' }, { gridN: 32 });
  assert.deepEqual(a, b);
  const otherSeed = generateWorld(18, { style: 'continents' }, { gridN: 32 });
  assert.notEqual(a.grid.elevation, otherSeed.grid.elevation);
  const otherStyle = generateWorld(17, { style: 'highlands' }, { gridN: 32 });
  assert.notEqual(a.grid.elevation, otherStyle.grid.elevation);
  const ca = compileWorld(a), co = compileWorld(otherSeed), cs = compileWorld(otherStyle);
  let diffSeed = 0, diffStyle = 0, maxA = -1e9, maxS = -1e9;
  for (let i = 0; i < 40; i++) {
    const d = randomDir();
    const fa = field(ca, d), fo = field(co, d), fs = field(cs, d);
    if (Math.abs(fa.h - fo.h) > 20) diffSeed++;
    if (Math.abs(fa.h - fs.h) > 20) diffStyle++;
    maxA = Math.max(maxA, fa.h); maxS = Math.max(maxS, fs.h);
  }
  assert.ok(diffSeed > 15, 'different seeds should differ');
  assert.ok(diffStyle > 15, 'different styles should differ');
  assert.ok(Math.max(maxA, maxS) > 1200, 'mountains should exist');
});

test('spatial stroke index matches naive evaluation exactly', () => {
  const world = generateWorld(42, { landFraction: 0.45 }, { gridN: 24 });
  const tools = ['land', 'ocean', 'raise', 'lower', 'forest', 'grass', 'desert', 'snow'];
  for (let i = 0; i < 60; i++) {
    const radius = i < 6 ? 55000 : i < 14 ? 300 : 300 + rnd() * 25000;
    world.strokes.push(makeStroke(tools[i % tools.length], randomDir(), radius, 0.05 + rnd() * 0.95));
  }
  const indexed = compileWorld(world);
  const naive = { ...indexed, _strokeBuckets: null };
  for (let i = 0; i < 240; i++) {
    const d = randomDir();
    assert.deepEqual(field(indexed, d), field(naive, d), `mismatch at sample ${i}`);
  }
  // Exact dab centres and boundaries too.
  for (const s of indexed.strokes) {
    assert.deepEqual(field(indexed, s.d), field(naive, s.d));
  }
});

test('1600 strokes stay fast with the stroke index and remain correct', () => {
  const world = newWorld(77);
  const tools = ['land', 'ocean', 'raise', 'lower', 'forest', 'grass', 'desert', 'snow'];
  for (let i = 0; i < 1600; i++) world.strokes.push(makeStroke(tools[i % 8], randomDir(), 300 + rnd() * 12000, 0.2 + rnd() * 0.8));
  const t0 = performance.now();
  const compiled = compileWorld(world);
  const tCompile = performance.now() - t0;
  const dirs = Array.from({ length: 500 }, randomDir);
  const t1 = performance.now();
  let acc = 0;
  for (const d of dirs) acc += field(compiled, d).h;
  const tSample = performance.now() - t1;
  const naive = { ...compiled, _strokeBuckets: null };
  for (let i = 0; i < 20; i++) assert.deepEqual(field(compiled, dirs[i]), field(naive, dirs[i]));
  console.log(`indexed compile ${tCompile.toFixed(1)} ms, 500 samples ${tSample.toFixed(1)} ms`);
  assert.ok(tCompile < 1500, 'compile should stay fast');
  assert.ok(tSample < 500, 'sampling with 1600 strokes should stay fast');
});

test('biome paint uses one consistent threshold and later eligible dabs replace earlier ones', () => {
  const w = newWorld();
  w.strokes.push(makeStroke('land', D, 20000, 1));
  w.strokes.push(makeStroke('forest', D, 5000, 0.2)); // strength exactly 20% must work now
  assert.equal(field(compileWorld(w), D).biome, 'forest');
  w.strokes.push(makeStroke('grass', D, 5000, 0.21));
  assert.equal(field(compileWorld(w), D).biome, 'grass');
  w.strokes.push(makeStroke('forest', D, 5000, 0.05)); // threshold is strictly greater than 0.05
  assert.equal(field(compileWorld(w), D).biome, 'grass');
  w.strokes.push(makeStroke('desert', D, 5000, 0.06));
  assert.equal(field(compileWorld(w), D).biome, 'desert');
});

test('land and ocean targets follow sea level in gen2', () => {
  const atSea = (sea) => {
    const w = newWorld(13428, false, { settings: { landFraction: 0.38, style: 'continents' } });
    w.sea = sea;
    w.strokes.push(makeStroke('land', D, 20000, 1));
    return field(compileWorld(w), D).h;
  };
  const h0 = atSea(0), h400 = atSea(400);
  assert.ok(Math.abs((h400 - h0) - 400) < 0.01, `land target must shift with sea (${h0} -> ${h400})`);

  const oceanAtSea = (sea) => {
    const w = newWorld(55);
    w.sea = sea;
    w.strokes.push(makeStroke('raise', D, 12000, 1), makeStroke('ocean', D, 5000, 1));
    return field(compileWorld(w), D).h;
  };
  const o0 = oceanAtSea(0), oNeg = oceanAtSea(-400);
  assert.ok(Math.abs((oNeg - o0) + 400) < 0.01, `ocean target must shift with sea (${o0} -> ${oNeg})`);
});

test('imported near-unit directions are normalized while unit vectors stay bit-identical', () => {
  const base = newWorld();
  const near = validateWorld({ ...base, strokes: [{ tool: 'raise', d: [0, 0, 0.95], r: 300, s: 1 }] });
  assert.deepEqual(near.strokes[0].d, [0, 0, 1]);
  const exactVec = [0.6, 0.8, 0];
  const exact = validateWorld({ ...base, strokes: [{ tool: 'raise', d: exactVec, r: 300, s: 1 }] });
  assert.deepEqual(exact.strokes[0].d, exactVec);
  const before = field(compileWorld(base), D).h;
  const after = field(compileWorld(near), D).h;
  assert.ok(Math.abs(after - (before + 850)) < 0.01, 'tiny normalized brush now reaches its centre');
});

test('generated worlds contain inland lakes/rivers rendered as water and excluded from trees', () => {
  const world = generateWorld(13428, { landFraction: 0.45, style: 'continents' }, { gridN: 64 });
  const compiled = compileWorld(world);
  const { n, elev, water } = compiled._grid;
  const S = n + 1;
  let waterCells = 0, tested = 0, lakeAboveSea = 0;
  for (let face = 0; face < 6 && tested < 25; face++) {
    for (let j = 0; j < S && tested < 25; j += 2) {
      for (let i = 0; i < S && tested < 25; i += 2) {
        const idx = face * S * S + j * S + i;
        if (water[idx] > -90000 && water[idx] > elev[idx] + 0.3) {
          waterCells++;
          const d = faceDirection(face, -1 + 2 * i / n, -1 + 2 * j / n);
          const f = field(compiled, d);
          if (f.h < f.water && f.h >= 0) {
            lakeAboveSea++;
            assert.ok(f.biome === 'lake' || f.biome === 'shore', `water cell biome ${f.biome}`);
            assert.equal(f.surface, f.water);
            const col = terrainColor(f, compiled, d);
            assert.ok(col[2] > col[0], 'water should be blue-ish');
            tested++;
          }
        }
      }
    }
  }
  assert.ok(lakeAboveSea > 0, 'expected at least one above-sea lake/river sample');
  assert.ok(waterCells > 0);
});

test('inland water reconstruction meets the shore smoothly inside each grid cell', () => {
  const n = 4, S = n + 1, total = 6 * S * S;
  const elev = new Float32Array(total).fill(100);
  const water = new Float32Array(total).fill(NO_WATER);
  // One wet corner at face 4, grid vertex (1,1) => u=-0.5, v=-0.5. The cell to its
  // upper right spans u,v in [-0.5, 0].
  water[4 * S * S + 1 * S + 1] = 104;
  const grid = { n, elev, water };
  const at = (u, v) => sampleGrid(grid, faceDirection(4, u, v));
  const corner = at(-0.5, -0.5);
  assert.ok(Math.abs(corner.elev - 100) < 1e-5 && Math.abs(corner.water - 104) < 1e-4, `corner ${JSON.stringify(corner)}`);
  // Cell centre: wet weight 0.25 -> wet level 100 + 4*0.25 = 101 (not a flat 104 lake).
  const centre = at(-0.25, -0.25);
  assert.ok(Math.abs(centre.water - 101) < 1e-3, `centre water ${centre.water}`);
  // Approaching the dry opposite corner the wet level tends to the dry terrain height.
  const nearDry = at(-0.05, -0.05);
  assert.ok(Math.abs(nearDry.water - 100.04) < 1e-2, `near-dry water ${nearDry.water}`);
  // Cells whose weighted corners are all dry have no inland water at all.
  assert.equal(at(0.5, 0.5).water, NO_WATER);
  // A water surface below the local terrain is not water: field must not report a lake.
  const world = generateWorld(17, { landFraction: 0.38 }, { gridN: 32 });
  const compiled = compileWorld(world);
  let lakes = 0, checked = 0;
  for (let f = 0; f < 6 && checked < 400; f++) for (let i = 0; i < 12 && checked < 400; i++) for (let j = 0; j < 12 && checked < 400; j++, checked++) {
    const s = field(compiled, faceDirection(f, -1 + 2 * (i + .5) / 12, -1 + 2 * (j + .5) / 12));
    if (s.biome === 'lake') { lakes++; assert.ok(s.water > s.h && s.surface === s.water); }
  }
  assert.ok(lakes > 0, 'expected some lake samples in a 38% land world');
});

test('gen2 trees are deterministic, sparse-or-dense by canopy density and never on water', () => {
  const world = generateWorld(17, { landFraction: 0.4 }, { gridN: 40 });
  const compiled = compileWorld(world);
  let trees = 0, cells = 0, forestSamples = 0;
  for (let f = 0; f < 6; f++) for (let x = 1500; x < 2400; x += 13) for (let y = 1500; y < 2400; y += 17) {
    const a = treeAt(compiled, f, x, y), b = treeAt(compiled, f, x, y);
    assert.deepEqual(a, b);
    cells++;
    if (a) {
      trees++;
      const fld = field(compiled, a.d);
      assert.equal(fld.biome, 'forest');
      assert.ok(a.h >= world.sea + 35);
      assert.ok(a.h >= fld.water - 1e-6, 'tree not under water');
      assert.ok(a.size >= 3.5 && a.size < 10.5);
      assert.equal(a.id, `${f}:${x}:${y}`);
    }
  }
  for (let i = 0; i < 100; i++) if (treeAt(compiled, 4, 8192 + i, 8192, 256)) forestSamples++;
  assert.ok(trees > 0, 'expected some trees');
  assert.ok(cells > 0);
  for (const d of [D, [1, 0, 0], unit(.3, .8, .5)]) {
    const den = treeDensity(world.seed, d);
    assert.ok(den >= 0.1 && den <= 1);
  }
});

test('default grid generation completes within budget and save payload stays compact', () => {
  const t0 = performance.now();
  const w = generateWorld(2026, { landFraction: 0.38, style: 'continents' });
  const ms = performance.now() - t0;
  const bytes = Buffer.byteLength(JSON.stringify(w));
  console.log(`default 128 grid generation ${ms.toFixed(0)} ms, serialized ${(bytes / 1024).toFixed(0)} KB`);
  assert.ok(ms < 5000, `generation too slow: ${ms} ms`);
  assert.ok(bytes < 700000, `save payload too large: ${bytes}`);
  const c = compileWorld(validateWorld(JSON.parse(JSON.stringify(w))));
  const share = weightedLandShare(c, 20);
  assert.ok(Math.abs(share - 0.38) < 0.06, `land share ${share}`);
});
