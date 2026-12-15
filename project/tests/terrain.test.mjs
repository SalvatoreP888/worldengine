import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import * as THREE from 'three';

import {
  RADIUS,
  compileWorld,
  field,
  faceDirection,
  fbm,
  treeAt,
  treeDensity,
} from '../src/world.mjs';
import { PALETTE } from '../src/gen2.mjs';
import {
  TILE_N,
  TILE_STRIDE,
  TILE_VERTICES,
  TILE_INDICES,
  TREE_LEVEL,
  TREE_CELLS,
  TREE_GRID,
  buildTileData,
  buildTreePatchData,
  tileDesc,
  createTileBounds,
  tilesIntersectCaps,
  rootTiles,
} from '../src/terrain-core.mjs';
import { createGen2Material } from '../src/terrain-material.mjs';
import { TerrainManager } from '../src/terrain.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const WORKER_PATH = path.resolve(HERE, '../src/terrain.worker.mjs');
const CORE_PATH = path.resolve(HERE, '../src/terrain-core.mjs');
const MANAGER_PATH = path.resolve(HERE, '../src/terrain.mjs');
const MATERIAL_PATH = path.resolve(HERE, '../src/terrain-material.mjs');

// (TILE_N + 1)^2 top samples + 4 * TILE_N skirt vertices; top cells and skirt
// edges each contribute two triangles (six indices).
const BUILD_COUNTS = {
  vertices: TILE_STRIDE * TILE_STRIDE + 4 * TILE_N,
  indices: TILE_N * TILE_N * 6 + 4 * TILE_N * 6,
};

// A canonical generator-1 blank canvas plus land and forest strokes gives real
// relief, forests and trees without baking a grid (keeps tests fast).
const strokeLength = Math.hypot(0.2, 0.3, 0.93);
const strokeDir = [0.2 / strokeLength, 0.3 / strokeLength, 0.93 / strokeLength];
const fixtureWorld = {
  version: 2,
  generator: 1,
  radius: RADIUS,
  name: 'Terrain test world',
  seed: 13428,
  generated: false,
  sea: 0,
  settings: { landFraction: 0.38, style: 'continents' },
  grid: null,
  strokes: [
    { tool: 'land', d: strokeDir, r: 22000, s: 0.9 },
    { tool: 'forest', d: strokeDir, r: 18000, s: 0.9 },
  ],
};
const compiled = compileWorld(fixtureWorld);

// Same canvas through the generator-2 evaluator (no grid) for attribute tests.
const gen2World = {
  ...fixtureWorld,
  generator: 2,
  name: 'Terrain test gen2 world',
  strokes: [{ tool: 'land', d: strokeDir, r: 22000, s: 0.9 }],
};
const compiledGen2 = compileWorld(gen2World);

const builtTiles = new Map();
function build(tile) {
  let data = builtTiles.get(tile.id);
  if (!data) {
    data = buildTileData(compiled, tile);
    builtTiles.set(tile.id, data);
  }
  return data;
}

function unitOf(v) {
  const length = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / length, v[1] / length, v[2] / length];
}

function dotOf(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function clampValue(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function angleBetween(a, b) {
  return Math.acos(clampValue(dotOf(a, b), -1, 1));
}

function makeRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function randomUnit(rand) {
  const z = rand() * 2 - 1;
  const a = rand() * Math.PI * 2;
  const r = Math.sqrt(Math.max(0, 1 - z * z));
  return [Math.cos(a) * r, z, Math.sin(a) * r];
}

function expectedPerimeter() {
  const stride = TILE_STRIDE;
  const perimeter = [];
  for (let x = 0; x <= TILE_N; x++) perimeter.push(x);
  for (let y = 1; y <= TILE_N; y++) perimeter.push(y * stride + TILE_N);
  for (let x = TILE_N - 1; x >= 0; x--) perimeter.push(TILE_N * stride + x);
  for (let y = TILE_N - 1; y > 0; y--) perimeter.push(y * stride);
  return perimeter;
}

test('buildTileData produces a 33x33 sample grid plus a 128-vertex skirt layout', () => {
  const N = TILE_N, S = TILE_STRIDE, TOP = N * N, TOP_INDICES = TOP * 6, PERIM = 4 * N;
  assert.equal(TILE_N, 32);
  assert.equal(TILE_STRIDE, 33);
  assert.equal(BUILD_COUNTS.vertices, (N + 1) * (N + 1) + PERIM);
  assert.equal(BUILD_COUNTS.indices, TOP_INDICES + PERIM * 6);
  assert.equal(TILE_VERTICES, BUILD_COUNTS.vertices);
  assert.equal(TILE_INDICES, BUILD_COUNTS.indices);

  const tile = tileDesc(4, 2, 2, 2);
  const data = build(tile);
  assert.ok(data.positions instanceof Float32Array);
  assert.ok(data.colors instanceof Float32Array);
  assert.ok(data.indices instanceof Uint32Array);
  assert.ok(data.normals instanceof Float32Array);
  assert.equal(data.positions.length, TILE_VERTICES * 3);
  assert.equal(data.colors.length, TILE_VERTICES * 3);
  assert.equal(data.normals.length, TILE_VERTICES * 3);
  assert.equal(data.indices.length, TILE_INDICES);
  assert.equal(data.indices.length / 3, N * N * 2 + PERIM * 2);

  // First and last top quads keep the (a,b,c),(b,e,c) order.
  assert.deepEqual([...data.indices.subarray(0, 6)], [0, 1, S, 1, S + 1, S]);
  const lastA = (N - 1) * S + (N - 1), lastC = lastA + S;
  assert.deepEqual(
    [...data.indices.subarray(TOP_INDICES - 6, TOP_INDICES)],
    [lastA, lastA + 1, lastC, lastA + 1, lastC + 1, lastC]
  );

  // First and last skirt quads: (perimeter[i], base+i, perimeter[j]), (perimeter[j], base+i, base+j).
  const base = S * S;
  const perimeter = expectedPerimeter();
  assert.equal(perimeter.length, PERIM);
  assert.deepEqual([...data.indices.subarray(TOP_INDICES, TOP_INDICES + 6)], [perimeter[0], base, perimeter[1], perimeter[1], base, base + 1]);
  const last = perimeter.length - 1;
  assert.deepEqual(
    [...data.indices.subarray(TOP_INDICES + last * 6, TOP_INDICES + last * 6 + 6)],
    [perimeter[last], base + last, perimeter[0], perimeter[0], base + last, base]
  );

  let maxIndex = 0;
  for (let i = 0; i < data.indices.length; i++) {
    if (data.indices[i] > maxIndex) maxIndex = data.indices[i];
  }
  assert.equal(maxIndex, TILE_VERTICES - 1);
});

test('tileDesc and rootTiles expose the original descriptor values with plain centres', () => {
  const tile = tileDesc(4, 3, 2, 4);
  assert.equal(tile.f, 4);
  assert.equal(tile.l, 3);
  assert.equal(tile.x, 2);
  assert.equal(tile.y, 4);
  assert.equal(tile.u, -0.5);
  assert.equal(tile.v, 0);
  assert.equal(tile.size, 0.25);
  assert.equal(tile.id, '4/3/2/4');
  assert.equal(tile.width, 0.25 * RADIUS);
  const d = faceDirection(4, -0.5 + 0.125, 0 + 0.125);
  assert.deepEqual(tile.d, d);
  assert.deepEqual(tile.center, { x: d[0] * RADIUS, y: d[1] * RADIUS, z: d[2] * RADIUS });
  assert.ok(Math.abs(Math.hypot(tile.center.x, tile.center.y, tile.center.z) - RADIUS) < 1e-6);

  const roots = rootTiles();
  assert.equal(roots.length, 6);
  const axes = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (let f = 0; f < 6; f++) {
    const root = roots[f];
    assert.equal(root.f, f);
    assert.equal(root.l, 0);
    assert.equal(root.x, 0);
    assert.equal(root.y, 0);
    assert.equal(root.id, `${f}/0/0/0`);
    assert.equal(root.u, -1);
    assert.equal(root.v, -1);
    assert.equal(root.size, 2);
    assert.equal(root.width, 2 * RADIUS);
    for (let axis = 0; axis < 3; axis++) {
      assert.ok(Math.abs(root.center[['x', 'y', 'z'][axis]] - axes[f][axis] * RADIUS) < 1e-6);
    }
  }
});

test('positions are local to the tile centre and reconstruct RADIUS + surface', () => {
  const tile = tileDesc(4, 2, 2, 2);
  const data = build(tile);
  const center = tile.center;
  let maxRadiusError = 0;
  let maxLocal = 0;

  for (let y = 0; y <= TILE_N; y++) {
    for (let x = 0; x <= TILE_N; x++) {
      const index = y * TILE_STRIDE + x;
      const lx = data.positions[index * 3];
      const ly = data.positions[index * 3 + 1];
      const lz = data.positions[index * 3 + 2];
      const gx = lx + center.x;
      const gy = ly + center.y;
      const gz = lz + center.z;
      const radius = Math.hypot(gx, gy, gz);
      const dir = unitOf([gx, gy, gz]);
      const expectedRadius = RADIUS + field(compiled, dir).surface;
      const error = Math.abs(radius - expectedRadius);
      if (error > maxRadiusError) maxRadiusError = error;
      const localLength = Math.hypot(lx, ly, lz);
      if (localLength > maxLocal) maxLocal = localLength;

      // Also verify the exact sample direction used by meshFor.
      const sampleDir = faceDirection(tile.f, tile.u + tile.size * x / TILE_N, tile.v + tile.size * y / TILE_N);
      const expectedSample = RADIUS + field(compiled, sampleDir).surface;
      assert.ok(Math.abs(radius - expectedSample) < 0.05);
    }
  }
  assert.ok(maxRadiusError < 0.05, `float32 radius error too large: ${maxRadiusError}`);
  assert.ok(maxLocal < tile.width * 0.75, `local coordinates should be tile-sized, max ${maxLocal}`);

  // The vertex at the middle of the grid points exactly along tile.d.
  const mid = (TILE_N / 2) * TILE_STRIDE + TILE_N / 2;
  const midGlobal = [
    data.positions[mid * 3] + center.x,
    data.positions[mid * 3 + 1] + center.y,
    data.positions[mid * 3 + 2] + center.z,
  ];
  const midDir = unitOf(midGlobal);
  assert.ok(angleBetween(midDir, tile.d) < 1e-6);
  assert.ok(Math.abs(Math.hypot(...midGlobal) - (RADIUS + field(compiled, tile.d).surface)) < 0.05);

  // The land stroke actually produced relief above sea level in this tile.
  assert.ok(field(compiled, tile.d).surface > 100);
});

test('skirts hang by the clamped depth, follow perimeter directions and dim colours to 80%', () => {
  const cases = [
    { tile: tileDesc(4, 0, 0, 0), expectedDepth: 350 }, // clamp at max
    { tile: tileDesc(4, 10, 512, 512), expectedDepth: clampValue(tileDesc(4, 10, 512, 512).width * 0.055, 1, 350) },
    { tile: tileDesc(4, 15, 16384, 16384), expectedDepth: 1 }, // clamp at min
  ];
  const perimeter = expectedPerimeter();

  for (const { tile, expectedDepth } of cases) {
    const data = build(tile);
    const base = TILE_STRIDE * TILE_STRIDE;
    const center = tile.center;
    for (let k = 0; k < perimeter.length; k++) {
      const topIndex = perimeter[k];
      const skirtIndex = base + k;
      const topX = topIndex % TILE_STRIDE;
      const topY = Math.floor(topIndex / TILE_STRIDE);
      const dir = faceDirection(
        tile.f,
        tile.u + tile.size * topX / TILE_N,
        tile.v + tile.size * topY / TILE_N
      );
      const height = field(compiled, dir).surface;
      const expectedRadius = RADIUS + height - expectedDepth;

      const sgx = data.positions[skirtIndex * 3] + center.x;
      const sgy = data.positions[skirtIndex * 3 + 1] + center.y;
      const sgz = data.positions[skirtIndex * 3 + 2] + center.z;
      const skirtRadius = Math.hypot(sgx, sgy, sgz);
      const skirtDir = unitOf([sgx, sgy, sgz]);
      assert.ok(Math.abs(skirtRadius - expectedRadius) < 0.06, `skirt radius off for ${tile.id} vertex ${k}`);
      assert.ok(angleBetween(skirtDir, dir) < 1e-6, `skirt direction off for ${tile.id} vertex ${k}`);

      for (let channel = 0; channel < 3; channel++) {
        const expectedColor = data.colors[topIndex * 3 + channel] * 0.8;
        assert.ok(
          Math.abs(data.colors[skirtIndex * 3 + channel] - expectedColor) < 2e-6,
          `skirt colour off for ${tile.id} vertex ${k}`
        );
        assert.equal(
          data.normals[skirtIndex * 3 + channel],
          data.normals[topIndex * 3 + channel],
          'skirt normals must reuse the perimeter vertex normal'
        );
      }
    }
  }
});

test('top triangles wind outward from the planet centre on every cube face', () => {
  for (let f = 0; f < 6; f++) {
    const tile = tileDesc(f, 3, 0, 0);
    const data = build(tile);
    const center = tile.center;
    for (let t = 0; t < TILE_N * TILE_N * 2; t++) {
      const ia = data.indices[t * 3];
      const ib = data.indices[t * 3 + 1];
      const ic = data.indices[t * 3 + 2];
      const ax = data.positions[ia * 3];
      const ay = data.positions[ia * 3 + 1];
      const az = data.positions[ia * 3 + 2];
      const bx = data.positions[ib * 3];
      const by = data.positions[ib * 3 + 1];
      const bz = data.positions[ib * 3 + 2];
      const cx = data.positions[ic * 3];
      const cy = data.positions[ic * 3 + 1];
      const cz = data.positions[ic * 3 + 2];
      const abx = bx - ax;
      const aby = by - ay;
      const abz = bz - az;
      const acx = cx - ax;
      const acy = cy - ay;
      const acz = cz - az;
      const nx = aby * acz - abz * acy;
      const ny = abz * acx - abx * acz;
      const nz = abx * acy - aby * acx;
      // Outward vector from planet centre to the triangle centroid.
      const ox = (ax + bx + cx) / 3 + center.x;
      const oy = (ay + by + cy) / 3 + center.y;
      const oz = (az + bz + cz) / 3 + center.z;
      assert.ok(nx * ox + ny * oy + nz * oz > 0, `inward winding on face ${f} triangle ${t}`);
    }
  }
});

test('analytic normals are unit length, outward and match the finite-difference formula', () => {
  const tile = tileDesc(4, 2, 2, 2);
  const data = build(tile);
  assert.ok(data.normals instanceof Float32Array);
  assert.equal(data.normals.length, TILE_VERTICES * 3);
  const step = (tile.size / TILE_N) * 0.35;

  for (let y = 0; y <= TILE_N; y++) {
    const vv = tile.v + tile.size * y / TILE_N;
    for (let x = 0; x <= TILE_N; x++) {
      const uu = tile.u + tile.size * x / TILE_N;
      const index = y * TILE_STRIDE + x;
      const nx = data.normals[index * 3];
      const ny = data.normals[index * 3 + 1];
      const nz = data.normals[index * 3 + 2];
      const length = Math.hypot(nx, ny, nz);
      assert.ok(Math.abs(length - 1) < 1e-5, `normal not unit length at ${x},${y}: ${length}`);
      const d = faceDirection(tile.f, uu, vv);
      assert.ok(nx * d[0] + ny * d[1] + nz * d[2] > 0, `normal faces inward at ${x},${y}`);

      // Compare against the explicit two-extra-samples formula.
      const sample = field(compiled, d);
      const r = RADIUS + sample.surface;
      const P = [d[0] * r, d[1] * r, d[2] * r];
      const d1 = faceDirection(tile.f, uu + step, vv);
      const r1 = RADIUS + field(compiled, d1).surface;
      const d2 = faceDirection(tile.f, uu, vv + step);
      const r2 = RADIUS + field(compiled, d2).surface;
      const P1 = [d1[0] * r1, d1[1] * r1, d1[2] * r1];
      const P2 = [d2[0] * r2, d2[1] * r2, d2[2] * r2];
      const e1 = [P1[0] - P[0], P1[1] - P[1], P1[2] - P[2]];
      const e2 = [P2[0] - P[0], P2[1] - P[1], P2[2] - P[2]];
      let ex = e1[1] * e2[2] - e1[2] * e2[1];
      let ey = e1[2] * e2[0] - e1[0] * e2[2];
      let ez = e1[0] * e2[1] - e1[1] * e2[0];
      const el = Math.hypot(ex, ey, ez);
      ex /= el;
      ey /= el;
      ez /= el;
      if (ex * d[0] + ey * d[1] + ez * d[2] < 0) {
        ex = -ex;
        ey = -ey;
        ez = -ez;
      }
      assert.ok(Math.abs(nx - ex) < 1e-5 && Math.abs(ny - ey) < 1e-5 && Math.abs(nz - ez) < 1e-5);
    }
  }

  // Adjacent tiles share nearly identical normals along their common edge.
  const neighbor = build(tileDesc(4, 2, 3, 2));
  let maxEdgeDifference = 0;
  for (let y = 0; y <= TILE_N; y++) {
    const a = y * TILE_STRIDE + TILE_N;
    const b = y * TILE_STRIDE;
    const diff = Math.hypot(
      data.normals[a * 3] - neighbor.normals[b * 3],
      data.normals[a * 3 + 1] - neighbor.normals[b * 3 + 1],
      data.normals[a * 3 + 2] - neighbor.normals[b * 3 + 2]
    );
    if (diff > maxEdgeDifference) maxEdgeDifference = diff;
  }
  assert.ok(maxEdgeDifference < 1e-4, `normal seam across adjacent tiles: ${maxEdgeDifference}`);
});

test('generator 2 tiles carry per-vertex colour attributes over top and skirt', () => {
  assert.equal(compiled.generator, 1);
  const v1Data = build(tileDesc(4, 2, 2, 2));
  for (const name of ['aH', 'aWater', 'aTemp', 'aMoist', 'aDensity', 'aDetail', 'aSlope']) {
    assert.equal(v1Data[name], undefined, `v1 tiles should omit ${name}`);
  }

  const tile = tileDesc(4, 2, 2, 2);
  const data = buildTileData(compiledGen2, tile);
  const names = ['aH', 'aWater', 'aTemp', 'aMoist', 'aDensity', 'aDetail', 'aSlope'];
  for (const name of names) {
    assert.ok(data[name] instanceof Float32Array, `${name} must be a Float32Array`);
    assert.equal(data[name].length, TILE_VERTICES, `${name} must cover all top and skirt vertices`);
    for (let i = 0; i < data[name].length; i++) {
      assert.ok(Number.isFinite(data[name][i]), `${name} contains a non-finite value at ${i}`);
    }
  }

  // Compare a sampling of vertices against the exact world-facade definitions.
  for (let y = 0; y <= TILE_N; y += 2) {
    const vv = tile.v + tile.size * y / TILE_N;
    for (let x = 0; x <= TILE_N; x += 2) {
      const uu = tile.u + tile.size * x / TILE_N;
      const d = faceDirection(tile.f, uu, vv);
      const sample = field(compiledGen2, d);
      const index = y * TILE_STRIDE + x;
      assert.ok(Math.abs(data.aH[index] - sample.h) < 0.01);
      assert.ok(Math.abs(data.aWater[index] - sample.water) < 0.01);
      assert.ok(Math.abs(data.aTemp[index] - sample.temperature) < 1e-5);
      assert.ok(Math.abs(data.aMoist[index] - sample.moisture) < 1e-5);
      assert.ok(Math.abs(data.aDensity[index] - treeDensity(compiledGen2.seed, d)) < 1e-5);
      const detail = 1 + fbm(d, 80, compiledGen2.seed + 309, 3) * 0.35 + sample.rough * 0.003;
      assert.ok(Math.abs(data.aDetail[index] - detail) < 1e-5);
      assert.ok(data.aSlope[index] >= 0 && data.aSlope[index] <= 1);
    }
  }

  // Skirt vertices copy their perimeter vertex's attribute values.
  const perimeter = expectedPerimeter();
  for (let k = 0; k < perimeter.length; k++) {
    const topIndex = perimeter[k];
    const skirtIndex = TILE_STRIDE * TILE_STRIDE + k;
    for (const name of names) {
      assert.equal(data[name][skirtIndex], data[name][topIndex], `${name} skirt copy mismatch at ${k}`);
    }
  }
});

test('gen2 terrain material injects shader attributes, uniform and palette', () => {
  const material = createGen2Material(123.5);
  assert.ok(material instanceof THREE.MeshStandardMaterial);
  assert.equal(material.roughness, 0.96);
  assert.equal(material.metalness, 0);
  assert.equal(material.vertexColors, false);
  assert.equal(material.color.getHex(), 0xffffff);
  assert.equal(material.customProgramCacheKey(), 'lp-gen2-material');
  assert.equal(typeof material.onBeforeCompile, 'function');

  const fakeShader = {
    uniforms: {},
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  material.onBeforeCompile(fakeShader);
  assert.equal(fakeShader.uniforms.uSea.value, 123.5);
  for (const token of ['attribute float aH;', 'attribute float aWater;', 'attribute float aTemp;', 'attribute float aMoist;', 'attribute float aDensity;', 'attribute float aDetail;', 'attribute float aSlope;']) {
    assert.ok(fakeShader.vertexShader.includes(token), `vertex shader missing ${token}`);
  }
  for (const token of ['vLpH = aH;', 'vLpWater = aWater;', 'vLpDetail = aDetail;', 'vLpSlope = aSlope;']) {
    assert.ok(fakeShader.vertexShader.includes(token), `vertex shader missing ${token}`);
  }
  assert.ok(fakeShader.fragmentShader.includes('roughnessFactor = mix(roughnessFactor'));
  assert.ok(fakeShader.fragmentShader.includes('float steep = lpSmooth((vLpSlope - 0.022) / 0.15);'));
  assert.ok(fakeShader.fragmentShader.includes('uniform float uSea;'));
  assert.ok(fakeShader.fragmentShader.includes('diffuseColor.rgb *= lpColor();'));
  assert.ok(!fakeShader.fragmentShader.includes('#include <color_fragment>'));
  assert.ok(fakeShader.fragmentShader.includes('float lpSmooth(float x)'));
  assert.ok(fakeShader.fragmentShader.includes('vec3 lpWaterColor(float depth, float waterLevel)'));
  assert.ok(fakeShader.fragmentShader.includes('0.35 + 0.65 * vLpDensity'));
  assert.ok(fakeShader.fragmentShader.includes(String(PALETTE.deep[0])));
  assert.ok(fakeShader.fragmentShader.includes(String(PALETTE.shoal[2])));

  // TerrainManager material selection: gen2 gets a fresh shader material per
  // revision, gen1 keeps the legacy vertex-colour material, custom wins.
  const group = { add() {}, remove() {} };
  const manager = new TerrainManager({ group, workerCount: 0 });
  manager.setWorld(compiledGen2);
  const gen2MaterialA = manager._pending.material;
  assert.ok(gen2MaterialA instanceof THREE.MeshStandardMaterial);
  assert.notStrictEqual(gen2MaterialA, manager._legacyMaterial);
  assert.equal(typeof gen2MaterialA.onBeforeCompile, 'function');
  assert.equal(gen2MaterialA.userData.lpSea, compiledGen2.sea);
  manager.setWorld(compiledGen2);
  const gen2MaterialB = manager._pending.material;
  assert.notStrictEqual(gen2MaterialB, gen2MaterialA, 'each gen2 revision gets a fresh material');
  manager.setWorld(compiled);
  assert.strictEqual(manager._pending.material, manager._legacyMaterial);
  assert.equal(manager._legacyMaterial.vertexColors, true);
  manager.dispose();

  const custom = new THREE.MeshBasicMaterial({ color: 0x123456 });
  const customManager = new TerrainManager({ group, workerCount: 0, material: custom });
  customManager.setWorld(compiledGen2);
  assert.strictEqual(customManager._pending.material, custom);
  customManager.setWorld(compiled);
  assert.strictEqual(customManager._pending.material, custom);
  customManager.dispose();
});

test('buildTileData is deterministic, does not mutate inputs and accepts cloned descriptors', () => {
  const tile = tileDesc(4, 2, 2, 2);
  const snapshot = structuredClone(tile);
  const first = buildTileData(compiled, tile);
  const second = buildTileData(compiled, tile);
  assert.notStrictEqual(first.positions, second.positions);
  assert.notStrictEqual(first.colors, second.colors);
  assert.notStrictEqual(first.indices, second.indices);
  assert.notStrictEqual(first.normals, second.normals);
  assert.deepEqual(first.positions, second.positions);
  assert.deepEqual(first.colors, second.colors);
  assert.deepEqual(first.indices, second.indices);
  assert.deepEqual(first.normals, second.normals);
  assert.deepEqual(tile, snapshot);

  const cloned = buildTileData(compiled, structuredClone(tile));
  assert.deepEqual(cloned.positions, first.positions);
  assert.deepEqual(cloned.colors, first.colors);
  assert.deepEqual(cloned.indices, first.indices);
  assert.deepEqual(cloned.normals, first.normals);

  assert.throws(() => buildTileData(compiled, null), TypeError);
  assert.throws(() => buildTileData(null, tile), TypeError);
  assert.throws(() => buildTileData(compiled, { ...tile, f: 9 }), RangeError);
});

test('buildTreePatchData returns deterministic tree lists over the 16x16 global lattice', () => {
  assert.equal(TREE_LEVEL, 10);
  assert.equal(TREE_CELLS, 16);
  assert.equal(TREE_GRID, 16384);

  // Locate a level-10 patch containing trees near the forest stroke.
  const uv = [strokeDir[0] / strokeDir[2], strokeDir[1] / strokeDir[2]];
  const n = 2 ** TREE_LEVEL;
  const x0 = Math.floor((uv[0] + 1) * n / 2);
  const y0 = Math.floor((uv[1] + 1) * n / 2);
  let tile = null;
  let data = null;
  for (let dy = -3; dy <= 3 && !tile; dy++) {
    for (let dx = -3; dx <= 3 && !tile; dx++) {
      const candidate = tileDesc(4, TREE_LEVEL, x0 + dx, y0 + dy);
      const candidateData = buildTreePatchData(compiled, candidate);
      if (candidateData.count > 0) {
        tile = candidate;
        data = candidateData;
      }
    }
  }
  assert.ok(tile, 'expected a forest tree patch near the stroke');
  assert.ok(data.count > 0);
  assert.equal(data.trees.length, data.count);

  // Compare against direct treeAt calls in the same cell order.
  const expected = [];
  for (let cy = 0; cy < TREE_CELLS; cy++) {
    for (let cx = 0; cx < TREE_CELLS; cx++) {
      const tree = treeAt(compiled, tile.f, tile.x * TREE_CELLS + cx, tile.y * TREE_CELLS + cy, TREE_GRID);
      if (tree) expected.push({ d: [tree.d[0], tree.d[1], tree.d[2]], h: tree.h, size: tree.size, shade: tree.shade, kind: tree.kind ?? 'fir' });
    }
  }
  assert.deepEqual(data.trees, expected);
  for (const tree of data.trees) {
    assert.deepEqual(Object.keys(tree).sort(), ['d', 'h', 'kind', 'shade', 'size']);
    assert.ok(Array.isArray(tree.d) && tree.d.length === 3);
    assert.ok(Math.abs(Math.hypot(...tree.d) - 1) < 1e-9);
    assert.ok(Number.isFinite(tree.h) && Number.isFinite(tree.size) && Number.isFinite(tree.shade));
    assert.ok(tree.size >= 3.5 && tree.size <= 10.5);
    assert.ok(tree.shade >= 0 && tree.shade <= 1);
    assert.ok(['fir', 'pine', 'broadleaf'].includes(tree.kind));
  }
  assert.deepEqual(data.rocks, [], 'generator 1 patches have no ground props');
  assert.deepEqual(data.bushes, []);

  // Deterministic and fresh objects each call.
  const again = buildTreePatchData(compiled, tile);
  assert.deepEqual(again, data);
  assert.notStrictEqual(again.trees, data.trees);
  assert.notStrictEqual(again.trees[0], data.trees[0]);

  // An empty ocean patch returns an empty list.
  const empty = buildTreePatchData(compiled, tileDesc(4, TREE_LEVEL, 5, 5));
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.trees, []);
  assert.deepEqual(empty.rocks, []);
  assert.deepEqual(empty.bushes, []);

  assert.throws(() => buildTreePatchData(null, tile), TypeError);
  assert.throws(() => buildTreePatchData(compiled, null), TypeError);
  assert.throws(() => buildTreePatchData(compiled, { ...tile, l: TREE_LEVEL - 1 }), RangeError);
  assert.throws(() => buildTreePatchData(compiled, { ...tile, f: 6 }), RangeError);
  assert.throws(() => buildTreePatchData(compiled, { ...tile, x: n }), RangeError);
  assert.throws(() => buildTreePatchData(compiled, { ...tile, y: -1 }), RangeError);
});

test('generator 2 patches scatter deterministic trees, boulders and shrubs from one field sample', () => {
  const gen2Forest = compileWorld({ ...fixtureWorld, generator: 2, name: 'Gen2 scatter fixture' });
  const uv = [strokeDir[0] / strokeDir[2], strokeDir[1] / strokeDir[2]];
  const n = 2 ** TREE_LEVEL;
  const x0 = Math.floor((uv[0] + 1) * n / 2);
  const y0 = Math.floor((uv[1] + 1) * n / 2);
  let trees = 0, rocks = 0, bushes = 0, seenPatch = null;
  for (let dy = -4; dy <= 4; dy++) {
    for (let dx = -4; dx <= 4; dx++) {
      const tile = tileDesc(4, TREE_LEVEL, x0 + dx, y0 + dy);
      const data = buildTreePatchData(gen2Forest, tile);
      if (data.count + data.rocks.length + data.bushes.length > 0 && !seenPatch) seenPatch = { tile, data };
      trees += data.trees.length;
      rocks += data.rocks.length;
      bushes += data.bushes.length;
      for (const t of data.trees) assert.ok(['fir', 'pine', 'broadleaf'].includes(t.kind));
      for (const prop of [...data.rocks, ...data.bushes]) {
        assert.deepEqual(Object.keys(prop).sort(), ['d', 'h', 'shade', 'size']);
        assert.ok(Math.abs(Math.hypot(...prop.d) - 1) < 1e-9);
        assert.ok(prop.size > 0 && prop.size < 5);
      }
    }
  }
  assert.ok(trees > 0, 'expected gen2 forest trees around the stroke');
  assert.ok(rocks + bushes > 0, 'expected scattered boulders/shrubs around the stroke');
  assert.ok(seenPatch);
  const again = buildTreePatchData(gen2Forest, seenPatch.tile);
  assert.deepEqual(again, seenPatch.data, 'scatter patches are deterministic');
});

test('createTileBounds is conservative for sampled points inside a tile', () => {
  const rand = makeRandom(1234);
  const tiles = [
    tileDesc(4, 0, 0, 0),
    tileDesc(4, 2, 2, 2),
    tileDesc(0, 4, 5, 9),
    tileDesc(2, 7, 128, 100),
  ];
  for (const tile of tiles) {
    const bounds = createTileBounds(tile);
    assert.equal(bounds.centerDir.length, 3);
    assert.equal(bounds.corners.length, 4);
    const centerDir = unitOf(tile.d);
    let maxCorner = 0;
    for (const corner of bounds.corners) {
      const angle = angleBetween(centerDir, corner);
      if (angle > maxCorner) maxCorner = angle;
    }
    assert.ok(Math.abs(bounds.angularRadius - (maxCorner + 1e-6)) < 1e-9);

    const samples = [
      ...bounds.corners,
      faceDirection(tile.f, tile.u + tile.size / 2, tile.v),
      faceDirection(tile.f, tile.u + tile.size / 2, tile.v + tile.size),
      faceDirection(tile.f, tile.u, tile.v + tile.size / 2),
      faceDirection(tile.f, tile.u + tile.size, tile.v + tile.size / 2),
    ];
    for (let i = 0; i < 300; i++) {
      const uu = tile.u + tile.size * (0.001 + 0.998 * rand());
      const vv = tile.v + tile.size * (0.001 + 0.998 * rand());
      samples.push(faceDirection(tile.f, uu, vv));
    }
    for (const sample of samples) {
      assert.ok(angleBetween(centerDir, sample) <= bounds.angularRadius + 1e-12);
    }
  }
  assert.throws(() => createTileBounds(null), TypeError);
  assert.throws(() => createTileBounds({}), TypeError);
});

test('tilesIntersectCaps catches every cap that touches sampled tile directions', () => {
  const rand = makeRandom(987654321);
  const tiles = [
    tileDesc(4, 0, 0, 0),
    tileDesc(4, 2, 2, 2),
    tileDesc(4, 4, 9, 9),
    tileDesc(4, 6, 40, 36),
    tileDesc(0, 4, 5, 9),
    tileDesc(2, 7, 128, 100),
  ];
  const radii = [300, 900, 2500, 8000, 22000, 55000];
  for (const tile of tiles) {
    const samples = [];
    for (let y = 0; y <= 4; y++) {
      for (let x = 0; x <= 4; x++) {
        const uu = tile.u + tile.size * (x / 4);
        const vv = tile.v + tile.size * (y / 4);
        samples.push(faceDirection(tile.f, uu, vv));
      }
    }
    for (let i = 0; i < 300; i++) {
      const uu = tile.u + tile.size * rand();
      const vv = tile.v + tile.size * rand();
      samples.push(faceDirection(tile.f, uu, vv));
    }
    const bounds = createTileBounds(tile);

    // Any cap centred on a tile direction must hit the tile.
    for (const sample of samples) {
      assert.equal(tilesIntersectCaps(tile, [{ d: sample, r: 300 }]), true);
      // Scaling the cap direction to a non-unit vector must not change the answer.
      assert.equal(tilesIntersectCaps(tile, [{ d: [sample[0] * 3, sample[1] * 3, sample[2] * 3], r: 300 }]), true);
    }

    let bruteHits = 0;
    let libraryHits = 0;
    for (let i = 0; i < 4000; i++) {
      let capDir;
      const pick = rand();
      if (pick < 0.4) {
        capDir = randomUnit(rand);
      } else if (pick < 0.75) {
        const sample = samples[Math.floor(rand() * samples.length)];
        const jitter = (rand() - 0.5) * bounds.angularRadius * 2.5;
        const tangent = randomUnit(rand);
        capDir = unitOf([
          sample[0] + tangent[0] * jitter,
          sample[1] + tangent[1] * jitter,
          sample[2] + tangent[2] * jitter,
        ]);
      } else {
        const sample = samples[Math.floor(rand() * samples.length)];
        capDir = sample;
      }
      const r = rand() < 0.5 ? radii[Math.floor(rand() * radii.length)] : 300 * 183.33 ** rand();
      const cap = { d: capDir, r };
      const bruteHit = samples.some((sample) => angleBetween(sample, capDir) <= r / RADIUS);
      const libraryHit = tilesIntersectCaps(tile, [cap]);
      if (bruteHit) {
        bruteHits++;
        assert.equal(libraryHit, true, `missed cap for ${tile.id} radius ${r}`);
      }
      if (libraryHit) libraryHits++;
    }
    assert.ok(bruteHits > 0);
    assert.ok(libraryHits > 0);
  }

  assert.equal(tilesIntersectCaps(tileDesc(4, 0, 0, 0), []), false);
  assert.equal(tilesIntersectCaps(tileDesc(4, 0, 0, 0), null), false);
  assert.equal(tilesIntersectCaps(tileDesc(4, 2, 2, 2), [{ d: [0, 0, 0], r: 300 }]), false);
  assert.equal(tilesIntersectCaps(tileDesc(4, 2, 2, 2), [{ d: [0, 0, 1], r: NaN }, null]), false);
});

test('tile bounds are tight enough to reuse deep tiles outside a small cap', () => {
  const dirOf = (f, uu, vv) => faceDirection(f, uu, vv);

  // Level 4 and deeper tiles have small angular radii.
  const level4 = tileDesc(4, 4, 9, 9);
  const level8 = tileDesc(4, 8, 128, 128);
  const bounds4 = createTileBounds(level4);
  const bounds8 = createTileBounds(level8);
  assert.ok(bounds4.angularRadius < 0.2);
  assert.ok(bounds8.angularRadius < 0.03);

  // A small cap at one tile's centre misses distant tiles on the same face and on other faces.
  const capAtLevel8 = { d: level8.d, r: 300 };
  assert.equal(tilesIntersectCaps(level8, [capAtLevel8]), true);
  const away8 = tileDesc(4, 8, 140, 140);
  assert.equal(tilesIntersectCaps(away8, [capAtLevel8]), false);
  const otherFace = tileDesc(0, 8, 128, 128);
  assert.equal(tilesIntersectCaps(otherFace, [capAtLevel8]), false);

  // A larger cap on another continent does not dirty a level-4 tile.
  const capFar = { d: tileDesc(0, 4, 9, 9).d, r: 20000 };
  assert.equal(tilesIntersectCaps(level4, [capFar]), false);
  assert.equal(tilesIntersectCaps(level4, [{ d: level4.d, r: 300 }]), true);

  // A cap on a shared corner touches all four tiles that meet there.
  const tile = tileDesc(4, 6, 32, 32);
  const corner = dirOf(4, tile.u + tile.size, tile.v + tile.size);
  const cornerCap = { d: corner, r: 300 };
  for (const [x, y] of [[32, 32], [33, 32], [32, 33], [33, 33]]) {
    assert.equal(tilesIntersectCaps(tileDesc(4, 6, x, y), [cornerCap]), true);
  }
  assert.equal(tilesIntersectCaps(tileDesc(4, 6, 35, 35), [cornerCap]), false);

  // A cap just outside the tile's bounding cap with zero radius must not register.
  const bounds = createTileBounds(tileDesc(4, 4, 9, 9));
  const outside = unitOf([
    bounds.centerDir[0] + Math.cos(0.01) * 0.2,
    bounds.centerDir[1],
    bounds.centerDir[2] - Math.sin(0.01) * 0.2,
  ]);
  const angle = angleBetween(bounds.centerDir, outside);
  const checkCap = { d: outside, r: Math.max(0, (angle - bounds.angularRadius - 1e-3) * RADIUS) };
  assert.equal(tilesIntersectCaps(tileDesc(4, 4, 9, 9), [checkCap]), false);
});

test('worker and terrain modules pass node --check', () => {
  for (const file of [CORE_PATH, WORKER_PATH, MANAGER_PATH, MATERIAL_PATH]) {
    const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
    assert.equal(result.status, 0, `${path.basename(file)} failed --check: ${result.stderr}`);
    assert.equal(result.stderr, '');
  }
});

test('TerrainManager is exported and validates its constructor arguments', () => {
  assert.equal(typeof TerrainManager, 'function');
  assert.throws(() => new TerrainManager(), TypeError);
  assert.throws(() => new TerrainManager({}), TypeError);
  assert.throws(() => new TerrainManager({ group: {} }), TypeError);
  assert.throws(() => new TerrainManager({ group: { add() {} } }), TypeError);

  const added = [];
  const removed = [];
  const group = {
    add(object) {
      added.push(object);
    },
    remove(object) {
      removed.push(object);
    },
  };

  // workerCount 0 exercises the main-thread fallback configuration without Worker in Node.
  const manager = new TerrainManager({ group, workerCount: 0 });
  assert.deepEqual(Object.keys(manager.stats).sort(), [
    'cache',
    'fallback',
    'inFlight',
    'pending',
    'queued',
    'resolved',
    'revision',
    'visible',
    'workers',
  ]);
  assert.deepEqual(manager.stats, {
    visible: 0,
    cache: 0,
    pending: 0,
    resolved: false,
    workers: 0,
    revision: 0,
    fallback: true,
    queued: 0,
    inFlight: 0,
  });
  assert.deepEqual(manager.visibleMeshes(), []);
  assert.equal(manager.onSwap, null);
  assert.throws(() => manager.update(null, 'orbit', { x: 0, y: 0, z: 0 }, 0), TypeError);
  assert.throws(() => manager.setWorld(null), TypeError);
  assert.throws(() => manager.setWorld({}), TypeError);
  manager.dispose();
  manager.dispose(); // idempotent
  assert.equal(manager.stats.visible, 0);
  assert.equal(added.length, 0);
  assert.equal(removed.length, 0);

  // With no global Worker in Node, the default worker factory must fail softly.
  const fallbackManager = new TerrainManager({ group });
  assert.equal(fallbackManager.stats.workers, 0);
  assert.equal(fallbackManager.stats.fallback, true);
  fallbackManager.dispose();
});
