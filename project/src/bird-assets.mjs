// Procedural Three.js raptor for Bird mode (v0.5.0). No models, textures or external assets.
//
// Local convention: +Z forward (beak), +Y dorsal up, +X the bird's left. Origin at the body
// centre. Geometry is deterministic, non-indexed, vertex-coloured and cached; createBird()
// builds a lightweight articulated rig (shoulder -> elbow, tail fan, head pivot) that
// game.mjs poses from bird-flight telemetry each frame.
import * as THREE from 'three';

export const BIRD_GEOMETRY_BUDGET = 3000;

const TAU = Math.PI * 2;

// ---------------------------------------------------------------------------
// colour helpers (sRGB bytes -> linear working space, matching tree-assets.mjs)

const srgbToLinear = value => {
  const n = value / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
};
const lin = (r, g, b) => [srgbToLinear(r), srgbToLinear(g), srgbToLinear(b)];
const clamp01 = v => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (lo, hi, v) => {
  const t = clamp01((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const shade = (c, f) => [Math.min(1, c[0] * f), Math.min(1, c[1] * f), Math.min(1, c[2] * f)];

const COL = {
  deep: lin(36, 28, 23),
  umber: lin(74, 54, 37),
  saddle: lin(116, 82, 49),
  rust: lin(152, 100, 55),
  golden: lin(190, 148, 88),
  paleGold: lin(232, 208, 156),
  cream: lin(244, 234, 214),
  buff: lin(214, 193, 156),
  primary: lin(36, 28, 23),
  primaryEdge: lin(90, 72, 56),
  beak: lin(238, 184, 62),
  beakTip: lin(43, 33, 27),
  foot: lin(214, 158, 52),
  claw: lin(42, 34, 27),
  eye: lin(10, 10, 11)
};

function hash01(x, y, z, seed) {
  let h = Math.imul(Math.round(x * 1e4) | 0, 374761393)
    ^ Math.imul(Math.round(y * 1e4) | 0, 668265263)
    ^ Math.imul(Math.round(z * 1e4) | 0, 1274126177)
    ^ Math.imul(seed | 0, 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const varying = (c, x, y, z, seed, amount = 0.07) => shade(c, 1 + (hash01(x, y, z, seed) - 0.5) * 2 * amount);

// ---------------------------------------------------------------------------
// triangle assembly

function tri(parts, a, b, c, ca, cb, cc) {
  parts.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
  parts.colors.push(ca[0], ca[1], ca[2], cb[0], cb[1], cb[2], cc[0], cc[1], cc[2]);
}

function mergeParts(parts, name) {
  const positions = Float32Array.from(parts.positions);
  const colors = Float32Array.from(parts.colors);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.name = name;
  return geometry;
}

function mirrorPartsX(parts) {
  const pos = parts.positions;
  for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i];
  return parts;
}

// ---------------------------------------------------------------------------
// shape builders

// Lofted tube along +Z from elliptical rings. Each ring: { z, cy, rx, ry }.
function addLoft(parts, rings, sides, colorFn, phase = 0) {
  const grid = rings.map((ring, ri) => {
    const row = [];
    for (let k = 0; k < sides; k++) {
      const theta = phase + (k / sides) * TAU;
      const x = Math.cos(theta) * ring.rx;
      const y = (ring.cy || 0) + Math.sin(theta) * ring.ry;
      const z = ring.z;
      row.push({ p: [x, y, z], c: colorFn(x, y, z, ri, theta, ring), theta });
    }
    return row;
  });
  for (let ri = 0; ri < rings.length - 1; ri++) {
    for (let k = 0; k < sides; k++) {
      const a = grid[ri][k], b = grid[ri][(k + 1) % sides];
      const c = grid[ri + 1][k], d = grid[ri + 1][(k + 1) % sides];
      tri(parts, a.p, b.p, c.p, a.c, b.c, c.c);
      tri(parts, b.p, d.p, c.p, b.c, d.c, c.c);
    }
  }
  const first = rings[0], last = rings[rings.length - 1];
  const rearCenter = [0, first.cy || 0, first.z];
  const frontCenter = [0, last.cy || 0, last.z];
  const rearColor = colorFn(0, first.cy || 0, first.z, 0, -Math.PI / 2, first);
  const frontColor = colorFn(0, last.cy || 0, last.z, rings.length - 1, Math.PI / 2, last);
  for (let k = 0; k < sides; k++) {
    const a = grid[0][k], b = grid[0][(k + 1) % sides];
    tri(parts, rearCenter, b.p, a.p, rearColor, b.c, a.c);
    const c = grid[rings.length - 1][k], d = grid[rings.length - 1][(k + 1) % sides];
    tri(parts, frontCenter, c.p, d.p, frontColor, c.c, d.c);
  }
}

// Curved wing panel sheet: s in [0,1] runs outward along X, c in [0,1] from leading edge
// (in front, +Z) to trailing edge. Triangles face +Y on the authored left wing.
function addPanel(parts, { x0, x1, nx, zLe, zTe, yCamber, colorAt }) {
  const chords = [0, 0.5, 1];
  const grid = [];
  for (let i = 0; i <= nx; i++) {
    const s = i / nx;
    const x = x0 + (x1 - x0) * s;
    const row = [];
    for (let j = 0; j < chords.length; j++) {
      const c = chords[j];
      const z = zLe(s) * (1 - c) + zTe(s) * c;
      const y = yCamber(s, c);
      row.push({ p: [x, y, z], c: colorAt(x, z, s, c) });
    }
    grid.push(row);
  }
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < chords.length - 1; j++) {
      const a = grid[i][j], b = grid[i + 1][j], c = grid[i][j + 1], d = grid[i + 1][j + 1];
      tri(parts, a.p, b.p, c.p, a.c, b.c, c.c);
      tri(parts, b.p, d.p, c.p, b.c, d.c, c.c);
    }
  }
}

// A layered feather: roof-like ridge in +Y with left/right vanes, tapering to a point.
// colorAt(t, edge) returns linear RGB; edge 0 = left vane, 0.5 = rachis, 1 = right vane.
function addFeather(parts, { root, dir, length, width, rise = 0.012, colorAt, seed = 1, bend = 0 }) {
  const [dx, dy, dz] = dir;
  const dl = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / dl, uy = dy / dl, uz = dz / dl;
  // side = normalize(up x dir) so that dir x side points +Y.
  let sx = uz, sz = -ux;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-5) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const ts = [0, 0.28, 0.58, 0.82, 1];
  const widths = [0.58, 1.0, 0.94, 0.70, 0.12];
  const arches = [0.22, 1.0, 0.9, 0.6, 0.1];
  const rows = [];
  for (let i = 0; i < ts.length; i++) {
    const t = ts[i];
    const cx = root[0] + ux * length * t + sx * bend * t * t;
    const cy = root[1] + uy * length * t;
    const cz = root[2] + uz * length * t + sz * bend * t * t;
    const half = width * widths[i] * 0.5;
    const ridge = rise * arches[i];
    const jitter = 1 + (hash01(t, seed, half, seed * 3 + 5) - 0.5) * 0.10;
    const base = colorAt(t, 0.5);
    const cEdgeL = shade(colorAt(t, 0), 0.86);
    const cEdgeR = shade(colorAt(t, 1), 0.86);
    const cCenter = shade(base, 1.06 * jitter);
    rows.push({
      L: [cx - sx * half, cy, cz - sz * half],
      C: [cx, cy + ridge, cz],
      R: [cx + sx * half, cy, cz + sz * half],
      cL: cEdgeL, cC: cCenter, cR: cEdgeR
    });
  }
  for (let i = 0; i < rows.length - 1; i++) {
    const a = rows[i], b = rows[i + 1];
    tri(parts, a.L, b.L, b.C, a.cL, b.cL, b.cC);
    tri(parts, a.L, b.C, a.C, a.cL, b.cC, a.cC);
    tri(parts, a.C, b.R, b.C, a.cC, b.cR, b.cC);
    tri(parts, a.C, a.R, b.R, a.cC, a.cR, b.cR);
  }
}

// Faceted ellipsoid blob with a dark-to-light vertical gradient (20 triangles).
function addBlob(parts, { center, radius, scale = [1, 1, 1], top, bottom, seed = 1, jitter = 0.1 }) {
  const geometry = new THREE.IcosahedronGeometry(1, 0);
  const pos = geometry.getAttribute('position');
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const k = 1 + (hash01(x, y, z, seed) - 0.5) * 2 * jitter;
    const t = clamp01(y * 0.5 + 0.5);
    pts.push({
      p: [center[0] + x * radius * scale[0] * k, center[1] + y * radius * scale[1] * k, center[2] + z * radius * scale[2] * k],
      c: shade(mix(bottom, top, smooth(0.15, 0.85, t)), 0.94 + hash01(x, y, z, seed + 3) * 0.12)
    });
  }
  for (let i = 0; i < pts.length; i += 3) {
    tri(parts, pts[i].p, pts[i + 1].p, pts[i + 2].p, pts[i].c, pts[i + 1].c, pts[i + 2].c);
  }
  geometry.dispose();
}

// Tapered 4-sided talon along an arbitrary direction.
function addTalon(parts, { root, dir, length, radius, baseColor, tipColor, seed = 1 }) {
  const [dx, dy, dz] = dir;
  const dl = Math.hypot(dx, dy, dz) || 1;
  const ux = dx / dl, uy = dy / dl, uz = dz / dl;
  let sx = uz, sz = -ux;
  const sl = Math.hypot(sx, sz);
  if (sl < 1e-5) { sx = 1; sz = 0; } else { sx /= sl; sz /= sl; }
  const nx = uy * sz, ny = uz * sx - ux * sz, nz = -uy * sx;
  const rings = [
    { t: 0, r: radius },
    { t: 0.6, r: radius * 0.82 },
    { t: 1, r: radius * 0.14 }
  ];
  const grid = rings.map((ring, ri) => {
    const row = [];
    const cx = root[0] + ux * length * ring.t;
    const cy = root[1] + uy * length * ring.t;
    const cz = root[2] + uz * length * ring.t;
    const col = varying(mix(baseColor, tipColor, ri === 0 ? 0 : ri === 1 ? 0.3 : 1), cx, cy, cz, seed, 0.05);
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * TAU + Math.PI / 4;
      const ca = Math.cos(a) * ring.r, sa = Math.sin(a) * ring.r;
      row.push({ p: [cx + sx * ca + nx * sa, cy + ny * sa, cz + sz * ca + nz * sa], c: col });
    }
    return row;
  });
  for (let ri = 0; ri < grid.length - 1; ri++) {
    for (let k = 0; k < 4; k++) {
      const a = grid[ri][k], b = grid[ri][(k + 1) % 4], c = grid[ri + 1][k], d = grid[ri + 1][(k + 1) % 4];
      tri(parts, a.p, b.p, c.p, a.c, b.c, c.c);
      tri(parts, b.p, d.p, c.p, b.c, d.c, c.c);
    }
  }
  for (let k = 0; k < 4; k++) {
    const a = grid[0][k], b = grid[0][(k + 1) % 4];
    tri(parts, [root[0], root[1], root[2]], b.p, a.p, varying(baseColor, root[0], root[1], root[2], seed, 0.04), b.c, a.c);
    const c = grid[2][k], d = grid[2][(k + 1) % 4];
    const tipCenter = [root[0] + ux * length, root[1] + uy * length, root[2] + uz * length];
    tri(parts, tipCenter, c.p, d.p, varying(tipColor, tipCenter[0], tipCenter[1], tipCenter[2], seed, 0.04), c.c, d.c);
  }
}

// ---------------------------------------------------------------------------
// body, head, beak, eyes, feet and tail

function bodyColor(x, y, z, ri, theta) {
  const top = Math.sin(theta);
  const belly = mix(COL.buff, COL.cream, 0.35 + 0.35 * Math.sin(theta + z * 5));
  const back = mix(COL.umber, COL.saddle, 0.35 + 0.35 * clamp01((top - 0.1) / 0.9));
  let c = mix(belly, back, smooth(0.1, 0.62, top));
  if (top > -0.25 && top < 0.42) c = mix(c, COL.golden, 0.18);
  if (z > 0.12 && top < 0.1) c = mix(c, COL.cream, 0.34);
  if (hash01(x, y, z, 31) > 0.85) c = shade(c, 0.82);
  return varying(c, x, y, z, 17, 0.06);
}

export function buildBirdBodyGeometry() {
  const parts = { positions: [], colors: [] };
  const rings = [
    { z: -0.30, cy: 0.004, rx: 0.048, ry: 0.046 },
    { z: -0.23, cy: 0.004, rx: 0.088, ry: 0.082 },
    { z: -0.13, cy: 0.008, rx: 0.120, ry: 0.116 },
    { z: -0.01, cy: 0.012, rx: 0.137, ry: 0.130 },
    { z: 0.10, cy: 0.018, rx: 0.129, ry: 0.126 },
    { z: 0.18, cy: 0.028, rx: 0.103, ry: 0.106 },
    { z: 0.235, cy: 0.044, rx: 0.076, ry: 0.082 },
    { z: 0.268, cy: 0.056, rx: 0.060, ry: 0.066 }
  ];
  addLoft(parts, rings, 9, bodyColor, Math.PI / 9);
  return mergeParts(parts, 'LivingPlanetBirdBody');
}

function headColor(x, y, z, ri, theta) {
  const top = Math.sin(theta);
  const crown = mix(COL.saddle, COL.umber, 0.25 + 0.3 * clamp01(top));
  const cheek = mix(COL.golden, COL.cream, 0.58);
  let c = mix(cheek, crown, smooth(-0.25, 0.5, top));
  // Dark malar stripe sweeping back from below the eye, cream throat beneath.
  if (top < 0.05 && top > -0.62) c = mix(c, COL.umber, 0.55);
  if (z > 0.135) c = mix(c, COL.golden, 0.25);
  return varying(c, x, y, z, 43, 0.06);
}

export function buildBirdHeadGeometry() {
  const parts = { positions: [], colors: [] };
  const rings = [
    { z: -0.020, cy: 0.002, rx: 0.055, ry: 0.056 },
    { z: 0.030, cy: 0.010, rx: 0.074, ry: 0.076 },
    { z: 0.085, cy: 0.018, rx: 0.074, ry: 0.074 },
    { z: 0.135, cy: 0.018, rx: 0.056, ry: 0.057 },
    { z: 0.170, cy: 0.013, rx: 0.034, ry: 0.038 }
  ];
  addLoft(parts, rings, 8, headColor, Math.PI / 8);
  const hackle = (t, edge) => shade(mix(COL.saddle, COL.golden, 0.45 + 0.35 * t), edge === 0.5 ? 1.05 : 0.84);
  const hackles = [
    [-0.030, 0.026, -0.012, -0.3, 0.03],
    [0.030, 0.026, -0.012, 0.3, 0.03],
    [0.0, 0.044, -0.016, 0.0, 0.04],
    [-0.040, 0.004, -0.010, -0.36, -0.12],
    [0.040, 0.004, -0.010, 0.36, -0.12]
  ];
  hackles.forEach(([x, y, z, yaw, dy], i) => {
    addFeather(parts, {
      root: [x, y, z], dir: [Math.sin(yaw) * 0.5, dy, -1], length: 0.075, width: 0.032, rise: 0.009,
      colorAt: hackle, seed: 300 + i
    });
  });
  return mergeParts(parts, 'LivingPlanetBirdHead');
}

export function buildBirdBeakGeometry() {
  const parts = { positions: [], colors: [] };
  const rings = [
    { z: 0.145, cy: 0.012, rx: 0.044, ry: 0.038 },
    { z: 0.188, cy: 0.006, rx: 0.036, ry: 0.034 },
    { z: 0.228, cy: -0.005, rx: 0.026, ry: 0.028 },
    { z: 0.256, cy: -0.024, rx: 0.016, ry: 0.019 },
    { z: 0.268, cy: -0.050, rx: 0.007, ry: 0.008 },
    { z: 0.262, cy: -0.068, rx: 0.003, ry: 0.003 }
  ];
  const beakColor = (x, y, z, ri) => {
    const base = ri >= 3 ? mix(COL.beak, COL.beakTip, ri === 3 ? 0.5 : 1) : mix(COL.beak, COL.paleGold, 0.10);
    return varying(base, x, y, z, 53, 0.05);
  };
  addLoft(parts, rings, 6, beakColor, Math.PI / 6);
  return mergeParts(parts, 'LivingPlanetBirdBeak');
}

export function buildBirdEyeGeometry() {
  const parts = { positions: [], colors: [] };
  addBlob(parts, { center: [0, 0, 0], radius: 0.018, scale: [1, 1, 1], top: COL.eye, bottom: COL.eye, seed: 61, jitter: 0.02 });
  return mergeParts(parts, 'LivingPlanetBirdEye');
}

export function buildBirdFeetGeometry() {
  const parts = { positions: [], colors: [] };
  for (const side of [-1, 1]) {
    const hx = side * 0.058, hy = -0.092, hz = -0.075;
    addBlob(parts, {
      center: [hx, hy, hz], radius: 0.036, scale: [0.85, 0.75, 1.35], top: COL.foot, bottom: COL.claw, seed: 70 + side, jitter: 0.12
    });
    const toes = [
      { dir: [side * 0.20, -0.28, -1.0], len: 0.095 },
      { dir: [side * 0.42, -0.22, -0.82], len: 0.082 },
      { dir: [-side * 0.18, -0.24, -0.88], len: 0.082 }
    ];
    toes.forEach((toe, i) => {
      addTalon(parts, {
        root: [hx + side * 0.01, hy - 0.006, hz - 0.02], dir: toe.dir, length: toe.len, radius: 0.011,
        baseColor: COL.foot, tipColor: COL.claw, seed: 80 + i + (side > 0 ? 10 : 0)
      });
    });
  }
  return mergeParts(parts, 'LivingPlanetBirdFeet');
}

export function buildBirdTailGeometry() {
  const parts = { positions: [], colors: [] };
  addBlob(parts, {
    center: [0, 0.002, -0.035], radius: 0.072, scale: [1.28, 0.34, 0.9], top: COL.saddle, bottom: COL.umber, seed: 91, jitter: 0.1
  });
  const tailColor = (t, edge) => {
    let c;
    if (t < 0.42) c = mix(COL.saddle, COL.rust, t / 0.42);
    else if (t < 0.76) c = mix(COL.rust, COL.umber, (t - 0.42) / 0.34);
    else c = mix(COL.deep, COL.paleGold, clamp01((t - 0.76) / 0.24) * 0.82);
    return shade(c, edge === 0.5 ? 1.07 : 0.86);
  };
  const feathers = [-0.92, -0.62, -0.31, 0, 0.31, 0.62, 0.92];
  feathers.forEach((angle, i) => {
    const sn = Math.sin(angle), cs = Math.cos(angle);
    addFeather(parts, {
      root: [sn * 0.026, 0.0, -0.018], dir: [sn, -0.025, -cs],
      length: 0.36 - Math.abs(angle) * 0.045, width: 0.062, rise: 0.011,
      colorAt: tailColor, seed: 110 + i
    });
  });
  const coverts = [-0.66, -0.33, 0, 0.33, 0.66];
  coverts.forEach((angle, i) => {
    const sn = Math.sin(angle), cs = Math.cos(angle);
    addFeather(parts, {
      root: [sn * 0.020, 0.022, -0.015], dir: [sn * 0.95, 0.02, -cs],
      length: 0.145, width: 0.055, rise: 0.013,
      colorAt: (t, edge) => shade(mix(COL.saddle, COL.golden, 0.25 + 0.45 * t), edge === 0.5 ? 1.08 : 0.85),
      seed: 130 + i
    });
  });
  return mergeParts(parts, 'LivingPlanetBirdTail');
}

// ---------------------------------------------------------------------------
// wings: authored left (+X), mirrored exactly for the right (-X)

const warmFeatherColor = seed => (t, edge) => {
  // Golden-buff secondaries with a soft subterminal band and pale tip, darker at the base.
  let c;
  if (t < 0.42) c = mix(COL.saddle, COL.golden, 0.3 + 0.45 * (t / 0.42));
  else if (t < 0.76) c = mix(COL.golden, COL.umber, (t - 0.42) / 0.34);
  else c = mix(COL.umber, COL.paleGold, 0.55 * ((t - 0.76) / 0.24));
  return shade(c, (edge === 0.5 ? 1.08 : 0.86) * (0.95 + hash01(t, edge, seed, seed) * 0.10));
};
const covertColor = seed => (t, edge) => {
  const c = t < 0.55 ? mix(COL.paleGold, COL.golden, 0.25 + 0.6 * (t / 0.55)) : mix(COL.golden, COL.saddle, (t - 0.55) / 0.45);
  return shade(c, (edge === 0.5 ? 1.07 : 0.86) * (0.94 + hash01(t, edge, seed, seed + 1) * 0.12));
};
const primaryColor = seed => (t, edge) => {
  let c = t < 0.35 ? mix(COL.umber, COL.primary, t / 0.35) : mix(COL.primary, COL.deep, (t - 0.35) / 0.65);
  c = mix(c, COL.primaryEdge, edge === 0.5 ? 0.22 : 0.07);
  return shade(c, (edge === 0.5 ? 1.04 : 0.86) * (0.94 + hash01(t, edge, seed, seed + 2) * 0.12));
};

// Inner wing in shoulder-local coordinates (x 0..0.40, z chord +0.16..-0.25).
function fillInnerWing(parts) {
  addBlob(parts, {
    center: [0.050, 0.004, 0.012], radius: 0.07, scale: [1.0, 0.42, 1.35],
    top: COL.golden, bottom: COL.saddle, seed: 151, jitter: 0.1
  });
  addPanel(parts, {
    x0: 0, x1: 0.40, nx: 4,
    zLe: s => 0.158 - 0.048 * s,
    zTe: s => -0.150 + 0.032 * s,
    yCamber: (s, c) => 0.012 * Math.sin(Math.PI * clamp01(s)) + 0.014 * Math.sin(Math.PI * c) - 0.005 * s,
    colorAt: (x, z, s, c) => {
      const edge = smooth(0.0, 0.34, c);
      const base = mix(COL.saddle, COL.golden, 0.28 + 0.34 * (1 - edge));
      return varying(mix(base, COL.paleGold, 0.18 * (1 - s) * (1 - edge)), x, 0, z, 161, 0.06);
    }
  });
  for (let i = 0; i < 7; i++) {
    const f = i / 6;
    const angle = 0.12 + f * 0.34;
    addFeather(parts, {
      root: [0.032 + f * 0.355, 0.012, -0.070 - 0.008 * f],
      dir: [Math.sin(angle), -0.018, -Math.cos(angle)],
      length: 0.19 + 0.05 * Math.sin(Math.PI * (0.16 + 0.68 * f)),
      width: 0.058, rise: 0.014, colorAt: warmFeatherColor(170 + i), seed: 170 + i
    });
  }
  for (let i = 0; i < 6; i++) {
    const f = i / 5;
    const angle = 0.10 + f * 0.24;
    addFeather(parts, {
      root: [0.032 + f * 0.33, 0.024, 0.004 - 0.018 * f],
      dir: [Math.sin(angle) * 0.75, 0.015, -Math.cos(angle)],
      length: 0.125, width: 0.052, rise: 0.010, colorAt: covertColor(190 + i), seed: 190 + i
    });
  }
  for (let i = 0; i < 5; i++) {
    const f = i / 4;
    addFeather(parts, {
      root: [0.030 + f * 0.285, 0.031, 0.100 - 0.040 * f],
      dir: [0.74 + 0.16 * f, 0.03, -0.52 + 0.10 * f],
      length: 0.086, width: 0.048, rise: 0.009, colorAt: covertColor(210 + i), seed: 210 + i
    });
  }
}

// Outer wing in elbow-local coordinates (x 0..0.56, chord +0.11..-0.25).
function fillOuterWing(parts) {
  addBlob(parts, {
    center: [0.005, 0.002, -0.004], radius: 0.058, scale: [1.0, 0.44, 1.3],
    top: COL.golden, bottom: COL.saddle, seed: 225, jitter: 0.1
  });
  addPanel(parts, {
    x0: 0, x1: 0.32, nx: 4,
    zLe: s => 0.110 - 0.064 * s,
    zTe: s => -0.120 + 0.050 * s,
    yCamber: (s, c) => 0.012 * Math.sin(Math.PI * clamp01(s)) + 0.012 * Math.sin(Math.PI * c) - 0.004 * s,
    colorAt: (x, z, s, c) => {
      const edge = smooth(0.0, 0.36, c);
      const base = mix(COL.saddle, COL.golden, 0.2 + 0.3 * (1 - edge));
      return varying(base, x, 0, z, 231, 0.06);
    }
  });
  const primaries = [
    { fx: 0.100, rz: -0.060, theta: 1.10, len: 0.215, w: 0.052 },
    { fx: 0.160, rz: -0.050, theta: 0.92, len: 0.245, w: 0.052 },
    { fx: 0.210, rz: -0.034, theta: 0.74, len: 0.268, w: 0.051 },
    { fx: 0.255, rz: -0.018, theta: 0.57, len: 0.282, w: 0.049 },
    { fx: 0.290, rz: 0.000, theta: 0.40, len: 0.274, w: 0.046 },
    { fx: 0.316, rz: 0.022, theta: 0.22, len: 0.252, w: 0.042 }
  ];
  primaries.forEach((p, i) => {
    addFeather(parts, {
      root: [p.fx, 0.009, p.rz],
      dir: [Math.cos(p.theta), -0.022, -Math.sin(p.theta)],
      length: p.len, width: p.w, rise: 0.016 - i * 0.0012, colorAt: primaryColor(240 + i), seed: 240 + i
    });
  });
  for (let i = 0; i < 5; i++) {
    const f = i / 4;
    const theta = 0.94 - f * 0.58;
    addFeather(parts, {
      root: [0.10 + f * 0.195, 0.024, 0.012 - f * 0.03],
      dir: [Math.cos(theta), 0.02, -Math.sin(theta)],
      length: 0.112, width: 0.046, rise: 0.011, colorAt: covertColor(260 + i), seed: 260 + i
    });
  }
  for (let i = 0; i < 3; i++) {
    addFeather(parts, {
      root: [0.045 + i * 0.020, 0.023, 0.095 - i * 0.014],
      dir: [0.86, 0.025, 0.40 - i * 0.08],
      length: 0.082 - i * 0.008, width: 0.030, rise: 0.009, colorAt: primaryColor(280 + i), seed: 280 + i
    });
  }
}

function translatePartsX(parts, dx) {
  const pos = parts.positions;
  for (let i = 0; i < pos.length; i += 3) pos[i] += dx;
  return parts;
}

export function buildBirdWingInnerGeometry(side = 1) {
  const parts = { positions: [], colors: [] };
  fillInnerWing(parts);
  if (side < 0) mirrorPartsX(parts);
  return mergeParts(parts, side < 0 ? 'LivingPlanetBirdWingInnerR' : 'LivingPlanetBirdWingInnerL');
}

export function buildBirdWingOuterGeometry(side = 1) {
  const parts = { positions: [], colors: [] };
  fillOuterWing(parts);
  if (side < 0) mirrorPartsX(parts);
  return mergeParts(parts, side < 0 ? 'LivingPlanetBirdWingOuterR' : 'LivingPlanetBirdWingOuterL');
}

export function buildBirdWingGeometry(side = 1) {
  const parts = { positions: [], colors: [] };
  fillInnerWing(parts);
  // Put outer-wing coordinates into the full wing's shoulder-local space.
  const outer = { positions: [], colors: [] };
  fillOuterWing(outer);
  translatePartsX(outer, 0.40);
  parts.positions.push(...outer.positions);
  parts.colors.push(...outer.colors);
  if (side < 0) mirrorPartsX(parts);
  return mergeParts(parts, side < 0 ? 'LivingPlanetBirdWingR' : 'LivingPlanetBirdWingL');
}

// ---------------------------------------------------------------------------
// cached assets

let cachedAssets = null;

export function getBirdAssets() {
  if (cachedAssets) return cachedAssets;
  const featherMaterial = new THREE.MeshStandardMaterial({
    name: 'LivingPlanetBirdFeathers',
    vertexColors: true, roughness: 0.82, metalness: 0, flatShading: true, side: THREE.DoubleSide
  });
  const smoothMaterial = new THREE.MeshStandardMaterial({
    name: 'LivingPlanetBirdKeratin',
    vertexColors: true, roughness: 0.42, metalness: 0, flatShading: true, side: THREE.FrontSide
  });
  const eyeMaterial = new THREE.MeshStandardMaterial({
    name: 'LivingPlanetBirdEye',
    color: 0x060708, roughness: 0.14, metalness: 0, flatShading: false
  });
  const body = buildBirdBodyGeometry();
  const head = buildBirdHeadGeometry();
  const beak = buildBirdBeakGeometry();
  const feet = buildBirdFeetGeometry();
  const tail = buildBirdTailGeometry();
  const wingL = buildBirdWingGeometry(1);
  const wingR = buildBirdWingGeometry(-1);
  const innerWingL = buildBirdWingInnerGeometry(1);
  const innerWingR = buildBirdWingInnerGeometry(-1);
  const outerWingL = buildBirdWingOuterGeometry(1);
  const outerWingR = buildBirdWingOuterGeometry(-1);
  const eye = buildBirdEyeGeometry();
  const count = geo => geo.getAttribute('position').count / 3;
  const triangleCount = count(body) + count(head) + count(beak) + count(feet) + count(tail)
    + count(wingL) + count(wingR) + count(eye) * 2;
  cachedAssets = {
    body, head, beak, feet, tail, wingL, wingR, innerWingL, innerWingR, outerWingL, outerWingR, eye,
    featherMaterial, smoothMaterial, eyeMaterial, triangleCount
  };
  return cachedAssets;
}

// ---------------------------------------------------------------------------
// articulated rig

const clampNum = (v, lo, hi) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : 0);

function buildWing(side, innerGeo, outerGeo, material) {
  const pivot = new THREE.Group();
  pivot.name = side > 0 ? 'BirdWingLPivot' : 'BirdWingRPivot';
  pivot.position.set(side * 0.105, 0.062, 0.035);
  const inner = new THREE.Mesh(innerGeo, material);
  inner.name = side > 0 ? 'BirdWingLInner' : 'BirdWingRInner';
  pivot.add(inner);
  const elbow = new THREE.Group();
  elbow.name = side > 0 ? 'BirdElbowL' : 'BirdElbowR';
  elbow.position.set(side * 0.40, 0, -0.005);
  const outer = new THREE.Mesh(outerGeo, material);
  outer.name = side > 0 ? 'BirdWingLOuter' : 'BirdWingROuter';
  elbow.add(outer);
  pivot.add(elbow);
  return { side, pivot, elbow, inner, outer };
}

export function createBird() {
  const assets = getBirdAssets();
  const root = new THREE.Group();
  root.name = 'LivingPlanetBird';

  const body = new THREE.Mesh(assets.body, assets.featherMaterial);
  body.name = 'BirdBody';
  root.add(body);

  const headPivot = new THREE.Group();
  headPivot.name = 'BirdHeadPivot';
  headPivot.position.set(0, 0.062, 0.235);
  const head = new THREE.Mesh(assets.head, assets.featherMaterial);
  head.name = 'BirdHead';
  const beak = new THREE.Mesh(assets.beak, assets.smoothMaterial);
  beak.name = 'BirdBeak';
  const eyeL = new THREE.Mesh(assets.eye, assets.eyeMaterial);
  eyeL.name = 'BirdEyeL';
  eyeL.position.set(0.056, 0.032, 0.118);
  const eyeR = new THREE.Mesh(assets.eye, assets.eyeMaterial);
  eyeR.name = 'BirdEyeR';
  eyeR.position.set(-0.056, 0.032, 0.118);
  headPivot.add(head, beak, eyeL, eyeR);
  root.add(headPivot);

  const feet = new THREE.Mesh(assets.feet, assets.smoothMaterial);
  feet.name = 'BirdFeet';
  root.add(feet);

  const tailPivot = new THREE.Group();
  tailPivot.name = 'BirdTailPivot';
  tailPivot.position.set(0, 0.018, -0.235);
  const tail = new THREE.Mesh(assets.tail, assets.featherMaterial);
  tail.name = 'BirdTail';
  tailPivot.add(tail);
  root.add(tailPivot);

  const wingL = buildWing(1, assets.innerWingL, assets.outerWingL, assets.featherMaterial);
  const wingR = buildWing(-1, assets.innerWingR, assets.outerWingR, assets.featherMaterial);
  root.add(wingL.pivot, wingR.pivot);

  function updateWings(anim = {}) {
    const a = anim || {};
    const phase = Number.isFinite(a.phase) ? a.phase : 0;
    const flapPower = clampNum(a.flapPower, 0, 1);
    const tuck = clampNum(a.tuck, 0, 1);
    const brake = clampNum(a.brake, 0, 1);
    const bank = clampNum(a.bank, -1.4, 1.4);
    const pitch = clampNum(a.pitch, -1, 1);

    const s = Math.sin(phase);
    const beat = (s >= 0 ? s * 0.62 : s * 0.38) * flapPower * (1 - 0.78 * tuck) * (1 - 0.25 * brake);
    const glideDihedral = 0.10 * (1 - 0.55 * flapPower) * (1 - 0.88 * tuck) + brake * 0.14;
    const elevation = glideDihedral + beat;
    const lag = -0.28 * Math.cos(phase - 0.25) * flapPower * (1 - 0.7 * tuck) + brake * 0.10;
    const sweep = 0.03 + 0.05 * flapPower + 1.08 * tuck;
    const elbowSweep = sweep * 0.5 + 0.55 * tuck;

    for (const wing of [wingL, wingR]) {
      const side = wing.side;
      wing.pivot.rotation.set(0, side * sweep, side * elevation);
      wing.elbow.rotation.set(0, side * elbowSweep, side * (lag + tuck * 0.10));
    }

    const tailSpan = 1 + brake * 0.22 - tuck * 0.38;
    tailPivot.scale.set(tailSpan, 1, 1 + brake * 0.08);
    tailPivot.rotation.set(
      -0.10 * pitch + 0.06 * tuck + 0.04 * brake,
      -0.10 * bank + clampNum(a.tailYaw, -1, 1) * 0.25,
      0
    );
    headPivot.rotation.set(-0.10 * pitch, -0.25 * bank + clampNum(a.headYaw, -1, 1) * 0.2, 0);
    body.position.y = Math.sin(phase * 2) * 0.006 * flapPower * (1 - tuck);
    return rig;
  }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    root.visible = false;
  }

  const rig = {
    root,
    parts: { body, headPivot, head, beak, eyeL, eyeR, feet, tailPivot, tail, wingL, wingR },
    triangleCount: assets.triangleCount,
    update: updateWings,
    updateWings,
    dispose
  };
  updateWings({});
  return rig;
}
