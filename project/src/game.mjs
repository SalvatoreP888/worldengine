import * as THREE from 'three';
import {
  RADIUS, STYLES, DEFAULT_SETTINGS, MAX_SEED,
  newWorld, generateWorld, compileWorld, field, makeStroke, validateWorld,
  faceDirection, faceUV, tileBounds, clamp, unit, dot, hash
} from './world.mjs';
import { TerrainManager } from './terrain.mjs';
import { getTreeAssets } from './tree-assets.mjs';
import { createBirdFlight } from './bird-flight.mjs';
import { createBird } from './bird-assets.mjs';

const $ = id => document.getElementById(id);
const view = $('viewport');
const V = a => new THREE.Vector3(...a);

const STORAGE_KEY = 'living-planet-world-v2';
const LEGACY_STORAGE_KEY = 'living-planet-world-v1';
const MAX_IMPORT_BYTES = 2500000;
const MAX_STROKES = 1600;
const MAX_UNDO = 35;
const TREE_LEVEL = 10;
const TREE_PATCH_WIDTH = 195; // approximate patch width in meters at level 10
const TREE_PATCH_LIMIT = 200;
const TREE_REQUESTS_PER_UPDATE = 16;
const TREE_UPDATE_MS = 140;
const TREE_MAX_CLEARANCE = 1300;
const BIRD_KEYS = new Set([
  'KeyW', 'KeyS', 'KeyA', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight',
  'Space', 'ShiftLeft', 'ShiftRight', 'KeyX', 'KeyB', 'KeyF'
]);
const BIRD_SPAWN_AGL = 170;
const BIRD_CRUISE_SPEED = 26;
const BIRD_CAM_BASE_FOV = 52;
const BIRD_CAM_MIN = 2.6;
const BIRD_CAM_MAX = 12;
const BIRD_CAM_DEFAULT = 4.25;
const BIRD_CAM_NEAR = 0.18;

// ---------- saved world ----------

function readStoredWorld() {
  const fallback = { world: newWorld(), saveStatus: '', bootToast: '' };
  let raw = null;
  let key = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      key = STORAGE_KEY;
    } else {
      raw = localStorage.getItem(LEGACY_STORAGE_KEY);
      if (raw !== null) key = LEGACY_STORAGE_KEY;
    }
  } catch (err) {
    return fallback;
  }
  if (raw === null) return fallback;

  try {
    const restored = validateWorld(JSON.parse(raw));
    return { world: restored, saveStatus: 'Local save restored', bootToast: 'Local save restored' };
  } catch (err) {
    let backedUp = false;
    try {
      localStorage.setItem(key + '-backup', raw);
      backedUp = true;
    } catch (backupErr) {}
    return {
      world: newWorld(),
      saveStatus: '',
      bootToast: backedUp
        ? 'The saved world could not be read. A backup copy was kept.'
        : 'The saved world could not be read.'
    };
  }
}

const boot = readStoredWorld();
let world = boot.world;
let saveStatus = boot.saveStatus;
let bootToast = boot.bootToast;
let compiled = compileWorld(world);
let undo = [];
let redo = [];
let tool = 'land';
let brushRadius = 20000;
let strength = .85;
let sunAngle = 45;
let rotateTool = false;
let mode = 'orbit';
let orbitLon = .47, orbitLat = .25, orbitAlt = 168000;
let normal = V([0, 0, 1]);
let yaw = 0, pitch = -.18, surveyHeight = 3200;
const origin = new THREE.Vector3();
const worldEye = new THREE.Vector3();
const forward = new THREE.Vector3();
const up = new THREE.Vector3();
const keys = new Set();

// ---------- scene ----------

const scene = new THREE.Scene();
scene.background = new THREE.Color('#040911');
const skyColor = new THREE.Color('#81aabf');
const camera = new THREE.PerspectiveCamera(49, 1, .25, 3500000);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.6));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.2;
view.appendChild(renderer.domElement);

const ambient = new THREE.HemisphereLight(0xb6d8f5, 0x2f4a40, 1.45);
const sun = new THREE.DirectionalLight(0xffe7bd, 2.9);
// Cool fill opposite the sun keeps night-side terrain and forests readable.
const fill = new THREE.DirectionalLight(0x86aee0, 0.5);
scene.add(ambient, sun, sun.target, fill);
const atmosphereUniforms = { uSunDir: { value: new THREE.Vector3(0, 1, 0) } };
function setSun() {
  const a = sunAngle * Math.PI / 180;
  sun.position.set(Math.sin(a) * 10000, 6800, Math.cos(a) * 10000);
  fill.position.set(-Math.sin(a) * 8000, 3200, -Math.cos(a) * 8000);
  atmosphereUniforms.uSunDir.value.copy(sun.position).normalize();
  $('sun-out').textContent = sunAngle + '°';
}
setSun();

const planet = new THREE.Group();
const vegetation = new THREE.Group();
scene.add(planet, vegetation);
const terrain = new TerrainManager({ group: planet });

// Atmospheric limb. The same sphere follows the floating origin, never a separate
// world. Sun-direction scattering warms the day/night terminator and dims the night rim.
const atmosphere = new THREE.Mesh(
  new THREE.SphereGeometry(RADIUS + 2350, 72, 48),
  new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.FrontSide,
    blending: THREE.AdditiveBlending,
    uniforms: atmosphereUniforms,
    vertexShader: `
      varying vec3 vAtmoNormal;
      varying vec3 vAtmoView;
      varying vec3 vPlanetDir;
      void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vAtmoNormal = normalize(normalMatrix * normal);
        vAtmoView = normalize(-p.xyz);
        vPlanetDir = normalize(position);
        gl_Position = projectionMatrix * p;
      }
    `,
    fragmentShader: `
      uniform vec3 uSunDir;
      varying vec3 vAtmoNormal;
      varying vec3 vAtmoView;
      varying vec3 vPlanetDir;
      void main() {
        float rim = pow(1.0 - max(0.0, dot(normalize(vAtmoNormal), normalize(vAtmoView))), 3.1);
        float sunDot = dot(normalize(vPlanetDir), normalize(uSunDir));
        float day = smoothstep(-0.30, 0.45, sunDot);
        float twilight = smoothstep(-0.14, 0.16, sunDot) * (1.0 - smoothstep(0.16, 0.62, sunDot));
        vec3 dayCol = mix(vec3(0.10, 0.30, 0.78), vec3(0.18, 0.47, 0.94), day);
        vec3 col = mix(vec3(0.025, 0.055, 0.13), dayCol, 0.25 + 0.75 * day);
        col = mix(col, vec3(0.95, 0.48, 0.24), twilight * 0.62);
        float alpha = rim * (0.16 + 0.42 * day + 0.55 * twilight);
        gl_FragColor = vec4(col, alpha);
      }
    `
  })
);
atmosphere.renderOrder = 2;
scene.add(atmosphere);

// Star field: two brightness bands with subtle warm/cool tints.
const starPositions = [];
const starColors = [];
const starColor = new THREE.Color();
for (let i = 0; i < 2600; i++) {
  const y = hash(i, 3, 5, 33) * 2 - 1;
  const a = hash(i, 7, 5, 36) * Math.PI * 2;
  const r = Math.sqrt(1 - y * y) * 1200000;
  starPositions.push(Math.cos(a) * r, y * 1200000, Math.sin(a) * r);
  const brightness = 0.35 + Math.pow(hash(i, 11, 5, 41), 2.3) * 0.95;
  const tint = hash(i, 13, 5, 43) - 0.5;
  starColor.setRGB(
    brightness * (1 + tint * 0.30),
    brightness * (1 + tint * 0.05),
    brightness * (1 - tint * 0.26)
  );
  starColors.push(starColor.r, starColor.g, starColor.b);
}
const starGeo = new THREE.BufferGeometry();
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
starGeo.setAttribute('color', new THREE.Float32BufferAttribute(starColors, 3));
const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({
  size: 1.55, sizeAttenuation: false, transparent: true, opacity: .85, depthWrite: false,
  vertexColors: true
}));
stars.frustumCulled = false;
scene.add(stars);

const cursor = new THREE.LineLoop(
  new THREE.BufferGeometry(),
  new THREE.LineBasicMaterial({ color: 0xd3ffda, transparent: true, opacity: .86, depthTest: false })
);
cursor.renderOrder = 5;
cursor.visible = false;
scene.add(cursor);

// ---------- bird avatar, physics and chase camera state ----------

const birdRig = createBird();
birdRig.root.visible = false;
scene.add(birdRig.root);

function birdSurface(dir) {
  return field(compiled, dir).surface;
}

// Reset the pure flight model into a safe glide. `spawnExtra` lifts the launch higher
// when the surrounding ring of terrain is taller than the centre point.
function resetBirdFlight({ dir, forward, spawnExtra = 0, speed = BIRD_CRUISE_SPEED }) {
  birdFlight.reset({
    direction: dir.toArray(),
    forward: forward.toArray(),
    altitude: BIRD_SPAWN_AGL + spawnExtra,
    speed,
    surface: birdSurface,
    seaLevel: world.sea
  });
  birdTelemetry = birdFlight.step(0, {}, { surface: birdSurface, seaLevel: world.sea });
  birdView.initialized = false;
  birdView.mouseBank = 0;
  birdView.mousePitch = 0;
  birdView.failed = false;
}

const birdFlight = createBirdFlight({
  direction: [0, 0, 1], forward: [1, 0, 0], altitude: BIRD_SPAWN_AGL, speed: BIRD_CRUISE_SPEED
});
let birdTelemetry = birdFlight.telemetry();
const birdView = {
  initialized: false,
  mouseBank: 0,
  mousePitch: 0,
  camDistance: BIRD_CAM_DEFAULT,
  camPos: new THREE.Vector3(),
  camLook: new THREE.Vector3(),
  camUp: new THREE.Vector3(),
  camOffset: new THREE.Vector3(),
  lookOffset: new THREE.Vector3(),
  fov: BIRD_CAM_BASE_FOV,
  roll: 0,
  crashAt: 0,
  failed: false
};
const birdScratch = {
  pos: new THREE.Vector3(),
  fwd: new THREE.Vector3(),
  up0: new THREE.Vector3(),
  right: new THREE.Vector3(),
  camTarget: new THREE.Vector3(),
  lookTarget: new THREE.Vector3(),
  targetUp: new THREE.Vector3(),
  bg: new THREE.Color()
};

// ---------- trees ----------

function key(f, l, x, y) {
  return `${f}/${l}/${x}/${y}`;
}

function tileDesc(f, l, x, y) {
  const [u, v, size] = tileBounds(l, x, y);
  const d = faceDirection(f, u + size * .5, v + size * .5);
  return {
    f, l, x, y, u, v, size, d, id: key(f, l, x, y),
    center: V(d).multiplyScalar(RADIUS), width: size * RADIUS
  };
}

const treeCache = new Map();
let treeRevision = 0;
let lastTrees = -1e9;
let treeCount = 0;
let treesPending = true;

const treeAssets = getTreeAssets();
const yAxis = new THREE.Vector3(0, 1, 0);
const dummy = new THREE.Object3D();

function disposeTreeGroup(group) {
  if (!group) return;
  vegetation.remove(group);
  for (const mesh of group.children) mesh.dispose?.();
}

function clearTrees() {
  for (const item of treeCache.values()) disposeTreeGroup(item.group);
  treeCache.clear();
  treeCount = 0;
  lastTrees = -1e9;
  treeRevision++;
}

function buildTreeGroup(t, trees, rocks = [], bushes = []) {
  const group = new THREE.Group();
  const color = new THREE.Color();
  const finishMesh = (mesh) => {
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  };

  // Trees: three climate-driven species, one instanced draw call per species present.
  const treeKinds = ['fir', 'pine', 'broadleaf'];
  const buckets = { fir: [], pine: [], broadleaf: [] };
  for (const tree of trees) buckets[treeKinds.includes(tree.kind) ? tree.kind : 'fir'].push(tree);
  for (const kind of treeKinds) {
    const list = buckets[kind];
    if (!list.length) continue;
    const mesh = new THREE.InstancedMesh(treeAssets[kind], treeAssets.material, list.length);
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      const d = V(p.d);
      const baseScale = kind === 'fir' ? 0.84 + p.shade * 0.24 : 0.88 + p.shade * 0.24;
      const scale = p.size * baseScale;
      dummy.quaternion.setFromUnitVectors(yAxis, d);
      dummy.rotateY(kind === 'fir' ? (p.shade - 0.5) * 0.7 : p.shade * Math.PI * 2);
      // Trunk-base origin, sunk slightly into the ground to avoid floating on slopes.
      dummy.position.copy(d).multiplyScalar(RADIUS + p.h - scale * 0.055).sub(t.center);
      const widthJitter = kind === 'fir' ? 0.94 + p.shade * 0.10 : 0.95 + p.shade * 0.10;
      dummy.scale.set(scale * widthJitter, scale, scale * (kind === 'fir' ? 1.02 - p.shade * 0.08 : 1.03 - p.shade * 0.08));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const lum = 0.80 + p.shade * 0.40;
      const warm = (p.shade * 2 - 1) * 0.07;
      if (kind === 'fir') color.setRGB(lum * (1 - warm * 0.40), lum, lum * (1 + warm * 0.50));
      else if (kind === 'pine') color.setRGB(lum * (1 + warm * 0.75), lum, lum * (1 - warm * 0.70));
      else color.setRGB(lum * (1 + warm * 0.45), lum, lum * (1 - warm * 0.75));
      mesh.setColorAt(i, color);
    }
    finishMesh(mesh);
  }

  // Ground props: faceted boulders and low shrubs scattered by the worker patch.
  if (rocks.length) {
    const mesh = new THREE.InstancedMesh(treeAssets.rock, treeAssets.material, rocks.length);
    for (let i = 0; i < rocks.length; i++) {
      const p = rocks[i];
      const d = V(p.d);
      const scale = p.size;
      dummy.quaternion.setFromUnitVectors(yAxis, d);
      dummy.rotateY(p.shade * Math.PI * 2);
      dummy.position.copy(d).multiplyScalar(RADIUS + p.h - scale * 0.12).sub(t.center);
      dummy.scale.set(scale * (0.82 + p.shade * 0.36), scale * (0.66 + p.shade * 0.42), scale * (0.86 - p.shade * 0.28));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const lum = 0.82 + p.shade * 0.32;
      const warm = (p.shade * 2 - 1) * 0.05;
      color.setRGB(lum * (1 + warm), lum, lum * (1 - warm * 0.8));
      mesh.setColorAt(i, color);
    }
    finishMesh(mesh);
  }
  if (bushes.length) {
    const mesh = new THREE.InstancedMesh(treeAssets.bush, treeAssets.material, bushes.length);
    for (let i = 0; i < bushes.length; i++) {
      const p = bushes[i];
      const d = V(p.d);
      const scale = p.size;
      dummy.quaternion.setFromUnitVectors(yAxis, d);
      dummy.rotateY(p.shade * Math.PI * 2);
      dummy.position.copy(d).multiplyScalar(RADIUS + p.h - scale * 0.03).sub(t.center);
      dummy.scale.set(scale * (0.9 + p.shade * 0.25), scale * (0.82 + p.shade * 0.36), scale * (0.94 - p.shade * 0.2));
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
      const lum = 0.76 + p.shade * 0.44;
      const warm = (p.shade * 2 - 1) * 0.08;
      color.setRGB(lum * (1 + warm * 0.55), lum, lum * (1 - warm * 0.85));
      mesh.setColorAt(i, color);
    }
    finishMesh(mesh);
  }

  group.position.copy(t.center).sub(origin);
  vegetation.add(group);
  return group;
}

// In survey mode bias tree coverage toward what the camera is looking at, not
// just the point straight below it.
function treeRange(h) {
  return 1100 + clamp(h, 0, 900) * 0.85;
}

function treeFocusDirection() {
  if (mode === 'bird') {
    const dir = V(birdTelemetry.orientation.radialUp);
    const f = V(birdTelemetry.orientation.flightForward);
    const limit = treeRange(Math.max(0, birdTelemetry.altitude));
    // Offset the focus a few hundred metres ahead along the sphere (radians, not metres).
    return dir.addScaledVector(f, Math.min(limit * 0.45, 520) / RADIUS).normalize();
  }
  if (mode !== 'survey') return worldEye.clone().normalize();
  const down = -forward.dot(normal);
  if (down > 0.08) {
    const limit = treeRange(surveyHeight);
    const dist = Math.min(limit * 0.7, surveyHeight / down);
    return worldEye.clone().addScaledVector(forward, dist).normalize();
  }
  return worldEye.clone().normalize();
}

function updateTrees(now) {
  if (treesPending) {
    vegetation.visible = false;
    treeCount = 0;
    return;
  }
  if (now - lastTrees < TREE_UPDATE_MS) return;
  lastTrees = now;
  treeCount = 0;

  const h = mode === 'bird'
    ? Math.max(0, birdTelemetry.altitude)
    : mode === 'survey'
      ? surveyHeight
      : orbitAlt - field(compiled, worldEye.clone().normalize().toArray()).surface;
  if (h > TREE_MAX_CLEARANCE) {
    vegetation.visible = false;
    return;
  }
  vegetation.visible = true;

  const dir = treeFocusDirection();
  const dirArray = dir.toArray();
  const center = V(dirArray).multiplyScalar(RADIUS);
  const limit = treeRange(h);
  const need = [];
  const n = 2 ** TREE_LEVEL;
  for (let f = 0; f < 6; f++) {
    const uv = faceUV(f, dirArray);
    if (!uv || Math.abs(uv[0]) > 1.04 || Math.abs(uv[1]) > 1.04) continue;
    const x0 = Math.floor((uv[0] + 1) * n / 2);
    const y0 = Math.floor((uv[1] + 1) * n / 2);
    const cells = Math.ceil(limit / TREE_PATCH_WIDTH) + 2;
    for (let x = Math.max(0, x0 - cells); x <= Math.min(n - 1, x0 + cells); x++) {
      for (let y = Math.max(0, y0 - cells); y <= Math.min(n - 1, y0 + cells); y++) {
        const t = tileDesc(f, TREE_LEVEL, x, y);
        const dist = t.center.distanceTo(center);
        if (dist < limit + 140) need.push({ t, dist });
      }
    }
  }
  need.sort((a, b) => a.dist - b.dist);
  const selected = need.slice(0, TREE_PATCH_LIMIT);
  const active = new Set(selected.map(({ t }) => t.id));
  for (const [k, item] of treeCache) {
    if (!active.has(k) || item.revision !== treeRevision) {
      disposeTreeGroup(item.group);
      treeCache.delete(k);
    }
  }

  // Ask workers for tree patches only once the terrain revision has settled, so
  // workers stay focused on visible terrain while a new world revision builds.
  const stats = terrain.stats || {};
  const canRequest = stats.pending === 0 && (stats.resolved === undefined || stats.resolved);
  let requested = 0;
  for (const { t } of selected) {
    let item = treeCache.get(t.id);
    if (!item && canRequest && requested < TREE_REQUESTS_PER_UPDATE) {
      item = { group: null, t, count: 0, revision: treeRevision, pending: true };
      treeCache.set(t.id, item);
      requested++;
      const revision = treeRevision;
      Promise.resolve(terrain.requestTreePatch(t)).then(result => {
        if (revision !== treeRevision) return;
        const current = treeCache.get(t.id);
        if (!current || current.revision !== revision) return;
        current.pending = false;
        if (!result || !Array.isArray(result.trees) || result.revision !== (terrain.stats && terrain.stats.revision)) {
          treeCache.delete(t.id);
          return;
        }
        current.count = result.trees.length;
        const rocks = Array.isArray(result.rocks) ? result.rocks : [];
        const bushes = Array.isArray(result.bushes) ? result.bushes : [];
        if (current.count || rocks.length || bushes.length) current.group = buildTreeGroup(t, result.trees, rocks, bushes);
      }).catch(() => {
        if (revision !== treeRevision) return;
        const current = treeCache.get(t.id);
        if (current && current.revision === revision) treeCache.delete(t.id);
      });
    }
    if (item && !item.pending && item.revision === treeRevision) treeCount += item.count;
  }
}

function onTerrainSwap() {
  treesPending = false;
  clearTrees();
}
terrain.onSwap = onTerrainSwap;

// ---------- world changes, saves, UI sync ----------

function replaceWorld(next, { record = true, dirtyCaps = null } = {}) {
  const nextCompiled = compileWorld(next);
  if (record) {
    undo.push(structuredClone(world));
    if (undo.length > MAX_UNDO) undo.shift();
    redo = [];
  }
  world = next;
  compiled = nextCompiled;
  clearTrees();
  treesPending = true;
  terrain.setWorld(compiled, { dirtyCaps });
  if (mode === 'bird') setMode('orbit');
  syncUI();
  saveStatus = 'Unsaved changes';
}

function syncUI() {
  $('name').value = world.name;
  $('sea').value = clamp(world.sea, -500, 500);
  $('sea-out').textContent = world.sea + ' m';
  if (document.activeElement !== $('seed')) $('seed').value = world.seed;

  const settings = world.settings || DEFAULT_SETTINGS;
  const landPct = clamp(Math.round((settings.landFraction ?? DEFAULT_SETTINGS.landFraction) * 100), 10, 80);
  $('land').value = landPct;
  $('land-out').textContent = landPct + '%';
  $('style').value = STYLES.includes(settings.style) ? settings.style : DEFAULT_SETTINGS.style;

  $('undo').disabled = !undo.length;
  $('redo').disabled = !redo.length;
  const kind = world.generated ? 'Generated terrain' : 'Ocean canvas';
  const landText = world.generated && (world.generator ?? 2) === 2 ? ` · ${landPct}% land` : '';
  $('world-state').textContent =
    `${kind} · seed ${world.seed}${landText}\n${world.strokes.length} edit${world.strokes.length === 1 ? '' : 's'}`;
}

let toastTimer = 0;
function toast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('visible'), 2700);
}

function showLoading(message) {
  $('loading-msg').textContent = message;
  $('loading-error').textContent = '';
  $('loading').classList.remove('hide');
}

function hideLoading() {
  $('loading').classList.add('hide');
}

function undoWorld() {
  if (!undo.length) return;
  redo.push(structuredClone(world));
  replaceWorld(undo.pop(), { record: false });
  toast('Last action undone');
}

function redoWorld() {
  if (!redo.length) return;
  undo.push(structuredClone(world));
  replaceWorld(redo.pop(), { record: false });
  toast('Action restored');
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(world));
    saveStatus = 'Saved locally';
    toast('World saved on this device');
  } catch (err) {
    toast('Local save failed. Export a world file instead.');
  }
}

function exportWorld() {
  const blob = new Blob([JSON.stringify(world, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = (world.name.trim().replace(/[^a-z0-9_-]+/gi, '-') || 'living-planet') + '.planet.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('World file exported');
}

$('save').onclick = save;
$('export').onclick = exportWorld;
$('import').onclick = () => $('file').click();
$('file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > MAX_IMPORT_BYTES) throw Error('World file is too large');
    const parsed = JSON.parse(await file.text());
    replaceWorld(validateWorld(parsed), { record: true });
    toast('World imported successfully');
  } catch (err) {
    toast(err && err.message ? err.message : 'Could not import that world file.');
  }
  e.target.value = '';
};

// ---------- generator controls ----------

function randomSeed() {
  try {
    if (globalThis.crypto && typeof crypto.getRandomValues === 'function') {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return buf[0] >>> 0;
    }
  } catch (err) {}
  return Math.floor(Math.random() * 4294967296) >>> 0;
}

function readSeedInput() {
  const raw = $('seed').value.trim();
  if (raw === '') return null;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > MAX_SEED) return null;
  return value >>> 0;
}

function readSettingsFromControls() {
  const landPct = clamp(Math.round(Number($('land').value) || 38), 10, 80);
  const style = STYLES.includes($('style').value) ? $('style').value : DEFAULT_SETTINGS.style;
  return { landFraction: landPct / 100, style };
}

function nextPaint() {
  // One painted animation frame so the loading overlay is visible before the synchronous bake.
  return new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0)));
}

let generating = false;
async function generateFromSeed(seed) {
  if (generating) return;
  generating = true;
  const settings = readSettingsFromControls();
  showLoading('Sculpting continents and rivers…');
  try {
    await nextPaint();
    const next = generateWorld(seed, settings);
    next.name = world.name;
    next.sea = world.sea;
    replaceWorld(next, { record: true });
    hideLoading();
    toast('Generated a new procedural planet · Undo to restore');
  } catch (err) {
    hideLoading();
    toast(err && err.message ? `Generation failed: ${err.message}` : 'Generation failed. Try another seed or style.');
  } finally {
    generating = false;
  }
}

function generateFromControls() {
  let seed = readSeedInput();
  if (seed === null) {
    seed = randomSeed();
    $('seed').value = seed;
  }
  return generateFromSeed(seed);
}

$('generate').onclick = () => { generateFromControls(); };
$('random-seed').onclick = () => {
  const seed = randomSeed();
  $('seed').value = seed;
  generateFromSeed(seed);
};
$('blank').onclick = () => {
  const seed = readSeedInput() ?? world.seed;
  const next = newWorld(seed, false, { name: world.name, settings: readSettingsFromControls() });
  replaceWorld(next, { record: true });
  toast('Blank ocean created · Undo to restore');
};
$('undo').onclick = undoWorld;
$('redo').onclick = redoWorld;
$('name').onchange = e => {
  const value = e.target.value.trim() || 'Untitled world';
  world.name = value;
  e.target.value = value;
  saveStatus = 'Unsaved changes';
};

// Generator sliders/select only update the pending settings; they do not regenerate or dirty the world.
$('land').oninput = e => { $('land-out').textContent = e.target.value + '%'; };

// ---------- tools and panel controls ----------

$('tools').onclick = e => {
  const b = e.target.closest('button[data-tool]');
  if (!b) return;
  tool = b.dataset.tool;
  for (const n of $('tools').querySelectorAll('button')) n.classList.toggle('active', n === b);
  rotateTool = false;
  $('rotate').classList.remove('active');
  view.className = 'paint';
  if (mode !== 'orbit') setMode('orbit');
};
$('rotate').onclick = () => {
  rotateTool = !rotateTool;
  $('rotate').classList.toggle('active', rotateTool);
  cursor.visible = false;
  view.className = rotateTool ? 'survey' : 'paint';
};
$('zoom-in').onclick = () => zoom(.7);
$('zoom-out').onclick = () => zoom(1.43);
$('size').oninput = e => {
  brushRadius = +e.target.value * 1000;
  $('size-out').textContent = (brushRadius / 1000).toFixed(brushRadius % 1000 ? 1 : 0) + ' km';
  if (lastHit) drawCursor(lastHit);
};
$('strength').oninput = e => {
  strength = +e.target.value / 100;
  $('strength-out').textContent = e.target.value + '%';
};
$('sea').oninput = e => { $('sea-out').textContent = e.target.value + ' m'; };
$('sea').onchange = e => replaceWorld({ ...world, sea: +e.target.value }, { record: true });
$('sun').oninput = e => {
  sunAngle = +e.target.value;
  setSun();
};
$('toggle-panel').onclick = () => $('panel').classList.toggle('collapsed');

// ---------- camera and modes ----------

function orbitDirection() {
  const c = Math.cos(orbitLat);
  return new THREE.Vector3(Math.sin(orbitLon) * c, Math.sin(orbitLat), Math.cos(orbitLon) * c);
}

function basis(d) {
  const e = new THREE.Vector3(0, 1, 0).cross(d);
  if (e.lengthSq() < 1e-12) e.set(1, 0, 0);
  else e.normalize();
  const n = new THREE.Vector3().crossVectors(d, e).normalize();
  return { e, n };
}

function syncModeButtons() {
  $('orbit').classList.toggle('active', mode === 'orbit');
  $('survey').classList.toggle('active', mode === 'survey');
  $('bird').classList.toggle('active', mode === 'bird');
}

function clearBirdUi() {
  birdRig.root.visible = false;
  $('flight-hud').classList.add('hide');
  $('flight-help').classList.add('hide');
  $('stall-banner').classList.add('hide');
  document.body.classList.remove('bird-mode');
  if (camera.fov !== 49) {
    camera.fov = 49;
    camera.updateProjectionMatrix();
  }
}

// Sample a small ring of terrain around a launch point so a ridge beside the bird can never
// swallow the spawn. Returns the extra height (metres) needed above the centre surface.
function safeSpawnInfo(dir, ground) {
  const b = basis(dir);
  const angle = 320 / RADIUS;
  let maxH = ground;
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    const d = dir.clone().multiplyScalar(Math.cos(angle))
      .addScaledVector(b.e, Math.sin(angle) * Math.cos(a))
      .addScaledVector(b.n, Math.sin(angle) * Math.sin(a))
      .normalize();
    maxH = Math.max(maxH, field(compiled, d.toArray()).surface);
  }
  return { extra: Math.max(0, maxH - ground), maxH };
}

function birdForwardTangent(dir) {
  const f = V(birdTelemetry.orientation.flightForward);
  f.addScaledVector(dir, -f.dot(dir));
  if (f.lengthSq() < 1e-5) return basis(dir).e.clone();
  return f.normalize();
}

function launchBird(dir, forward) {
  const ground = field(compiled, dir.toArray()).surface;
  const spawn = safeSpawnInfo(dir, ground);
  resetBirdFlight({ dir, forward, spawnExtra: spawn.extra });
  birdView.crashAt = 0;
  birdView.camDistance = BIRD_CAM_DEFAULT;
  birdView.fov = BIRD_CAM_BASE_FOV;
  birdView.roll = 0;
}

function relaunchBird(manual = false) {
  const dir = V(birdTelemetry.orientation.radialUp);
  const fwd = birdForwardTangent(dir);
  const ground = field(compiled, dir.toArray()).surface;
  const spawn = safeSpawnInfo(dir, ground);
  resetBirdFlight({ dir, forward: fwd, spawnExtra: spawn.extra });
  birdView.crashAt = 0;
  birdRig.root.visible = mode === 'bird';
  if (mode === 'bird') updateFlightHud(0, true);
  toast(manual ? 'Relaunched in a safe glide' : 'Back in the air — safe glide');
}

function enterBirdMode() {
  let dir, fwd;
  if (mode === 'survey') {
    dir = normal.clone().normalize();
    const b = basis(dir);
    fwd = b.n.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(b.e, Math.sin(yaw)).normalize();
  } else {
    dir = orbitDirection();
    fwd = basis(dir).n.clone();
  }
  launchBird(dir, fwd);
  mode = 'bird';
  keys.clear();
  birdRig.root.visible = true;
  cursor.visible = false;
  $('panel').classList.add('survey-hidden');
  $('panel').style.display = 'none';
  $('move-pad').classList.add('hide');
  $('bird-pad').classList.remove('hide');
  $('crosshair').classList.add('hide');
  $('flight-hud').classList.remove('hide');
  $('flight-help').classList.remove('hide');
  $('stall-banner').classList.add('hide');
  $('toast').classList.remove('visible');
  $('tip').textContent = 'W/S climb · dive   A/D bank   Space flap   Shift tuck   X air brake   R relaunch   Esc God view';
  view.className = 'flight';
  document.body.classList.add('bird-mode');
  syncModeButtons();
  updateFlightHud(0, true);
  view.focus({ preventScroll: true });
  updateTrees(-1e9);
}

function setMode(m, location = null) {
  if (m === mode && !location) return;
  if (m === 'bird') {
    if (gesture) {
      gesture = null;
      view.classList.remove('drag');
    }
    enterBirdMode();
    return;
  }
  const wasBird = mode === 'bird';
  if (m === 'survey') {
    if (wasBird) {
      const dir = V(birdTelemetry.orientation.radialUp);
      normal.copy(dir);
      const b = basis(normal);
      const f = V(birdTelemetry.orientation.flightForward);
      yaw = Math.atan2(f.dot(b.e), f.dot(b.n));
      pitch = -.2;
      surveyHeight = clamp(birdTelemetry.altitude, 60, 3200);
    } else {
      normal.copy(location || orbitDirection()).normalize();
      surveyHeight = 3200;
      pitch = -.24;
      yaw = .25;
    }
    mode = 'survey';
    clearBirdUi();
    $('panel').classList.add('survey-hidden');
    $('panel').style.display = 'none';
    $('move-pad').classList.remove('hide');
    $('bird-pad').classList.add('hide');
    $('crosshair').classList.remove('hide');
    $('tip').textContent = 'WASD travel · Q/E altitude · Shift boost · drag to look · scroll to descend';
    view.className = 'survey';
  } else {
    if (wasBird) {
      const dir = V(birdTelemetry.orientation.radialUp);
      orbitLat = Math.asin(clamp(dir.y, -1, 1));
      orbitLon = Math.atan2(dir.x, dir.z);
      const surf = field(compiled, dir.toArray()).surface;
      const birdAgl = Math.max(600, birdTelemetry.altitude);
      orbitAlt = clamp(Math.max(9000, surf + birdAgl + 12000), 9000, 510000);
    } else if (mode === 'survey') {
      orbitLat = Math.asin(normal.y);
      orbitLon = Math.atan2(normal.x, normal.z);
      orbitAlt = Math.max(8000, surveyHeight + field(compiled, normal.toArray()).surface + 5000);
    }
    mode = 'orbit';
    clearBirdUi();
    $('panel').style.display = '';
    $('panel').classList.remove('survey-hidden');
    $('move-pad').classList.add('hide');
    $('bird-pad').classList.add('hide');
    $('crosshair').classList.add('hide');
    $('tip').textContent = 'Drag to paint · right-drag / Shift-drag to rotate · scroll to zoom · Alt-click to explore';
    view.className = rotateTool ? 'survey' : 'paint';
  }
  cursor.visible = false;
  keys.clear();
  birdView.mouseBank = 0;
  birdView.mousePitch = 0;
  birdView.crashAt = 0;
  syncModeButtons();
}

$('orbit').onclick = () => setMode('orbit');
$('survey').onclick = () => setMode('survey');
$('bird').onclick = () => setMode('bird');

function readBirdInput() {
  const up = keys.has('KeyW') || keys.has('ArrowUp');
  const down = keys.has('KeyS') || keys.has('ArrowDown');
  const left = keys.has('KeyA') || keys.has('ArrowLeft');
  const right = keys.has('KeyD') || keys.has('ArrowRight');
  return {
    pitch: clamp((up ? 1 : 0) - (down ? 1 : 0) + birdView.mousePitch, -1, 1),
    bank: clamp((right ? 1 : 0) - (left ? 1 : 0) + birdView.mouseBank, -1, 1),
    flap: (keys.has('Space') || keys.has('KeyF')) ? 1 : 0,
    tuck: (keys.has('ShiftLeft') || keys.has('ShiftRight')) ? 1 : 0,
    brake: (keys.has('KeyX') || keys.has('KeyB')) ? 1 : 0
  };
}

function handleBirdContact(t, now) {
  const dir = V(t.position).normalize();
  const sample = field(compiled, dir.toArray());
  const water = sample.water !== undefined && sample.water > sample.h + 0.5;
  birdView.crashAt = now + 1350;
  birdView.mouseBank = 0;
  birdView.mousePitch = 0;
  toast(water ? 'Splash! Re-launching in a safe glide…' : t.impactSpeed > 8 ? 'Crash! Re-launching in a safe glide…' : 'Touchdown! Re-launching in a safe glide…');
  updateFlightHud(0, true);
}

function updateBirdSimulation(dt, now) {
  if (birdView.crashAt) {
    if (now < birdView.crashAt) return;
    relaunchBird(false);
  }
  if (birdView.failed) return;
  const prevContacts = birdTelemetry.contactCount;
  try {
    const t = birdFlight.step(Math.max(0.001, dt), readBirdInput(), { surface: birdSurface, seaLevel: world.sea });
    birdTelemetry = t;
    if (t.grounded || t.contactCount > prevContacts) handleBirdContact(t, now);
  } catch (err) {
    // The physics module leaves its previous state intact on any failure; pause flight
    // rather than throwing every animation frame, and let Esc / R recover cleanly.
    birdView.failed = true;
    toast('Flight paused — press R to relaunch or Esc for God view.');
  }
}

function updateFlightHud(now, force = false) {
  if (mode !== 'bird') return;
  if (!force && now - lastFlightHud < 80) return;
  lastFlightHud = now;
  const t = birdTelemetry;
  $('flight-speed').textContent = Math.round(t.speed * 3.6);
  $('flight-alt').textContent = Math.max(0, Math.round(t.altitude));
  $('flight-vario').textContent = (t.verticalSpeed >= 0 ? '+' : '') + t.verticalSpeed.toFixed(1);
  $('flight-heading').textContent = String(Math.round(t.headingDeg) % 360).padStart(3, '0');
  $('flight-flap').textContent = Math.round(t.flapPower * 100);
  const grounded = t.grounded || !!birdView.crashAt;
  let modeLabel = 'Gliding';
  if (grounded) modeLabel = 'Impact';
  else if (t.brakePower > 0.35) modeLabel = 'Air brake';
  else if (t.tuckPower > 0.35) modeLabel = 'Tucked dive';
  else if (t.flapPower > 0.25) modeLabel = 'Flapping';
  else if (t.stalled) modeLabel = 'Stall';
  $('flight-mode').textContent = modeLabel;
  const liftTier = grounded || t.stalled ? 'stall' : t.loadFactor < 0.8 ? 'low' : 'good';
  $('fh-wings').dataset.lift = liftTier;
  $('flight-lift-bar').style.width = (clamp(t.loadFactor / 1.6, 0, 1) * 100).toFixed(0) + '%';
  $('stall-banner').classList.toggle('hide', !(t.stalled && !grounded && !t.crashed));
}

function updateBirdRigPose(t) {
  birdRig.root.visible = true;
  birdRig.update({
    phase: t.flapPhase,
    flapPower: t.flapPower,
    tuck: t.tuckPower,
    brake: t.brakePower,
    bank: t.bank,
    pitch: t.pitchInput,
    headYaw: t.controls.bank * 0.4,
    tailYaw: -t.controls.bank * 0.25
  });
}

function updateBirdCamera(dt) {
  const t = birdTelemetry;
  const pos = birdScratch.pos.fromArray(t.position);
  const f = birdScratch.fwd.fromArray(t.orientation.flightForward).normalize();
  const radial = new THREE.Vector3().fromArray(t.orientation.radialUp);
  const up0 = radial.clone().addScaledVector(f, -radial.dot(f));
  if (up0.lengthSq() < 1e-4) up0.fromArray(t.orientation.up);
  up0.normalize();
  const right = birdScratch.right.crossVectors(f, up0).normalize();

  // Camera offsets are smoothed relative to the bird, so the chase distance never stretches
  // with airspeed and the raptor stays large and centred in frame. Narrow/portrait viewports
  // pull the camera back so the full wingspan stays on screen.
  const aspectFit = clamp(1.65 / Math.max(0.4, camera.aspect), 1, 2.7);
  const dist = birdView.camDistance * aspectFit * (1 + clamp((t.speed - 24) / 70, 0, 0.28));
  const rise = dist * 0.30;
  const side = -dist * 0.17;
  const camTarget = birdScratch.camTarget.set(0, 0, 0)
    .addScaledVector(f, -dist).addScaledVector(up0, rise).addScaledVector(right, side);
  const lookTarget = birdScratch.lookTarget.set(0, 0, 0)
    .addScaledVector(f, 1.9 + t.speed * 0.075).addScaledVector(up0, 0.62).addScaledVector(right, side * 0.55);
  const roll = t.bank * 0.42;
  const targetUp = birdScratch.targetUp.copy(up0).multiplyScalar(Math.cos(roll))
    .addScaledVector(right, Math.sin(roll)).normalize();
  const fovTarget = BIRD_CAM_BASE_FOV + clamp((t.speed - 18) * 0.45, 0, 16) + t.tuckPower * 3;

  if (!birdView.initialized) {
    birdView.camOffset.copy(camTarget);
    birdView.lookOffset.copy(lookTarget);
    birdView.camUp.copy(targetUp);
    birdView.fov = fovTarget;
    birdView.roll = roll;
    birdView.initialized = true;
  } else {
    const sx = Math.max(0.001, dt);
    birdView.camOffset.lerp(camTarget, 1 - Math.exp(-sx * 9));
    birdView.lookOffset.lerp(lookTarget, 1 - Math.exp(-sx * 13));
    birdView.camUp.lerp(targetUp, 1 - Math.exp(-sx * 7)).normalize();
    birdView.fov += (fovTarget - birdView.fov) * (1 - Math.exp(-sx * 2.6));
    birdView.roll += (roll - birdView.roll) * (1 - Math.exp(-sx * 6));
  }
  birdView.camPos.copy(pos).add(birdView.camOffset);
  birdView.camLook.copy(pos).add(birdView.lookOffset);

  // Keep the chase camera above the sampled ground/ocean.
  const camDir = birdView.camPos.clone().normalize();
  const camGround = field(compiled, camDir.toArray()).surface;
  const minR = RADIUS + camGround + 1.8;
  let camR = birdView.camPos.length();
  if (camR < minR) {
    birdView.camPos.copy(camDir).multiplyScalar(minR);
    camR = minR;
  }
  worldEye.copy(birdView.camPos);
  origin.copy(worldEye);
  camera.position.set(0, 0, 0);
  camera.up.copy(birdView.camUp);
  camera.lookAt(forward.copy(birdView.camLook).sub(worldEye));
  camera.near = BIRD_CAM_NEAR;
  if (Math.abs(camera.fov - birdView.fov) > 1e-3) {
    camera.fov = birdView.fov;
    camera.updateProjectionMatrix();
  }
  camera.updateMatrixWorld(true);

  // Pose the raptor relative to the floating origin (world-space physics minus camera origin).
  updateBirdRigPose(t);
  birdRig.root.position.copy(pos).sub(origin);
  const q = t.orientation.quaternion;
  birdRig.root.quaternion.set(q[0], q[1], q[2], q[3]);

  atmosphere.position.copy(origin).negate();
  const altitude = worldEye.length() - RADIUS;
  const camAgl = Math.max(0, camR - (RADIUS + camGround));
  const sky = clamp(1 - camAgl / 17000, 0, 1);
  scene.background.set('#040911').lerp(skyColor, sky * 0.65);
  stars.material.opacity = 0.85 * (1 - sky);
  atmosphere.visible = altitude > RADIUS * 0.035;
  for (const o of treeCache.values()) if (o.group) o.group.position.copy(o.t.center).sub(origin);
}

function updateCamera(dt) {
  if (mode === 'bird') {
    updateBirdCamera(dt);
    return;
  }
  if (camera.fov !== 49) {
    camera.fov = 49;
    camera.updateProjectionMatrix();
  }
  if (mode === 'orbit') {
    const d = orbitDirection();
    const min = Math.max(110, field(compiled, d.toArray()).surface + 45);
    orbitAlt = clamp(orbitAlt, min, 510000);
    worldEye.copy(d).multiplyScalar(RADIUS + orbitAlt);
    forward.copy(d).negate();
    up.copy(basis(d).n);
  } else {
    const { e, n } = basis(normal);
    const heading = n.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(e, Math.sin(yaw));
    const right = e.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(n, -Math.sin(yaw));
    const mov = new THREE.Vector3();
    if (keys.has('KeyW') || keys.has('ArrowUp')) mov.add(heading);
    if (keys.has('KeyS') || keys.has('ArrowDown')) mov.sub(heading);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mov.sub(right);
    if (keys.has('KeyD') || keys.has('ArrowRight')) mov.add(right);
    const speed = (22 + surveyHeight * .075) * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? 5 : 1);
    if (mov.lengthSq() > 0) {
      normal.addScaledVector(mov.normalize(), speed * dt / RADIUS).normalize();
    }
    const ascent = Math.max(12, surveyHeight * .8) * dt;
    if (keys.has('KeyE')) surveyHeight += ascent;
    if (keys.has('KeyQ')) surveyHeight -= ascent;
    surveyHeight = clamp(surveyHeight, 3, 60000);
    const height = field(compiled, normal.toArray()).surface;
    worldEye.copy(normal).multiplyScalar(RADIUS + height + surveyHeight);
    const b = basis(normal);
    forward.copy(b.n).multiplyScalar(Math.cos(yaw))
      .addScaledVector(b.e, Math.sin(yaw))
      .multiplyScalar(Math.cos(pitch))
      .addScaledVector(normal, Math.sin(pitch))
      .normalize();
    up.copy(normal);
  }

  origin.copy(worldEye);
  camera.position.set(0, 0, 0);
  camera.up.copy(up);
  camera.lookAt(forward);
  camera.near = mode === 'survey' && surveyHeight < 120 ? .12 : .7;
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  atmosphere.position.copy(origin).negate();
  const altitude = worldEye.length() - RADIUS;
  const sky = mode === 'survey' ? clamp(1 - surveyHeight / 17000, 0, 1) : 0;
  scene.background.set('#040911').lerp(skyColor, sky * .65);
  stars.material.opacity = .85 * (1 - sky);
  atmosphere.visible = altitude > RADIUS * .035;
  for (const o of treeCache.values()) if (o.group) o.group.position.copy(o.t.center).sub(origin);
}

// ---------- picking and brush input ----------

const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
let lastHit = null;
let gesture = null;

function getHit(e) {
  const rect = view.getBoundingClientRect();
  pointer.set(
    (e.clientX - rect.left) / rect.width * 2 - 1,
    -((e.clientY - rect.top) / rect.height * 2 - 1)
  );
  raycaster.setFromCamera(pointer, camera);

  // Terrain meshes first; the base-sphere fallback must never gate mountain or raised-coast hits (LP-06).
  const meshes = terrain.visibleMeshes() || [];
  if (meshes.length) {
    for (const mesh of meshes) mesh.updateMatrixWorld();
    const hits = raycaster.intersectObjects(meshes, false);
    if (hits.length) {
      const point = hits[0].point.clone().add(origin);
      if (point.lengthSq() > 1e-12) return point.normalize();
    }
  }

  const dir = raycaster.ray.direction;
  const b = worldEye.dot(dir);
  const c = worldEye.lengthSq() - RADIUS * RADIUS;
  const disc = b * b - c;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  if (t <= 0) return null;
  const hit = worldEye.clone().addScaledVector(dir, t);
  return hit.lengthSq() > 0 ? hit.normalize() : null;
}

function drawCursor(d) {
  if (mode !== 'orbit' || rotateTool || !d) {
    cursor.visible = false;
    return;
  }
  const b = basis(d);
  const angle = brushRadius / RADIUS;
  const arr = [];
  for (let i = 0; i < 96; i++) {
    const a = i * Math.PI * 2 / 96;
    const n = d.clone()
      .multiplyScalar(Math.cos(angle))
      .addScaledVector(b.e, Math.sin(angle) * Math.cos(a))
      .addScaledVector(b.n, Math.sin(angle) * Math.sin(a))
      .normalize();
    const r = RADIUS + field(compiled, n.toArray()).surface + Math.max(12, orbitAlt * .0008);
    const p = n.multiplyScalar(r).sub(origin);
    arr.push(p.x, p.y, p.z);
  }
  cursor.geometry.dispose();
  cursor.geometry = new THREE.BufferGeometry();
  cursor.geometry.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
  cursor.visible = true;
}

function slerpDirection(a, b, t) {
  const d = clamp(dot(a, b), -1, 1);
  if (d > 0.9999999) {
    return unit(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
  }
  const angle = Math.acos(d);
  if (angle < 1e-6) return [...a];
  const s = Math.sin(angle);
  const wa = Math.sin((1 - t) * angle) / s;
  const wb = Math.sin(t * angle) / s;
  return unit(a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb);
}

function addDab(hit) {
  if (!hit || !gesture) return;
  if (world.strokes.length + gesture.dabs.length >= MAX_STROKES) return;
  const direction = hit.toArray();
  const last = gesture.dabs.at(-1);
  if (!last) {
    gesture.dabs.push(makeStroke(tool, direction, brushRadius, strength));
    return;
  }

  const step = brushRadius / RADIUS * .21;
  const angle = Math.acos(clamp(dot(last.d, direction), -1, 1));
  if (angle <= 1e-9) return;
  if (angle <= step) {
    gesture.dabs.push(makeStroke(tool, direction, brushRadius, strength));
    return;
  }

  // Walk the great circle between hits so fast pointer moves leave no gaps.
  const total = Math.ceil(angle / step);
  for (let i = 1; i <= total; i++) {
    if (world.strokes.length + gesture.dabs.length >= MAX_STROKES) break;
    const dir = i === total ? direction : slerpDirection(last.d, direction, i / total);
    gesture.dabs.push(makeStroke(tool, dir, brushRadius, strength));
  }
}

// ---------- pointer, wheel, keyboard ----------

view.addEventListener('contextmenu', e => e.preventDefault());

view.addEventListener('pointerdown', e => {
  if (e.button !== 0 && e.button !== 2 && e.button !== 1) return;
  if (gesture) return;
  view.focus({ preventScroll: true });
  try { view.setPointerCapture(e.pointerId); } catch (err) {}

  if (mode === 'orbit' && e.altKey && e.button === 0) {
    const hit = getHit(e);
    if (hit) setMode('survey', hit);
    if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
    e.preventDefault();
    return;
  }

  const paint = mode === 'orbit' && e.button === 0 && !e.shiftKey && !rotateTool;
  gesture = { paint, x: e.clientX, y: e.clientY, dabs: [], pointer: e.pointerId, bird: mode === 'bird' };
  if (mode === 'bird') {
    birdView.mouseBank = 0;
    birdView.mousePitch = 0;
  }
  if (paint) {
    lastHit = getHit(e);
    addDab(lastHit);
    drawCursor(lastHit);
  } else {
    view.classList.add('drag');
    cursor.visible = false;
    lastHit = null;
  }
  e.preventDefault();
});

view.addEventListener('pointermove', e => {
  if (gesture && gesture.pointer === e.pointerId) {
    const dx = e.clientX - gesture.x;
    const dy = e.clientY - gesture.y;
    gesture.x = e.clientX;
    gesture.y = e.clientY;
    if (!gesture.paint) {
      if (mode === 'orbit') {
        orbitLon -= dx * .005;
        orbitLat = clamp(orbitLat + dy * .005, -Math.PI / 2 + .001, Math.PI / 2 - .001);
      } else if (mode === 'bird') {
        birdView.mouseBank = clamp(birdView.mouseBank + dx * .012, -1, 1);
        birdView.mousePitch = clamp(birdView.mousePitch - dy * .012, -1, 1);
      } else {
        yaw -= dx * .004;
        pitch = clamp(pitch - dy * .004, -1.45, 1.45);
      }
      return;
    }
    lastHit = getHit(e);
    addDab(lastHit);
    drawCursor(lastHit);
  } else if (mode === 'orbit') {
    lastHit = getHit(e);
    drawCursor(lastHit);
  }
});

function endGesture(e, cancel = false) {
  if (!gesture || gesture.pointer !== e.pointerId) return;
  const g = gesture;
  gesture = null;
  view.classList.remove('drag');
  if (mode === 'bird') {
    birdView.mouseBank = 0;
    birdView.mousePitch = 0;
  }
  if (!cancel && g.paint && g.dabs.length) {
    const next = { ...world, strokes: [...world.strokes, ...g.dabs] };
    const dirtyCaps = g.dabs.map(s => ({ d: s.d, r: s.r }));
    replaceWorld(next, { record: true, dirtyCaps });
    if (world.strokes.length >= MAX_STROKES) toast('Prototype edit limit reached. Export or undo edits.');
  }
  if (view.hasPointerCapture(e.pointerId)) view.releasePointerCapture(e.pointerId);
}

view.addEventListener('pointerup', e => endGesture(e));
view.addEventListener('pointercancel', e => endGesture(e, true));
view.addEventListener('lostpointercapture', e => {
  if (gesture && gesture.pointer === e.pointerId) endGesture(e, true);
});
view.addEventListener('pointerleave', () => {
  if (!gesture) {
    lastHit = null;
    cursor.visible = false;
  }
});

function zoom(factor) {
  if (mode === 'orbit') orbitAlt *= factor;
  else if (mode === 'bird') birdView.camDistance = clamp(birdView.camDistance * factor, BIRD_CAM_MIN, BIRD_CAM_MAX);
  else surveyHeight = clamp(surveyHeight * factor, 3, 60000);
  lastHit = null;
  cursor.visible = false;
}
view.addEventListener('wheel', e => {
  e.preventDefault();
  zoom(Math.exp(clamp(e.deltaY, -220, 220) * .0015));
}, { passive: false });

window.addEventListener('keydown', e => {
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyS') {
    e.preventDefault();
    save();
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
    e.preventDefault();
    if (e.shiftKey) redoWorld();
    else undoWorld();
    return;
  }
  if (mode === 'bird' && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'Escape') {
      e.preventDefault();
      setMode('orbit');
      toast('Back in God view');
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      if (!e.repeat) relaunchBird(true);
      return;
    }
    if (BIRD_KEYS.has(e.code)) {
      keys.add(e.code);
      e.preventDefault();
      return;
    }
  }
  if (mode === 'survey' && ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyQ', 'KeyE', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(e.code)) {
    keys.add(e.code);
    e.preventDefault();
  }
});
window.addEventListener('keyup', e => keys.delete(e.code));
function releaseHeldInputs() {
  keys.clear();
  birdView.mouseBank = 0;
  birdView.mousePitch = 0;
  if (gesture) {
    gesture = null;
    view.classList.remove('drag');
  }
}
window.addEventListener('blur', releaseHeldInputs);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) releaseHeldInputs();
});

for (const b of document.querySelectorAll('.move-pad button')) {
  b.addEventListener('pointerdown', e => {
    try { b.setPointerCapture(e.pointerId); } catch (err) {}
    if (b.dataset.key === 'KeyR') {
      if (mode === 'bird') relaunchBird(true);
      e.preventDefault();
      return;
    }
    keys.add(b.dataset.key);
    e.preventDefault();
  });
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    b.addEventListener(ev, () => {
      if (b.dataset.key !== 'KeyR') keys.delete(b.dataset.key);
    });
  }
}

// ---------- frame loop ----------

function resize() {
  renderer.setSize(view.clientWidth, view.clientHeight, false);
  camera.aspect = view.clientWidth / Math.max(1, view.clientHeight);
  camera.updateProjectionMatrix();
}
window.addEventListener('resize', resize);

let prev = performance.now();
let lastHUD = 0;
let lastFlightHud = 0;
let frameMs = 1000 / 60;
let frame = 0;
let booted = false;

function tick(now) {
  requestAnimationFrame(tick);
  const rawDt = Math.max(0.0001, (now - prev) / 1000);
  prev = now;
  const dt = clamp(rawDt, .001, .05);
  // FPS uses the real unclamped frame interval so long frames are visible (LP-07).
  frameMs = frameMs * .8 + Math.min(rawDt, 2) * 1000 * .2;
  const fps = 1000 / frameMs;
  frame++;

  if (mode === 'bird') {
    updateBirdSimulation(dt, now);
    updateCamera(dt);
    terrain.update(worldEye, 'survey', origin, now);
    updateTrees(now);
    updateFlightHud(now);
  } else {
    updateCamera(dt);
    terrain.update(worldEye, mode, origin, now);
    updateTrees(now);
  }
  if (cursor.visible && lastHit && frame % 3 === 0) drawCursor(lastHit);
  renderer.render(scene, camera);

  if (!booted) {
    const visibleTiles = terrain.stats ? terrain.stats.visible : 0;
    if (visibleTiles > 0 || now - bootTime > 8000) {
      booted = true;
      hideLoading();
      if (bootToast) {
        toast(bootToast);
        bootToast = '';
      }
    }
  }

  if (now - lastHUD > 300) {
    lastHUD = now;
    const isBird = mode === 'bird';
    const d = isBird ? V(birdTelemetry.orientation.radialUp) : worldEye.clone().normalize();
    let agl;
    if (isBird) agl = birdTelemetry.altitude;
    else {
      const sample = field(compiled, d.toArray());
      agl = worldEye.length() - RADIUS - sample.surface;
    }
    const a = Math.asin(clamp(d.y, -1, 1)) * 180 / Math.PI;
    const b = Math.atan2(d.x, d.z) * 180 / Math.PI;
    const stats = terrain.stats || {};
    const visibleTiles = stats.visible ?? 0;
    $('mode-stat').textContent = mode === 'orbit' ? 'God' : mode === 'survey' ? 'Survey' : 'Bird';
    $('alt-stat').textContent = agl >= 1000 ? (agl / 1000).toFixed(1) + ' km' : Math.max(0, agl).toFixed(0) + ' m';
    $('coord-stat').textContent =
      `${Math.abs(a).toFixed(1)}°${a >= 0 ? 'N' : 'S'} ${Math.abs(b).toFixed(1)}°${b >= 0 ? 'E' : 'W'}`;
    $('tile-stat').textContent =
      `${visibleTiles} tiles${vegetation.visible && treeCount ? ' · ' + treeCount.toLocaleString() + ' trees' : ''}`;
    $('fps-stat').textContent = Math.round(fps) + ' fps';
    $('save-stat').textContent = saveStatus || 'Not saved';
  }
}

// ---------- startup and debug surface ----------

resize();
syncUI();
updateCamera(0);
view.className = 'paint';
syncModeButtons();
terrain.setWorld(compiled, { dirtyCaps: null });
const bootTime = performance.now();
requestAnimationFrame(tick);

renderer.domElement.addEventListener('webglcontextlost', e => {
  e.preventDefault();
  toast('Graphics context lost. Save your world and refresh the page.');
});

// Debug surface: exposes serializable state, not game rules through render nodes.
window.planetDebug = {
  getWorld: () => structuredClone(world),
  sample: d => field(compiled, unit(...d)),
  stats: () => {
    const t = terrain.stats || {};
    return {
      mode,
      tiles: t.visible ?? 0,
      cache: t.cache ?? 0,
      trees: treeCount,
      treesVisible: vegetation.visible,
      radius: RADIUS,
      eye: worldEye.toArray(),
      generator: world.generator,
      pending: t.pending ?? 0,
      resolved: t.resolved ?? undefined,
      workers: t.workers ?? 0,
      fallback: !!t.fallback,
      bird: {
        visible: birdRig.root.visible,
        active: mode === 'bird',
        position: birdTelemetry.position.slice(),
        speed: birdTelemetry.speed,
        kmh: birdTelemetry.speed * 3.6,
        altitude: birdTelemetry.altitude,
        verticalSpeed: birdTelemetry.verticalSpeed,
        headingDeg: birdTelemetry.headingDeg,
        bankDeg: birdTelemetry.bankDeg,
        angleOfAttack: birdTelemetry.angleOfAttack,
        flightPathDeg: birdTelemetry.flightPathDeg,
        commandedFlightPathDeg: birdTelemetry.commandedFlightPathDeg,
        lift: birdTelemetry.lift,
        drag: birdTelemetry.drag,
        thrust: birdTelemetry.thrust,
        loadFactor: birdTelemetry.loadFactor,
        stalled: birdTelemetry.stalled,
        grounded: birdTelemetry.grounded,
        crashed: birdTelemetry.crashed,
        impactSpeed: birdTelemetry.impactSpeed,
        contactCount: birdTelemetry.contactCount,
        flapPower: birdTelemetry.flapPower,
        tuckPower: birdTelemetry.tuckPower,
        brakePower: birdTelemetry.brakePower,
        crashPending: !!birdView.crashAt,
        cameraFov: camera.fov
      }
    };
  }
};
