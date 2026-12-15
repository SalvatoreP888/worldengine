// Shared pure math, hashing and cube-sphere addressing for every generator revision.
export const RADIUS = 100000;
export const VERSION = 2;
export const GENERATOR = 2;
export const TAU = 2 * Math.PI;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const unit = (x, y, z) => { const l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l]; };
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function hash(x, y, z, seed = 0) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(z | 0, 1274126177) ^ Math.imul(seed | 0, 1597334677);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export function noise(x, y, z, seed) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  const a = smooth(x - i), b = smooth(y - j), c = smooth(z - k);
  return mix(
    mix(
      mix(hash(i, j, k, seed), hash(i + 1, j, k, seed), a),
      mix(hash(i, j + 1, k, seed), hash(i + 1, j + 1, k, seed), a), b),
    mix(
      mix(hash(i, j, k + 1, seed), hash(i + 1, j, k + 1, seed), a),
      mix(hash(i, j + 1, k + 1, seed), hash(i + 1, j + 1, k + 1, seed), a), b), c
  ) * 2 - 1;
}

export function fbm(d, f, seed, n = 4) {
  let v = 0, a = .54;
  for (let i = 0; i < n; i++) { v += a * noise(d[0] * f, d[1] * f, d[2] * f, seed + i * 1013); f *= 2.07; a *= .5; }
  return v;
}

export function faceDirection(face, u, v) {
  switch (face) {
    case 0: return unit(1, v, -u);
    case 1: return unit(-1, v, u);
    case 2: return unit(u, 1, -v);
    case 3: return unit(u, -1, v);
    case 4: return unit(u, v, 1);
    case 5: return unit(-u, v, -1);
    default: throw Error('face');
  }
}

export function faceUV(face, d) {
  const [x, y, z] = d;
  switch (face) {
    case 0: return x > 0 ? [-z / x, y / x] : null;
    case 1: return x < 0 ? [z / -x, y / -x] : null;
    case 2: return y > 0 ? [x / y, -z / y] : null;
    case 3: return y < 0 ? [x / -y, z / -y] : null;
    case 4: return z > 0 ? [x / z, y / z] : null;
    case 5: return z < 0 ? [-x / -z, y / -z] : null;
  }
}

// Dominant cube face for a unit direction. Ties resolve in face-index order, deterministically.
export function faceIndex(d) {
  const ax = Math.abs(d[0]), ay = Math.abs(d[1]), az = Math.abs(d[2]);
  if (ax >= ay && ax >= az) return d[0] >= 0 ? 0 : 1;
  if (ay >= az) return d[1] >= 0 ? 2 : 3;
  return d[2] >= 0 ? 4 : 5;
}

export function tileBounds(level, x, y) {
  const size = 2 / (2 ** level);
  return [x * size - 1, y * size - 1, size];
}

// Keeps already-unit directions bit-identical; repairs hand-authored near-unit vectors.
export function normalizeDirection(d) {
  const l = Math.hypot(d[0], d[1], d[2]);
  if (Math.abs(l - 1) <= 1e-9) return [d[0], d[1], d[2]];
  return [d[0] / l, d[1] / l, d[2] / l];
}

export function bytesToBase64(bytes) {
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) s += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  return btoa(s);
}

export function base64ToBytes(str) {
  const s = atob(str);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}

// Great-circle interpolation between two unit directions (for stroke sampling and tests).
export function slerpDirection(a, b, t) {
  let d = clamp(dot(a, b), -1, 1);
  if (d > 0.9999999) return unit(mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t));
  const ang = Math.acos(d);
  if (ang < 1e-6) return [...a];
  const s = Math.sin(ang), wa = Math.sin((1 - t) * ang) / s, wb = Math.sin(t * ang) / s;
  return unit(a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb);
}

export function angleBetween(a, b) { return Math.acos(clamp(dot(a, b), -1, 1)); }
