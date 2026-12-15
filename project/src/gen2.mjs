// Generator revision 2: baked global grid + procedural detail + indexed strokes + climate/biomes.
import { RADIUS, clamp, mix, smooth, unit, dot, hash, fbm, faceDirection, faceIndex, faceUV } from './core.mjs';
import { NO_WATER, sampleGrid } from './grid.mjs';

export const BIOME_THRESHOLD = 0.05;
export const LAND_BIOMES = ['forest', 'grass', 'desert', 'snow', 'tundra', 'savanna'];

// Spatial stroke index: 4x4 buckets per cube face. A stroke is registered in every bucket
// whose centre is within (stroke radius + bucket angular radius), making lookup exact and
// order-preserving: applicable strokes are visited in their original save order.
const BUCKET_B = 4;
const BUCKET_SIZE = 2 / BUCKET_B;
let bucketInfo = null;

function getBucketInfo() {
  if (bucketInfo) return bucketInfo;
  bucketInfo = [];
  for (let face = 0; face < 6; face++) {
    for (let by = 0; by < BUCKET_B; by++) {
      for (let bx = 0; bx < BUCKET_B; bx++) {
        const u0 = -1 + bx * BUCKET_SIZE, v0 = -1 + by * BUCKET_SIZE;
        const center = faceDirection(face, u0 + BUCKET_SIZE / 2, v0 + BUCKET_SIZE / 2);
        let minDot = 1;
        for (const [u, v] of [[u0, v0], [u0 + BUCKET_SIZE, v0], [u0, v0 + BUCKET_SIZE], [u0 + BUCKET_SIZE, v0 + BUCKET_SIZE]]) {
          const c = faceDirection(face, u, v);
          minDot = Math.min(minDot, dot(center, c));
        }
        bucketInfo.push({ face, bx, by, center, radius: Math.acos(clamp(minDot, -1, 1)) + 1e-9 });
      }
    }
  }
  return bucketInfo;
}

export function buildStrokeIndex(strokes) {
  const buckets = Array.from({ length: 6 * BUCKET_B * BUCKET_B }, () => []);
  if (!strokes.length) return buckets;
  const info = getBucketInfo();
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    const edge = s.edge ?? Math.cos(s.r / RADIUS);
    const re = s.r / RADIUS;
    for (const b of info) {
      const reach = re + b.radius;
      if (reach >= Math.PI || dot(b.center, s.d) >= Math.cos(reach) - 1e-12) {
        buckets[(b.face * BUCKET_B + b.by) * BUCKET_B + b.bx].push(s);
      }
    }
  }
  return buckets;
}

export function strokesNear(compiled, d) {
  const buckets = compiled._strokeBuckets;
  if (!buckets) return compiled.strokes;
  const face = faceIndex(d);
  const uv = faceUV(face, d);
  const bx = clamp(Math.floor((uv[0] + 1) / BUCKET_SIZE), 0, BUCKET_B - 1);
  const by = clamp(Math.floor((uv[1] + 1) / BUCKET_SIZE), 0, BUCKET_B - 1);
  return buckets[(face * BUCKET_B + by) * BUCKET_B + bx];
}

function ridgeValue(d, seed) {
  return Math.pow(1 - Math.abs(fbm(d, 9, seed + 216, 4)), 3) * Math.max(0, fbm(d, 4.6, seed + 11, 3) + 0.22);
}

export function treeDensity(seed, d) {
  const v = fbm(d, 22, seed + 140, 3);
  return clamp(0.62 + v * 1.4, 0.1, 1);
}

// Continuous land-biome weights shared by classification and colour blending.
export function landWeights(temperature, moisture) {
  const polar = 1 - smooth((temperature - 0.04) / 0.085);
  const cold = 1 - smooth((temperature - 0.16) / 0.13);
  const open = (1 - polar) * (1 - cold);
  const warm = 1 - cold;
  const arid = 1 - smooth((moisture + 0.36) / 0.36);
  const humid = smooth((moisture - 0.03) / 0.24);
  const hot = smooth((temperature - 0.46) / 0.22);
  const tropical = smooth((temperature - 0.72) / 0.16);
  const desertFactor = arid * (1 - 0.7 * tropical);
  const wSnow = polar;
  const wTundra = (1 - polar) * cold;
  const wDesert = open * desertFactor;
  const wForest = open * (1 - desertFactor) * humid;
  const dryOpen = open * (1 - desertFactor) * (1 - humid);
  const wSavanna = dryOpen * hot;
  const wGrass = dryOpen * (1 - hot) + (open + wTundra) * 1e-6 + warm * 1e-9;
  return { snow: wSnow, tundra: wTundra, desert: wDesert, savanna: wSavanna, forest: wForest, grass: wGrass };
}

function strongestBiome(w) {
  let best = 'grass', bestW = -1;
  for (const k of LAND_BIOMES) if (w[k] > bestW) { bestW = w[k]; best = k; }
  return best;
}

// East tangent used for the simplified prevailing-wind rain shadow.
function eastTangent(d) {
  if (Math.hypot(d[2], d[0]) < 0.08) return [1, 0, 0];
  return unit(d[2], 0, -d[0]);
}

function rainShadow(compiled, d, elevBase, seed) {
  const grid = compiled._grid;
  if (!grid) return 0;
  const east = eastTangent(d);
  const up = unit(d[0] - east[0] * 0.07, d[1] - east[1] * 0.07, d[2] - east[2] * 0.07);
  const upwindElev = sampleGrid(grid, up).elev;
  return clamp((elevBase - upwindElev) / 1400, -0.18, 0.36);
}

function climate(compiled, d, h, elevBase) {
  const seed = compiled.seed, sea = compiled.sea;
  const lat = Math.abs(d[1]);
  const temperature = clamp(
    0.98 - Math.pow(lat, 1.3) * 1.0 - Math.max(h - sea, 0) / 7600 + fbm(d, 4.5, seed + 34, 3) * 0.13,
    0, 1
  );
  const moisture = clamp(
    0.12 + fbm(d, 3.4, seed + 990, 4) * 0.9 + 0.30 * Math.cos(lat * Math.PI * 2.5) - rainShadow(compiled, d, elevBase, seed),
    -1, 1
  );
  return { temperature, moisture };
}

export function fieldV2(compiled, d) {
  const seed = compiled.seed, sea = compiled.sea;
  const grid = compiled._grid;
  let elevBase, wetLevel = NO_WATER;
  if (grid) {
    const g = sampleGrid(grid, d);
    elevBase = g.elev;
    wetLevel = g.water;
  } else {
    elevBase = -680 + fbm(d, 15, seed + 48, 4) * 100;
  }

  const landFactor = smooth((elevBase + 120) / 900);
  const mountain = clamp(elevBase / 3200, 0, 1);
  // Mid-scale rolling hills plus craggy ridges on high ground, derived from the
  // same noise sample so relief gets sharper without another octave lookup.
  const hills = fbm(d, 48, seed + 707, 3);
  const crags = clamp(1 - Math.abs(hills) * 2.35, 0, 1);
  const detailMid = (hills * (5 + 15 * mountain) + (crags - 0.38) * (3 + 48 * mountain)) * landFactor;
  const rough = fbm(d, 410, seed + 608, 3) * 21 * (0.35 + 0.65 * landFactor) + fbm(d, 3200, seed + 718, 2) * 3.2;

  // Inland water: the reconstructed wet level meets the terrain smoothly at shores.
  // Calm the procedural detail over water and near-shore shallows so lake beds and
  // river channels stay submerged, while the water outline follows a smooth level set.
  const hasWet = wetLevel > NO_WATER / 2;
  const wetBaseDepth = hasWet ? wetLevel - elevBase : 0;
  const waterDamp = hasWet ? 1 - 0.9 * smooth(wetBaseDepth / 2.4) : 1;
  let h = elevBase + (detailMid + rough) * waterDamp;

  let override = null, weight = 0;
  let rolling = null, ridge = null;
  const strokes = strokesNear(compiled, d);
  for (let i = 0; i < strokes.length; i++) {
    const s = strokes[i];
    const edge = s.edge ?? Math.cos(s.r / RADIUS);
    const v = dot(d, s.d);
    if (v <= edge) continue;
    const a = smooth((v - edge) / (1 - edge)) * s.s;
    if (s.tool === 'land') {
      if (rolling === null) { rolling = fbm(d, 15, seed + 48, 4); ridge = ridgeValue(d, seed); }
      h = mix(h, Math.max(h, sea + 360 + rolling * 420 + ridge * 1250), a);
    } else if (s.tool === 'ocean') {
      if (rolling === null) rolling = fbm(d, 15, seed + 48, 4);
      h = mix(h, Math.min(h, sea - 420 + rolling * 85), a);
    } else if (s.tool === 'raise') {
      h += a * 850;
    } else if (s.tool === 'lower') {
      h -= a * 850;
    } else if (a > BIOME_THRESHOLD) {
      override = s.tool;
      weight = a;
    }
  }

  h = clamp(h, -4200, 6200);
  let inlandWater = NO_WATER;
  if (hasWet && h < wetLevel - 0.03) inlandWater = wetLevel;
  const water = Math.max(sea, inlandWater > NO_WATER / 2 ? inlandWater : -Infinity);
  const { temperature, moisture } = climate(compiled, d, h, elevBase);

  let biome;
  if (h < sea) biome = 'ocean';
  else if (inlandWater > NO_WATER / 2 && inlandWater > h) biome = 'lake';
  else if (h - sea < 24) biome = 'shore';
  else biome = strongestBiome(landWeights(temperature, moisture));
  if (override && h > sea + 28 && biome !== 'ocean' && biome !== 'lake') biome = override;

  return { h, surface: Math.max(h, water), biome, temperature, moisture, rough, water };
}

// sRGB palette bytes (converted through the standard transfer curve).
const srgb = n => { n /= 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; };
const rgb = (r, g, b) => [srgb(r), srgb(g), srgb(b)];
export const PALETTE = {
  deep: rgb(8, 32, 58), mid: rgb(14, 72, 108), shallow: rgb(34, 132, 142),
  shoal: rgb(112, 176, 160),
  sand: rgb(198, 176, 128), forest: rgb(30, 78, 42), grass: rgb(94, 142, 70),
  desert: rgb(192, 146, 90), snow: rgb(224, 234, 238), rock: rgb(112, 104, 96),
  tundra: rgb(132, 142, 124), savanna: rgb(152, 150, 88), sparse: rgb(112, 136, 78)
};
const palette = PALETTE;
const mix3 = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];

// Biome tints shared by the CPU colour path and the gen2 fragment shader.
export function landTones(temperature, moisture, density, n80) {
  const dryPatch = 1 - smooth((moisture - 0.03) / 0.24);
  const forestTone = mix3(palette.sparse, palette.forest, 0.35 + 0.65 * density);
  const grassTone = mix3(palette.grass, palette.savanna, 0.30 * dryPatch * (0.5 + 0.5 * density));
  const savannaTone = mix3(palette.savanna, palette.desert, 0.35 * smooth((density - 0.45) / 0.4));
  const desertTone = mix3(palette.desert, palette.sand, 0.24 * smooth((density - 0.5) / 0.4));
  const tundraTone = mix3(palette.tundra, palette.rock, 0.28 * (1 - density));
  const strata = 0.5 + 0.5 * Math.sin((1 - temperature) * 6.0 + moisture * 3.0 + density * 4.0);
  const rockTone = mix3([palette.rock[0] * 0.78, palette.rock[1] * 0.78, palette.rock[2] * 0.78],
    [palette.rock[0] * 1.18, palette.rock[1] * 1.18, palette.rock[2] * 1.18], strata);
  return { forestTone, grassTone, savannaTone, desertTone, tundraTone, rockTone };
}

export function terrainColorV2(f, world, d) {
  const seed = world.seed, sea = world.sea;
  const n80 = fbm(d, 80, seed + 309, 3);
  let c;
  if (f.water > f.h) {
    const depth = f.water - f.h;
    if (f.water <= sea + 1e-9) {
      // Ocean: pale shoal water at the shoreline, teal shallows, then mid and deep blue.
      const q = clamp(depth / 800, 0, 1);
      const low = mix3(palette.shoal, palette.shallow, smooth(depth / 18));
      c = q < .35 ? mix3(low, palette.mid, q / .35) : mix3(palette.mid, palette.deep, (q - .35) / .65);
    } else {
      // Lakes and rivers: shallow-to-mid freshwater tint.
      const q = clamp(depth / 110, 0, 1);
      const low = mix3(palette.shoal, palette.shallow, smooth(depth / 5));
      c = mix3(low, palette.mid, q);
    }
  } else {
    const w = landWeights(f.temperature, f.moisture);
    const total = w.snow + w.tundra + w.desert + w.savanna + w.forest + w.grass || 1;
    const density = treeDensity(seed, d);
    const tones = landTones(f.temperature, f.moisture, density, n80);
    const base = {
      snow: palette.snow, tundra: tones.tundraTone, desert: tones.desertTone,
      savanna: tones.savannaTone, forest: tones.forestTone, grass: tones.grassTone
    };
    c = [0, 0, 0];
    for (const k of LAND_BIOMES) {
      const wk = w[k] / total;
      c[0] += base[k][0] * wk; c[1] += base[k][1] * wk; c[2] += base[k][2] * wk;
    }
    const hRel = f.h - sea;
    // Sandy shore fringe blends smoothly into the low coastal land.
    const shoreBlend = 1 - smooth((hRel - 8) / 62);
    if (shoreBlend > 0) c = mix3(c, palette.sand, shoreBlend * 0.82);
    const snowShare = w.snow / total;
    const rock = clamp((hRel - 1100) / 1900, 0, 0.86);
    c = mix3(c, tones.rockTone, rock * (1 - 0.55 * snowShare));
    const snowNoise = clamp((density - 0.62) * 2.2, -1, 1);
    c = mix3(c, palette.snow, smooth((hRel - 2450 + snowNoise * 500) / 1300));
  }
  const detail = 1 + n80 * .35 + f.rough * .003;
  return [clamp(c[0] * detail, 0, 1), clamp(c[1] * detail, 0, 1), clamp(c[2] * detail, 0, 1)];
}

function classifyTreeKind(f, edgeHash) {
  const warmth = (f.temperature - 0.36) + (f.moisture - 0.04) * 0.35 + (edgeHash - 0.5) * 0.16;
  if (warmth <= 0) return 'fir';
  // Warm, comparatively dry forest patches favour umbrella pines; wetter ones broadleaf hardwoods.
  if (f.moisture < 0.07 && f.temperature > 0.5) return 'pine';
  return 'broadleaf';
}

// One permanent tree-lattice cell produces a tree, or (when no tree grows there) a
// deterministic ground prop: a rock boulder or a low bush depending on biome.
// A single field sample drives the whole cell so scattering props costs no extra
// terrain evaluations in the worker.
export function cellScatterV2(compiled, face, x, y, grid = 16384) {
  const seed = compiled.seed;
  const a = hash(x, y, face, seed + 101), b = hash(x, y, face, seed + 102);
  const d = faceDirection(face, -1 + 2 * (x + .1 + .8 * a) / grid, -1 + 2 * (y + .1 + .8 * b) / grid);
  const f = fieldV2(compiled, d);
  let tree = null;
  if (f.biome === 'forest' && f.h >= compiled.sea + 35 && f.water <= f.h + 0.01 &&
      hash(x, y, face, seed + 103) <= 0.85 * treeDensity(seed, d)) {
    tree = {
      id: `${face}:${x}:${y}`, d, h: f.h,
      size: 3.5 + hash(x, y, face, seed + 104) * 7,
      shade: hash(x, y, face, seed + 105),
      kind: classifyTreeKind(f, hash(x, y, face, seed + 106))
    };
  }
  let rock = null, bush = null;
  if (!tree) {
    const land = f.h > compiled.sea + 4 && f.biome !== 'ocean' && f.biome !== 'lake' && f.water <= f.h;
    if (land) {
      let rockChance = 0.028;
      if (f.biome === 'shore' || f.biome === 'snow' || f.biome === 'tundra' || f.biome === 'desert') rockChance = 0.075;
      else if (f.biome === 'grass' || f.biome === 'savanna') rockChance = 0.045;
      else if (f.biome === 'forest') rockChance = 0.018;
      if (hash(x, y, face, seed + 201) < rockChance) {
        rock = {
          d, h: f.h,
          size: 0.8 + hash(x, y, face, seed + 202) * 2.6,
          shade: hash(x, y, face, seed + 203)
        };
      } else {
        let bushChance = 0;
        if (f.biome === 'forest') bushChance = 0.14;
        else if (f.biome === 'grass' || f.biome === 'savanna') bushChance = 0.09;
        else if (f.biome === 'tundra') bushChance = 0.04;
        if (bushChance > 0 && hash(x, y, face, seed + 204) < bushChance * (0.5 + 0.7 * treeDensity(seed, d))) {
          bush = {
            d, h: f.h,
            size: 0.9 + hash(x, y, face, seed + 205) * 1.5,
            shade: hash(x, y, face, seed + 206)
          };
        }
      }
    }
  }
  return { tree, rock, bush };
}

export function treeAtV2(compiled, face, x, y, grid = 16384) {
  return cellScatterV2(compiled, face, x, y, grid).tree;
}
