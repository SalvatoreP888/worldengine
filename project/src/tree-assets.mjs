// Procedural low-poly tree assets for generator-2 forests.
//
// Two species share one material and are rendered as instanced merged meshes:
//   conifer  - tapered trunk plus three stacked cone tiers (layered pine silhouette)
//   broadleaf - tapered trunk plus clustered faceted canopy blobs
//
// Vertex colours are baked linear RGB; per-instance colour in game.mjs acts as a
// brightness / hue multiplier near white so a single instanced draw call per
// species covers a whole forest patch with natural variation.
import * as THREE from 'three';

const srgbToLinear = value => {
  const n = value / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};
const lin = (r, g, b) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];

function translation(x, y, z) {
  return new THREE.Matrix4().makeTranslation(x, y, z);
}

function addPart(parts, geometry, color, matrix) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (matrix) g.applyMatrix4(matrix);
  const position = g.getAttribute('position');
  const normal = g.getAttribute('normal');
  const count = position.count;
  parts.push({
    positions: Float32Array.from(position.array.subarray(0, count * 3)),
    normals: Float32Array.from(normal.array.subarray(0, count * 3)),
    colors: (() => {
      const out = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        out[i * 3] = color[0];
        out[i * 3 + 1] = color[1];
        out[i * 3 + 2] = color[2];
      }
      return out;
    })()
  });
  g.dispose();
}

function mergeParts(parts) {
  let vertexCount = 0;
  for (const part of parts) vertexCount += part.positions.length / 3;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  let offset = 0;
  for (const part of parts) {
    positions.set(part.positions, offset);
    normals.set(part.normals, offset);
    colors.set(part.colors, offset);
    offset += part.positions.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = 'LivingPlanetTreeGeometry';
  return geometry;
}

// Tree origin sits at the trunk base (y = 0); nominal height is ~1.05 world
// units before the per-tree scale (tree size in meters) is applied.
export function buildConiferGeometry() {
  const parts = [];
  const bark = lin(106, 82, 60);
  addPart(parts, new THREE.CylinderGeometry(0.034, 0.064, 0.38, 5), bark, translation(0, 0.19, 0));
  const tiers = [
    { radius: 0.235, height: 0.46, y: 0.45, color: lin(34, 80, 46) },
    { radius: 0.176, height: 0.41, y: 0.65, color: lin(45, 98, 55) },
    { radius: 0.116, height: 0.40, y: 0.85, color: lin(60, 114, 64) }
  ];
  for (const tier of tiers) {
    addPart(parts, new THREE.ConeGeometry(tier.radius, tier.height, 7, 1), tier.color, translation(0, tier.y, 0));
  }
  return mergeParts(parts);
}

export function buildBroadleafGeometry() {
  const parts = [];
  const bark = lin(112, 86, 64);
  addPart(parts, new THREE.CylinderGeometry(0.042, 0.076, 0.5, 5), bark, translation(0, 0.25, 0));
  const blobs = [
    { radius: 0.27, x: 0.0, y: 0.74, z: 0.0, color: lin(46, 96, 50) },
    { radius: 0.205, x: -0.16, y: 0.66, z: 0.04, color: lin(64, 118, 58) },
    { radius: 0.215, x: 0.16, y: 0.68, z: -0.04, color: lin(56, 108, 52) },
    { radius: 0.19, x: -0.02, y: 0.9, z: 0.03, color: lin(78, 130, 66) }
  ];
  for (const blob of blobs) {
    const matrix = translation(blob.x, blob.y, blob.z);
    addPart(parts, new THREE.IcosahedronGeometry(blob.radius, 0), blob.color, matrix);
  }
  return mergeParts(parts);
}

let cached = null;

// Returns { conifer, broadleaf, material } reused by every tree patch.
export function getTreeAssets() {
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.93,
    metalness: 0,
    flatShading: true
  });
  material.name = 'LivingPlanetTreeMaterial';
  cached = {
    conifer: buildConiferGeometry(),
    broadleaf: buildBroadleafGeometry(),
    material
  };
  return cached;
}
