import test from 'node:test';
import assert from 'node:assert/strict';
import { faceDirection, bytesToBase64 } from '../src/core.mjs';
import {
  GRID_N, GRID_QUANT, GRID_OFFSET, NO_WATER, WATER_NONE_CODE, STYLES, DEFAULT_GRID_SETTINGS,
  vertexIndex, buildNeighbors, syncDuplicateVertices, duplicateCount, sampleGrid,
  generateGrid, encodeGrid, decodeGrid
} from '../src/grid.mjs';

const OFFS = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
const NO_WATER_LIMIT = -90000;

function physKey(d) {
  return `${Math.round(d[0] * 1e7)},${Math.round(d[1] * 1e7)},${Math.round(d[2] * 1e7)}`;
}

function vertexKey(n, idx) {
  const S = n + 1;
  const f = Math.floor(idx / (S * S));
  const r = idx - f * S * S;
  const j = Math.floor(r / S), i = r - j * S;
  return physKey(faceDirection(f, -1 + 2 * i / n, -1 + 2 * j / n));
}

function weightedLandShare(n, elev) {
  const S = n + 1;
  let land = 0, total = 0;
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= n; j++) {
      const v = -1 + 2 * j / n;
      for (let i = 0; i <= n; i++) {
        const u = -1 + 2 * i / n;
        const q = 1 + u * u + v * v;
        const w = 1 / (q * Math.sqrt(q));
        total += w;
        if (elev[f * S * S + j * S + i] > 0) land += w;
      }
    }
  }
  return land / total;
}

test('constants, defaults and vertex addressing', () => {
  assert.equal(GRID_N, 128);
  assert.equal(GRID_QUANT, 0.25);
  assert.equal(GRID_OFFSET, -4200);
  assert.equal(NO_WATER, -99999);
  assert.equal(WATER_NONE_CODE, 65535);
  assert.deepEqual(STYLES, ['continents', 'archipelago', 'highlands']);
  assert.deepEqual(DEFAULT_GRID_SETTINGS, { landFraction: 0.38, style: 'continents' });
  for (const [n, face, i, j] of [[8, 2, 3, 5], [16, 0, 0, 0], [16, 5, 16, 16], [128, 4, 64, 7]]) {
    const S = n + 1;
    assert.equal(vertexIndex(n, face, i, j), face * S * S + j * S + i);
  }
});

test('neighbour table: order, edges, corners, distinct slots and physical symmetry', () => {
  for (const n of [8, 16]) {
    const S = n + 1, total = 6 * S * S;
    const nb = buildNeighbors(n);
    assert.ok(nb instanceof Int32Array);
    assert.equal(nb.length, 8 * total);

    // Interior vertex: exact (di, dj) order and direct indices.
    const fi = 5, fj = 6;
    const interior = vertexIndex(n, 4, fi, fj);
    for (let k = 0; k < 8; k++) {
      assert.equal(nb[interior * 8 + k], vertexIndex(n, 4, fi + OFFS[k][0], fj + OFFS[k][1]));
    }

    // Edge vertex on face 0 (i = 0): outward steps fold onto face 4 row n-1,
    // keeping the along-edge j offsets and direction order.
    const edge = vertexIndex(n, 0, 0, 4), eb = edge * 8;
    assert.equal(nb[eb + 0], vertexIndex(n, 4, n - 1, 3));
    assert.equal(nb[eb + 1], vertexIndex(n, 0, 0, 3));
    assert.equal(nb[eb + 2], vertexIndex(n, 0, 1, 3));
    assert.equal(nb[eb + 3], vertexIndex(n, 4, n - 1, 4));
    assert.equal(nb[eb + 4], vertexIndex(n, 0, 1, 4));
    assert.equal(nb[eb + 5], vertexIndex(n, 4, n - 1, 5));
    assert.equal(nb[eb + 6], vertexIndex(n, 0, 0, 5));
    assert.equal(nb[eb + 7], vertexIndex(n, 0, 1, 5));
    // Each listed index is a distinct physical vertex (the folded row is inside face 4).
    const edgePhys = new Set();
    for (let k = 0; k < 8; k++) edgePhys.add(vertexKey(n, nb[eb + k]));
    assert.equal(edgePhys.size, 8);

    const keys = new Array(total);
    for (let idx = 0; idx < total; idx++) keys[idx] = vertexKey(n, idx);

    let cornerCount = 0;
    for (let idx = 0; idx < total; idx++) {
      const f = Math.floor(idx / (S * S)), r = idx - f * S * S;
      const j = Math.floor(r / S), i = r - j * S;
      const corner = (i === 0 || i === n) && (j === 0 || j === n);
      const slots = new Set(), phys = new Set();
      for (let k = 0; k < 8; k++) {
        const b = nb[idx * 8 + k];
        slots.add(b);
        phys.add(keys[b]);
        assert.notEqual(keys[b], keys[idx], 'neighbour must be a different physical vertex');
        // Symmetry: the physical source vertex is among b's neighbours.
        let back = false;
        for (let q = 0; q < 8; q++) if (keys[nb[b * 8 + q]] === keys[idx]) { back = true; break; }
        assert.ok(back, `asymmetric neighbour ${idx} -> ${b} at n=${n}`);
      }
      assert.equal(slots.size, 8, 'all 8 neighbour slots must be distinct linear indices');
      if (corner) {
        cornerCount++;
        assert.equal(phys.size, 6, 'cube corners have 6 distinct ring-1 physical neighbours');
      } else {
        assert.equal(phys.size, 8, 'interior and edge vertices have 8 distinct physical neighbours');
      }
    }
    assert.equal(cornerCount, 24);
  }

  // Corner face 0 (0,0) maps onto its six ring-1 physical neighbours across faces 0, 3 and 4.
  const n = 8, nb = buildNeighbors(n);
  const corner = vertexIndex(n, 0, 0, 0);
  const got = new Set();
  for (let k = 0; k < 8; k++) got.add(vertexKey(n, nb[corner * 8 + k]));
  const expected = new Set([
    faceDirection(3, 1 - 2 / n, 1 - 2 / n), // diagonal inward on face 3
    faceDirection(3, 1 - 2 / n, 1),         // edge neighbour across faces 0/3
    faceDirection(0, -1 + 2 / n, -1),       // along edge on face 0
    faceDirection(4, 1 - 2 / n, -1 + 2 / n),// diagonal inward on face 4
    faceDirection(0, -1, -1 + 2 / n),       // along edge on face 0
    faceDirection(0, -1 + 2 / n, -1 + 2 / n)// inward diagonal on face 0
  ].map(physKey));
  assert.deepEqual([...got].sort(), [...expected].sort());
});

test('duplicate vertices: count, sync and bit-identical generated copies', () => {
  assert.equal(duplicateCount(2), 28); // 6*3*3 - (8 corners + 12 edge mids + 6 face centres)
  for (const n of [2, 3, 8, 16]) assert.equal(duplicateCount(n), 12 * n + 4);

  const n = 4, S = n + 1, total = 6 * S * S;
  const f32 = new Float32Array(total), f64 = new Float64Array(total);
  for (let i = 0; i < total; i++) { f32[i] = i * 1.5; f64[i] = -i * 2.25; }
  const synced = syncDuplicateVertices(n, f32, f64);
  assert.equal(synced, duplicateCount(n));

  const eA = vertexIndex(n, 0, 0, 3), eB = vertexIndex(n, 4, n, 3);
  assert.ok(eA < eB);
  assert.equal(f32[eA], f32[eB]);
  assert.equal(f32[eA], eA * 1.5);
  assert.equal(f64[eA], f64[eB]);
  assert.equal(f64[eA], -eA * 2.25);

  const corners = [vertexIndex(n, 0, 0, 0), vertexIndex(n, 3, n, n), vertexIndex(n, 4, n, 0)];
  const canonical = Math.min(...corners);
  for (const c of corners) {
    assert.equal(f32[c], canonical * 1.5);
    assert.equal(f64[c], -canonical * 2.25);
  }

  const g = generateGrid(17, DEFAULT_GRID_SETTINGS, { n: 16 });
  const S2 = g.n + 1;
  const c3 = [vertexIndex(16, 0, 0, 0), vertexIndex(16, 3, 16, 16), vertexIndex(16, 4, 16, 0)];
  for (const c of c3) {
    assert.equal(g.elevation[c], g.elevation[c3[0]]);
    assert.equal(g.water[c], g.water[c3[0]]);
  }
  const e16A = vertexIndex(16, 0, 0, 5), e16B = vertexIndex(16, 4, 16, 5);
  assert.equal(g.elevation[e16A], g.elevation[e16B]);
  assert.equal(g.water[e16A], g.water[e16B]);
  assert.ok(S2 === 17);
});

test('sampleGrid is continuous across face seams and cube corners', () => {
  const seams = [
    { a: t => faceDirection(0, -1, t), b: t => faceDirection(4, 1, t),
      ai: (t, e) => faceDirection(0, -1 + e, t), bi: (t, e) => faceDirection(4, 1 - e, t) },
    { a: t => faceDirection(0, 1, t), b: t => faceDirection(5, -1, t),
      ai: (t, e) => faceDirection(0, 1 - e, t), bi: (t, e) => faceDirection(5, -1 + e, t) },
    { a: t => faceDirection(2, t, 1), b: t => faceDirection(5, -t, 1),
      ai: (t, e) => faceDirection(2, t, 1 - e), bi: (t, e) => faceDirection(5, -t, 1 - e) },
    { a: t => faceDirection(4, t, 1), b: t => faceDirection(2, t, -1),
      ai: (t, e) => faceDirection(4, t, 1 - e), bi: (t, e) => faceDirection(2, t, -1 + e) }
  ];
  for (const n of [16, 32]) {
    const g = generateGrid(42, DEFAULT_GRID_SETTINGS, { n });
    const grid = { n: g.n, elev: g.elevation, water: g.water };
    for (const seam of seams) {
      for (const t of [-0.85, -0.4, 0.15, 0.6, 0.95]) {
        const da = seam.a(t), db = seam.b(t);
        for (let q = 0; q < 3; q++) assert.ok(Math.abs(da[q] - db[q]) < 1e-12);
        const sa = sampleGrid(grid, da), sb = sampleGrid(grid, db);
        assert.ok(Math.abs(sa.elev - sb.elev) < 1e-3, `elev seam jump n=${n} t=${t}`);
        if (sa.water > NO_WATER_LIMIT || sb.water > NO_WATER_LIMIT) {
          assert.ok(sa.water > NO_WATER_LIMIT && sb.water > NO_WATER_LIMIT);
          assert.ok(Math.abs(sa.water - sb.water) < 1e-3, `water seam jump n=${n} t=${t}`);
        }
        // Approaching the same seam point from each adjacent face converges.
        const e = 1e-6;
        const na = sampleGrid(grid, seam.ai(t, e)), nb = sampleGrid(grid, seam.bi(t, e));
        assert.ok(Math.abs(na.elev - nb.elev) < 0.1, `near-seam elev n=${n} t=${t}`);
      }
    }
    // Cube corners: every incident face expression is the same direction and sample.
    const l = 1 / Math.sqrt(3);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      const dirs = [];
      if (sx > 0) dirs.push(faceDirection(0, -sz, sy));
      else dirs.push(faceDirection(1, sz, sy));
      if (sy > 0) dirs.push(faceDirection(2, sx, -sz));
      else dirs.push(faceDirection(3, sx, sz));
      if (sz > 0) dirs.push(faceDirection(4, sx, sy));
      else dirs.push(faceDirection(5, -sx, sy));
      const ref = sampleGrid(grid, dirs[0]);
      for (const d of dirs) {
        assert.ok(Math.abs(d[0] - sx * l) < 1e-12 && Math.abs(d[1] - sy * l) < 1e-12 && Math.abs(d[2] - sz * l) < 1e-12);
        const s = sampleGrid(grid, d);
        assert.ok(Math.abs(s.elev - ref.elev) < 1e-3);
        if (ref.water > NO_WATER_LIMIT || s.water > NO_WATER_LIMIT) {
          assert.ok(ref.water > NO_WATER_LIMIT && s.water > NO_WATER_LIMIT);
          assert.ok(Math.abs(s.water - ref.water) < 1e-3);
        }
      }
    }
  }
});

test('land calibration hits target land share across styles, fractions and seeds', () => {
  for (const style of STYLES) {
    for (const lf of [0.25, 0.5, 0.7]) {
      const g = generateGrid(42, { landFraction: lf, style }, { n: 48 });
      const share = weightedLandShare(g.n, g.elevation);
      assert.ok(Math.abs(share - lf) < 0.03, `${style} landFraction ${lf}: share ${share.toFixed(4)}`);
      assert.ok(Math.abs(g.stats.landFraction - lf) < 0.03, `${style} stats.landFraction ${g.stats.landFraction.toFixed(4)}`);
      assert.ok(g.stats.maxElevation > 1500, `${style} should have real mountains`);
    }
  }
  // Seed variation at a fixed setting.
  for (const seed of [1, 17, 42, 13428, 2026, 777777]) {
    const g = generateGrid(seed, DEFAULT_GRID_SETTINGS, { n: 32 });
    assert.ok(Math.abs(weightedLandShare(g.n, g.elevation) - 0.38) < 0.03);
    let mn = Infinity, mx = -Infinity;
    for (const v of g.elevation) { if (v < mn) mn = v; if (v > mx) mx = v; }
    assert.ok(mn < -1000, `seed ${seed} needs ocean floor, got ${mn}`);
    assert.ok(mx > 1500, `seed ${seed} needs mountains, got ${mx}`);
  }
});

test('generation is deterministic and varies by seed, style and options', () => {
  const settings = { landFraction: 0.4, style: 'highlands' };
  const a = generateGrid(13428, settings, { n: 32 });
  const b = generateGrid(13428, settings, { n: 32 });
  assert.equal(a.n, 32);
  assert.deepEqual(a.elevation, b.elevation);
  assert.deepEqual(a.water, b.water);
  assert.deepEqual(a.stats, b.stats);

  const otherSeed = generateGrid(13429, settings, { n: 32 });
  assert.notDeepEqual(a.elevation, otherSeed.elevation);
  const otherStyle = generateGrid(13428, { landFraction: 0.4, style: 'archipelago' }, { n: 32 });
  assert.notDeepEqual(a.elevation, otherStyle.elevation);

  // Defaults, clamping and fallbacks.
  const dflt = generateGrid(13428, undefined, { n: 16 });
  assert.equal(dflt.n, 16);
  const clamped = generateGrid(13428, { landFraction: 5, style: 'bogus' }, { n: 16 });
  const explicit = generateGrid(13428, { landFraction: 0.9, style: 'continents' }, { n: 16 });
  assert.deepEqual(clamped.elevation, explicit.elevation);
  assert.deepEqual(clamped.water, explicit.water);
  assert.ok(Math.abs(clamped.stats.landFraction - 0.9) < 0.03);
  assert.equal(generateGrid(13428, {}, { n: 3 }).n, 16);
  assert.equal(generateGrid(13428, {}, { n: 500 }).n, 192);
});

test('hydrology: seeds 17/42/13428 have inland water, valid levels and stable elevation range', () => {
  for (const seed of [17, 42, 13428]) {
    const g = generateGrid(seed, DEFAULT_GRID_SETTINGS, { n: 48 });
    const total = 6 * (g.n + 1) * (g.n + 1);
    assert.equal(g.elevation.length, total);
    assert.equal(g.water.length, total);
    let mn = Infinity, mx = -Infinity, waterCells = 0;
    for (let i = 0; i < total; i++) {
      const e = g.elevation[i], w = g.water[i];
      assert.ok(Number.isFinite(e) && Number.isFinite(w));
      assert.ok(e >= -4200 && e <= 5600, `elevation out of range: ${e}`);
      if (e < mn) mn = e;
      if (e > mx) mx = e;
      if (w > NO_WATER_LIMIT) {
        waterCells++;
        assert.ok(w > e, `water ${w} must sit above terrain ${e}`);
        assert.ok(e > 0, 'inland water only on land cells');
      } else {
        assert.equal(w, NO_WATER);
      }
    }
    assert.ok(mn < -1000, `seed ${seed} must have ocean floor`);
    assert.ok(mx > 1000, `seed ${seed} must have land relief`);
    assert.ok(g.stats.lakeCells + g.stats.riverCells > 0, `seed ${seed} needs inland water`);
    assert.equal(waterCells, g.stats.lakeCells + g.stats.riverCells);
    assert.ok(Number.isInteger(g.stats.lakeCells) && g.stats.lakeCells >= 0);
    assert.ok(Number.isInteger(g.stats.riverCells) && g.stats.riverCells >= 0);
    assert.ok(Math.abs(g.stats.landFraction - 0.38) < 0.03);
    assert.ok(Math.abs(g.stats.maxElevation - mx) < 1e-3);
  }

  const g = generateGrid(13428, DEFAULT_GRID_SETTINGS, { n: 64 });
  assert.ok(g.stats.lakeCells > 0 && g.stats.riverCells > 0, 'seed 13428 default should have lakes and rivers');
  const dec = decodeGrid(encodeGrid({ n: g.n, elev: g.elevation, water: g.water }));
  for (let i = 0; i < dec.elev.length; i++) {
    if (dec.water[i] > NO_WATER_LIMIT) assert.ok(dec.water[i] > dec.elev[i], 'decoded water must stay above decoded terrain');
  }
  console.log(`grid 64 seed 13428: land ${g.stats.landFraction.toFixed(3)}, lakes ${g.stats.lakeCells}, rivers ${g.stats.riverCells}, maxElev ${g.stats.maxElevation.toFixed(0)} m`);
});

test('encode/decode round-trips within quantisation error, preserves NO_WATER and rejects bad payloads', () => {
  const n = 16, S = n + 1, count = 6 * S * S;
  const elev = new Float32Array(count), water = new Float32Array(count);
  let state = 123456789;
  const rnd = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; };
  for (let i = 0; i < count; i++) {
    elev[i] = -4200 + rnd() * 9800;
    water[i] = i % 7 === 0 ? NO_WATER : -4200 + rnd() * 9800;
  }
  elev[0] = -4200; elev[1] = 5600; water[1] = NO_WATER; water[2] = 123.4;
  const enc = encodeGrid({ n, elev, water });
  assert.equal(enc.n, n);
  assert.equal(enc.encoding, 'u16q');
  assert.equal(enc.scale, 0.25);
  assert.equal(enc.offset, -4200);
  assert.equal(typeof enc.elevation, 'string');
  assert.equal(typeof enc.water, 'string');
  assert.equal(Buffer.from(enc.elevation, 'base64').length, count * 2);
  assert.equal(Buffer.from(enc.water, 'base64').length, count * 2);

  const dec = decodeGrid(JSON.parse(JSON.stringify(enc)));
  assert.equal(dec.n, n);
  assert.ok(dec.elev instanceof Float32Array);
  assert.ok(dec.water instanceof Float32Array);
  assert.equal(dec.elev.length, count);
  assert.equal(dec.water.length, count);
  for (let i = 0; i < count; i++) {
    assert.ok(Math.abs(dec.elev[i] - elev[i]) <= 0.13, `elev error at ${i}`);
    if (water[i] <= NO_WATER_LIMIT) assert.equal(dec.water[i], NO_WATER);
    else assert.ok(Math.abs(dec.water[i] - water[i]) <= 0.13, `water error at ${i}`);
  }

  const g = generateGrid(2026, DEFAULT_GRID_SETTINGS, { n: 32 });
  const enc2 = encodeGrid({ n: g.n, elev: g.elevation, water: g.water });
  const dec2 = decodeGrid(JSON.parse(JSON.stringify(enc2)));
  let present = 0;
  for (let i = 0; i < g.elevation.length; i++) {
    assert.ok(Math.abs(dec2.elev[i] - g.elevation[i]) <= 0.13);
    if (g.water[i] <= NO_WATER_LIMIT) assert.equal(dec2.water[i], NO_WATER);
    else {
      present++;
      assert.ok(Math.abs(dec2.water[i] - g.water[i]) <= 0.13);
      assert.ok(dec2.water[i] > dec2.elev[i]);
    }
  }
  assert.ok(present > 0, 'expected inland water in generated n=32 grid');

  const valid = enc2;
  const bad = [
    null, undefined, {}, [],
    { ...valid, n: 15 }, { ...valid, n: 193 }, { ...valid, n: 32.5 }, { ...valid, n: '32' },
    { ...valid, encoding: 'f32' }, { ...valid, scale: 0.5 }, { ...valid, offset: 0 },
    { ...valid, elevation: null }, { ...valid, water: 42 },
    { ...valid, elevation: '!!!not base64!!!' },
    { ...valid, water: valid.water.slice(0, -4) },
    { ...valid, elevation: valid.elevation.slice(0, -4) }
  ];
  for (const input of bad) assert.throws(() => decodeGrid(input), /Invalid terrain grid\./);
  const allOnes = new Uint8Array(6 * (valid.n + 1) * (valid.n + 1) * 2).fill(0xff);
  assert.throws(() => decodeGrid({ ...valid, elevation: bytesToBase64(allOnes) }), /Invalid terrain grid\./);
});

test('default 128 grid generation completes within budget and reports stats', () => {
  const t0 = performance.now();
  const g = generateGrid(13428, DEFAULT_GRID_SETTINGS);
  const ms = performance.now() - t0;
  console.log(`grid 128 default: ${ms.toFixed(0)} ms, land ${(g.stats.landFraction * 100).toFixed(1)}%, lakes ${g.stats.lakeCells}, rivers ${g.stats.riverCells}, maxElev ${g.stats.maxElevation.toFixed(0)} m`);
  assert.equal(g.n, GRID_N);
  assert.equal(g.elevation.length, 6 * 129 * 129);
  assert.equal(g.water.length, 6 * 129 * 129);
  assert.ok(ms < 4000, `generation too slow: ${ms.toFixed(0)} ms`);
  let mn = Infinity, mx = -Infinity;
  for (const v of g.elevation) { if (v < mn) mn = v; if (v > mx) mx = v; }
  assert.ok(mn >= -4200 && mx <= 5600);
  assert.ok(Math.abs(g.stats.landFraction - 0.38) < 0.03);
});
