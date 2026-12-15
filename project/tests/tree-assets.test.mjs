import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildConiferGeometry, buildBroadleafGeometry, getTreeAssets } from '../src/tree-assets.mjs';

function inspectGeometry(geometry, label) {
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const color = geometry.getAttribute('color');
  assert.ok(position && normal && color, `${label}: missing attributes`);
  assert.equal(position.count, normal.count, `${label}: normal count`);
  assert.equal(position.count, color.count, `${label}: colour count`);
  assert.ok(position.count > 100, `${label}: expected a merged multi-part mesh`);
  for (let i = 0; i < position.count; i++) {
    assert.ok(Number.isFinite(position.getX(i)) && Number.isFinite(position.getY(i)) && Number.isFinite(position.getZ(i)));
    assert.ok(Number.isFinite(color.getX(i)) && color.getX(i) >= 0 && color.getX(i) <= 1);
    assert.ok(Number.isFinite(color.getY(i)) && color.getY(i) >= 0 && color.getY(i) <= 1);
    assert.ok(Number.isFinite(color.getZ(i)) && color.getZ(i) >= 0 && color.getZ(i) <= 1);
    const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i));
    assert.ok(Math.abs(length - 1) < 1e-3, `${label}: unit normal expected`);
  }
  geometry.computeBoundingBox();
  const box = geometry.boundingBox;
  assert.ok(box.min.y > -0.02 && box.max.y > 0.95 && box.max.y < 1.2, `${label}: tree height should be about one normalised unit, got ${box.min.y}..${box.max.y}`);
  assert.ok(box.max.x - box.min.x < 0.9 && box.max.z - box.min.z < 0.9, `${label}: crown should stay compact`);
  // The trunk base sits at the origin and the merged mesh covers trunk + crown.
  assert.ok(box.min.y < 0.05, `${label}: geometry origin should be the trunk base`);
  return geometry;
}

test('procedural conifer asset is a merged, vertex-coloured low-poly tree', () => {
  const geometry = inspectGeometry(buildConiferGeometry(), 'conifer');
  const color = geometry.getAttribute('color');
  let greenVertices = 0, brownVertices = 0;
  for (let i = 0; i < color.count; i++) {
    const r = color.getX(i), g = color.getY(i), b = color.getZ(i);
    if (g > r * 1.15 && g > b * 1.15) greenVertices++;
    if (r > g * 1.1 && g > b) brownVertices++;
  }
  assert.ok(greenVertices > color.count * 0.6, 'foliage should dominate');
  assert.ok(brownVertices > 0, 'trunk should carry bark colour');
});

test('procedural broadleaf asset is a merged, vertex-coloured low-poly tree', () => {
  const geometry = inspectGeometry(buildBroadleafGeometry(), 'broadleaf');
  const color = geometry.getAttribute('color');
  let greenVertices = 0;
  for (let i = 0; i < color.count; i++) {
    if (color.getY(i) > color.getX(i) * 1.1 && color.getY(i) > color.getZ(i) * 1.1) greenVertices++;
  }
  assert.ok(greenVertices > color.count * 0.5);
  assert.ok(geometry.getAttribute('position').count < 400, 'broadleaf asset stays low-poly');
});

test('getTreeAssets caches the shared flat-shaded vertex-colour material', () => {
  const a = getTreeAssets();
  const b = getTreeAssets();
  assert.equal(a, b);
  assert.equal(a.material.type, 'MeshStandardMaterial');
  assert.equal(a.material.vertexColors, true);
  assert.equal(a.material.flatShading, true);
  assert.ok(a.conifer instanceof THREE.BufferGeometry);
  assert.ok(a.broadleaf instanceof THREE.BufferGeometry);
  assert.notEqual(a.conifer, a.broadleaf);
});
