// TerrainManager: asynchronous cube-sphere terrain for Living Planet.
//
// - Quadtree selection mirrors the v0.1 game.mjs LOD rules (score threshold,
//   horizon gate, max level / visible / cache limits).
// - Tiles (including analytic normals and generator-2 colour attributes) and
//   tree patches are built in a small Web Worker pool and uploaded to Three.js
//   BufferGeometry on the main thread.
// - setWorld() always builds into a pending revision and never touches the
//   active meshes. The old revision stays visible until the pending revision
//   has all six roots plus a fully covered selection, then swaps atomically.
// - dirtyCaps let an edit reuse every cached tile outside the painted area.
// - If workers are unavailable or fail, tile and tree builds fall back to a
//   small time budget on the main thread using the same pending -> active swap.
// - Generator 1 revisions use the legacy vertex-coloured MeshStandardMaterial;
//   generator 2 revisions get a fresh per-fragment shader material (uSea baked
//   in). A caller-supplied `material` overrides both.

import * as THREE from 'three';
import { RADIUS, field } from './world.mjs';
import {
  TILE_VERTICES,
  TILE_INDICES,
  TREE_LEVEL,
  buildTileData,
  buildTreePatchData,
  tileDesc,
  tilesIntersectCaps,
  rootTiles,
} from './terrain-core.mjs';
import { createGen2Material } from './terrain-material.mjs';

// A priority-limited quadtree plan has at most MAX_VISIBLE leaves and
// (MAX_VISIBLE - 6) / 3 internal nodes (~558 entries at the 420 budget).
// MAX_CACHE leaves headroom for transient in-flight/old tiles without evicting
// tiles the active selection still depends on.
const MAX_CACHE = 700;
const MAX_VISIBLE = 420;
const MAX_LEVEL = 15;

const SELECT_INTERVAL_MS = 180;
const SELECT_FAST_INTERVAL_MS = 50;
const SPLIT_THRESHOLD = 0.26;
const HORIZON_GAP = 0.12;
const ANGULAR_SCALE = 0.9;
const SURVEY_FRONT_THRESHOLD = 0.999;
const CAMERA_EPSILON = 1e-3; // meters; smaller eye shifts do not dirty selection

const FALLBACK_MAX_TILES_PER_UPDATE = 2;
const FALLBACK_TIME_BUDGET_MS = 6;

const EXPECTED_POSITION_COUNT = TILE_VERTICES * 3;
const EXPECTED_COLOR_COUNT = TILE_VERTICES * 3;
const EXPECTED_INDEX_COUNT = TILE_INDICES;
const GEN2_ATTRIBUTE_NAMES = ['aH', 'aWater', 'aTemp', 'aMoist', 'aDensity', 'aDetail', 'aSlope'];
const MAX_WORKERS = 16;

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function readVector3(value, label) {
  if (
    value &&
    typeof value === 'object' &&
    Number.isFinite(value.x) &&
    Number.isFinite(value.y) &&
    Number.isFinite(value.z)
  ) {
    return { x: value.x, y: value.y, z: value.z };
  }
  if (
    Array.isArray(value) &&
    value.length === 3 &&
    Number.isFinite(value[0]) &&
    Number.isFinite(value[1]) &&
    Number.isFinite(value[2])
  ) {
    return { x: value[0], y: value[1], z: value[2] };
  }
  throw new TypeError(`TerrainManager.update requires ${label} as a THREE.Vector3 or { x, y, z }.`);
}

function defaultWorkerCount() {
  let cores = 2;
  if (typeof navigator !== 'undefined' && navigator && Number.isFinite(navigator.hardwareConcurrency)) {
    cores = navigator.hardwareConcurrency;
  }
  return Math.max(1, Math.min(4, cores - 1));
}

function defaultCreateWorker() {
  if (typeof Worker === 'undefined') {
    throw new Error('Web Workers are not available in this environment.');
  }
  // Single-file builds provide a self-contained worker module string (the
  // relative-module URL cannot resolve inside an inline bundle). Normal ES
  // module pages load the real worker file next to this module.
  const inlineSource = typeof globalThis !== 'undefined' ? globalThis.__LP_WORKER_SOURCE__ : null;
  if (typeof inlineSource === 'string' && inlineSource.length > 0) {
    // Blob module workers are blocked from opaque file:// origins; fall back to
    // the main-thread builder there instead of triggering a browser error log.
    if (typeof location !== 'undefined' && location.protocol === 'file:') {
      throw new Error('Workers are unavailable for file:// pages.');
    }
    const url = URL.createObjectURL(new Blob([inlineSource], { type: 'text/javascript' }));
    return new Worker(url, { type: 'module' });
  }
  return new Worker(new URL('./terrain.worker.mjs', import.meta.url), { type: 'module' });
}

function childTilesOf(tile) {
  const children = [];
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      children.push(tileDesc(tile.f, tile.l + 1, tile.x * 2 + i, tile.y * 2 + j));
    }
  }
  return children;
}

// Plain structured-clone friendly world for workers: drops derived/private
// keys (`_...`), never carries functions, and reduces strokes to {tool,d,r,s}.
function serializableWorld(compiled) {
  const world = {};
  for (const key of Object.keys(compiled)) {
    if (key.startsWith('_')) continue;
    const value = compiled[key];
    if (typeof value === 'function') continue;
    if (key === 'strokes') {
      if (!Array.isArray(value)) {
        world.strokes = [];
        continue;
      }
      world.strokes = value.map((stroke) => ({
        tool: stroke.tool,
        d: Array.isArray(stroke.d) ? [stroke.d[0], stroke.d[1], stroke.d[2]] : [],
        r: stroke.r,
        s: stroke.s,
      }));
      continue;
    }
    world[key] = value;
  }
  if (!Array.isArray(world.strokes)) world.strokes = [];
  return world;
}

function toFloat32(value, expectedLength) {
  if (value instanceof Float32Array) {
    return value.length === expectedLength ? value : null;
  }
  if (value && typeof value === 'object' && typeof value.length === 'number') {
    if (value.length !== expectedLength) return null;
    const out = new Float32Array(expectedLength);
    for (let i = 0; i < expectedLength; i++) {
      const n = Number(value[i]);
      if (!Number.isFinite(n)) return null;
      out[i] = n;
    }
    return out;
  }
  return null;
}

function toUint32(value, expectedLength) {
  if (value instanceof Uint32Array) {
    return value.length === expectedLength ? value : null;
  }
  if (value && typeof value === 'object' && typeof value.length === 'number') {
    if (value.length !== expectedLength) return null;
    const out = new Uint32Array(expectedLength);
    for (let i = 0; i < expectedLength; i++) {
      const n = Number(value[i]);
      if (!Number.isInteger(n) || n < 0) return null;
      out[i] = n;
    }
    return out;
  }
  return null;
}

// Validates a tile payload (worker message or direct buildTileData result).
// Normals and generator-2 attributes are optional for compatibility; when a
// partial generator-2 attribute set is present the payload is rejected.
function validateTilePayload(message) {
  if (!message || typeof message !== 'object') return null;
  const positions = toFloat32(message.positions, EXPECTED_POSITION_COUNT);
  const colors = toFloat32(message.colors, EXPECTED_COLOR_COUNT);
  const indices = toUint32(message.indices, EXPECTED_INDEX_COUNT);
  if (!positions || !colors || !indices) return null;

  let normals = null;
  if (message.normals !== undefined && message.normals !== null) {
    normals = toFloat32(message.normals, TILE_VERTICES * 3);
    if (!normals) return null;
  }

  let attributes = null;
  let hasAnyAttribute = false;
  for (const name of GEN2_ATTRIBUTE_NAMES) {
    if (message[name] !== undefined && message[name] !== null) {
      hasAnyAttribute = true;
      break;
    }
  }
  if (hasAnyAttribute) {
    attributes = {};
    for (const name of GEN2_ATTRIBUTE_NAMES) {
      const values = toFloat32(message[name], TILE_VERTICES);
      if (!values) return null;
      attributes[name] = values;
    }
  }
  return { positions, colors, indices, normals, attributes };
}

function messageMatchesTile(message, tile) {
  if (message.f !== undefined && message.f !== tile.f) return false;
  if (message.l !== undefined && message.l !== tile.l) return false;
  if (message.x !== undefined && message.x !== tile.x) return false;
  if (message.y !== undefined && message.y !== tile.y) return false;
  if (message.center !== undefined) {
    const center = message.center;
    if (
      !center ||
      Math.abs(center.x - tile.center.x) > 1e-3 ||
      Math.abs(center.y - tile.center.y) > 1e-3 ||
      Math.abs(center.z - tile.center.z) > 1e-3
    ) {
      return false;
    }
  }
  if (message.width !== undefined && Math.abs(message.width - tile.width) > Math.max(1e-6, Math.abs(tile.width) * 1e-9)) {
    return false;
  }
  return true;
}

const TREE_KINDS = ['fir', 'pine', 'broadleaf'];

function normalizePropList(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value)) return null;
  const props = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const d = item.d;
    if (
      !Array.isArray(d) || d.length !== 3 ||
      !Number.isFinite(d[0]) || !Number.isFinite(d[1]) || !Number.isFinite(d[2])
    ) {
      return null;
    }
    if (!Number.isFinite(item.h) || !Number.isFinite(item.size) || !Number.isFinite(item.shade)) {
      return null;
    }
    props.push({ d: [d[0], d[1], d[2]], h: item.h, size: item.size, shade: item.shade });
  }
  return props;
}

function normalizeTreeList(value) {
  if (!Array.isArray(value)) return null;
  const trees = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') return null;
    const d = item.d;
    if (
      !Array.isArray(d) ||
      d.length !== 3 ||
      !Number.isFinite(d[0]) ||
      !Number.isFinite(d[1]) ||
      !Number.isFinite(d[2])
    ) {
      return null;
    }
    if (!Number.isFinite(item.h) || !Number.isFinite(item.size) || !Number.isFinite(item.shade)) {
      return null;
    }
    // 'conifer' is the legacy v0.2/v0.3 name for the fir species.
    const kind = item.kind === 'conifer' ? 'fir' : (item.kind === undefined ? 'fir' : item.kind);
    if (!TREE_KINDS.includes(kind)) return null;
    trees.push({
      d: [d[0], d[1], d[2]], h: item.h, size: item.size, shade: item.shade,
      kind
    });
  }
  return trees;
}

export class TerrainManager {
  constructor(options = {}) {
    const opts = options && typeof options === 'object' ? options : {};
    const { group, material, createWorker, onSwap } = opts;
    if (!group || typeof group.add !== 'function' || typeof group.remove !== 'function') {
      throw new TypeError('TerrainManager requires `group` (a THREE.Group-like object with add() and remove()).');
    }

    this.group = group;
    this._customMaterial = material || null;
    if (material) {
      this.material = material;
      this._legacyMaterial = material;
      this._ownsLegacyMaterial = false;
    } else {
      this._legacyMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0 });
      this.material = this._legacyMaterial;
      this._ownsLegacyMaterial = true;
    }
    this.onSwap = typeof onSwap === 'function' ? onSwap : null;
    this._createWorker = typeof createWorker === 'function' ? createWorker : defaultCreateWorker;

    let requestedWorkers;
    if (opts.workerCount === undefined || opts.workerCount === null) requestedWorkers = defaultWorkerCount();
    else requestedWorkers = Number(opts.workerCount);
    if (!Number.isFinite(requestedWorkers)) requestedWorkers = defaultWorkerCount();
    requestedWorkers = Math.max(0, Math.min(MAX_WORKERS, Math.floor(requestedWorkers)));

    this._roots = rootTiles();
    this._workerSlots = [];
    for (let i = 0; i < requestedWorkers; i++) this._createWorkerSlot();

    this._active = null;
    this._pending = null;
    this._revisionSequence = 0;
    this._compiled = null;
    this._eye = null;
    this._mode = 'orbit';
    this._origin = { x: 0, y: 0, z: 0 };
    this._frame = 0;
    this._lastSelect = -Infinity;
    this._lastSelectEye = null;
    this._lastSelectMode = null;
    this._selectionDirty = true;
    this._treeRequests = new Map();
    this._warnings = new Set();
    this._disposed = false;
  }

  // ---------------------------------------------------------------- workers

  _createWorkerSlot() {
    let worker = null;
    try {
      worker = this._createWorker();
    } catch (error) {
      worker = null;
    }
    if (!worker || typeof worker.postMessage !== 'function') {
      if (worker && typeof worker.terminate === 'function') {
        try {
          worker.terminate();
        } catch (error) {
          // Nothing else to clean up for a rejected worker object.
        }
      }
      return null;
    }

    const slot = {
      worker,
      busy: false,
      job: null,
      failed: false,
      detach: () => {},
    };

    try {
      if (typeof worker.addEventListener === 'function') {
        const onMessage = (event) => {
          const data = event && typeof event === 'object' && 'data' in event ? event.data : event;
          this._onWorkerMessage(slot, data);
        };
        const onError = (event) => {
          const message = event && event.message ? event.message : 'Terrain worker failed.';
          this._failWorker(slot, new Error(message));
          this._dispatch();
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        worker.addEventListener('messageerror', onError);
        slot.detach = () => {
          if (typeof worker.removeEventListener === 'function') {
            worker.removeEventListener('message', onMessage);
            worker.removeEventListener('error', onError);
            worker.removeEventListener('messageerror', onError);
          }
        };
      } else {
        const onMessage = (event) => {
          const data = event && typeof event === 'object' && 'data' in event ? event.data : event;
          this._onWorkerMessage(slot, data);
        };
        const onError = (event) => {
          const message = event && event.message ? event.message : 'Terrain worker failed.';
          this._failWorker(slot, new Error(message));
          this._dispatch();
        };
        worker.onmessage = onMessage;
        worker.onerror = onError;
        worker.onmessageerror = onError;
        slot.detach = () => {
          worker.onmessage = null;
          worker.onerror = null;
          worker.onmessageerror = null;
        };
      }
    } catch (error) {
      try {
        if (typeof worker.terminate === 'function') worker.terminate();
      } catch (terminateError) {
        // Ignore cleanup failure of a worker that could not be wired up.
      }
      return null;
    }

    this._workerSlots.push(slot);
    return slot;
  }

  _healthySlots() {
    const healthy = [];
    for (const slot of this._workerSlots) {
      if (!slot.failed) healthy.push(slot);
    }
    return healthy;
  }

  _failWorker(slot, error) {
    if (!slot || slot.failed) return;
    slot.failed = true;
    const orphanJob = slot.job;
    slot.busy = false;
    slot.job = null;

    try {
      slot.detach();
    } catch (detachError) {
      // Ignore listener cleanup errors.
    }
    try {
      if (typeof slot.worker.terminate === 'function') slot.worker.terminate();
    } catch (terminateError) {
      // Ignore termination errors.
    }

    // Rebuild the dead worker's job on the main thread.
    if (orphanJob) {
      if (orphanJob.kind === 'trees') {
        const request = this._treeRequests.get(orphanJob.requestId);
        if (request && request.revision === orphanJob.revision && request.state === 'building') {
          this._scheduleTreeOnMain(request);
        }
      } else {
        const state = this._stateByRevision(orphanJob.revision);
        if (state) {
          const entry = state.tiles.get(orphanJob.tile.id);
          if (entry && entry.state === 'building') entry.state = 'main';
        }
      }
    }

    // If no workers are left, move every waiting tile and tree request to the
    // main-thread fallback queues.
    if (this._healthySlots().length === 0) {
      const state = this._buildState();
      if (state) {
        for (const entry of state.tiles.values()) {
          if (entry.state === 'queued') entry.state = 'main';
        }
      }
      for (const request of this._treeRequests.values()) {
        if (request.state === 'queued') this._scheduleTreeOnMain(request);
      }
    }
  }

  _postToWorker(slot, message) {
    try {
      slot.worker.postMessage(message);
      return true;
    } catch (error) {
      this._failWorker(slot, error);
      return false;
    }
  }

  // --------------------------------------------------------------- revisions

  _warnOnce(message, error) {
    if (this._warnings.has(message)) return;
    this._warnings.add(message);
    if (typeof console !== 'undefined' && typeof console.warn === 'function') {
      const detail = error && error.message ? error.message : error;
      if (detail === undefined) console.warn(message);
      else console.warn(message, detail);
    }
  }

  _createEntry(tile, state, extra = null) {
    const entry = {
      tile,
      state,
      geometry: null,
      mesh: null,
      lastUsed: this._frame,
      children: null,
      carried: false,
    };
    if (extra) Object.assign(entry, extra);
    return entry;
  }

  _buildState() {
    return this._pending || this._active;
  }

  _stateByRevision(revision) {
    if (this._pending && this._pending.revision === revision) return this._pending;
    if (this._active && this._active.revision === revision) return this._active;
    return null;
  }

  _materialForWorld(compiled) {
    if (this._customMaterial) return { material: this._customMaterial, ownsMaterial: false };
    const generator = compiled.generator ?? 1;
    if (generator === 1) return { material: this._legacyMaterial, ownsMaterial: false };
    const sea = Number.isFinite(compiled.sea) ? compiled.sea : 0;
    return { material: createGen2Material(sea), ownsMaterial: true };
  }

  _discardRevisionEntries(state, keepGeometries) {
    if (!state) return;
    for (const entry of state.tiles.values()) {
      if (entry.mesh) {
        entry.mesh.visible = false;
        this.group.remove(entry.mesh);
        entry.mesh = null;
      }
      if (entry.geometry && !keepGeometries.has(entry.geometry)) entry.geometry.dispose();
      entry.geometry = null;
    }
    state.tiles.clear();
    state.visible = [];
    state.visibleSet.clear();
    if (state.ownsMaterial && state.material) state.material.dispose();
    state.material = null;
    state.ownsMaterial = false;
  }

  _abandonUnfinished(state) {
    if (!state) return;
    for (const [id, entry] of [...state.tiles]) {
      if (entry.state !== 'ready') state.tiles.delete(id);
    }
  }

  _requestTile(state, tile) {
    const existing = state.tiles.get(tile.id);
    if (existing) return existing;
    const entry = this._createEntry(tile, 'queued');
    state.tiles.set(tile.id, entry);
    return entry;
  }

  // Start building a new world revision. The active revision is untouched.
  setWorld(compiled, options = {}) {
    if (this._disposed) throw new Error('TerrainManager has been disposed.');
    if (!compiled || typeof compiled !== 'object' || !Number.isFinite(compiled.seed) || !Array.isArray(compiled.strokes)) {
      throw new TypeError('TerrainManager.setWorld requires a compiled world object.');
    }
    const dirtyCaps = options && options.dirtyCaps !== undefined ? options.dirtyCaps : null;
    const revision = ++this._revisionSequence;
    this._compiled = compiled;

    // Tree patch requests for the previous world can never finish now.
    if (this._treeRequests.size > 0) {
      const staleRequests = [...this._treeRequests.values()];
      this._treeRequests.clear();
      for (const request of staleRequests) {
        request.resolve({ revision: request.revision, trees: null, rocks: null, bushes: null });
      }
    }

    // Drop an older pending revision, keeping geometries still owned by active.
    if (this._pending) {
      const keepGeometries = new Set();
      if (this._active) {
        for (const entry of this._active.tiles.values()) {
          if (entry.geometry) keepGeometries.add(entry.geometry);
        }
      }
      this._discardRevisionEntries(this._pending, keepGeometries);
      this._pending = null;
    }

    // Unfinished tiles of the active revision belong to the old world and can
    // never finish now that the workers are switching revisions.
    this._abandonUnfinished(this._active);

    // Workers are about to receive a new world; jobs sent earlier are stale.
    for (const slot of this._workerSlots) {
      if (slot.failed) continue;
      slot.busy = false;
      slot.job = null;
    }

    const materialChoice = this._materialForWorld(compiled);
    const pending = {
      revision,
      tiles: new Map(),
      visible: [],
      visibleSet: new Set(),
      required: null,
      resolved: false,
      material: materialChoice.material,
      ownsMaterial: materialChoice.ownsMaterial,
    };

    const partialReuse = this._active !== null && Array.isArray(dirtyCaps) && dirtyCaps.length > 0;
    if (partialReuse) {
      for (const entry of this._active.tiles.values()) {
        if (entry.state !== 'ready' || !entry.geometry) continue;
        if (tilesIntersectCaps(entry.tile, dirtyCaps)) continue;
        pending.tiles.set(
          entry.tile.id,
          this._createEntry(entry.tile, 'ready', {
            geometry: entry.geometry,
            carried: true,
            lastUsed: this._frame,
          })
        );
      }
    }

    // Roots are always required for a revision; reused roots simply resolve at once.
    for (const root of this._roots) this._requestTile(pending, root);
    this._pending = pending;
    this._selectionDirty = true;

    const record = serializableWorld(compiled);
    for (const slot of this._workerSlots) {
      if (slot.failed) continue;
      if (!this._postToWorker(slot, { type: 'world', revision, world: record })) continue;
    }
    this._dispatch();
  }

  // ---------------------------------------------------------------- geometry

  _createGeometry(payload) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(payload.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(payload.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(payload.indices, 1));
    if (payload.normals) {
      geometry.setAttribute('normal', new THREE.BufferAttribute(payload.normals, 3));
    } else {
      // Compatibility fallback for payloads produced without analytic normals.
      geometry.computeVertexNormals();
    }
    if (payload.attributes) {
      const values = payload.attributes;
      for (const name of GEN2_ATTRIBUTE_NAMES) {
        geometry.setAttribute(name, new THREE.BufferAttribute(values[name], 1));
      }
    }
    geometry.computeBoundingSphere();
    return geometry;
  }

  _integrateTile(revision, requestedTile, payload) {
    const state = this._stateByRevision(revision);
    if (!state) return false;
    const entry = state.tiles.get(requestedTile.id);
    if (!entry) return false;
    // Discard results whose requested descriptor is stale.
    if (
      entry.tile.id !== requestedTile.id ||
      entry.tile.f !== requestedTile.f ||
      entry.tile.l !== requestedTile.l ||
      entry.tile.x !== requestedTile.x ||
      entry.tile.y !== requestedTile.y ||
      entry.tile.u !== requestedTile.u ||
      entry.tile.v !== requestedTile.v ||
      entry.tile.size !== requestedTile.size
    ) {
      return false;
    }
    if (entry.state !== 'building' && entry.state !== 'main' && entry.state !== 'queued') return false;
    const geometry = this._createGeometry(payload);
    if (entry.geometry) entry.geometry.dispose();
    entry.geometry = geometry;
    entry.state = 'ready';
    entry.lastUsed = this._frame;
    // Results for tiles outside the current plan (stale in-flight work) must
    // not trigger extra selection passes.
    if (!state.required || state.required.has(entry.tile.id)) this._selectionDirty = true;
    return true;
  }

  // --------------------------------------------------------------- selection

  _cancelUnneeded(state, required) {
    if (!required) return;
    for (const [id, entry] of [...state.tiles]) {
      if ((entry.state === 'queued' || entry.state === 'main') && !required.has(id)) {
        state.tiles.delete(id);
      }
    }
  }

  _ensureMesh(entry, material) {
    if (entry.mesh) return entry.mesh;
    if (entry.state !== 'ready' || !entry.geometry) return null;
    const mesh = new THREE.Mesh(entry.geometry, material || this.material);
    mesh.visible = false;
    mesh.frustumCulled = true;
    const center = entry.tile.center;
    const origin = this._origin;
    mesh.position.set(center.x - origin.x, center.y - origin.y, center.z - origin.z);
    this.group.add(mesh);
    entry.mesh = mesh;
    return mesh;
  }

  _showEntry(entry, material) {
    const mesh = this._ensureMesh(entry, material);
    if (!mesh) return;
    mesh.visible = true;
    const center = entry.tile.center;
    const origin = this._origin;
    mesh.position.set(center.x - origin.x, center.y - origin.y, center.z - origin.z);
  }

  // Evaluates one tile with the v0.1 split rule (score = width / actualDistance
  // above SPLIT_THRESHOLD plus the horizon gate), independent of how many other
  // tiles are currently visible or ready.
  _evaluatePlanTile(tile, eye, eyeDir, horizon) {
    if (tile.l >= MAX_LEVEL) return { wanted: false, score: 0 };
    const front = eyeDir[0] * tile.d[0] + eyeDir[1] * tile.d[1] + eyeDir[2] * tile.d[2];
    const angular = tile.size * ANGULAR_SCALE;
    if (front <= horizon - angular - HORIZON_GAP) return { wanted: false, score: 0 };
    const dx = eye.x - tile.center.x;
    const dy = eye.y - tile.center.y;
    const dz = eye.z - tile.center.z;
    const dist = Math.max(1, Math.sqrt(dx * dx + dy * dy + dz * dz));
    // Nearby elevation can exceed the sea-level radius, so use the actual
    // radial surface distance when the camera is right above the tile.
    let localHeight = 0;
    if (this._mode === 'survey' && front > SURVEY_FRONT_THRESHOLD && this._compiled) {
      try {
        localHeight = field(this._compiled, tile.d).surface;
      } catch (error) {
        localHeight = 0;
      }
    }
    const actualX = tile.center.x + tile.d[0] * localHeight;
    const actualY = tile.center.y + tile.d[1] * localHeight;
    const actualZ = tile.center.z + tile.d[2] * localHeight;
    const adx = eye.x - actualX;
    const ady = eye.y - actualY;
    const adz = eye.z - actualZ;
    const actualDist = Math.min(dist, Math.max(1, Math.sqrt(adx * adx + ady * ady + adz * adz)));
    const score = tile.width / actualDist;
    return { wanted: score > SPLIT_THRESHOLD, score };
  }

  // Builds the deterministic ideal quadtree for the current camera: split-wanted
  // leaves are refined in priority order (largest on-screen score first, id
  // tie-break) while each split costs three extra visible leaves, up to
  // MAX_VISIBLE. The plan depends only on the camera and world, never on which
  // tiles have finished loading, so streaming results cannot make the visible
  // set flip or the request queue churn. When the natural tree fits the budget
  // (orbit views) it is identical to the v0.1 recursive selection; at low
  // altitude the budget is spent on the nearest/largest tiles instead of in
  // traversal order.
  _buildPlan() {
    const eye = this._eye;
    const eyeR = Math.hypot(eye.x, eye.y, eye.z) || 1;
    const eyeDir = [eye.x / eyeR, eye.y / eyeR, eye.z / eyeR];
    const horizon = RADIUS / Math.max(RADIUS + 1, eyeR);
    const candidates = [];

    const makeNode = (tile) => {
      const evaluation = this._evaluatePlanTile(tile, eye, eyeDir, horizon);
      const node = {
        tile,
        wanted: evaluation.wanted,
        score: evaluation.score,
        split: false,
        children: null,
      };
      if (node.wanted) candidates.push(node);
      return node;
    };

    const roots = this._roots.map(makeNode);
    let leafCount = roots.length;
    while (candidates.length > 0 && leafCount + 3 <= MAX_VISIBLE) {
      let bestIndex = 0;
      for (let i = 1; i < candidates.length; i++) {
        const candidate = candidates[i];
        const best = candidates[bestIndex];
        if (
          candidate.score > best.score ||
          (candidate.score === best.score && candidate.tile.id < best.tile.id)
        ) {
          bestIndex = i;
        }
      }
      const node = candidates.splice(bestIndex, 1)[0];
      node.wanted = false;
      node.split = true;
      node.children = childTilesOf(node.tile).map(makeNode);
      leafCount += 3;
    }
    return { roots };
  }

  // Displays the planned quadtree using ready tiles only. An internal node
  // descends when all four children are ready; otherwise its ready parent stays
  // visible as fallback and missing children are requested in request mode.
  // `state.required` records every tile this pass depends on (visible tiles,
  // ancestors and queued/ready children) so pruning and queue cancellation never
  // evict anything the active plan still needs.
  _selectRevision(state, request, applyVisuals, plan) {
    const material = state.material;
    const visible = [];
    const visibleSet = new Set();
    const required = new Set();
    let planPending = false;

    const show = (entry) => {
      visible.push(entry);
      visibleSet.add(entry.tile.id);
      entry.lastUsed = this._frame;
      if (applyVisuals) this._showEntry(entry, material);
    };

    const isReady = (entry) => Boolean(entry && entry.state === 'ready' && entry.geometry);

    // Every plan node is part of the selection's required set, and in request
    // mode the whole plan tree is queued immediately (workers sort coarse
    // levels first). This keeps workers busy continuously instead of waiting a
    // selection interval per quadtree level, and guarantees a stable request
    // queue that never depends on which siblings happen to be ready.
    const prepare = (node) => {
      required.add(node.tile.id);
      if (request && !state.tiles.has(node.tile.id)) this._requestTile(state, node.tile);
      const entry = state.tiles.get(node.tile.id);
      if (!entry || (entry.state !== 'ready' && entry.state !== 'failed')) planPending = true;
      if (node.split) {
        for (let i = 0; i < 4; i++) prepare(node.children[i]);
      }
    };
    for (const rootNode of plan.roots) prepare(rootNode);

    const visit = (node) => {
      const tile = node.tile;
      const entry = state.tiles.get(tile.id);
      if (!isReady(entry)) return;
      if (node.split) {
        const kids = node.children;
        let allReady = true;
        for (let i = 0; i < 4; i++) {
          if (isReady(state.tiles.get(kids[i].tile.id))) continue;
          allReady = false;
          break;
        }
        if (allReady) {
          for (let i = 0; i < 4; i++) visit(kids[i]);
          return;
        }
        // The ready parent stays visible as the fallback until all four
        // children are ready (or permanently if a child failed).
      }
      show(entry);
    };

    for (const rootNode of plan.roots) visit(rootNode);

    if (applyVisuals) {
      for (const oldEntry of state.visible) {
        if (!visibleSet.has(oldEntry.tile.id) && oldEntry.mesh) oldEntry.mesh.visible = false;
      }
    }
    if (request) {
      state.resolved = !planPending;
      this._cancelUnneeded(state, required);
    }
    state.visible = visible;
    state.visibleSet = visibleSet;
    state.required = required;
  }

  _runSelection(now) {
    this._lastSelect = now;
    this._selectionDirty = false;
    this._lastSelectEye = { x: this._eye.x, y: this._eye.y, z: this._eye.z };
    this._lastSelectMode = this._mode;

    const plan = this._buildPlan();
    if (this._pending) {
      // Old revision: visual LOD only from its own cached tiles.
      if (this._active) this._selectRevision(this._active, false, true, plan);
      // New revision: request whatever the current camera needs.
      this._selectRevision(this._pending, true, false, plan);
    } else if (this._active) {
      this._selectRevision(this._active, true, true, plan);
    }
  }

  // ----------------------------------------------------------------- workers

  _onWorkerMessage(slot, message) {
    if (this._disposed || !message || typeof message !== 'object' || slot.failed) return;
    if (message.type === 'ready') return;

    if (message.type === 'error') {
      const state = this._buildState();
      if (!state || message.revision !== state.revision) return; // stale error
      this._failWorker(slot, new Error(message.message || 'Terrain worker reported an error.'));
      this._dispatch();
      return;
    }

    if (message.type === 'trees') {
      const job = slot.job;
      if (!slot.busy || !job || job.kind !== 'trees') return; // stale result
      if (message.revision !== job.revision || message.id !== job.tile.id) return;
      const trees = normalizeTreeList(message.trees);
      const rocks = normalizePropList(message.rocks);
      const bushes = normalizePropList(message.bushes);
      if (!trees || !rocks || !bushes) {
        this._failWorker(slot, new Error('Terrain worker returned a malformed tree patch.'));
        this._dispatch();
        return;
      }
      slot.busy = false;
      slot.job = null;
      const request = this._treeRequests.get(job.requestId);
      if (request && request.revision === job.revision && request.state === 'building') {
        this._treeRequests.delete(request.id);
        request.resolve({ revision: request.revision, trees, rocks, bushes });
      }
      this._dispatch();
      return;
    }

    if (message.type !== 'tile') return;
    const job = slot.job;
    if (!slot.busy || !job || job.kind !== 'tile') return; // stale result from an abandoned job
    if (message.revision !== job.revision || message.id !== job.tile.id) return; // stale for this slot
    const payload = validateTilePayload(message);
    if (!payload || !messageMatchesTile(message, job.tile)) {
      this._failWorker(slot, new Error('Terrain worker returned a malformed tile message.'));
      this._dispatch();
      return;
    }
    slot.busy = false;
    slot.job = null;
    this._integrateTile(job.revision, job.tile, payload);
    this._dispatch();
  }

  _distanceSqToEye(tile) {
    const eye = this._eye;
    if (!eye) return 0;
    const dx = tile.center.x - eye.x;
    const dy = tile.center.y - eye.y;
    const dz = tile.center.z - eye.z;
    return dx * dx + dy * dy + dz * dz;
  }

  // Coarse tiles first, then nearest to the camera, then a stable id tie-break.
  _compareEntries(a, b) {
    if (a.tile.l !== b.tile.l) return a.tile.l - b.tile.l;
    const da = this._distanceSqToEye(a.tile);
    const db = this._distanceSqToEye(b.tile);
    if (da !== db) return da - db;
    return a.tile.id < b.tile.id ? -1 : a.tile.id > b.tile.id ? 1 : 0;
  }

  _dispatch() {
    if (this._disposed) return;
    const state = this._buildState();
    if (state) {
      const healthy = this._healthySlots();
      if (healthy.length === 0) {
        for (const entry of state.tiles.values()) {
          if (entry.state === 'queued') entry.state = 'main';
        }
      } else {
        const queued = [];
        for (const entry of state.tiles.values()) {
          if (entry.state === 'queued') queued.push(entry);
        }
        if (queued.length > 0) {
          queued.sort((a, b) => this._compareEntries(a, b));
          let next = 0;
          for (const slot of healthy) {
            if (slot.failed || slot.busy) continue;
            if (next >= queued.length) break;
            const entry = queued[next++];
            if (entry.state !== 'queued') continue;
            entry.state = 'building';
            slot.busy = true;
            slot.job = { kind: 'tile', revision: state.revision, tile: entry.tile };
            this._postToWorker(slot, {
              type: 'build',
              revision: state.revision,
              id: entry.tile.id,
              tile: entry.tile,
            });
          }
        }
      }
    }
    // Tree jobs only use slots left idle by tile builds.
    this._dispatchTreeJobs();
  }

  _dispatchTreeJobs() {
    if (this._disposed || this._treeRequests.size === 0) return;
    const queued = [];
    for (const request of this._treeRequests.values()) {
      if (request.state === 'queued') queued.push(request);
    }
    if (queued.length === 0) return;

    const healthy = this._healthySlots();
    if (healthy.length === 0) {
      for (const request of queued) this._scheduleTreeOnMain(request);
      return;
    }

    let next = 0;
    for (const slot of healthy) {
      if (slot.failed || slot.busy) continue;
      if (next >= queued.length) break;
      const request = queued[next++];
      if (request.state !== 'queued') continue;
      request.state = 'building';
      slot.busy = true;
      slot.job = {
        kind: 'trees',
        revision: request.revision,
        tile: request.tile,
        requestId: request.id,
      };
      this._postToWorker(slot, {
        type: 'trees',
        revision: request.revision,
        id: request.id,
        tile: request.tile,
      });
    }
  }

  _scheduleTreeOnMain(request) {
    if (request.state === 'main' || request.state === 'done') return;
    request.state = 'main';
    const run = () => {
      if (this._disposed) return;
      if (this._treeRequests.get(request.id) !== request) return;
      this._treeRequests.delete(request.id);
      const state = this._buildState();
      if (!state || state.revision !== request.revision || !this._compiled) {
        request.resolve({ revision: request.revision, trees: null, rocks: null, bushes: null });
        return;
      }
      try {
        const data = buildTreePatchData(this._compiled, request.tile);
        request.resolve({ revision: request.revision, trees: data.trees, rocks: data.rocks || [], bushes: data.bushes || [] });
      } catch (error) {
        this._warnOnce('TerrainManager: main-thread tree patch build failed.', error);
        request.resolve({ revision: request.revision, trees: null, rocks: null, bushes: null });
      }
    };
    if (typeof setTimeout === 'function') setTimeout(run, 0);
    else run();
  }

  // Off-thread tree/prop patch request. Resolves to { revision, trees, rocks, bushes }
  // where trees are { d, h, size, shade, kind } and props are { d, h, size, shade };
  // resolves with trees: null when superseded or unavailable so callers can retry.
  requestTreePatch(tile) {
    if (
      !tile ||
      typeof tile !== 'object' ||
      !Number.isInteger(tile.f) ||
      !Number.isInteger(tile.x) ||
      !Number.isInteger(tile.y) ||
      (tile.l !== undefined && tile.l !== TREE_LEVEL)
    ) {
      return Promise.reject(new TypeError('TerrainManager.requestTreePatch requires a level-10 tile descriptor with f, x and y.'));
    }
    const state = this._buildState();
    if (this._disposed || !state) {
      return Promise.resolve({ revision: this._active ? this._active.revision : 0, trees: null, rocks: null, bushes: null });
    }
    const revision = state.revision;
    const id = typeof tile.id === 'string' && tile.id.length > 0
      ? tile.id
      : `${tile.f}/${tile.l ?? TREE_LEVEL}/${tile.x}/${tile.y}`;

    const existing = this._treeRequests.get(id);
    if (existing) {
      if (existing.revision === revision) return existing.promise;
      this._treeRequests.delete(id);
      existing.resolve({ revision: existing.revision, trees: null, rocks: null, bushes: null });
    }

    let resolveRequest = null;
    const promise = new Promise((resolve) => {
      resolveRequest = resolve;
    });
    const request = {
      id,
      revision,
      tile: {
        f: tile.f,
        l: TREE_LEVEL,
        x: tile.x,
        y: tile.y,
        id,
        u: tile.u,
        v: tile.v,
        size: tile.size,
        center: tile.center,
      },
      state: 'queued',
      promise,
      resolve: resolveRequest,
    };
    this._treeRequests.set(id, request);
    this._dispatchTreeJobs();
    return promise;
  }

  // Main-thread fallback: rebuild tiles with the same core arrays, bounded to
  // at most two tiles or six milliseconds per update.
  _processMainQueue() {
    const state = this._buildState();
    if (!state || !this._compiled) return;
    const start = nowMs();
    let built = 0;
    while (built < FALLBACK_MAX_TILES_PER_UPDATE) {
      if (built > 0 && nowMs() - start >= FALLBACK_TIME_BUDGET_MS) break;

      let nextEntry = null;
      for (const entry of state.tiles.values()) {
        if (entry.state !== 'main') continue;
        if (!nextEntry || this._compareEntries(entry, nextEntry) < 0) nextEntry = entry;
      }
      if (!nextEntry) break;

      nextEntry.state = 'building';
      built++;
      try {
        const data = buildTileData(this._compiled, nextEntry.tile);
        const payload = validateTilePayload(data);
        if (!payload) throw new Error('Main-thread tile build returned malformed buffers.');
        const geometry = this._createGeometry(payload);
        if (nextEntry.geometry) nextEntry.geometry.dispose();
        nextEntry.geometry = geometry;
        nextEntry.state = 'ready';
        nextEntry.lastUsed = this._frame;
        this._selectionDirty = true;
      } catch (error) {
        nextEntry.state = 'failed';
        this._selectionDirty = true;
        this._warnOnce('TerrainManager: main-thread tile build failed.', error);
      }
    }
  }

  // -------------------------------------------------------------------- swap

  _rootsReady(state) {
    for (const root of this._roots) {
      const entry = state.tiles.get(root.id);
      if (!entry || entry.state !== 'ready' || !entry.geometry) return false;
    }
    return true;
  }

  _maybeSwap() {
    const pending = this._pending;
    if (!pending) return;
    if (!this._rootsReady(pending)) return;
    if (this._active && !pending.resolved) return;

    // Refresh the pending visible set for the current camera from ready tiles
    // only. It never requests work, and guarantees at least the six roots.
    this._selectRevision(pending, false, false, this._buildPlan());
    this._swap();
  }

  _swap() {
    const next = this._pending;
    const previous = this._active;
    const origin = this._origin;
    if (!next) return;

    // 1. Create hidden meshes for every ready tile of the new revision.
    for (const entry of next.tiles.values()) {
      if (entry.state !== 'ready' || !entry.geometry || entry.mesh) continue;
      const mesh = new THREE.Mesh(entry.geometry, next.material);
      mesh.visible = false;
      mesh.frustumCulled = true;
      const center = entry.tile.center;
      mesh.position.set(center.x - origin.x, center.y - origin.y, center.z - origin.z);
      this.group.add(mesh);
      entry.mesh = mesh;
    }

    // 2. Hide and remove the old revision, disposing geometries and owned
    //    materials it did not carry into the new revision.
    const keptGeometries = new Set();
    for (const entry of next.tiles.values()) {
      if (entry.geometry) keptGeometries.add(entry.geometry);
    }
    if (previous) {
      for (const entry of previous.tiles.values()) {
        if (entry.mesh) {
          entry.mesh.visible = false;
          this.group.remove(entry.mesh);
          entry.mesh = null;
        }
        if (entry.geometry && !keptGeometries.has(entry.geometry)) entry.geometry.dispose();
        entry.geometry = null;
      }
      previous.tiles.clear();
      previous.visible = [];
      previous.visibleSet.clear();
      if (previous.ownsMaterial && previous.material) previous.material.dispose();
      previous.material = null;
      previous.ownsMaterial = false;
    }

    this._active = next;
    this._pending = null;
    // Re-evaluate the active selection at the fast cadence for the current camera.
    next.resolved = false;

    // 3. Show the new revision's selection.
    for (const entry of next.visible) {
      if (entry.state === 'ready' && entry.mesh) {
        entry.mesh.visible = true;
        const center = entry.tile.center;
        entry.mesh.position.set(center.x - origin.x, center.y - origin.y, center.z - origin.z);
      }
    }
    this._selectionDirty = true;

    if (typeof this.onSwap === 'function') {
      try {
        this.onSwap(next.revision);
      } catch (error) {
        this._warnOnce('TerrainManager: onSwap callback failed.', error);
      }
    }
  }

  // ------------------------------------------------------------------ update

  _prune(state) {
    if (!state || state.tiles.size <= MAX_CACHE) return;
    const candidates = [];
    for (const entry of state.tiles.values()) {
      if (entry.state !== 'ready' || !entry.geometry) continue;
      if (state.visibleSet.has(entry.tile.id)) continue;
      // Never evict anything the current selection depends on: ancestors,
      // ready siblings waiting for their quad, or requested children.
      if (state.required && state.required.has(entry.tile.id)) continue;
      if (entry.tile.l <= 0) continue; // keep root fallbacks
      candidates.push(entry);
    }
    candidates.sort((a, b) => a.lastUsed - b.lastUsed);
    const other = state === this._active ? this._pending : this._active;
    for (const entry of candidates) {
      if (state.tiles.size <= MAX_CACHE) break;
      state.tiles.delete(entry.tile.id);
      if (entry.mesh) {
        entry.mesh.visible = false;
        this.group.remove(entry.mesh);
        entry.mesh = null;
      }
      const geometry = entry.geometry;
      entry.geometry = null;
      if (!geometry) continue;
      let shared = false;
      if (other) {
        for (const otherEntry of other.tiles.values()) {
          if (otherEntry.geometry === geometry) {
            shared = true;
            break;
          }
        }
      }
      if (!shared) geometry.dispose();
    }
  }

  _positionActive() {
    const state = this._active;
    if (!state) return;
    const origin = this._origin;
    for (const entry of state.tiles.values()) {
      if (!entry.mesh) continue;
      const center = entry.tile.center;
      entry.mesh.position.set(center.x - origin.x, center.y - origin.y, center.z - origin.z);
    }
  }

  update(eye, mode, origin, now) {
    if (this._disposed) return;
    const eyeVec = readVector3(eye, 'eye');
    const originVec = readVector3(origin, 'origin');
    const time = Number.isFinite(now) ? now : nowMs();

    this._eye = eyeVec;
    this._origin = originVec;
    this._mode = mode === 'survey' ? 'survey' : 'orbit';
    this._frame++;

    const lastEye = this._lastSelectEye;
    const cameraChanged =
      !lastEye ||
      Math.abs(lastEye.x - eyeVec.x) > CAMERA_EPSILON ||
      Math.abs(lastEye.y - eyeVec.y) > CAMERA_EPSILON ||
      Math.abs(lastEye.z - eyeVec.z) > CAMERA_EPSILON ||
      this._lastSelectMode !== this._mode;
    if (cameraChanged) this._selectionDirty = true;

    if (this._selectionDirty && (this._active || this._pending)) {
      const pending = this._pending;
      const active = this._active;
      const needsFastSelection =
        this._mode === 'survey' ||
        cameraChanged ||
        (pending !== null && !pending.resolved) ||
        (pending === null && active !== null && !active.resolved);
      const interval = needsFastSelection ? SELECT_FAST_INTERVAL_MS : SELECT_INTERVAL_MS;
      if (time - this._lastSelect >= interval) this._runSelection(time);
    }

    this._dispatch();
    this._processMainQueue();
    this._maybeSwap();
    this._prune(this._active);
    if (this._pending) this._prune(this._pending);
    this._positionActive();
  }

  visibleMeshes() {
    const state = this._active;
    if (!state) return [];
    const meshes = [];
    for (const entry of state.visible) {
      if (entry.mesh && entry.mesh.visible) meshes.push(entry.mesh);
    }
    return meshes;
  }

  get stats() {
    const active = this._active;
    const pendingRevision = this._pending;
    const buildState = pendingRevision || active;

    let visible = 0;
    if (active) {
      for (const entry of active.visible) {
        if (entry.mesh && entry.mesh.visible) visible++;
      }
    }

    let cache = active ? active.tiles.size : 0;
    if (pendingRevision) cache += pendingRevision.tiles.size;

    let unfinished = 0;
    let queued = 0;
    let mainThread = 0;
    if (buildState) {
      for (const entry of buildState.tiles.values()) {
        if (entry.state === 'ready' || entry.state === 'failed') continue;
        unfinished++;
        if (entry.state === 'queued') queued++;
        else if (entry.state === 'main') {
          queued++;
          mainThread++;
        }
      }
    }

    // `pending` stays positive while a revision is waiting to swap, or while an
    // orbit-mode selection pass is scheduled for the current camera.
    let pending = unfinished;
    if (pendingRevision) {
      if (pending < 1) pending = 1;
    } else if (active && this._selectionDirty && this._mode === 'orbit' && pending < 1) {
      pending = 1;
    }

    // `resolved` is true when the active revision is displayed, has no pending
    // swap, no unfinished tile builds, and its last selection pass was fully
    // covered for the current camera.
    const resolved = Boolean(
      active && !pendingRevision && active.resolved && !this._selectionDirty && unfinished === 0
    );

    const healthy = this._healthySlots();
    let inFlight = 0;
    for (const slot of healthy) {
      if (slot.busy) inFlight++;
    }

    return {
      visible,
      cache,
      pending,
      resolved,
      workers: healthy.length,
      revision: active ? active.revision : 0,
      fallback: healthy.length === 0 || mainThread > 0,
      queued,
      inFlight,
    };
  }

  dispose() {
    if (this._disposed) return;
    this._disposed = true;

    if (this._treeRequests.size > 0) {
      const requests = [...this._treeRequests.values()];
      this._treeRequests.clear();
      for (const request of requests) {
        request.resolve({ revision: request.revision, trees: null, rocks: null, bushes: null });
      }
    }

    for (const slot of this._workerSlots) {
      slot.failed = true;
      slot.busy = false;
      slot.job = null;
      try {
        slot.detach();
      } catch (error) {
        // Ignore listener cleanup errors during dispose.
      }
      try {
        if (typeof slot.worker.terminate === 'function') slot.worker.terminate();
      } catch (error) {
        // Ignore termination errors during dispose.
      }
    }
    this._workerSlots = [];

    const geometries = new Set();
    const materials = new Set();
    for (const state of [this._active, this._pending]) {
      if (!state) continue;
      for (const entry of state.tiles.values()) {
        if (entry.mesh) {
          entry.mesh.visible = false;
          this.group.remove(entry.mesh);
          entry.mesh = null;
        }
        if (entry.geometry) {
          geometries.add(entry.geometry);
          entry.geometry = null;
        }
      }
      if (state.ownsMaterial && state.material) materials.add(state.material);
      state.material = null;
      state.ownsMaterial = false;
      state.tiles.clear();
      state.visible = [];
      state.visibleSet.clear();
    }
    for (const geometry of geometries) geometry.dispose();
    if (this._ownsLegacyMaterial && this._legacyMaterial) materials.add(this._legacyMaterial);
    for (const material of materials) material.dispose();

    this._active = null;
    this._pending = null;
    this._compiled = null;
    this._eye = null;
  }
}
