// Procedural low-poly vegetation and ground-prop asset library (rebuilt v0.4.0).
//
// Every asset is generated deterministically from code at startup, merged into one
// vertex-coloured, non-indexed BufferGeometry and rendered through a single shared
// flat-shaded MeshStandardMaterial. Forest patches instance them:
//
//   fir       alpine spruce/fir: flared bark trunk + six drooping jagged bough whorls + spire
//   pine      warm-climate pine: gently curved trunk, bare lower stem, flat umbrella crown pads
//   broadleaf temperate hardwood: flared trunk, visible forked branches, five cloud-like canopy lobes
//   bush      low clustered shrub blobs
//   rock      pair of faceted, mossy-warm boulders
//
// Vertex colours are baked linear RGB with height-based shading and deterministic
// per-vertex variation; per-instance tint in game.mjs multiplies them near white for
// natural hue/brightness variety without extra draw calls. Placeholder geometry is
// never generated at runtime from Math.random(): all shapes are reproducible.
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// colour helpers (sRGB bytes -> linear working space)

const srgbToLinear = value => {
  const n = value / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};
const lin = (r, g, b) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
const scaleColor = (c, f) => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];
const mixColor = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);

// ---------------------------------------------------------------------------
// deterministic hashing for organic jitter (same position -> same offset so
// duplicated non-indexed triangle vertices never separate)

function hashInt(x, y, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(seed | 0, 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function positionRandom(x, y, z, seed, channel) {
  return hashInt(Math.round(x * 1e4), Math.round(y * 1e4), Math.round(z * 1e4), seed + channel * 7919);
}

// ---------------------------------------------------------------------------
// geometry assembly

function transform(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const matrix = new THREE.Matrix4();
  const quaternion = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  matrix.compose(new THREE.Vector3(x, y, z), quaternion, new THREE.Vector3(sx, sy, sz));
  return matrix;
}

function addPart(parts, geometry, colorOrFn, matrix) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
  if (matrix) g.applyMatrix4(matrix);
  const position = g.getAttribute('position');
  const count = position.count;
  const positions = Float32Array.from(position.array.subarray(0, count * 3));
  const colors = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const c = typeof colorOrFn === 'function'
      ? colorOrFn(positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2], i)
      : colorOrFn;
    colors[i * 3] = c[0];
    colors[i * 3 + 1] = c[1];
    colors[i * 3 + 2] = c[2];
  }
  parts.push({ positions, colors });
  g.dispose();
}

function addRawPart(parts, positions, colors) {
  parts.push({ positions: Float32Array.from(positions), colors: Float32Array.from(colors) });
}

function mergeParts(parts, name) {
  let vertexCount = 0;
  for (const part of parts) vertexCount += part.positions.length / 3;
  const positions = new Float32Array(vertexCount * 3);
  const colors = new Float32Array(vertexCount * 3);
  let offset = 0;
  for (const part of parts) {
    positions.set(part.positions, offset);
    colors.set(part.colors, offset);
    offset += part.positions.length;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  // Non-indexed geometry: computeVertexNormals yields crisp per-facet normals.
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = name;
  return geometry;
}

// Low-poly leaf cluster: faceted icosahedron with deterministic irregular swelling
// and a dark-under / bright-top vertex colour gradient.
function addBlob(parts, {
  center, radius, squash = [1, 1, 1], rotation = [0, 0, 0], dark, light,
  jitter = 0.2, seed = 1, detail = 0,
}) {
  const geometry = new THREE.IcosahedronGeometry(radius, detail);
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
    const [rx, ry, rz] = [0, 1, 2].map(c => positionRandom(x, y, z, seed, c));
    const swell = 1 + (rx - 0.5) * 2 * jitter;
    position.setXYZ(i,
      x * swell + (ry - 0.5) * radius * jitter * 0.55,
      y * (1 + (ry - 0.5) * 2 * jitter * 0.85) + (rz - 0.5) * radius * jitter * 0.4,
      z * swell + (rz - 0.5) * radius * jitter * 0.55
    );
  }
  geometry.computeVertexNormals();
  const topY = center[1] + radius * squash[1];
  const bottomY = center[1] - radius * squash[1];
  const colorFn = (x, y, z) => {
    const t = clamp01((y - bottomY) / Math.max(1e-6, topY - bottomY));
    const mottling = 0.9 + positionRandom(x, y, z, seed, 5) * 0.22;
    return scaleColor(mixColor(dark, light, Math.pow(t, 0.85)), mottling);
  };
  const matrix = transform(center[0], center[1], center[2], rotation[0], rotation[1], rotation[2], squash[0], squash[1], squash[2]);
  addPart(parts, geometry, colorFn, matrix);
  geometry.dispose();
}

// Tapered open tube between two points (trunks, stems, branches).
function addBranch(parts, from, to, r0, r1, sides, colorBottom, colorTop) {
  const a = new THREE.Vector3(...from);
  const b = new THREE.Vector3(...to);
  const delta = b.clone().sub(a);
  const length = delta.length();
  if (length < 1e-6) return;
  const geometry = new THREE.CylinderGeometry(r1, r0, length, sides, 1, true);
  geometry.translate(0, length / 2, 0);
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.clone().normalize());
  const matrix = new THREE.Matrix4().compose(a, quaternion, new THREE.Vector3(1, 1, 1));
  const colorFn = (x, y, z) => {
    const t = clamp01((y - a.y) / Math.max(1e-6, length));
    return mixColor(colorBottom, colorTop, t);
  };
  addPart(parts, geometry, colorFn, matrix);
  geometry.dispose();
}

// One star-shaped, slightly drooping bough skirt for conifers: apex, alternating
// long/short jagged tips and a closed underside. 2 * tips triangles.
function addBoughWhorl(parts, {
  y, radius, height, droop, tips, phase, seed, inner, tip, shade = 1,
}) {
  const positions = [];
  const colors = [];
  const apex = [0, y + height, 0];
  const apexColor = scaleColor(inner, 0.74 * shade);
  const undersideCenter = [0, y - droop * 0.5, 0];
  const undersideColor = scaleColor(inner, 0.56 * shade);
  const ring = [];
  for (let i = 0; i < tips; i++) {
    const angle = phase + (i / tips) * Math.PI * 2 + (positionRandom(i, seed, 1, seed, 2) - 0.5) * 0.24;
    const long = i % 2 === 0;
    const reach = radius * (long ? 1.0 : 0.80) * (0.86 + positionRandom(i, seed, 2, seed, 3) * 0.30);
    const sag = droop * (long ? 1.0 : 0.72) * (0.7 + positionRandom(i, seed, 3, seed, 4) * 0.65);
    const tipColor = scaleColor(mixColor(inner, tip, long ? 0.62 : 0.44), (0.88 + positionRandom(i, seed, 4, seed, 5) * 0.26) * shade);
    ring.push({ p: [Math.cos(angle) * reach, y - sag, Math.sin(angle) * reach], c: tipColor });
  }
  for (let i = 0; i < tips; i++) {
    const p = ring[i], q = ring[(i + 1) % tips];
    // Upper surface faces outward/up; underside closes the skirt for view from below.
    positions.push(...apex, ...q.p, ...p.p);
    colors.push(...apexColor, ...q.c, ...p.c);
    positions.push(...undersideCenter, ...p.p, ...q.p);
    colors.push(...undersideColor, ...p.c, ...q.c);
  }
  addRawPart(parts, positions, colors);
}

// ---------------------------------------------------------------------------
// species builders

export function buildFirGeometry() {
  const parts = [];
  const barkDark = lin(82, 64, 48);
  const barkLight = lin(122, 96, 70);
  // Root flare + main trunk.
  addBranch(parts, [0, 0, 0], [0, 0.16, 0], 0.125, 0.088, 6, scaleColor(barkDark, 0.9), barkDark);
  addBranch(parts, [0, 0.12, 0], [0.01, 0.99, 0.005], 0.086, 0.04, 6, barkDark, barkLight);

  const tierSpecs = [
    { y: 0.24, radius: 0.305, height: 0.20, droop: 0.115, tips: 9, phase: 0.15 },
    { y: 0.39, radius: 0.272, height: 0.185, droop: 0.10, tips: 9, phase: 0.62 },
    { y: 0.53, radius: 0.228, height: 0.17, droop: 0.085, tips: 8, phase: 0.28 },
    { y: 0.665, radius: 0.178, height: 0.16, droop: 0.07, tips: 8, phase: 0.75 },
    { y: 0.795, radius: 0.128, height: 0.155, droop: 0.052, tips: 7, phase: 0.40 },
    { y: 0.915, radius: 0.078, height: 0.17, droop: 0.032, tips: 6, phase: 0.90 },
    { y: 1.015, radius: 0.034, height: 0.18, droop: 0.014, tips: 5, phase: 0.10 },
  ];
  for (let t = 0; t < tierSpecs.length; t++) {
    const level = t / (tierSpecs.length - 1);
    const inner = mixColor(lin(28, 66, 44), lin(48, 98, 56), level);
    const tip = mixColor(lin(70, 112, 66), lin(108, 146, 82), level);
    addBoughWhorl(parts, {
      ...tierSpecs[t],
      seed: 310 + t * 37,
      inner, tip,
      shade: 0.92 + level * 0.16,
    });
  }
  return mergeParts(parts, 'LivingPlanetFir');
}

export function buildPineGeometry() {
  const parts = [];
  const barkDark = lin(74, 54, 42);
  const barkMid = lin(128, 86, 58);
  const barkLight = lin(162, 112, 72);
  // Gently curved stem in three segments.
  addBranch(parts, [0, 0, 0], [0.006, 0.30, 0.004], 0.105, 0.078, 5, scaleColor(barkDark, 0.9), barkDark);
  addBranch(parts, [0.006, 0.30, 0.004], [0.028, 0.62, -0.01], 0.078, 0.056, 5, barkDark, barkMid);
  addBranch(parts, [0.028, 0.62, -0.01], [-0.006, 0.92, 0.01], 0.056, 0.034, 5, barkMid, barkLight);

  const dark = lin(34, 74, 48);
  const light = lin(92, 126, 74);
  const bright = lin(118, 144, 82);
  const pads = [
    { center: [0.02, 0.86, 0.01], radius: 0.255, squash: [1.05, 0.46, 1.0], seed: 601, tone: 0 },
    { center: [-0.19, 0.91, -0.05], radius: 0.205, squash: [1.02, 0.5, 0.98], seed: 602, tone: 0.45 },
    { center: [0.235, 0.95, 0.05], radius: 0.195, squash: [1.04, 0.48, 1.0], seed: 603, tone: 0.3 },
    { center: [-0.01, 1.075, 0.02], radius: 0.175, squash: [1.0, 0.52, 1.0], seed: 604, tone: 0.85 },
  ];
  // Two visible supporting limbs under the widest pads.
  addBranch(parts, [0.02, 0.66, 0.0], [-0.15, 0.85, -0.04], 0.032, 0.016, 4, barkMid, barkLight);
  addBranch(parts, [0.022, 0.72, 0.0], [0.20, 0.89, 0.04], 0.028, 0.014, 4, barkMid, barkLight);
  for (const pad of pads) {
    addBlob(parts, {
      center: pad.center, radius: pad.radius, squash: pad.squash,
      rotation: [0, pad.seed * 1.3, 0], dark, light: mixColor(light, bright, pad.tone),
      jitter: 0.24, seed: pad.seed,
    });
  }
  return mergeParts(parts, 'LivingPlanetPine');
}

export function buildBroadleafGeometry() {
  const parts = [];
  const barkDark = lin(76, 62, 48);
  const barkMid = lin(108, 86, 64);
  const barkLight = lin(138, 112, 82);
  // Flared trunk in three segments with slight lean.
  addBranch(parts, [0, 0, 0], [0.0, 0.16, 0], 0.115, 0.082, 6, scaleColor(barkDark, 0.86), barkDark);
  addBranch(parts, [0, 0.14, 0], [0.016, 0.42, 0.006], 0.082, 0.06, 6, barkDark, barkMid);
  addBranch(parts, [0.016, 0.42, 0.006], [-0.01, 0.66, 0], 0.06, 0.04, 6, barkMid, barkLight);

  // Forked scaffold branches that visibly enter the canopy lobes.
  const scaffolds = [
    { to: [-0.19, 0.79, 0.05], r: 0.034 },
    { to: [0.21, 0.82, -0.04], r: 0.032 },
    { to: [0.02, 0.91, 0.16], r: 0.026 },
    { to: [-0.03, 0.88, -0.17], r: 0.026 },
  ];
  for (let i = 0; i < scaffolds.length; i++) {
    const s = scaffolds[i];
    addBranch(parts, [0.004, 0.56 + i * 0.018, 0], s.to, 0.042, s.r * 0.6, 4, barkMid, barkLight);
  }

  const dark = lin(34, 74, 42);
  const light = lin(92, 134, 64);
  const sunny = lin(124, 158, 76);
  const lobes = [
    { center: [0.0, 0.82, 0.0], radius: 0.255, seed: 711, tone: 0.30, squash: [1.04, 0.9, 1.02] },
    { center: [-0.215, 0.80, 0.05], radius: 0.205, seed: 712, tone: 0.45, squash: [1.0, 0.92, 1.0] },
    { center: [0.225, 0.84, -0.04], radius: 0.21, seed: 713, tone: 0.22, squash: [1.02, 0.9, 1.0] },
    { center: [0.025, 0.995, 0.115], radius: 0.19, seed: 714, tone: 0.8, squash: [1.0, 0.92, 1.0] },
    { center: [-0.035, 0.94, -0.175], radius: 0.18, seed: 715, tone: 0.55, squash: [1.0, 0.9, 1.0] },
  ];
  for (const lobe of lobes) {
    addBlob(parts, {
      center: lobe.center, radius: lobe.radius, squash: lobe.squash,
      rotation: [0.2, lobe.seed * 0.9, -0.15], dark, light: mixColor(light, sunny, lobe.tone),
      jitter: 0.23, seed: lobe.seed,
    });
  }
  return mergeParts(parts, 'LivingPlanetBroadleaf');
}

export function buildBushGeometry() {
  const parts = [];
  const dark = lin(38, 72, 40);
  const light = lin(96, 132, 62);
  const bright = lin(118, 148, 72);
  const lobes = [
    { center: [0.0, 0.16, 0.0], radius: 0.19, seed: 811, tone: 0.35, squash: [1.05, 0.82, 1.0] },
    { center: [-0.15, 0.125, 0.055], radius: 0.145, seed: 812, tone: 0.6, squash: [1.0, 0.82, 1.0] },
    { center: [0.145, 0.14, -0.04], radius: 0.15, seed: 813, tone: 0.25, squash: [1.0, 0.8, 1.0] },
    { center: [0.02, 0.235, 0.05], radius: 0.115, seed: 814, tone: 0.85, squash: [1.0, 0.85, 1.0] },
  ];
  for (const lobe of lobes) {
    addBlob(parts, {
      center: lobe.center, radius: lobe.radius, squash: lobe.squash,
      rotation: [0, lobe.seed * 1.1, 0], dark, light: mixColor(light, bright, lobe.tone),
      jitter: 0.25, seed: lobe.seed,
    });
  }
  return mergeParts(parts, 'LivingPlanetBush');
}

export function buildRockGeometry() {
  const parts = [];
  const stoneDark = lin(76, 74, 70);
  const stoneMid = lin(124, 118, 110);
  const stoneLight = lin(168, 160, 146);

  const addRockChunk = (radius, center, scale, rotation, seed, jitter) => {
    const geometry = new THREE.IcosahedronGeometry(radius, 0);
    const position = geometry.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const [rx, ry, rz] = [0, 1, 2].map(c => positionRandom(x, y, z, seed, c));
      position.setXYZ(i,
        x * (1 + (rx - 0.5) * 2 * jitter),
        y * (1 + (ry - 0.5) * 2 * jitter),
        z * (1 + (rz - 0.5) * 2 * jitter)
      );
    }
    geometry.computeVertexNormals();
    const colorFn = (x, y, z) => {
      const t = clamp01((y - (center[1] - radius * scale[1])) / Math.max(1e-6, radius * scale[1] * 2));
      const fleck = 0.88 + positionRandom(x, y, z, seed, 6) * 0.24;
      // Darker, slightly cooler base; sun-bleached warm top facets.
      const base = mixColor(stoneDark, stoneMid, Math.min(1, t * 1.5));
      return scaleColor(mixColor(base, stoneLight, Math.max(0, t - 0.45) * 1.2), fleck);
    };
    addPart(parts, geometry, colorFn, transform(center[0], center[1], center[2], rotation[0], rotation[1], rotation[2], scale[0], scale[1], scale[2]));
    geometry.dispose();
  };

  addRockChunk(0.5, [0, 0.17, 0], [0.66, 0.44, 0.56], [0.1, 0.55, 0.08], 921, 0.22);
  addRockChunk(0.24, [0.40, 0.075, 0.10], [0.86, 0.62, 0.74], [0.2, 1.7, 0.1], 922, 0.3);
  addRockChunk(0.16, [-0.34, 0.045, -0.14], [0.9, 0.6, 0.8], [0.1, 2.4, 0.3], 923, 0.32);
  return mergeParts(parts, 'LivingPlanetRock');
}

// Legacy alias: the earlier single-conifer builder name now returns the fir asset.
export const buildConiferGeometry = buildFirGeometry;

// ---------------------------------------------------------------------------
// caching

let cached = null;

// Returns { fir, pine, broadleaf, bush, rock, material } reused by every patch.
export function getTreeAssets() {
  if (cached) return cached;
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.92,
    metalness: 0,
    flatShading: true
  });
  material.name = 'LivingPlanetTreeMaterial';
  cached = {
    fir: buildFirGeometry(),
    pine: buildPineGeometry(),
    broadleaf: buildBroadleafGeometry(),
    bush: buildBushGeometry(),
    rock: buildRockGeometry(),
    material
  };
  return cached;
}
