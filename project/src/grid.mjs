// Pure cube-sphere terrain grid: addressing, neighbour tables, gen2 terrain
// recipe (calibrated continents, thermal erosion, hydrology, lakes and rivers),
// quantised encoding and bilinear sampling. No DOM or Three.js imports.
import {
  RADIUS, clamp, smooth, unit, fbm, faceDirection, faceUV, faceIndex,
  bytesToBase64, base64ToBytes
} from './core.mjs';

export const GRID_N = 128;
export const GRID_QUANT = 0.25;
export const GRID_OFFSET = -4200;
export const NO_WATER = -99999;
export const WATER_NONE_CODE = 65535;
export const STYLES = ['continents', 'archipelago', 'highlands'];
export const DEFAULT_GRID_SETTINGS = { landFraction: 0.38, style: 'continents' };

const MIN_ELEV = GRID_OFFSET;                  // -4200, also the quantised floor
const MAX_ELEV = 5600;
const WATER_NONE_LIMIT = -90000;

// Fixed (di, dj) order: i along u / x, j along v / y.
const OFFSETS = [
  [-1, -1], [0, -1], [1, -1],
  [-1, 0], [1, 0],
  [-1, 1], [0, 1], [1, 1]
];
const OPPOSITE = [7, 6, 5, 4, 3, 2, 1, 0];
// Distance multiplier for each neighbour slot (diagonals are sqrt(2) cells).
const DIST_MULT = [Math.SQRT2, 1, Math.SQRT2, 1, 1, Math.SQRT2, 1, Math.SQRT2];

// Style presets. Frequencies are in unit-sphere (direction) space.
const STYLE_PRESETS = {
  continents: {
    continentFreq: 2.1, continentAmp: 5200,
    warpFreq: 1.6, warpAmt: 0.55,
    rollingFreq: 15, rollingAmp: 320,
    ridgeFreq: 7.5, ridgeAmp: 2900,
    beltFreq: 2.3, beltLo: -0.02, beltWidth: 0.34
  },
  archipelago: {
    continentFreq: 4.0, continentAmp: 4400,
    warpFreq: 2.4, warpAmt: 0.42,
    rollingFreq: 17, rollingAmp: 260,
    ridgeFreq: 9.0, ridgeAmp: 1750,
    beltFreq: 3.1, beltLo: 0.0, beltWidth: 0.36
  },
  highlands: {
    continentFreq: 2.2, continentAmp: 5400,
    warpFreq: 1.7, warpAmt: 0.50,
    rollingFreq: 14, rollingAmp: 450,
    ridgeFreq: 7.0, ridgeAmp: 3300,
    beltFreq: 2.0, beltLo: -0.10, beltWidth: 0.42
  }
};

const EROSION_PASSES = 8;
const EROSION_TALUS = 0.06;      // slope threshold (rise / run)
const EROSION_DAMP = 0.4;
const FLOOD_EPS = 1e-3;
const CARVE_ROUNDS = 2;
const RIVER_MIN = 50;
const LAKE_MIN_DEPTH = 0.3;      // enough to survive 0.25 m quantisation
const LAKE_MAX_DEPTH = 220;

const neighborCache = new Map();
const dupCache = new Map();

export function vertexIndex(n, face, i, j) {
  const S = n + 1;
  return face * S * S + j * S + i;
}

// ---------------------------------------------------------------------------
// Cube-face topology helpers

// Edge order per face: 0 = i=0 (u=-1), 1 = i=n (u=+1), 2 = j=0 (v=-1), 3 = j=n (v=+1).
// Each entry says which adjacent face is reached across that edge, which edge of
// that face is shared, and whether the along-edge index keeps (+1) or reverses (-1).
let EDGE_TABLE = null;
function edgeTable() {
  if (EDGE_TABLE) return EDGE_TABLE;
  EDGE_TABLE = [];
  for (let f = 0; f < 6; f++) {
    const row = [];
    const t = 0.31, eps = 1e-4;
    for (let e = 0; e < 4; e++) {
      let u, v;
      if (e === 0) { u = -1 - eps; v = -1 + 2 * t; }
      else if (e === 1) { u = 1 + eps; v = -1 + 2 * t; }
      else if (e === 2) { u = -1 + 2 * t; v = -1 - eps; }
      else { u = -1 + 2 * t; v = 1 + eps; }
      const d = faceDirection(f, u, v);
      const g = faceIndex(d);
      const uv = faceUV(g, d);
      let gEdge, alongG;
      if (Math.abs(uv[0]) >= Math.abs(uv[1])) { gEdge = uv[0] > 0 ? 1 : 0; alongG = uv[1]; }
      else { gEdge = uv[1] > 0 ? 3 : 2; alongG = uv[0]; }
      const t2 = (alongG + 1) / 2;
      const orient = Math.abs(t2 - t) < Math.abs(t2 - (1 - t)) ? 1 : -1;
      row.push({ g, gEdge, orient });
    }
    EDGE_TABLE.push(row);
  }
  return EDGE_TABLE;
}

function directionKey(x, y, z) {
  return Math.round(x * 1e7) + ',' + Math.round(y * 1e7) + ',' + Math.round(z * 1e7);
}

function duplicateMeta(n) {
  if (!Number.isInteger(n) || n < 1) throw Error('Invalid grid size.');
  let meta = dupCache.get(n);
  if (meta) return meta;
  const S = n + 1, total = 6 * S * S;
  const ids = new Map();
  const phys = new Int32Array(total);
  const groups = [];
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= n; j++) {
      const v = -1 + 2 * j / n;
      for (let i = 0; i <= n; i++) {
        const idx = f * S * S + j * S + i;
        const d = faceDirection(f, -1 + 2 * i / n, v);
        const key = directionKey(d[0], d[1], d[2]);
        let pid = ids.get(key);
        if (pid === undefined) {
          pid = groups.length;
          ids.set(key, pid);
          groups.push([idx]);
        } else {
          groups[pid].push(idx);
        }
        phys[idx] = pid;
      }
    }
  }
  meta = { S, total, phys, groups };
  dupCache.set(n, meta);
  return meta;
}

export function duplicateCount(n) {
  const { total, groups } = duplicateMeta(n);
  return total - groups.length;
}

// Copy the canonical value (lowest linear index of each physical direction)
// into every duplicated edge/corner vertex for each typed array supplied.
export function syncDuplicateVertices(n, ...arrays) {
  const { groups } = duplicateMeta(n);
  let synced = 0;
  for (let g = 0; g < groups.length; g++) synced += groups[g].length - 1;
  for (let a = 0; a < arrays.length; a++) {
    const arr = arrays[a];
    if (!arr) continue;
    for (let g = 0; g < groups.length; g++) {
      const members = groups[g];
      if (members.length < 2) continue;
      const value = arr[members[0]];
      for (let m = 1; m < members.length; m++) arr[members[m]] = value;
    }
  }
  return synced;
}

// 8-neighbour table. Interior steps are direct; steps that leave a face fold
// across cube edges onto the adjacent face (preserving along-edge index
// orientation), landing one cell inside the new face. Corners fold across two
// edges. Every listed neighbour is physically adjacent, the relation is
// symmetric, and all 8 slots per vertex are distinct linear indices.
function computeNeighbors(n) {
  const S = n + 1, total = 6 * S * S;
  const meta = duplicateMeta(n);
  const phys = meta.phys, groups = meta.groups;
  const et = edgeTable();
  const nb = new Int32Array(8 * total);

  function fold(f, I, J) {
    let fc = f, ic = I, jc = J;
    for (let guard = 0; guard < 4; guard++) {
      if (ic >= 0 && ic <= n && jc >= 0 && jc <= n) break;
      let edge, along;
      if (ic < 0) { edge = 0; along = jc; }
      else if (ic > n) { edge = 1; along = jc; }
      else if (jc < 0) { edge = 2; along = ic; }
      else { edge = 3; along = ic; }
      const info = et[fc][edge];
      const tg = info.orient > 0 ? along : n - along;
      if (info.gEdge === 0) { ic = 1; jc = tg; }
      else if (info.gEdge === 1) { ic = n - 1; jc = tg; }
      else if (info.gEdge === 2) { jc = 1; ic = tg; }
      else { jc = n - 1; ic = tg; }
      fc = info.g;
    }
    ic = Math.max(0, Math.min(n, Math.round(ic)));
    jc = Math.max(0, Math.min(n, Math.round(jc)));
    return fc * S * S + jc * S + ic;
  }

  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= n; j++) {
      for (let i = 0; i <= n; i++) {
        const a = f * S * S + j * S + i;
        const base = a * 8;
        const corner = (i === 0 || i === n) && (j === 0 || j === n);
        for (let k = 0; k < 8; k++) {
          const di = OFFSETS[k][0], dj = OFFSETS[k][1];
          const I = i + di, J = j + dj;
          let target;
          if (I >= 0 && I <= n && J >= 0 && J <= n) target = f * S * S + J * S + I;
          else target = fold(f, I, J);
          nb[base + k] = target;
        }
        if (corner) {
          // A cube corner only has 6 distinct ring-1 physical neighbours, so
          // two folded slots repeat a neighbour. Fill duplicate slots with an
          // unused face copy of a neighbour already in this corner's ring so
          // all 8 slots remain distinct indices without changing adjacency.
          for (let k = 0; k < 8; k++) {
            const target = nb[base + k];
            let used = false;
            for (let q = 0; q < k; q++) if (nb[base + q] === target) { used = true; break; }
            if (!used) continue;
            let replacement = -1;
            for (let q = 0; q < 8 && replacement < 0; q++) {
              const mates = groups[phys[nb[base + q]]];
              for (let m = 0; m < mates.length; m++) {
                const alt = mates[m];
                let taken = false;
                for (let z = 0; z < k; z++) if (nb[base + z] === alt) { taken = true; break; }
                if (!taken) { replacement = alt; break; }
              }
            }
            if (replacement >= 0) nb[base + k] = replacement;
          }
        }
      }
    }
  }
  return nb;
}

export function buildNeighbors(n) {
  if (!Number.isInteger(n) || n < 2) throw Error('Invalid grid size.');
  let nb = neighborCache.get(n);
  if (!nb) {
    nb = computeNeighbors(n);
    neighborCache.set(n, nb);
  }
  return nb;
}

// ---------------------------------------------------------------------------
// Bilinear sampling

export function sampleGrid(grid, d) {
  const n = grid.n;
  const S = n + 1;
  const face = faceIndex(d);
  const uv = faceUV(face, d);
  const x = (uv[0] + 1) * n / 2;
  const y = (uv[1] + 1) * n / 2;
  let i0 = Math.floor(x), j0 = Math.floor(y);
  if (i0 < 0) i0 = 0; else if (i0 > n - 1) i0 = n - 1;
  if (j0 < 0) j0 = 0; else if (j0 > n - 1) j0 = n - 1;
  const fx = clamp(x - i0, 0, 1);
  const fy = clamp(y - j0, 0, 1);
  const base = face * S * S + j0 * S + i0;
  const i00 = base, i10 = base + 1, i01 = base + S, i11 = base + S + 1;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  const e = grid.elev;
  const w = grid.water;
  const elev = e[i00] * w00 + e[i10] * w10 + e[i01] * w01 + e[i11] * w11;
  // Water surface reconstruction: wet corners contribute their stored water level,
  // dry corners contribute their own terrain height. The interpolated "wet level"
  // therefore meets the ground smoothly at shores, so water edges are smooth level
  // sets inside grid cells instead of whole-cell squares. NO_WATER is returned when
  // no weighted corner is wet.
  let hasWet = false;
  const c00 = w[i00] > WATER_NONE_LIMIT && w00 > 0 ? (hasWet = true, w[i00]) : e[i00];
  const c10 = w[i10] > WATER_NONE_LIMIT && w10 > 0 ? (hasWet = true, w[i10]) : e[i10];
  const c01 = w[i01] > WATER_NONE_LIMIT && w01 > 0 ? (hasWet = true, w[i01]) : e[i01];
  const c11 = w[i11] > WATER_NONE_LIMIT && w11 > 0 ? (hasWet = true, w[i11]) : e[i11];
  if (!hasWet) return { elev, water: NO_WATER };
  return { elev, water: c00 * w00 + c10 * w10 + c01 * w01 + c11 * w11 };
}

// ---------------------------------------------------------------------------
// Quantised encoding (u16q: little-endian uint16 codes, value = code*0.25 - 4200)

export function encodeGrid({ n, elev, water }) {
  const S = n + 1, count = 6 * S * S;
  const eb = new Uint8Array(count * 2);
  const wb = new Uint8Array(count * 2);
  for (let i = 0; i < count; i++) {
    const ec = clamp(Math.round((elev[i] - GRID_OFFSET) / GRID_QUANT), 0, WATER_NONE_CODE - 1);
    eb[2 * i] = ec & 255;
    eb[2 * i + 1] = ec >>> 8;
    const wv = water[i];
    let wc;
    if (!(wv > WATER_NONE_LIMIT)) wc = WATER_NONE_CODE;
    else wc = clamp(Math.round((wv - GRID_OFFSET) / GRID_QUANT), 0, WATER_NONE_CODE - 1);
    wb[2 * i] = wc & 255;
    wb[2 * i + 1] = wc >>> 8;
  }
  return {
    n,
    encoding: 'u16q',
    scale: GRID_QUANT,
    offset: GRID_OFFSET,
    elevation: bytesToBase64(eb),
    water: bytesToBase64(wb)
  };
}

export function decodeGrid(encoded) {
  const fail = () => { throw Error('Invalid terrain grid.'); };
  if (!encoded || typeof encoded !== 'object') fail();
  const n = encoded.n;
  if (!Number.isInteger(n) || n < 16 || n > 192) fail();
  if (encoded.encoding !== 'u16q' || encoded.scale !== GRID_QUANT || encoded.offset !== GRID_OFFSET) fail();
  if (typeof encoded.elevation !== 'string' || typeof encoded.water !== 'string') fail();
  const S = n + 1, count = 6 * S * S, byteLen = count * 2;
  let eb, wb;
  try {
    eb = base64ToBytes(encoded.elevation);
    wb = base64ToBytes(encoded.water);
  } catch (err) { fail(); }
  if (eb.length !== byteLen || wb.length !== byteLen) fail();
  const elev = new Float32Array(count);
  const water = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const ec = eb[2 * i] | (eb[2 * i + 1] << 8);
    if (ec === WATER_NONE_CODE) fail();
    elev[i] = ec * GRID_QUANT + GRID_OFFSET;
    const wc = wb[2 * i] | (wb[2 * i + 1] << 8);
    water[i] = wc === WATER_NONE_CODE ? NO_WATER : wc * GRID_QUANT + GRID_OFFSET;
  }
  return { n, elev, water };
}

// ---------------------------------------------------------------------------
// Generation

function resolveSettings(settings) {
  const src = settings && typeof settings === 'object' ? settings : {};
  const lf = Number.isFinite(src.landFraction) ? src.landFraction : DEFAULT_GRID_SETTINGS.landFraction;
  const style = STYLES.includes(src.style) ? src.style : DEFAULT_GRID_SETTINGS.style;
  return { landFraction: clamp(lf, 0.05, 0.9), style };
}

function resolveN(options) {
  const src = options && typeof options === 'object' ? options : {};
  if (src.n === undefined) return GRID_N;
  if (!Number.isFinite(src.n)) return GRID_N;
  return clamp(Math.round(src.n), 16, 192);
}

function rawElevation(d, seed, style) {
  const wf = style.warpFreq;
  const wx = fbm(d, wf, seed + 501, 3) * style.warpAmt;
  const wy = fbm(d, wf, seed + 502, 3) * style.warpAmt;
  const wz = fbm(d, wf, seed + 503, 3) * style.warpAmt;
  const dw = unit(d[0] + wx, d[1] + wy, d[2] + wz);
  let h = fbm(dw, style.continentFreq, seed, 5) * style.continentAmp;
  h += fbm(d, style.rollingFreq, seed + 48, 4) * style.rollingAmp;
  const ridge = Math.pow(1 - Math.abs(fbm(dw, style.ridgeFreq, seed + 216, 4)), 3);
  const belt = smooth((fbm(dw, style.beltFreq, seed + 11, 3) - style.beltLo) / style.beltWidth);
  h += ridge * style.ridgeAmp * belt;
  return h;
}

// Shift every elevation by a constant so the area-weighted share of vertices
// above sea level equals targetFraction. Shape is preserved; only the constant
// datum moves. Results stay clamped to the valid elevation range.
function calibrateLand(elev, weights, totalWeight, targetFraction) {
  const total = elev.length;
  const target = targetFraction * totalWeight;
  let lo = -15000, hi = 15000;
  for (let it = 0; it < 56; it++) {
    const mid = (lo + hi) * 0.5;
    let landW = 0;
    for (let i = 0; i < total; i++) if (elev[i] + mid > 0) landW += weights[i];
    if (landW < target) lo = mid; else hi = mid;
  }
  const shift = (lo + hi) * 0.5;
  if (shift === 0) return;
  for (let i = 0; i < total; i++) elev[i] = clamp(elev[i] + shift, MIN_ELEV, MAX_ELEV);
}

// Min-heap keyed by filled height then index, used by Priority-Flood.
function floodAndFlow(elev, n, nbTable) {
  const S = n + 1, total = 6 * S * S;
  const filled = new Float64Array(total);
  const visited = new Uint8Array(total);
  const heap = new Int32Array(total);
  let hs = 0;

  function push(idx) {
    let c = hs++;
    heap[c] = idx;
    while (c > 0) {
      const p = (c - 1) >> 1;
      const a = heap[c], b = heap[p];
      if (filled[a] < filled[b] || (filled[a] === filled[b] && a < b)) {
        heap[c] = b; heap[p] = a; c = p;
      } else break;
    }
  }
  function pop() {
    const top = heap[0];
    const last = heap[--hs];
    if (hs > 0) {
      heap[0] = last;
      let c = 0;
      for (;;) {
        let l = (c << 1) + 1;
        if (l >= hs) break;
        const r = l + 1;
        let m = l;
        if (r < hs) {
          const a = heap[r], b = heap[l];
          if (filled[a] < filled[b] || (filled[a] === filled[b] && a < b)) m = r;
        }
        const x = heap[m], y = heap[c];
        if (filled[x] < filled[y] || (filled[x] === filled[y] && x < y)) {
          heap[c] = x; heap[m] = y; c = m;
        } else break;
      }
    }
    return top;
  }

  let outlets = 0;
  for (let i = 0; i < total; i++) {
    if (elev[i] <= 0) {
      filled[i] = elev[i];
      visited[i] = 1;
      push(i);
      outlets++;
    }
  }
  if (outlets === 0) {
    let lowest = 0;
    for (let i = 1; i < total; i++) if (elev[i] < elev[lowest]) lowest = i;
    filled[lowest] = elev[lowest];
    visited[lowest] = 1;
    push(lowest);
  }
  while (hs > 0) {
    const c = pop();
    const hc = filled[c];
    const base = c * 8;
    for (let k = 0; k < 8; k++) {
      const nb = nbTable[base + k];
      if (visited[nb]) continue;
      visited[nb] = 1;
      const rise = hc + FLOOD_EPS;
      filled[nb] = elev[nb] > rise ? elev[nb] : rise;
      push(nb);
    }
  }

  // Steepest positive descent on the filled surface; ocean cells have no downstream.
  const down = new Int32Array(total);
  down.fill(-1);
  for (let i = 0; i < total; i++) {
    if (elev[i] <= 0) continue;
    const fi = filled[i];
    const base = i * 8;
    let best = 0, bestJ = -1;
    for (let k = 0; k < 8; k++) {
      const j = nbTable[base + k];
      const drop = (fi - filled[j]) / DIST_MULT[k];
      if (drop > best) { best = drop; bestJ = j; }
    }
    down[i] = bestJ;
  }

  // Flow accumulation: 1 per land cell, processed high to low on the filled surface.
  const accum = new Float64Array(total);
  const land = [];
  for (let i = 0; i < total; i++) {
    if (elev[i] > 0) { accum[i] = 1; land.push(i); }
  }
  land.sort((a, b) => (filled[b] - filled[a]) || (b - a));
  for (let m = 0; m < land.length; m++) {
    const i = land[m];
    const d = down[i];
    if (d >= 0 && elev[d] > 0) accum[d] += accum[i];
  }
  syncDuplicateVertices(n, filled, accum);
  return { filled, down, accum };
}

export function generateGrid(seed, settings = {}, options = {}) {
  const n = resolveN(options);
  const cfg = resolveSettings(settings);
  const style = STYLE_PRESETS[cfg.style];
  const S = n + 1, total = 6 * S * S;
  const s = Number.isFinite(seed) ? (seed >>> 0) : 0;

  // 1. Raw recipe + area weights.
  const raw = new Float64Array(total);
  const weights = new Float64Array(total);
  let idx = 0;
  for (let f = 0; f < 6; f++) {
    for (let j = 0; j <= n; j++) {
      const v = -1 + 2 * j / n;
      for (let i = 0; i <= n; i++, idx++) {
        const u = -1 + 2 * i / n;
        const d = faceDirection(f, u, v);
        raw[idx] = rawElevation(d, s, style);
        const q = 1 + u * u + v * v;
        weights[idx] = 1 / (q * Math.sqrt(q));
      }
    }
  }

  // 2. Calibrate land share with a constant shift (weighted quantile search).
  let totalWeight = 0;
  for (let i = 0; i < total; i++) totalWeight += weights[i];
  const elev = new Float32Array(total);
  for (let i = 0; i < total; i++) elev[i] = raw[i];
  calibrateLand(elev, weights, totalWeight, cfg.landFraction);

  const nbTable = buildNeighbors(n);

  // 3. Thermal erosion (synchronous deltas, 8 passes).
  const cellSize = 2 * RADIUS / n;
  const maxDrop = new Float64Array(8);
  for (let k = 0; k < 8; k++) maxDrop[k] = EROSION_TALUS * cellSize * DIST_MULT[k];
  const delta = new Float64Array(total);
  for (let pass = 0; pass < EROSION_PASSES; pass++) {
    delta.fill(0);
    for (let i = 0; i < total; i++) {
      const hi = elev[i];
      const base = i * 8;
      for (let k = 0; k < 8; k++) {
        const j = nbTable[base + k];
        const excess = hi - elev[j] - maxDrop[k];
        if (excess > 0) {
          // EROSION_DAMP is spread over the 8 neighbour links (explicit
          // diffusion stability: pair rate * 16 <= 2, so <= 0.125 per link).
          const move = excess * (EROSION_DAMP / 8);
          delta[i] -= move;
          delta[j] += move;
        }
      }
    }
    for (let i = 0; i < total; i++) elev[i] = clamp(elev[i] + delta[i], MIN_ELEV, MAX_ELEV);
    syncDuplicateVertices(n, elev);
  }

  // Sediment transport moves coasts; restore the calibrated land share before
  // hydrology without changing the shape of the terrain.
  calibrateLand(elev, weights, totalWeight, cfg.landFraction);

  // 4. Stream-power carving rounds + final flood/flow.
  for (let round = 0; round < CARVE_ROUNDS; round++) {
    const { accum } = floodAndFlow(elev, n, nbTable);
    for (let i = 0; i < total; i++) {
      if (elev[i] > 0 && accum[i] > 1) {
        elev[i] -= Math.min(40, 0.45 * Math.pow(accum[i], 0.45));
      }
    }
    for (let i = 0; i < total; i++) elev[i] = clamp(elev[i], MIN_ELEV, MAX_ELEV);
    syncDuplicateVertices(n, elev);
  }

  // Channel incision lowers land slightly; recalibrate once more so the final
  // baked grid lands on the requested share before lakes/rivers are assigned.
  calibrateLand(elev, weights, totalWeight, cfg.landFraction);

  const { filled, accum } = floodAndFlow(elev, n, nbTable);
  const water = new Float32Array(total);
  water.fill(NO_WATER);
  let lakeCells = 0, riverCells = 0;
  const isRiver = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    const ev = elev[i];
    if (ev <= 0) continue;
    const depth = filled[i] - ev;
    if (depth >= LAKE_MIN_DEPTH) {
      // Keep the lake surface flat at the flood level; cap absurd depths by
      // raising the submerged bed rather than tilting the water surface.
      const level = filled[i];
      const maxBed = level - LAKE_MAX_DEPTH;
      if (ev < maxBed) elev[i] = maxBed;
      water[i] = level;
      lakeCells++;
    } else if (accum[i] >= RIVER_MIN && ev > 0.9) {
      const channel = clamp(0.8 + 0.4 * Math.log2(accum[i] / RIVER_MIN), 0.6, 6);
      const bank = ev;
      water[i] = bank - 0.1;
      elev[i] = Math.max(bank - channel, 0.2);
      isRiver[i] = 1;
      riverCells++;
    }
  }
  syncDuplicateVertices(n, elev, water);

  // Drop isolated one-vertex lake pits: at grid resolution they would render as
  // tiny diamond specks rather than believable lakes. Genuine lakes (2x2 cells
  // or larger) survive because their vertices have at least two wet neighbours.
  const dropWater = new Uint8Array(total);
  for (let i = 0; i < total; i++) {
    if (water[i] <= WATER_NONE_LIMIT || isRiver[i]) continue;
    let wetNeighbours = 0;
    const base = i * 8;
    for (let k = 0; k < 8; k++) if (water[nbTable[base + k]] > WATER_NONE_LIMIT) wetNeighbours++;
    if (wetNeighbours < 2) dropWater[i] = 1;
  }
  for (let i = 0; i < total; i++) {
    if (dropWater[i]) { water[i] = NO_WATER; lakeCells--; }
  }
  if (lakeCells < 0) lakeCells = 0;
  syncDuplicateVertices(n, water);

  let landWeight = 0, maxElevation = -Infinity;
  for (let i = 0; i < total; i++) {
    const ev = clamp(elev[i], MIN_ELEV, MAX_ELEV);
    elev[i] = ev;
    if (ev > 0) landWeight += weights[i];
    if (ev > maxElevation) maxElevation = ev;
  }

  return {
    n,
    elevation: elev,
    water,
    stats: {
      landFraction: landWeight / totalWeight,
      lakeCells,
      riverCells,
      maxElevation
    }
  };
}
