/**
 * Rebuild the single-file delivery from the canonical source without editing it.
 * Usage from any directory:
 *   node tools/build-standalone.mjs --mode=cdn
 *   node tools/build-standalone.mjs --mode=offline --three=/absolute/path/to/three.module.js
 * Optional --out=/absolute/path.html. The original prototype is never overwritten.
 *
 * The project is a small graph of dependency-free ES modules. Instead of pulling in a
 * bundler dependency this script performs a deliberate, narrow source transform:
 *   - resolves relative imports between project/src modules into a tiny module registry,
 *   - maps the bare 'three' import to the loader-provided namespace,
 *   - rewrites `export` declarations / lists into registry exports,
 *   - bundles the terrain worker separately and passes it through a blob URL hook.
 * It fails loudly on import/export syntax it does not understand.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import path from 'node:path';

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

const srcDir = path.join(root, 'project/src');
const ENTRY = 'game.mjs';
const WORKER_ENTRY = 'terrain.worker.mjs';

function moduleId(spec, fromId) {
  if (spec === 'three') return 'three';
  if (!spec.startsWith('.')) throw new Error(`Unsupported bare import '${spec}' in ${fromId}`);
  const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(fromId), spec));
  return resolved;
}

function transformModule(id, source) {
  const exports = [];
  let code = source;

  // import { a, b as c } from './x.mjs';  |  import * as ns from '...';  |  import '...';
  code = code.replace(/^import\s+([\s\S]*?)\s+from\s+['"]([^'"]+)['"];?[ \t]*$/gm, (match, clause, spec) => {
    const target = moduleId(spec, id);
    const ref = target === 'three' ? '__three' : `__require(${JSON.stringify(target)})`;
    clause = clause.trim();
    const ns = /^\*\s+as\s+([A-Za-z_$][\w$]*)$/.exec(clause);
    if (ns) return `const ${ns[1]} = ${ref};`;
    const named = /^\{([\s\S]*)\}$/.exec(clause);
    if (named) {
      const parts = named[1].split(',').map(part => part.trim()).filter(Boolean).map(part => {
        const m = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(part);
        if (!m) throw new Error(`Unsupported import specifier '${part}' in ${id}`);
        return m[2] ? `${m[1]}: ${m[2]}` : m[1];
      });
      return `const { ${parts.join(', ')} } = ${ref};`;
    }
    if (/^[A-Za-z_$][\w$]*$/.test(clause)) return `const ${clause} = ${ref}.default;`;
    throw new Error(`Unsupported import clause '${clause}' in ${id}`);
  });
  code = code.replace(/^import\s+['"]([^'"]+)['"];?[ \t]*$/gm, (m, spec) => `__require(${JSON.stringify(moduleId(spec, id))});`);

  // export { a, b as c };  and  export { ... } from '...';
  code = code.replace(/^export\s*\{([\s\S]*?)\}\s*(?:from\s*['"]([^'"]+)['"])?\s*;?[ \t]*$/gm, (m, list, spec) => {
    const parts = list.split(',').map(p => p.trim()).filter(Boolean).map(p => {
      const mm = /^([A-Za-z_$][\w$]*)(?:\s+as\s+([A-Za-z_$][\w$]*))?$/.exec(p);
      if (!mm) throw new Error(`Unsupported export specifier '${p}' in ${id}`);
      return [mm[1], mm[2] || mm[1]];
    });
    if (spec) {
      const target = moduleId(spec, id);
      const tmp = `__reexport_${exports.length}`;
      exports.push({ local: tmp, exported: null, statements: parts.map(([a, b]) => `exports.${b} = ${tmp}.${a};`).join(' '), pre: `const ${tmp} = __require(${JSON.stringify(target)});` });
      return '';
    }
    for (const [local, exported] of parts) exports.push({ local, exported });
    return '';
  });

  // export [async] function/class/const/let/var NAME
  code = code.replace(/^export\s+(async\s+function|function|class|const|let|var)\s+([A-Za-z_$][\w$]*)/gm, (m, kind, name) => {
    exports.push({ local: name, exported: name });
    return `${kind} ${name}`;
  });

  if (/^\s*export\s/m.test(code)) throw new Error(`Unsupported export syntax left in ${id}`);
  if (/^\s*import\s/m.test(code)) throw new Error(`Unsupported import syntax left in ${id}`);

  const tail = [];
  for (const e of exports) {
    if (e.statements) tail.push(`${e.pre || ''} ${e.statements}`);
    else if (e.local !== e.exported) tail.push(`exports.${e.exported} = ${e.local};`);
    else tail.push(`exports.${e.local} = ${e.local};`);
  }
  return `${code}\n${tail.join('\n')}\n`;
}

const registryPrelude = `const __defs = Object.create(null), __cache = Object.create(null);
function __define(id, fn) { __defs[id] = fn; }
function __require(id) {
  const hit = __cache[id];
  if (hit) return hit.exports;
  const def = __defs[id];
  if (!def) throw new Error('Unknown bundled module: ' + id);
  const module = { exports: {} };
  __cache[id] = module;
  def(module.exports, __require, __three);
  return module.exports;
}`;

async function collect(entry, extraExternals = {}) {
  const seen = new Map();
  async function visit(id) {
    if (seen.has(id)) return;
    if (id === 'three') return;
    const source = await readFile(path.join(srcDir, id), 'utf8');
    const deps = [];
    for (const m of source.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
      const target = moduleId(m[1], id);
      if (target !== 'three') deps.push(target);
    }
    seen.set(id, { id, source, deps });
    for (const dep of deps) await visit(dep);
  }
  await visit(entry);
  const order = [];
  const done = new Set();
  function topo(id) {
    if (done.has(id)) return;
    done.add(id);
    for (const dep of seen.get(id).deps) topo(dep);
    order.push(seen.get(id));
  }
  topo(entry);
  return order;
}

function bundleCode(modules) {
  const defs = modules.map(mod => {
    const body = transformModule(mod.id, mod.source);
    return `__define(${JSON.stringify(mod.id)}, function (exports, __require, __three) {\n${body}\n});`;
  }).join('\n');
  return `${registryPrelude}\n${defs}\n`;
}

const [html, css] = await Promise.all([
  readFile(path.join(root, 'project/index.html'), 'utf8'),
  readFile(path.join(root, 'project/src/style.css'), 'utf8'),
]);
const mainModules = await collect(ENTRY);
const workerModules = await collect(WORKER_ENTRY);
const mainCode = `${bundleCode(mainModules)}__require(${JSON.stringify(ENTRY)});`;
const workerSource = `const __three = null;\n${bundleCode(workerModules)}__require(${JSON.stringify(WORKER_ENTRY)});`;

const stylesheetTag = '<link rel="stylesheet" href="./src/style.css">';
if (!html.includes(stylesheetTag)) throw new Error('Expected stylesheet tag not found');
const scriptPattern = /<script type="importmap">[\s\S]*?<\/script>\s*<script type="module">[\s\S]*?<\/script>/;
if (!scriptPattern.test(html)) throw new Error('Expected entry scripts not found');

let loader;
let dependencySha256 = null;
if (mode === 'offline') {
  const dependency = await readFile(path.resolve(args.three ?? path.join(root, 'project/node_modules/three/build/three.module.js')), 'utf8');
  if (!/REVISION\s*=\s*['"]160['"]/.test(dependency)) throw new Error('Expected the pinned Three.js revision 160 distribution');
  dependencySha256 = createHash('sha256').update(dependency).digest('hex');
  const literal = JSON.stringify(dependency).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  loader = `const rendererSource = ${literal};\n const rendererURL = URL.createObjectURL(new Blob([rendererSource], {type:'text/javascript'}));\n let __three;\n try { __three = await import(rendererURL); } finally { URL.revokeObjectURL(rendererURL); }`;
} else {
  loader = `let __three;\n try { __three=await import('https://cdn.jsdelivr.net/npm/three@0.160.1/build/three.module.js'); } catch(e) { __three=await import('https://unpkg.com/three@0.160.1/build/three.module.js'); }`;
}
const escapeInline = s => s.replace(/<\/script/gi, '<\\/script');
const workerLiteral = escapeInline(JSON.stringify(workerSource).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029'));
const mainLiteral = escapeInline(mainCode);
const failure = mode === 'offline'
  ? 'Unable to start the embedded 3D engine. Use a desktop browser with WebGL enabled, or serve the source project locally.'
  : 'Unable to load the 3D engine. Connect to the internet and use a WebGL-capable browser, or run the local source project.';
const script = `<script type="module">\ntry {\n ${loader}\n globalThis.__LP_WORKER_SOURCE__ = ${workerLiteral};\n${mainLiteral}\n} catch(e) { document.querySelector('#loading-msg').textContent=${JSON.stringify(failure)};document.querySelector('#loading-error').textContent=e.message;console.error(e); }\n</script>`;
const result = html.replace(stylesheetTag, () => `<style>${css}</style>`).replace(scriptPattern, () => script);
await mkdir(path.dirname(out), { recursive: true });
await writeFile(out, result);
console.log(JSON.stringify({
  mode, file: out, bytes: Buffer.byteLength(result), sha256: createHash('sha256').update(result).digest('hex'),
  dependencySha256, mainModules: mainModules.map(m => m.id), workerModules: workerModules.map(m => m.id), sourceChanged: false
}, null, 2));
