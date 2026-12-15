// Public world facade. Renderer never owns geography: every view queries this versioned field.
// Generator 1 is the preserved v1 recipe (src/v1.mjs); generator 2 is the grid + detail engine (src/gen2.mjs).
import * as v1 from './v1.mjs';
import {
  RADIUS, VERSION, GENERATOR, TAU, clamp, mix, smooth, unit, dot, hash, noise, fbm,
  faceDirection, faceUV, tileBounds, faceIndex, normalizeDirection, base64ToBytes
} from './core.mjs';
import { STYLES as GRID_STYLES, GRID_N, encodeGrid, decodeGrid, generateGrid } from './grid.mjs';
import { fieldV2, terrainColorV2, treeAtV2, cellScatterV2, treeDensity, buildStrokeIndex } from './gen2.mjs';

export {
  RADIUS, VERSION, GENERATOR, TAU, clamp, mix, smooth, unit, dot, hash, noise, fbm,
  faceDirection, faceUV, tileBounds, faceIndex
};
export const TOOLS = ['land', 'ocean', 'raise', 'lower', 'forest', 'grass', 'desert', 'snow'];
export const BIOMES = ['forest', 'grass', 'desert', 'snow', 'tundra', 'savanna'];
export const STYLES = [...GRID_STYLES];
export const DEFAULT_SETTINGS = { landFraction: 0.38, style: 'continents' };
export const MAX_STROKES = 1600;
export const MAX_SEED = 4294967295;

const copySettings = s => ({ landFraction: s.landFraction, style: s.style });
const defaultSettings = () => ({ ...DEFAULT_SETTINGS });

export function normalizeSettings(settings) {
  const src = settings && typeof settings === 'object' ? settings : {};
  const landFraction = Number.isFinite(src.landFraction) ? clamp(src.landFraction, 0.05, 0.9) : DEFAULT_SETTINGS.landFraction;
  const style = STYLES.includes(src.style) ? src.style : DEFAULT_SETTINGS.style;
  return { landFraction, style };
}

export function makeStroke(tool, direction, radius, strength) {
  const d = unit(...direction);
  return { tool, d, r: clamp(radius, 300, 55000), s: clamp(strength, .05, 1) };
}

export function generateWorld(seed = 13428, settings = {}, options = {}) {
  const s = normalizeSettings(settings);
  const s32 = (Number(seed) >>> 0);
  const n = Number.isFinite(options.gridN) ? clamp(Math.round(options.gridN), 16, 192) : GRID_N;
  const g = generateGrid(s32, s, { n });
  const grid = encodeGrid({ n: g.n, elev: g.elevation, water: g.water });
  return {
    version: VERSION, generator: 2, radius: RADIUS, name: options.name ?? 'Untitled world',
    seed: s32, generated: true, sea: 0, settings: s, grid, strokes: []
  };
}

export function newWorld(seed = 13428, generated = false, options = {}) {
  const generator = options.generator ?? GENERATOR;
  const s32 = (Number(seed) >>> 0);
  if (generator === 1) {
    return {
      version: VERSION, generator: 1, radius: RADIUS, name: options.name ?? 'Untitled world',
      seed: s32, generated: !!generated, sea: 0, settings: defaultSettings(), grid: null, strokes: []
    };
  }
  if (generated) return generateWorld(s32, options.settings ?? {}, { gridN: options.gridN, name: options.name });
  return {
    version: VERSION, generator: 2, radius: RADIUS, name: options.name ?? 'Untitled world',
    seed: s32, generated: false, sea: 0, settings: normalizeSettings(options.settings), grid: null, strokes: []
  };
}

// Compiled grids are decoded once per serialized grid object and shared across stroke edits.
const decodedGridCache = new WeakMap();

function decodedGrid(encoded) {
  if (!encoded) return null;
  let decoded = decodedGridCache.get(encoded);
  if (!decoded) {
    decoded = decodeGrid(encoded);
    decodedGridCache.set(encoded, decoded);
  }
  return decoded;
}

export function compileWorld(world) {
  const generator = world.generator ?? 1;
  if (generator === 1) {
    const legacy = v1.compileWorld({
      ...world,
      strokes: world.strokes.map(s => ({ tool: s.tool, d: [...s.d], r: s.r, s: s.s }))
    });
    return {
      ...legacy, version: world.version ?? 1, generator: 1, settings: defaultSettings(), grid: null,
      _compiled: true
    };
  }
  const strokes = world.strokes.map(s => {
    const c = { tool: s.tool, d: [...s.d], r: s.r, s: s.s };
    c.edge = Math.cos(c.r / RADIUS);
    return c;
  });
  return {
    ...world, version: world.version ?? VERSION, generator: 2, settings: normalizeSettings(world.settings),
    grid: world.grid ?? null, strokes, _grid: decodedGrid(world.grid), _strokeBuckets: buildStrokeIndex(strokes), _compiled: true
  };
}

export function field(compiled, d) {
  if ((compiled.generator ?? 1) === 1) return v1.field(compiled, d);
  return fieldV2(compiled, d);
}

export function terrainColor(sample, compiled, d) {
  if ((compiled.generator ?? 1) === 1) return v1.terrainColor(sample, compiled, d);
  return terrainColorV2(sample, compiled, d);
}

export function treeAt(compiled, face, x, y, grid = 16384) {
  if ((compiled.generator ?? 1) === 1) return v1.treeAt(compiled, face, x, y, grid);
  return treeAtV2(compiled, face, x, y, grid);
}

// Combined cell query used by worker patches: one field sample yields the tree (if
// any) and optional rock/bush ground props. Generator 1 has no ground props.
export function scatterAt(compiled, face, x, y, grid = 16384) {
  if ((compiled.generator ?? 1) === 1) {
    return { tree: v1.treeAt(compiled, face, x, y, grid), rock: null, bush: null };
  }
  return cellScatterV2(compiled, face, x, y, grid);
}

export { treeDensity };

function validGrid(encoded) {
  if (!encoded || typeof encoded !== 'object') throw Error('Unsupported or damaged planet file.');
  const { n, encoding, scale, offset, elevation, water } = encoded;
  if (!Number.isInteger(n) || n < 16 || n > 192 || encoding !== 'u16q' || scale !== 0.25 || offset !== -4200) {
    throw Error('Unsupported or damaged planet file.');
  }
  if (typeof elevation !== 'string' || typeof water !== 'string') throw Error('Unsupported or damaged planet file.');
  const expectedBytes = 6 * (n + 1) * (n + 1) * 2;
  const b64 = /^[A-Za-z0-9+/]*={0,2}$/;
  if (!b64.test(elevation) || !b64.test(water)) throw Error('Unsupported or damaged planet file.');
  let eb, wb;
  try { eb = base64ToBytes(elevation); wb = base64ToBytes(water); } catch { throw Error('Unsupported or damaged planet file.'); }
  if (eb.length !== expectedBytes || wb.length !== expectedBytes) throw Error('Unsupported or damaged planet file.');
  // Elevation code 65535 is the water "none" sentinel and is never valid terrain;
  // reject it here so a malformed grid fails validation rather than grid decoding later.
  for (let i = 0; i < eb.length; i += 2) {
    if ((eb[i] | (eb[i + 1] << 8)) === 65535) throw Error('Unsupported or damaged planet file.');
  }
  return { n, encoding: 'u16q', scale: 0.25, offset: -4200, elevation, water };
}

export function validateWorld(input) {
  if (!input || typeof input !== 'object') throw Error('Unsupported or damaged planet file.');
  const ver = input.version;
  if (ver !== 1 && ver !== 2) throw Error('Unsupported or damaged planet file.');
  if (input.radius !== RADIUS || !Number.isInteger(input.seed) || input.seed < 0 || input.seed > 4294967295 ||
    typeof input.generated !== 'boolean' || !Number.isFinite(input.sea) || Math.abs(input.sea) > 2000 ||
    !Array.isArray(input.strokes) || input.strokes.length > MAX_STROKES) {
    throw Error('Unsupported or damaged planet file.');
  }

  let generator = 1, settings = defaultSettings(), grid = null;
  if (ver === 2) {
    generator = input.generator;
    if (generator !== 1 && generator !== 2) throw Error('Unsupported or damaged planet file.');
    const st = input.settings;
    if (!st || typeof st !== 'object' || !Number.isFinite(st.landFraction) || st.landFraction < 0.05 || st.landFraction > 0.9 || !STYLES.includes(st.style)) {
      throw Error('Unsupported or damaged planet file.');
    }
    settings = copySettings(st);
    if (generator === 2 && input.generated) grid = validGrid(input.grid);
    else if (input.grid != null) throw Error('Unsupported or damaged planet file.');
  }

  const strokes = input.strokes.map(s => {
    if (!s || !TOOLS.includes(s.tool) || !Array.isArray(s.d) || s.d.length !== 3 || !s.d.every(Number.isFinite)) {
      throw Error('Invalid terrain stroke.');
    }
    const len = Math.hypot(...s.d);
    if (len < 0.9 || len > 1.1 || !Number.isFinite(s.r) || s.r < 300 || s.r > 55000 || !Number.isFinite(s.s) || s.s < .05 || s.s > 1) {
      throw Error('Invalid terrain stroke.');
    }
    return { tool: s.tool, d: normalizeDirection(s.d), r: s.r, s: s.s };
  });

  return {
    version: VERSION, generator, radius: RADIUS,
    name: typeof input.name === 'string' ? input.name.slice(0, 80) : 'Untitled world',
    seed: input.seed, generated: input.generated, sea: input.sea, settings, grid, strokes
  };
}
