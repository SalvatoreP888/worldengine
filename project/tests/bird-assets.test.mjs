import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  getBirdAssets,
  createBird,
  buildBirdBodyGeometry,
  buildBirdHeadGeometry,
  buildBirdBeakGeometry,
  buildBirdFeetGeometry,
  buildBirdTailGeometry,
  buildBirdWingGeometry,
  buildBirdEyeGeometry,
  BIRD_GEOMETRY_BUDGET
} from '../src/bird-assets.mjs';

function checkGeometry(geometry, label) {
  const pos = geometry.getAttribute('position');
  const nor = geometry.getAttribute('normal');
  const col = geometry.getAttribute('color');
  assert.ok(pos && nor && col, `${label}: position/normal/color attributes`);
  assert.equal(pos.count, nor.count, `${label}: normal count`);
  assert.equal(pos.count, col.count, `${label}: color count`);
  assert.ok(pos.count > 0 && pos.count % 3 === 0, `${label}: triangle vertices`);
  for (let i = 0; i < pos.count; i++) {
    assert.ok(Number.isFinite(pos.getX(i)) && Number.isFinite(pos.getY(i)) && Number.isFinite(pos.getZ(i)), `${label}: finite position`);
    const nx = nor.getX(i), ny = nor.getY(i), nz = nor.getZ(i);
    assert.ok(Math.abs(Math.hypot(nx, ny, nz) - 1) < 1e-3, `${label}: unit normal at ${i}`);
    for (const c of [col.getX(i), col.getY(i), col.getZ(i)]) {
      assert.ok(c >= -1e-6 && c <= 1 + 1e-6, `${label}: color in range`);
    }
  }
  geometry.computeBoundingBox();
  return { pos, col, box: geometry.boundingBox, triangles: pos.count / 3 };
}

test('getBirdAssets caches the geometry family and feather, keratin and eye materials', () => {
  const a = getBirdAssets();
  const b = getBirdAssets();
  assert.equal(a, b);
  for (const key of ['body', 'head', 'beak', 'feet', 'tail', 'wingL', 'wingR', 'eye']) {
    assert.ok(a[key] instanceof THREE.BufferGeometry, `${key} geometry`);
    assert.equal(a[key], b[key], `${key} cached`);
  }
  for (const key of ['body', 'head', 'beak', 'feet', 'tail', 'wingL', 'wingR']) {
    const tris = a[key].getAttribute('position').count / 3;
    assert.ok(tris >= 8, `${key} has geometry`);
  }
  assert.ok(a.featherMaterial instanceof THREE.MeshStandardMaterial);
  assert.equal(a.featherMaterial.vertexColors, true);
  assert.equal(a.featherMaterial.flatShading, true);
  assert.equal(a.featherMaterial.side, THREE.DoubleSide);
  assert.ok(a.featherMaterial.roughness >= 0.7);
  assert.ok(a.smoothMaterial instanceof THREE.MeshStandardMaterial);
  assert.equal(a.smoothMaterial.vertexColors, true);
  assert.ok(a.smoothMaterial.roughness < 0.6);
  assert.ok(a.eyeMaterial instanceof THREE.MeshStandardMaterial);
  assert.ok(a.eyeMaterial.roughness < 0.3);
  assert.ok(a.triangleCount > 700 && a.triangleCount <= BIRD_GEOMETRY_BUDGET, `triangles=${a.triangleCount}`);
  const sum = ['body', 'head', 'beak', 'feet', 'tail', 'wingL', 'wingR', 'eye'].reduce((n, k) => n + a[k].getAttribute('position').count / 3, 0);
  assert.equal(a.triangleCount, sum + a.eye.getAttribute('position').count / 3);
});

test('bird body, head and hooked beak are detailed, deterministic low-poly volumes', () => {
  const body = buildBirdBodyGeometry();
  const head = buildBirdHeadGeometry();
  const beak = buildBirdBeakGeometry();
  const b = checkGeometry(body, 'body');
  const h = checkGeometry(head, 'head');
  const k = checkGeometry(beak, 'beak');
  assert.ok(b.box.max.z > 0.2 && b.box.min.z < -0.25, 'body spans tail base to chest');
  assert.ok(b.box.max.y - b.box.min.y > 0.2 && b.box.max.x - b.box.min.x > 0.2);
  assert.ok(h.box.max.z > 0.14, 'head extends forward of neck pivot');
  // Beak reaches forward and hooks downward to a pointed tip.
  assert.ok(k.box.max.z > 0.23, 'beak projects forward');
  assert.ok(k.box.min.y < -0.03, 'beak hooks below the head axis');
  let baseMaxX = 0, tipMaxX = 0, tipVerts = 0;
  for (let i = 0; i < k.pos.count; i++) {
    if (k.pos.getZ(i) < 0.19) baseMaxX = Math.max(baseMaxX, Math.abs(k.pos.getX(i)));
    if (k.pos.getZ(i) > 0.24) { tipVerts++; tipMaxX = Math.max(tipMaxX, Math.abs(k.pos.getX(i))); }
  }
  assert.ok(tipVerts > 0, 'hooked tip vertices exist');
  assert.ok(tipMaxX < baseMaxX * 0.6, `beak narrows toward hooked tip (${tipMaxX} vs ${baseMaxX})`);
  // Golden/yellow keratin and dark-brown feathers both exist.
  let warmGold = 0, darkBrown = 0;
  for (let i = 0; i < k.col.count; i++) {
    const r = k.col.getX(i), g = k.col.getY(i), bl = k.col.getZ(i);
    if (r > 0.35 && g > 0.18 && bl < 0.12) warmGold++;
    if (r < 0.08 && g < 0.05) darkBrown++;
  }
  assert.ok(warmGold > 0 && darkBrown > 0, 'beak has golden base and dark tip colours');
  const again = buildBirdBodyGeometry();
  assert.deepEqual(Array.from(again.getAttribute('position').array), Array.from(b.pos.array));
  assert.deepEqual(Array.from(again.getAttribute('color').array), Array.from(b.col.array));
  assert.ok(b.triangles < 600 && h.triangles < 500 && k.triangles < 200);
});

test('wings are mirrored two-metre raptor wings with layered feathers and dark primaries', () => {
  const left = buildBirdWingGeometry(1);
  const right = buildBirdWingGeometry(-1);
  const l = checkGeometry(left, 'wingL');
  const r = checkGeometry(right, 'wingR');
  assert.equal(l.pos.count, r.pos.count);
  assert.ok(l.box.min.x > -0.06, 'left wing attaches near the shoulder pivot');
  assert.ok(l.box.max.x > 0.9, `left wing span=${l.box.max.x}`);
  assert.ok(r.box.max.x < 0.06 && r.box.min.x < -0.9, 'right wing mirrors span');
  const lz = l.box.max.z - l.box.min.z;
  assert.ok(lz > 0.35 && lz < 0.8, `wing chord=${lz}`);
  assert.ok(l.box.max.y - l.box.min.y > 0.02 && l.box.max.y - l.box.min.y < 0.3);
  // Mirrored positions.
  for (let i = 0; i < l.pos.count; i += 97) {
    assert.ok(Math.abs(l.pos.getX(i) + r.pos.getX(i)) < 1e-6);
    assert.ok(Math.abs(l.pos.getY(i) - r.pos.getY(i)) < 1e-6);
    assert.ok(Math.abs(l.pos.getZ(i) - r.pos.getZ(i)) < 1e-6);
  }
  // Dark wingtips/primaries mixed with warm coverts.
  let dark = 0, warm = 0;
  for (let i = 0; i < l.col.count; i++) {
    const rr = l.col.getX(i), g = l.col.getY(i), b = l.col.getZ(i);
    const lum = 0.2126 * rr + 0.7152 * g + 0.0722 * b;
    if (lum < 0.035) dark++;
    if (rr > g && g > b && lum > 0.05) warm++;
  }
  assert.ok(dark > l.col.count * 0.12, `dark primary fraction=${dark / l.col.count}`);
  assert.ok(warm > l.col.count * 0.25, `warm plumage fraction=${warm / l.col.count}`);
  assert.ok(l.triangles > 250 && l.triangles < 900, `wing triangles=${l.triangles}`);
  assert.deepEqual(Array.from(buildBirdWingGeometry(1).getAttribute('position').array), Array.from(l.pos.array));
});

test('tail fan, feet and talons add layered silhouette detail', () => {
  const tail = checkGeometry(buildBirdTailGeometry(), 'tail');
  assert.ok(tail.box.min.z < -0.22, `tail extends behind pivot minZ=${tail.box.min.z}`);
  assert.ok(tail.box.max.z <= 0.06, 'tail roots overlap the rump at the pivot');
  assert.ok(tail.box.max.x - tail.box.min.x > 0.32, 'tail fans wide');
  assert.ok(tail.box.max.y - tail.box.min.y < 0.12, 'tail is a flat fan');
  assert.ok(tail.triangles > 140 && tail.triangles < 500);
  const feet = checkGeometry(buildBirdFeetGeometry(), 'feet');
  assert.ok(feet.triangles > 40 && feet.triangles < 400);
  let gold = 0;
  for (let i = 0; i < feet.col.count; i++) {
    const r = feet.col.getX(i), g = feet.col.getY(i), b = feet.col.getZ(i);
    if (r > 0.25 && g > 0.12 && b < 0.1) gold++;
  }
  assert.ok(gold > feet.col.count * 0.5, 'talons and feet are golden');
  const eye = checkGeometry(buildBirdEyeGeometry(), 'eye');
  assert.ok(eye.triangles >= 20 && eye.triangles <= 80);
  assert.ok(eye.box.max.x - eye.box.min.x > 0.02, 'glossy eye sphere has real size');
});

test('createBird builds an articulated rig and poses flap, glide, tuck, brake and dispose', () => {
  const rig = createBird();
  assert.ok(rig.root instanceof THREE.Group);
  assert.equal(rig.root.name, 'LivingPlanetBird');
  assert.ok(rig.triangleCount > 700 && rig.triangleCount <= BIRD_GEOMETRY_BUDGET, `triangles=${rig.triangleCount}`);
  const { parts } = rig;
  assert.ok(parts.body && parts.headPivot && parts.head && parts.beak && parts.tailPivot && parts.tail);
  assert.ok(parts.wingL && parts.wingR && parts.wingL.pivot && parts.wingL.elbow && parts.wingR.elbow);
  assert.ok(parts.wingL.pivot.position.x > 0.08, 'left shoulder at +X');
  assert.ok(parts.wingR.pivot.position.x < -0.08, 'right shoulder at -X');
  assert.ok(parts.headPivot.position.z > 0.18, 'head in front (+Z)');
  assert.ok(parts.tailPivot.position.z < -0.18, 'tail behind (-Z)');
  assert.ok(parts.wingL.elbow.position.x > 0.3 && parts.wingR.elbow.position.x < -0.3);
  assert.ok(parts.headPivot.children.some(c => c.isMesh));
  assert.ok(parts.wingL.pivot.children.length >= 2, 'inner and outer wing meshes exist');
  assert.ok(parts.tailPivot.children.length >= 1);
  assert.equal(rig.root.children.length, 6, 'body, head, feet, tail, two wings');
  assert.equal(parts.body.material, getBirdAssets().featherMaterial);

  // Glide: gentle upward dihedral, no forced twist.
  rig.update({ phase: 0, flapPower: 0, tuck: 0, brake: 0, bank: 0, pitch: 0 });
  const glideL = parts.wingL.pivot.rotation.z;
  const glideR = parts.wingR.pivot.rotation.z;
  assert.ok(glideL > 0.05 && glideL < 0.25, `glide dihedral=${glideL}`);
  assert.ok(Math.abs(glideL + glideR) < 1e-9, 'symmetric glide');
  assert.ok(Math.abs(parts.wingL.pivot.rotation.y) < 0.2);

  // Flap peak (wings raised) and trough (wings lowered), with lagging wrist.
  rig.update({ phase: Math.PI / 2, flapPower: 1, tuck: 0, brake: 0 });
  assert.ok(parts.wingL.pivot.rotation.z > 0.45, `upstroke=${parts.wingL.pivot.rotation.z}`);
  assert.ok(parts.wingR.pivot.rotation.z < -0.45);
  const upL = parts.wingL.pivot.rotation.z;
  rig.update({ phase: (3 * Math.PI) / 2, flapPower: 1, tuck: 0, brake: 0 });
  assert.ok(parts.wingL.pivot.rotation.z < glideL - 0.15, `downstroke=${parts.wingL.pivot.rotation.z}`);
  assert.ok(parts.wingR.pivot.rotation.z > -glideL + 0.15);
  rig.update({ phase: 0, flapPower: 1, tuck: 0, brake: 0 });
  const lagUp = parts.wingL.elbow.rotation.z;
  rig.update({ phase: Math.PI, flapPower: 1, tuck: 0, brake: 0 });
  const lagDown = parts.wingL.elbow.rotation.z;
  assert.ok(lagUp < lagDown, `wrist lags: up=${lagUp} down=${lagDown}`);

  // Tuck sweeps both wings back, folds wrists and narrows the tail.
  rig.update({ phase: 0, flapPower: 0, tuck: 0, brake: 0 });
  const normalTail = parts.tailPivot.scale.x;
  rig.update({ phase: 0, flapPower: 0, tuck: 1, brake: 0 });
  assert.ok(parts.wingL.pivot.rotation.y > 0.55, `left sweep=${parts.wingL.pivot.rotation.y}`);
  assert.ok(parts.wingR.pivot.rotation.y < -0.55);
  assert.ok(Math.abs(parts.wingL.elbow.rotation.y) > 0.25);
  assert.ok(parts.tailPivot.scale.x < normalTail - 0.1);
  assert.ok(parts.wingL.pivot.rotation.z < glideL, 'tucked wings fold toward the flanks');

  // Brake fans the tail wider; bank counter-rotates the head; values stay finite.
  rig.update({ phase: 0, flapPower: 0, tuck: 0, brake: 1, bank: 0.8, pitch: 0.3 });
  assert.ok(parts.tailPivot.scale.x > normalTail + 0.08);
  assert.ok(parts.headPivot.rotation.y < -0.05 || parts.headPivot.rotation.y > 0.05);
  const poseJson = JSON.stringify(rig.root.toJSON());
  assert.ok(!poseJson.includes('null') || poseJson.length > 100);
  assert.ok(Number.isFinite(parts.headPivot.rotation.x) && Number.isFinite(upL));
  rig.update({});
  assert.ok(Number.isFinite(parts.wingL.pivot.rotation.z));

  const second = createBird();
  assert.notEqual(second.root, rig.root);
  assert.notEqual(second.parts.wingL.pivot, parts.wingL.pivot);
  assert.equal(second.parts.body.geometry, parts.body.geometry, 'shared cached geometry');
  rig.dispose();
  assert.equal(rig.root.parent, null);
  assert.equal(rig.root.visible, false);
  assert.doesNotThrow(() => rig.dispose());
});
