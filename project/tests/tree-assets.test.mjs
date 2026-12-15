import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  getTreeAssets, buildFirGeometry, buildPineGeometry, buildBroadleafGeometry,
  buildBushGeometry, buildRockGeometry, buildConiferGeometry,
} from '../src/tree-assets.mjs';

function inspectGeometry(geometry, label, { minVerts = 120, maxVerts = 900 } = {}) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const color = geometry.getAttribute('color');
  assert.ok(position && normal && color, `${label}: missing attributes`);
  assert.equal(position.count, normal.count, `${label}: normal count`);
  assert.equal(position.count, color.count, `${label}: colour count`);
  assert.equal(position.count % 3, 0, `${label}: non-indexed triangle soup`);
  assert.ok(position.count >= minVerts && position.count <= maxVerts, `${label}: vertex count ${position.count} outside [${minVerts}, ${maxVerts}]`);
  for (let i = 0; i < position.count; i++) {
    assert.ok(Number.isFinite(position.getX(i)) && Number.isFinite(position.getY(i)) && Number.isFinite(position.getZ(i)));
    for (const channel of ['getX', 'getY', 'getZ']) {
      const v = color[channel](i);
      assert.ok(Number.isFinite(v) && v >= 0 && v <= 1, `${label}: colour out of range at ${i}`);
    }
    const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
    assert.ok(Math.abs(length - 1) < 1e-3, `${label}: unit normal expected at ${i}, got ${length}`);
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  return { box, position, color, height: box.max.y - box.min.y, width: box.max.x - box.min.x, depth: box.max.z - box.min.z };
}

function countColors(color) {
  let green = 0, brown = 0, grey = 0;
  for (let i = 0; i < color.count; i++) {
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    if (g > r * 1.10 && g > b * 1.10) green++;
    if (r > g * 1.10 && g > b * 1.05) brown++;
    if (Math.abs(r - g) < 0.06 && Math.abs(g - b) < 0.09 && r > 0.05) grey++;
  }
  return { green, brown, grey, total: color.count };
}

test('fir asset is a layered, drooping-whorl conifer with bark trunk and spire', () => {
  const geometry = buildFirGeometry();
  const info = inspectGeometry(geometry, 'fir', { minVerts: 260, maxVerts: 520 });
  assert.ok(info.height > 1.05 && info.height < 1.35, `fir height ${info.height}`);
  assert.ok(info.box.min.y > -0.02 && info.box.min.y < 0.06, 'trunk base near origin');
  assert.ok(info.width < 0.95 && info.depth < 0.95, 'fir crown compact');
  const counts = countColors(info.color);
  assert.ok(counts.green > counts.total * 0.6, 'foliage dominates');
  assert.ok(counts.brown > 0, 'bark colour present');
  const again = buildFirGeometry();
  assert.deepEqual(Array.from(again.getAttribute('position').array), Array.from(info.position.array), 'fir geometry deterministic');
});

test('pine asset has a curved stem and flat umbrella pads distinct from the fir', () => {
  const pine = inspectGeometry(buildPineGeometry(), 'pine', { minVerts: 240, maxVerts: 520 });
  assert.ok(pine.height > 1.0 && pine.height < 1.35, `pine height ${pine.height}`);
  assert.ok(pine.box.min.y > -0.02 && pine.box.min.y < 0.06);
  const fir = inspectGeometry(buildFirGeometry(), 'fir');
  assert.notEqual(pine.position.count, fir.position.count, 'species have distinct geometry');
  // Upper half should hold the crown pads while the lower trunk stays thin.
  let topVerts = 0, bottomVerts = 0;
  for (let i = 0; i < pine.position.count; i++) {
    const y = pine.position.getY(i);
    if (y > 0.72) topVerts++; else if (y < 0.4) bottomVerts++;
  }
  assert.ok(topVerts > bottomVerts * 2, 'most foliage vertices belong to the upper crown pads');
  const counts = countColors(pine.color);
  assert.ok(counts.green > counts.total * 0.55, 'pine foliage dominant');
});

test('broadleaf asset has a forked trunk and clustered canopy lobes', () => {
  const info = inspectGeometry(buildBroadleafGeometry(), 'broadleaf', { minVerts: 320, maxVerts: 700 });
  assert.ok(info.height > 1.0 && info.height < 1.35, `broadleaf height ${info.height}`);
  assert.ok(info.width > 0.55 && info.width < 1.05, `broadleaf crown width ${info.width}`);
  assert.ok(info.box.min.y > -0.02 && info.box.min.y < 0.06);
  const counts = countColors(info.color);
  assert.ok(counts.green > counts.total * 0.5, 'leaf lobes dominate');
  assert.ok(counts.brown > 0, 'trunk and branch colours present');
});

test('bush and rock ground-prop assets are compact deterministic low-poly meshes', () => {
  const bush = inspectGeometry(buildBushGeometry(), 'bush', { minVerts: 180, maxVerts: 360 });
  assert.ok(bush.height > 0.25 && bush.height < 0.55, `bush height ${bush.height}`);
  assert.ok(bush.width < 0.75);
  assert.ok(countColors(bush.color).green > bush.color.count * 0.6);

  const rock = inspectGeometry(buildRockGeometry(), 'rock', { minVerts: 120, maxVerts: 300 });
  assert.ok(rock.height > 0.28 && rock.height < 0.7, `rock height ${rock.height}`);
  assert.ok(rock.width > 0.55 && rock.width < 1.4, `rock width ${rock.width}`);
  const rockCounts = countColors(rock.color);
  assert.ok(rockCounts.grey > rock.color.count * 0.55, 'stone-grey vertex colours dominate');
  const again = buildRockGeometry();
  assert.deepEqual(Array.from(again.getAttribute('position').array), Array.from(rock.position.array), 'rock geometry deterministic');
});

test('getTreeAssets caches the rebuilt asset family and shared flat-shaded material', () => {
  const a = getTreeAssets();
  const b = getTreeAssets();
  assert.equal(a, b);
  assert.equal(a.material.type, 'MeshStandardMaterial');
  assert.equal(a.material.vertexColors, true);
  assert.equal(a.material.flatShading, true);
  for (const key of ['fir', 'pine', 'broadleaf', 'bush', 'rock']) {
    assert.ok(a[key] instanceof THREE.BufferGeometry, `${key} geometry present`);
  }
  assert.equal(buildConiferGeometry, buildFirGeometry, 'legacy alias points at the fir builder');
  assert.notEqual(a.fir, a.pine);
  assert.notEqual(a.broadleaf, a.bush);
});
