/**
 * Rebuild the single-file delivery from the canonical source without editing it.
 * Usage from any directory:
 *   node tools/build-standalone.mjs --mode=cdn
 *   node tools/build-standalone.mjs --mode=offline --three=/absolute/path/to/three.module.js
 * Optional --out=/absolute/path.html. The original prototype is never overwritten.
 * This deliberately supports the current two-module source shape only. If the
 * game gains additional imports, replace it with a real bundler; do not silently
 * remove unknown imports.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = Object.fromEntries(process.argv.slice(2).map(arg => {
  const match = /^--([^=]+)=(.*)$/.exec(arg);
  if (!match) throw new Error(`Expected --name=value, received ${arg}`);
  return [match[1], match[2]];
}));
for (const key of Object.keys(args)) if (!['mode', 'three', 'out'].includes(key)) throw new Error(`Unknown option: ${key}`);
const mode = args.mode ?? 'cdn';
if (!['cdn', 'offline'].includes(mode)) throw new Error('Mode must be cdn or offline');
const out = path.resolve(args.out ?? path.join(root, 'prototype', mode === 'offline' ? 'Living_Planet_Offline.html' : 'Living_Planet_Rebuilt.html'));
if (out === path.join(root, 'prototype', 'Living_Planet_v0.1.html')) throw new Error('Refusing to overwrite original prototype');

const [html, css, worldSource, gameSource] = await Promise.all([
  readFile(path.join(root, 'project/index.html'), 'utf8'),
  readFile(path.join(root, 'project/src/style.css'), 'utf8'),
  readFile(path.join(root, 'project/src/world.mjs'), 'utf8'),
  readFile(path.join(root, 'project/src/game.mjs'), 'utf8'),
]);
const world = worldSource.replace(/\bexport\s+(?=(?:const|function)\b)/g, '');
const expectedImports = [
  "import * as THREE from 'three';",
  "import {RADIUS,clamp,unit,dot,hash,newWorld,compileWorld,field,terrainColor,faceDirection,faceUV,tileBounds,treeAt,makeStroke,validateWorld} from './world.mjs';",
];
let game = gameSource;
for (const statement of expectedImports) {
  if (!game.includes(statement)) throw new Error('Source import shape changed; update bundler deliberately');
  game = game.replace(statement, '');
}
if (/^\s*(import|export)\s/m.test(game) || /^\s*(import|export)\s/m.test(world)) throw new Error('Additional modules require a real bundler');
const stylesheetTag = '<link rel="stylesheet" href="./src/style.css">';
if (!html.includes(stylesheetTag)) throw new Error('Expected stylesheet tag not found');
const scriptPattern = /<script type="importmap">[\s\S]*?<\/script><script type="module">[\s\S]*?<\/script>/;
if (!scriptPattern.test(html)) throw new Error('Expected entry scripts not found');

let loader;
let dependencySha256 = null;
if (mode === 'offline') {
  const dependency = await readFile(path.resolve(args.three ?? path.join(root, 'project/node_modules/three/build/three.module.js')), 'utf8');
  if (!/REVISION\s*=\s*['"]160['"]/.test(dependency)) throw new Error('Expected the pinned Three.js revision 160 distribution');
  dependencySha256 = createHash('sha256').update(dependency).digest('hex');
  // Escape '<' so embedded library text cannot terminate the enclosing script tag.
  const literal = JSON.stringify(dependency).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  loader = `const rendererSource = ${literal};\n const rendererURL = URL.createObjectURL(new Blob([rendererSource], {type:'text/javascript'}));\n let THREE;\n try { THREE = await import(rendererURL); } finally { URL.revokeObjectURL(rendererURL); }`;
} else {
  loader = "let THREE;\n try { THREE=await import('https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'); } catch(e) { THREE=await import('https://unpkg.com/three@0.160.1/build/three.module.js'); }";
}
const failure = mode === 'offline'
  ? 'Unable to start the embedded 3D engine. Use a desktop browser with WebGL enabled, or serve the source project locally.'
  : 'Unable to load the 3D engine. Connect to the internet and use a WebGL-capable browser, or run the local source project.';
const script = `<script type="module">\ntry {\n ${loader}\n${world}\n${game}\n} catch(e) { document.querySelector('#loading-msg').textContent=${JSON.stringify(failure)};document.querySelector('#loading-error').textContent=e.message;console.error(e); }\n</script>`;
const result = html.replace(stylesheetTag, () => `<style>${css}</style>`).replace(scriptPattern, () => script);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, result);
console.log(JSON.stringify({ mode, file: out, bytes: Buffer.byteLength(result), sha256: createHash('sha256').update(result).digest('hex'), dependencySha256, sourceChanged: false }, null, 2));
