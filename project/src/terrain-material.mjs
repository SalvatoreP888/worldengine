// Per-fragment terrain colour for generator 2 worlds.
//
// The same colour recipe as terrainColorV2() in gen2.mjs is evaluated in the
// fragment shader from interpolated per-vertex attributes (height, water level,
// temperature, moisture, forest density and detail), which removes the
// per-vertex coastline/biome stair-stepping while keeping the linear RGB
// palette identical. Generator 1 worlds keep the legacy vertex-coloured
// MeshStandardMaterial.

import * as THREE from 'three';
import { PALETTE } from './gen2.mjs';

function glslFloat(value) {
  const number = Number(value);
  const text = String(number);
  return /[.eE]/.test(text) ? text : `${text}.0`;
}

function glslVec3(color) {
  return `vec3(${glslFloat(color[0])}, ${glslFloat(color[1])}, ${glslFloat(color[2])})`;
}

// Embed the linear RGB numbers from PALETTE at module initialisation.
const PALETTE_GLSL = [
  `const vec3 LP_DEEP = ${glslVec3(PALETTE.deep)};`,
  `const vec3 LP_MID = ${glslVec3(PALETTE.mid)};`,
  `const vec3 LP_SHALLOW = ${glslVec3(PALETTE.shallow)};`,
  `const vec3 LP_SHOAL = ${glslVec3(PALETTE.shoal)};`,
  `const vec3 LP_SAND = ${glslVec3(PALETTE.sand)};`,
  `const vec3 LP_FOREST = ${glslVec3(PALETTE.forest)};`,
  `const vec3 LP_GRASS = ${glslVec3(PALETTE.grass)};`,
  `const vec3 LP_DESERT = ${glslVec3(PALETTE.desert)};`,
  `const vec3 LP_SNOW = ${glslVec3(PALETTE.snow)};`,
  `const vec3 LP_ROCK = ${glslVec3(PALETTE.rock)};`,
  `const vec3 LP_TUNDRA = ${glslVec3(PALETTE.tundra)};`,
  `const vec3 LP_SAVANNA = ${glslVec3(PALETTE.savanna)};`,
  `const vec3 LP_SPARSE = ${glslVec3(PALETTE.sparse)};`,
].join('\n');

const VERTEX_DECLARATIONS = /* glsl */ `
attribute float aH;
attribute float aWater;
attribute float aTemp;
attribute float aMoist;
attribute float aDensity;
attribute float aDetail;
varying float vLpH;
varying float vLpWater;
varying float vLpTemp;
varying float vLpMoist;
varying float vLpDensity;
varying float vLpDetail;
`;

const VERTEX_ASSIGNMENTS = /* glsl */ `
vLpH = aH;
vLpWater = aWater;
vLpTemp = aTemp;
vLpMoist = aMoist;
vLpDensity = aDensity;
vLpDetail = aDetail;
`;

const FRAGMENT_HEADER = /* glsl */ `
uniform float uSea;
varying float vLpH;
varying float vLpWater;
varying float vLpTemp;
varying float vLpMoist;
varying float vLpDensity;
varying float vLpDetail;
${PALETTE_GLSL}

float lpSmooth(float x) {
  float t = clamp(x, 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}

vec3 lpWaterColor(float depth, float waterLevel) {
  if (waterLevel <= uSea + 1.0e-9) {
    // Ocean: pale shoal water at the shoreline, teal shallows, then mid and deep blue.
    float q = clamp(depth / 800.0, 0.0, 1.0);
    vec3 low = mix(LP_SHOAL, LP_SHALLOW, lpSmooth(depth / 18.0));
    return q < 0.35 ? mix(low, LP_MID, q / 0.35) : mix(LP_MID, LP_DEEP, (q - 0.35) / 0.65);
  }
  // Lakes and rivers: shallow-to-mid freshwater tint.
  float q = clamp(depth / 110.0, 0.0, 1.0);
  vec3 low = mix(LP_SHOAL, LP_SHALLOW, lpSmooth(depth / 5.0));
  return mix(low, LP_MID, q);
}

vec3 lpColor() {
  float h = vLpH;
  float water = vLpWater;
  float depth = water - h;
  float t = vLpTemp;
  float m = vLpMoist;

  // landWeights(temperature, moisture) from gen2.mjs.
  float polar = 1.0 - lpSmooth((t - 0.04) / 0.085);
  float cold = 1.0 - lpSmooth((t - 0.16) / 0.13);
  float open = (1.0 - polar) * (1.0 - cold);
  float warm = 1.0 - cold;
  float arid = 1.0 - lpSmooth((m + 0.36) / 0.36);
  float humid = lpSmooth((m - 0.03) / 0.24);
  float hot = lpSmooth((t - 0.46) / 0.22);
  float tropical = lpSmooth((t - 0.72) / 0.16);
  float desertFactor = arid * (1.0 - 0.7 * tropical);
  float wSnow = polar;
  float wTundra = (1.0 - polar) * cold;
  float wDesert = open * desertFactor;
  float wForest = open * (1.0 - desertFactor) * humid;
  float dryOpen = open * (1.0 - desertFactor) * (1.0 - humid);
  float wSavanna = dryOpen * hot;
  float wGrass = dryOpen * (1.0 - hot) + (open + wTundra) * 1.0e-6 + warm * 1.0e-9;

  float total = wSnow + wTundra + wDesert + wSavanna + wForest + wGrass;
  if (total == 0.0) total = 1.0;

  vec3 forestTone = mix(LP_SPARSE, LP_FOREST, 0.35 + 0.65 * vLpDensity);
  vec3 landCol = (
    LP_SNOW * wSnow +
    LP_TUNDRA * wTundra +
    LP_DESERT * wDesert +
    LP_SAVANNA * wSavanna +
    forestTone * wForest +
    LP_GRASS * wGrass
  ) / total;

  float hRel = h - uSea;
  float shoreBlend = 1.0 - lpSmooth((hRel - 8.0) / 62.0);
  if (shoreBlend > 0.0) landCol = mix(landCol, LP_SAND, shoreBlend * 0.82);
  float rock = clamp((hRel - 1400.0) / 1800.0, 0.0, 0.82);
  float snowShare = wSnow / total;
  if (snowShare < 0.6) landCol = mix(landCol, LP_ROCK, rock * (1.0 - snowShare));
  if (hRel > 2700.0) landCol = mix(landCol, LP_SNOW, lpSmooth((hRel - 2700.0) / 1400.0));

  vec3 waterCol = lpWaterColor(max(depth, 0.0), water);
  // Anti-aliased shoreline band between land colour and water colour.
  float wm = lpSmooth(clamp((depth + 0.6) / 1.2, 0.0, 1.0));
  vec3 col = mix(landCol, waterCol, wm);
  col *= vLpDetail;
  return clamp(col, 0.0, 1.0);
}
`;

function replaceChunk(source, token, replacement, label) {
  if (typeof source !== 'string' || !source.includes(token)) {
    throw new Error(`Terrain shader is missing ${label || token}.`);
  }
  return source.replace(token, replacement);
}

// Creates a fresh MeshStandardMaterial for one generator-2 terrain revision.
// `sea` is baked into the shader's uSea uniform (via onBeforeCompile).
export function createGen2Material(sea = 0) {
  const seaLevel = Number.isFinite(sea) ? sea : 0;
  const material = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0 });
  material.name = 'LivingPlanetGen2Terrain';
  material.userData.lpSea = seaLevel;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uSea = { value: seaLevel };
    shader.vertexShader = replaceChunk(
      shader.vertexShader,
      '#include <common>',
      `#include <common>\n${VERTEX_DECLARATIONS}`,
      'vertex #include <common>'
    );
    shader.vertexShader = replaceChunk(
      shader.vertexShader,
      '#include <begin_vertex>',
      `#include <begin_vertex>\n${VERTEX_ASSIGNMENTS}`,
      'vertex #include <begin_vertex>'
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      '#include <common>',
      `#include <common>\n${FRAGMENT_HEADER}`,
      'fragment #include <common>'
    );
    shader.fragmentShader = replaceChunk(
      shader.fragmentShader,
      '#include <color_fragment>',
      'diffuseColor.rgb *= lpColor();',
      'fragment #include <color_fragment>'
    );
  };
  material.customProgramCacheKey = () => 'lp-gen2-material';
  return material;
}

// Exposed for unit tests and debugging.
export const GEN2_SHADER_SOURCE = Object.freeze({
  vertexDeclarations: VERTEX_DECLARATIONS,
  vertexAssignments: VERTEX_ASSIGNMENTS,
  fragmentHeader: FRAGMENT_HEADER,
});
