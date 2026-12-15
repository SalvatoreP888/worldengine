// Pure cube-sphere tile geometry shared by the terrain worker, the
// main-thread fallback and the unit tests. No DOM and no Three.js.
//
// The vertex layout, winding and skirt are a direct port of meshFor() and
// tileDesc() from the v0.1 game.mjs so the rendered terrain stays identical.
// Normals are analytic (computed from two extra field samples per vertex) so
// shading is continuous across tile and cube-face boundaries. Generator 2
// worlds also carry per-vertex colour inputs for the per-fragment shader.

import {
  RADIUS,
  clamp,
  fbm,
  field,
  terrainColor,
  scatterAt,
  treeDensity,
  faceDirection,
  tileBounds,
} from './world.mjs';

export const TILE_N = 32;
export const TILE_STRIDE = TILE_N + 1; // samples per side
export const TILE_VERTICES = TILE_STRIDE * TILE_STRIDE + 4 * TILE_N; // top grid + skirt ring
export const TILE_INDICES = TILE_N * TILE_N * 6 + 4 * TILE_N * 6; // top triangles + skirt triangles

// Tree patches use the same fixed global cell lattice as the v0.1 shell.
export const TREE_LEVEL = 10;
export const TREE_CELLS = 16;
export const TREE_GRID = 16384;

const SKIRT_FRACTION = 0.055;
const SKIRT_MIN_DEPTH = 1;
const SKIRT_MAX_DEPTH = 350;
const NORMAL_STEP_FRACTION = 0.35;
const BOUNDS_MARGIN = 1e-6; // radians added to the tile angular radius
const CAP_EPSILON = 1e-9;

function normalize3(x, y, z) {
  const length = Math.hypot(x, y, z) || 1;
  return [x / length, y / length, z / length];
}

function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function tileKey(f, level, x, y) {
  return `${f}/${level}/${x}/${y}`;
}

// Descriptor for one cube-face tile. `center` is a plain { x, y, z } object
// (planet-centred meters) so descriptors stay structured-clone friendly for
// workers; the TerrainManager converts as needed for Three.js.
export function tileDesc(f, level, x, y) {
  const [u, v, size] = tileBounds(level, x, y);
  const d = faceDirection(f, u + size * 0.5, v + size * 0.5);
  return {
    f,
    l: level,
    x,
    y,
    u,
    v,
    size,
    d,
    id: tileKey(f, level, x, y),
    center: { x: d[0] * RADIUS, y: d[1] * RADIUS, z: d[2] * RADIUS },
    width: size * RADIUS,
  };
}

export function rootTiles() {
  const roots = [];
  for (let f = 0; f < 6; f++) roots.push(tileDesc(f, 0, 0, 0));
  return roots;
}

function resolveTileGeometry(tile) {
  if (!tile || typeof tile !== 'object') {
    throw new TypeError('buildTileData requires a tile descriptor.');
  }
  const { f, u, v, size } = tile;
  if (!Number.isInteger(f) || f < 0 || f > 5) {
    throw new RangeError(`buildTileData: invalid cube face ${f}.`);
  }
  if (!Number.isFinite(u) || !Number.isFinite(v) || !Number.isFinite(size) || size <= 0) {
    throw new RangeError('buildTileData: tile bounds must be finite with a positive size.');
  }
  let center = tile.center;
  if (!center || !Number.isFinite(center.x) || !Number.isFinite(center.y) || !Number.isFinite(center.z)) {
    const d = faceDirection(f, u + size * 0.5, v + size * 0.5);
    center = { x: d[0] * RADIUS, y: d[1] * RADIUS, z: d[2] * RADIUS };
  }
  const width = Number.isFinite(tile.width) ? tile.width : size * RADIUS;
  return { f, u, v, size, center, width };
}

// Same perimeter walk as v0.1 meshFor: top row, right side, bottom row, left side.
function buildPerimeter() {
  const stride = TILE_STRIDE;
  const perimeter = [];
  for (let x = 0; x <= TILE_N; x++) perimeter.push(x);
  for (let y = 1; y <= TILE_N; y++) perimeter.push(y * stride + TILE_N);
  for (let x = TILE_N - 1; x >= 0; x--) perimeter.push(TILE_N * stride + x);
  for (let y = TILE_N - 1; y > 0; y--) perimeter.push(y * stride);
  return perimeter;
}

export function buildTileData(compiled, tile) {
  if (!compiled || typeof compiled !== 'object') {
    throw new TypeError('buildTileData requires a compiled world.');
  }
  const { f, u, v, size, center, width } = resolveTileGeometry(tile);
  const isGen2 = (compiled.generator ?? 1) !== 1;
  const seed = compiled.seed;
  const stride = TILE_STRIDE;
  const topVertexCount = stride * stride;
  const perimeter = buildPerimeter();
  const totalVertices = topVertexCount + perimeter.length;

  // Assemble in full-precision doubles and convert at the end. The v0.1 code
  // pushed doubles into plain arrays and let Three's Float32BufferAttribute
  // round once; keeping the same order reproduces its buffers bit for bit.
  const positions = new Array(totalVertices * 3);
  const colors = new Array(totalVertices * 3);
  const normals = new Array(totalVertices * 3);
  const heights = new Array(topVertexCount);
  let aH = null;
  let aWater = null;
  let aTemp = null;
  let aMoist = null;
  let aDensity = null;
  let aDetail = null;
  let aSlope = null;
  if (isGen2) {
    aH = new Array(totalVertices);
    aWater = new Array(totalVertices);
    aTemp = new Array(totalVertices);
    aMoist = new Array(totalVertices);
    aDensity = new Array(totalVertices);
    aDetail = new Array(totalVertices);
    aSlope = new Array(totalVertices);
  }

  const normalStep = (size / TILE_N) * NORMAL_STEP_FRACTION;
  let p = 0;
  let c = 0;
  let n = 0;
  let vi = 0;

  for (let y = 0; y <= TILE_N; y++) {
    const vv = v + size * y / TILE_N;
    for (let x = 0; x <= TILE_N; x++) {
      const uu = u + size * x / TILE_N;
      const d = faceDirection(f, uu, vv);
      const sample = field(compiled, d);
      const r = RADIUS + sample.surface;
      const px = d[0] * r;
      const py = d[1] * r;
      const pz = d[2] * r;
      positions[p++] = px - center.x;
      positions[p++] = py - center.y;
      positions[p++] = pz - center.z;

      // Analytic normal from two extra field samples slightly along +u and +v.
      // The parameter step is in face coordinates, so it stays valid outside
      // this tile and across cube-face edges, keeping normals continuous.
      const d1 = faceDirection(f, uu + normalStep, vv);
      const r1 = RADIUS + field(compiled, d1).surface;
      const d2 = faceDirection(f, uu, vv + normalStep);
      const r2 = RADIUS + field(compiled, d2).surface;
      const e1x = d1[0] * r1 - px;
      const e1y = d1[1] * r1 - py;
      const e1z = d1[2] * r1 - pz;
      const e2x = d2[0] * r2 - px;
      const e2y = d2[1] * r2 - py;
      const e2z = d2[2] * r2 - pz;
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      const nLength = Math.hypot(nx, ny, nz);
      if (nLength > 0) {
        nx /= nLength;
        ny /= nLength;
        nz /= nLength;
      } else {
        nx = d[0];
        ny = d[1];
        nz = d[2];
      }
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      normals[n++] = nx;
      normals[n++] = ny;
      normals[n++] = nz;

      const color = terrainColor(sample, compiled, d);
      colors[c++] = color[0];
      colors[c++] = color[1];
      colors[c++] = color[2];
      heights[vi] = sample.surface;
      if (isGen2) {
        aH[vi] = sample.h;
        aWater[vi] = sample.water;
        aTemp[vi] = sample.temperature;
        aMoist[vi] = sample.moisture;
        aDensity[vi] = treeDensity(seed, d);
        aDetail[vi] = 1 + fbm(d, 80, seed + 309, 3) * 0.35 + sample.rough * 0.003;
        // Slope measure: 0 on a base-sphere-flat plain, larger on steep terrain.
        aSlope[vi] = clamp(1 - (nx * d[0] + ny * d[1] + nz * d[2]), 0, 1);
      }
      vi++;
    }
  }

  // Top surface: (a, b, c), (b, e, c) with a = y*stride + x, b = a + 1,
  // c = a + stride, e = c + 1 — identical to the original winding.
  const indices = new Uint32Array(TILE_INDICES);
  let ii = 0;
  for (let y = 0; y < TILE_N; y++) {
    for (let x = 0; x < TILE_N; x++) {
      const a = y * stride + x;
      const b = a + 1;
      const cc = a + stride;
      const e = cc + 1;
      indices[ii++] = a;
      indices[ii++] = b;
      indices[ii++] = cc;
      indices[ii++] = b;
      indices[ii++] = e;
      indices[ii++] = cc;
    }
  }

  // Downward skirts hide coarse/fine boundary gaps. Skirt vertices sit at the
  // same direction as their perimeter vertex, lowered by the skirt depth, and
  // use 0.8x the perimeter colour and the perimeter vertex's analytic normal.
  const base = topVertexCount;
  const depth = clamp(width * SKIRT_FRACTION, SKIRT_MIN_DEPTH, SKIRT_MAX_DEPTH);
  for (let i = 0; i < perimeter.length; i++) {
    const index = perimeter[i];
    const ox = positions[index * 3] + center.x;
    const oy = positions[index * 3 + 1] + center.y;
    const oz = positions[index * 3 + 2] + center.z;
    const d = normalize3(ox, oy, oz);
    const r = RADIUS + heights[index] - depth;
    positions[p++] = d[0] * r - center.x;
    positions[p++] = d[1] * r - center.y;
    positions[p++] = d[2] * r - center.z;
    colors[c++] = colors[index * 3] * 0.8;
    colors[c++] = colors[index * 3 + 1] * 0.8;
    colors[c++] = colors[index * 3 + 2] * 0.8;
    const skirtIndex = base + i;
    normals[skirtIndex * 3] = normals[index * 3];
    normals[skirtIndex * 3 + 1] = normals[index * 3 + 1];
    normals[skirtIndex * 3 + 2] = normals[index * 3 + 2];
    if (isGen2) {
      aH[skirtIndex] = aH[index];
      aWater[skirtIndex] = aWater[index];
      aTemp[skirtIndex] = aTemp[index];
      aMoist[skirtIndex] = aMoist[index];
      aDensity[skirtIndex] = aDensity[index];
      aDetail[skirtIndex] = aDetail[index];
      aSlope[skirtIndex] = aSlope[index];
    }
  }

  for (let i = 0; i < perimeter.length; i++) {
    const j = (i + 1) % perimeter.length;
    indices[ii++] = perimeter[i];
    indices[ii++] = base + i;
    indices[ii++] = perimeter[j];
    indices[ii++] = perimeter[j];
    indices[ii++] = base + i;
    indices[ii++] = base + j;
  }

  const result = {
    positions: Float32Array.from(positions),
    colors: Float32Array.from(colors),
    indices,
    normals: Float32Array.from(normals),
  };
  if (isGen2) {
    result.aH = Float32Array.from(aH);
    result.aWater = Float32Array.from(aWater);
    result.aTemp = Float32Array.from(aTemp);
    result.aMoist = Float32Array.from(aMoist);
    result.aDensity = Float32Array.from(aDensity);
    result.aDetail = Float32Array.from(aDetail);
    result.aSlope = Float32Array.from(aSlope);
  }
  return result;
}

// Evaluates one 16x16 tree patch (level 10) on the fixed global cell lattice.
// Used by the worker tree protocol and the main-thread fallback. Returns plain
// structured-clone friendly arrays.
export function buildTreePatchData(compiled, tile) {
  if (!compiled || typeof compiled !== 'object') {
    throw new TypeError('buildTreePatchData requires a compiled world.');
  }
  if (!tile || typeof tile !== 'object') {
    throw new TypeError('buildTreePatchData requires a tree-patch tile descriptor.');
  }
  const { f, x, y } = tile;
  if (!Number.isInteger(f) || f < 0 || f > 5) {
    throw new RangeError(`buildTreePatchData: invalid cube face ${f}.`);
  }
  if (tile.l !== undefined && tile.l !== TREE_LEVEL) {
    throw new RangeError(`buildTreePatchData: tree patches use level ${TREE_LEVEL}.`);
  }
  const maxPatch = (2 ** TREE_LEVEL) - 1;
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x > maxPatch || y > maxPatch) {
    throw new RangeError(`buildTreePatchData: patch coordinates must be integers in 0..${maxPatch}.`);
  }
  const trees = [], rocks = [], bushes = [];
  const normalizeProp = item => ({ d: [item.d[0], item.d[1], item.d[2]], h: item.h, size: item.size, shade: item.shade });
  const normalizeKind = kind => (kind === 'broadleaf' || kind === 'pine' || kind === 'fir' ? kind : 'fir');
  for (let cy = 0; cy < TREE_CELLS; cy++) {
    const gy = y * TREE_CELLS + cy;
    for (let cx = 0; cx < TREE_CELLS; cx++) {
      const gx = x * TREE_CELLS + cx;
      const cell = scatterAt(compiled, f, gx, gy, TREE_GRID);
      if (cell.tree) {
        trees.push({
          d: [cell.tree.d[0], cell.tree.d[1], cell.tree.d[2]],
          h: cell.tree.h,
          size: cell.tree.size,
          shade: cell.tree.shade,
          kind: normalizeKind(cell.tree.kind),
        });
      }
      if (cell.rock) rocks.push(normalizeProp(cell.rock));
      if (cell.bush) bushes.push(normalizeProp(cell.bush));
    }
  }
  return { trees, rocks, bushes, count: trees.length };
}

function centerDirectionOf(tile) {
  const center = tile.center;
  if (
    center &&
    Number.isFinite(center.x) &&
    Number.isFinite(center.y) &&
    Number.isFinite(center.z) &&
    (center.x !== 0 || center.y !== 0 || center.z !== 0)
  ) {
    return normalize3(center.x, center.y, center.z);
  }
  if (Array.isArray(tile.d) && tile.d.length === 3 && tile.d.every(Number.isFinite)) {
    return normalize3(tile.d[0], tile.d[1], tile.d[2]);
  }
  if (Number.isFinite(tile.f) && Number.isFinite(tile.u) && Number.isFinite(tile.v) && Number.isFinite(tile.size)) {
    return faceDirection(tile.f, tile.u + tile.size * 0.5, tile.v + tile.size * 0.5);
  }
  throw new TypeError('Tile descriptor is missing its centre direction.');
}

// Conservative spherical bounds for a tile:
//   { centerDir: [x, y, z], angularRadius, corners: [[x,y,z] x 4] }
// angularRadius is the largest centre-to-corner angle plus a small 1e-6 rad
// margin. Tiles are geodesically convex on a cube face, so the farthest point
// of a tile from its centre is one of its four corners.
export function createTileBounds(tile) {
  if (
    !tile ||
    typeof tile !== 'object' ||
    !Number.isFinite(tile.f) ||
    !Number.isFinite(tile.u) ||
    !Number.isFinite(tile.v) ||
    !Number.isFinite(tile.size) ||
    tile.size <= 0
  ) {
    throw new TypeError('createTileBounds requires a tile descriptor with f, u, v and size.');
  }
  const centerDir = centerDirectionOf(tile);
  const corners = [
    faceDirection(tile.f, tile.u, tile.v),
    faceDirection(tile.f, tile.u + tile.size, tile.v),
    faceDirection(tile.f, tile.u, tile.v + tile.size),
    faceDirection(tile.f, tile.u + tile.size, tile.v + tile.size),
  ];
  let angularRadius = 0;
  for (const corner of corners) {
    const cosine = clamp(dot3(centerDir, corner), -1, 1);
    const angle = Math.acos(cosine);
    if (angle > angularRadius) angularRadius = angle;
  }
  return { centerDir, angularRadius: angularRadius + BOUNDS_MARGIN, corners };
}

// True when any dirty cap { d: [x, y, z], r: meters } can affect the tile.
// A cap affects every direction within r / RADIUS radians of its centre, so it
// intersects the tile's spherical bounding cap when
//   angle(tileCenterDir, capDir) <= tileAngularRadius + cap.r / RADIUS + 1e-9.
// The comparison is done with cos() because it is equivalent on [0, pi] and
// avoids an acos() per cap per cached tile.
export function tilesIntersectCaps(tile, caps) {
  if (!Array.isArray(caps) || caps.length === 0) return false;
  const bounds = createTileBounds(tile);
  const [cx, cy, cz] = bounds.centerDir;
  for (let i = 0; i < caps.length; i++) {
    const cap = caps[i];
    if (!cap || !Array.isArray(cap.d) || cap.d.length !== 3) continue;
    const dx = cap.d[0];
    const dy = cap.d[1];
    const dz = cap.d[2];
    if (!Number.isFinite(dx) || !Number.isFinite(dy) || !Number.isFinite(dz)) continue;
    const length = Math.hypot(dx, dy, dz);
    if (length === 0) continue;
    if (!Number.isFinite(cap.r) || cap.r < 0) continue; // malformed cap
    const limit = bounds.angularRadius + cap.r / RADIUS + CAP_EPSILON;
    if (limit >= Math.PI) return true;
    const alignment = (cx * dx + cy * dy + cz * dz) / length;
    if (alignment >= Math.cos(limit) - 1e-12) return true;
  }
  return false;
}
