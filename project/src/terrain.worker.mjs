// ES module worker for background terrain meshing and tree patch evaluation.
//
// Messages main -> worker:
//   { type: 'world', revision, world }   compile and remember this revision
//   { type: 'build', revision, id, tile } build one tile (tile is a descriptor:
//                                         f, l, x, y, u, v, size, center, width)
//   { type: 'trees', revision, id, tile } evaluate one 16x16 tree patch (level 10)
// Messages worker -> main:
//   { type: 'ready', revision }
//   { type: 'tile', revision, id, positions, colors, indices, normals, center,
//     width, f, l, x, y, aH?, aWater?, aTemp?, aMoist?, aDensity?, aDetail? }
//   { type: 'trees', revision, id, trees }
//   { type: 'error', revision, id, message }
//
// Buffers of finished tiles are transferred, not copied. Builds for a revision
// older than the current world are silently ignored.

import { RADIUS, compileWorld, faceDirection, tileBounds } from './world.mjs';
import { TREE_LEVEL, buildTileData, buildTreePatchData } from './terrain-core.mjs';

const scope = self;

let currentRevision = -1;
const compiledByRevision = new Map();

function post(message, transfer) {
  if (transfer && transfer.length > 0) scope.postMessage(message, transfer);
  else scope.postMessage(message);
}

function errorMessage(error) {
  if (error && typeof error.message === 'string') return error.message;
  return String(error);
}

function handleWorld(message) {
  const revision = message.revision;
  if (!Number.isFinite(revision)) {
    post({ type: 'error', revision: null, id: null, message: 'World message is missing a valid revision.' });
    return;
  }
  if (revision < currentRevision) return; // stale world message
  const compiled = compileWorld(message.world);
  compiledByRevision.set(revision, compiled);
  currentRevision = revision;
  // Only the newest revision can still receive builds; release older compiled worlds.
  for (const key of [...compiledByRevision.keys()]) {
    if (key < currentRevision) compiledByRevision.delete(key);
  }
  post({ type: 'ready', revision });
}

function finishTile(source, f, u, v, size) {
  let center = source.center;
  if (
    center &&
    Number.isFinite(center.x) &&
    Number.isFinite(center.y) &&
    Number.isFinite(center.z)
  ) {
    center = { x: center.x, y: center.y, z: center.z };
  } else {
    const d = faceDirection(f, u + size * 0.5, v + size * 0.5);
    center = { x: d[0] * RADIUS, y: d[1] * RADIUS, z: d[2] * RADIUS };
  }
  return {
    f,
    l: Number.isInteger(source.l) ? source.l : null,
    x: Number.isInteger(source.x) ? source.x : null,
    y: Number.isInteger(source.y) ? source.y : null,
    u,
    v,
    size,
    center,
    width: Number.isFinite(source.width) ? source.width : size * RADIUS,
  };
}

function readTile(message) {
  const source = message.tile && typeof message.tile === 'object' ? message.tile : message;
  const { f, u, v, size } = source;
  if (
    Number.isInteger(f) && f >= 0 && f <= 5 &&
    Number.isFinite(u) && Number.isFinite(v) && Number.isFinite(size) && size > 0
  ) {
    return finishTile(source, f, u, v, size);
  }
  // Accept the flat message form from the design contract as well.
  if (Number.isInteger(source.f) && Number.isInteger(source.l) && Number.isInteger(source.x) && Number.isInteger(source.y)) {
    const [bu, bv, bs] = tileBounds(source.l, source.x, source.y);
    return finishTile(source, source.f, bu, bv, bs);
  }
  throw new Error('Build message has an invalid tile descriptor.');
}

function handleBuild(message) {
  const revision = message.revision;
  if (Number.isFinite(revision) && revision < currentRevision) return; // stale request
  if (revision !== currentRevision) {
    post({
      type: 'error',
      revision: Number.isFinite(revision) ? revision : null,
      id: message.id ?? null,
      message: 'Build requested for an unknown world revision.',
    });
    return;
  }
  const compiled = compiledByRevision.get(revision);
  if (!compiled) {
    post({
      type: 'error',
      revision,
      id: message.id ?? null,
      message: 'World revision is not compiled in this worker.',
    });
    return;
  }
  const tile = readTile(message);
  const id = message.id !== undefined ? message.id : `${tile.f}/${tile.l}/${tile.x}/${tile.y}`;
  const data = buildTileData(compiled, tile);
  const response = {
    type: 'tile',
    revision,
    id,
    positions: data.positions,
    colors: data.colors,
    indices: data.indices,
    normals: data.normals,
    center: tile.center,
    width: tile.width,
    f: tile.f,
    l: tile.l,
    x: tile.x,
    y: tile.y,
  };
  const transfer = [
    data.positions.buffer,
    data.colors.buffer,
    data.indices.buffer,
    data.normals.buffer,
  ];
  if (data.aH) {
    response.aH = data.aH;
    response.aWater = data.aWater;
    response.aTemp = data.aTemp;
    response.aMoist = data.aMoist;
    response.aDensity = data.aDensity;
    response.aDetail = data.aDetail;
    response.aSlope = data.aSlope;
    transfer.push(
      data.aH.buffer,
      data.aWater.buffer,
      data.aTemp.buffer,
      data.aMoist.buffer,
      data.aDensity.buffer,
      data.aDetail.buffer,
      data.aSlope.buffer
    );
  }
  post(response, transfer);
}

function readTreeTile(message) {
  const source = message.tile && typeof message.tile === 'object' ? message.tile : message;
  if (!Number.isInteger(source.f) || !Number.isInteger(source.x) || !Number.isInteger(source.y)) {
    throw new Error('Trees message has an invalid tile descriptor.');
  }
  if (source.l !== undefined && source.l !== TREE_LEVEL) {
    throw new RangeError(`Trees message must use level ${TREE_LEVEL} patches.`);
  }
  return {
    f: source.f,
    l: TREE_LEVEL,
    x: source.x,
    y: source.y,
    id: source.id,
  };
}

function handleTrees(message) {
  const revision = message.revision;
  if (Number.isFinite(revision) && revision < currentRevision) return; // stale request
  if (revision !== currentRevision) {
    post({
      type: 'error',
      revision: Number.isFinite(revision) ? revision : null,
      id: message.id ?? null,
      message: 'Tree request for an unknown world revision.',
    });
    return;
  }
  const compiled = compiledByRevision.get(revision);
  if (!compiled) {
    post({
      type: 'error',
      revision,
      id: message.id ?? null,
      message: 'World revision is not compiled in this worker.',
    });
    return;
  }
  const tile = readTreeTile(message);
  const data = buildTreePatchData(compiled, tile);
  post({
    type: 'trees',
    revision,
    id: message.id ?? tile.id ?? `${tile.f}/${tile.l}/${tile.x}/${tile.y}`,
    trees: data.trees,
    rocks: data.rocks,
    bushes: data.bushes,
  });
}

scope.onmessage = (event) => {
  const message = event ? event.data : null;
  if (!message || typeof message !== 'object') return;
  try {
    if (message.type === 'world') handleWorld(message);
    else if (message.type === 'build') handleBuild(message);
    else if (message.type === 'trees') handleTrees(message);
  } catch (error) {
    post({
      type: 'error',
      revision: Number.isFinite(message.revision) ? message.revision : null,
      id: message.id ?? null,
      message: errorMessage(error),
    });
  }
};
