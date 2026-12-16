// Human-like end-to-end playthrough of the v2 world generation build in a real (headless) Chrome.
// Run: node tools/qa/worldgen-playthrough.mjs
import fs from 'node:fs';
import path from 'node:path';
import { withServer, withBrowserPage, QA_TMP_DIR, MODIFIERS } from '../browser/cdp.mjs';
import { generateWorld, validateWorld } from '../../project/src/world.mjs';

const outDir = path.join(QA_TMP_DIR, 'playthrough');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const checks = [];
let failed = false;
function check(name, cond, detail = '') {
  checks.push({ name, ok: !!cond, detail });
  if (!cond) { failed = true; console.log(`FAIL  ${name}${detail ? ' — ' + detail : ''}`); }
  else console.log(`ok    ${name}${detail ? ' — ' + detail : ''}`);
}
function section(title) { console.log(`\n== ${title} ==`); }

const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitReady(page) {
  await page.waitFor(() => document.getElementById('loading')?.classList.contains('hide'), 45000, { label: 'loading hidden' });
  await page.waitFor(() => window.planetDebug && window.planetDebug.stats().tiles > 0, 45000, { label: 'terrain visible' });
}
async function waitSettled(page, label = 'terrain settled') {
  await page.waitFor(() => {
    const s = window.planetDebug.stats();
    return s.tiles > 0 && s.pending === 0 && (s.resolved === undefined || s.resolved);
  }, 30000, { label });
  await page.wait(500);
}
async function zoomOutToOverview(page) {
  for (let i = 0; i < 16; i++) {
    const alt = await page.eval(() => { const e = window.planetDebug.stats().eye; return Math.hypot(...e) - 100000; });
    if (alt > 110000) break;
    await page.wheel(220);
    await page.wait(90);
  }
  await page.wait(400);
  await waitSettled(page, 'overview settled');
}
async function installMonitor(page) {
  await page.eval(() => {
    if (window.__qaMonitor) cancelAnimationFrame(window.__qaMonitor.raf);
    const m = window.__qaMonitor = { minTiles: Infinity, maxTiles: 0, zeroFrames: 0, frames: 0, active: true };
    const loop = () => {
      if (!m.active) return;
      const s = window.planetDebug?.stats?.();
      if (s) {
        m.frames++;
        m.minTiles = Math.min(m.minTiles, s.tiles);
        m.maxTiles = Math.max(m.maxTiles, s.tiles);
        if (!s.tiles) m.zeroFrames++;
      }
      m.raf = requestAnimationFrame(loop);
    };
    m.raf = requestAnimationFrame(loop);
  });
}
const readMonitor = page => page.evaluateJSON(() => {
  const m = window.__qaMonitor;
  if (!m) return null;
  return { minTiles: m.minTiles, maxTiles: m.maxTiles, zeroFrames: m.zeroFrames, frames: m.frames };
});

const sampleStats = page => page.evaluateJSON(() => {
  const biomes = {};
  let land = 0, total = 0, lakes = 0, maxH = -1e9, waterSamples = 0;
  const N = 26;
  for (let f = 0; f < 6; f++) for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const u = -1 + 2 * (i + .5) / N, v = -1 + 2 * (j + .5) / N;
    // direction from cube face (same convention as world.faceDirection)
    let d;
    switch (f) {
      case 0: d = [1, v, -u]; break;
      case 1: d = [-1, v, u]; break;
      case 2: d = [u, 1, -v]; break;
      case 3: d = [u, -1, v]; break;
      case 4: d = [u, v, 1]; break;
      default: d = [-u, v, -1];
    }
    const l = Math.hypot(...d); d = d.map(x => x / l);
    const s = window.planetDebug.sample(d);
    const wt = Math.pow(1 + u * u + v * v, -1.5);
    total += wt;
    if (s.h > 0) land += wt;
    if (s.biome === 'lake') lakes++;
    if (s.water > s.h + 0.01) waterSamples++;
    maxH = Math.max(maxH, s.h);
    biomes[s.biome] = (biomes[s.biome] || 0) + 1;
  }
  return { landShare: land / total, biomes, lakes, waterSamples, maxH };
});

async function findForest(page) {
  return page.evaluateJSON(() => {
    const dirs = [];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) {
      const u = -1 + 2 * (i + .5) / 14, v = -1 + 2 * (j + .5) / 14;
      let d;
      switch (f) {
        case 0: d = [1, v, -u]; break;
        case 1: d = [-1, v, u]; break;
        case 2: d = [u, 1, -v]; break;
        case 3: d = [u, -1, v]; break;
        case 4: d = [u, v, 1]; break;
        default: d = [-u, v, -1];
      }
      const l = Math.hypot(...d); d = d.map(x => x / l);
      const s = window.planetDebug.sample(d);
      if (s.biome === 'forest' && s.h > 120 && s.water <= s.h && d[1] > 0.1 && d[2] > 0.1) dirs.push({ d, h: s.h });
    }
    return dirs[Math.floor(dirs.length / 2)] || dirs[0] || null;
  });
}

async function centerOn(page, target) {
  for (let iter = 0; iter < 8; iter++) {
    const info = await page.evaluateJSON(() => {
      const eye = window.planetDebug.stats().eye;
      const l = Math.hypot(...eye), d = eye.map(x => x / l);
      return { d, lon: Math.atan2(d[0], d[2]), lat: Math.asin(d[1]) };
    });
    const dot = info.d[0] * target[0] + info.d[1] * target[1] + info.d[2] * target[2];
    if (dot > 0.9995) return true;
    const tLon = Math.atan2(target[0], target[2]), tLat = Math.asin(target[1]);
    let dLon = tLon - info.lon;
    while (dLon > Math.PI) dLon -= 2 * Math.PI;
    while (dLon < -Math.PI) dLon += 2 * Math.PI;
    const dLat = tLat - info.lat;
    const dx = Math.max(-500, Math.min(500, -dLon / 0.005));
    const dy = Math.max(-220, Math.min(220, dLat / 0.005));
    await page.drag(640, 420, 640 + dx, 420 + dy, { steps: 8, button: 'right' });
    await page.wait(80);
  }
  return false;
}

const legacyPainted = JSON.parse(fs.readFileSync(new URL('../../examples/painted-island.planet.json', import.meta.url), 'utf8'));
const importWorld = generateWorld(99, { landFraction: 0.45, style: 'highlands' }, { gridN: 64, name: 'Imported Test' });
const importFile = path.join(outDir, 'import-99.planet.json');
fs.writeFileSync(importFile, JSON.stringify(importWorld, null, 1));
const invalidFile = path.join(outDir, 'invalid.planet.json');
fs.writeFileSync(invalidFile, '{"version":99,"garbage":true}');

await withServer(async (baseUrl) => {
  await withBrowserPage(async (page) => {
    const shot = name => page.screenshot(path.join(outDir, name));

    section('A. Fresh boot');
    await page.navigate(baseUrl);
    await waitReady(page);
    await installMonitor(page);
    await shot('00-blank.png');
    const w0 = await page.evaluateJSON(() => window.planetDebug.getWorld());
    const s0 = await page.evaluateJSON(() => window.planetDebug.stats());
    check('fresh world is canonical v2 blank canvas', w0.version === 2 && w0.generator === 2 && w0.generated === false && w0.seed === 13428 && w0.strokes.length === 0);
    check('terrain visible at boot with worker pool', s0.tiles > 0 && s0.workers > 0 && !s0.fallback, JSON.stringify({ tiles: s0.tiles, workers: s0.workers, fallback: s0.fallback }));
    check('no boot console errors', page.errors().length === 0, JSON.stringify(page.errors().slice(0, 3)));

    section('B. Generate seed 17 (continents, 38%)');
    await page.setValue('#seed', '17');
    await page.setValue('#land', 38);
    await page.setValue('#style', 'continents');
    await page.click('#generate');
    await page.waitFor(() => { const w = window.planetDebug.getWorld(); return w.generated === true && w.seed === 17; }, 30000, { label: 'seed 17 generated' });
    await waitReady(page);
    await waitSettled(page, 'seed 17 settled');
    await page.wait(400);
    await shot('01-seed17.png');
    const w1 = await page.evaluateJSON(() => window.planetDebug.getWorld());
    const st1 = await sampleStats(page);
    check('generated world has baked grid settings', w1.settings.landFraction === 0.38 && w1.settings.style === 'continents' && w1.grid && w1.grid.n === 128 && w1.grid.encoding === 'u16q');
    check('generated land share honours 38% target', st1.landShare > 0.31 && st1.landShare < 0.45, st1.landShare.toFixed(3));
    check('generated biomes include forest/grass/ocean/lake', st1.biomes.forest > 0 && st1.biomes.grass > 0 && st1.biomes.ocean > 0 && st1.biomes.lake > 0, JSON.stringify(st1.biomes));
    check('mountains present', st1.maxH > 1200, Math.round(st1.maxH) + ' m');
    const stateText1 = await page.text('#world-state');
    check('world-state shows generated seed and land', /Generated terrain · seed 17 · 38% land/.test(stateText1), stateText1);

    section('C. Zoom and rotate');
    for (let i = 0; i < 5; i++) { await page.wheel(-220); await page.wait(60); }
    await page.wait(500);
    await waitSettled(page, 'zoomed terrain settled');
    await shot('02-seed17-zoom.png');
    check('no blank terrain frames so far', (await readMonitor(page)).zeroFrames === 0, JSON.stringify(await readMonitor(page)));

    section('D. Paint (slow + fast drags), undo/redo');
    const strokesBefore = w1.strokes.length;
    await page.drag(660, 430, 790, 500, { steps: 10 });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length > ${strokesBefore}`, 10000, { label: 'paint committed' });
    await page.wait(400);
    const paint1 = await page.evaluateJSON(() => ({ strokes: window.planetDebug.getWorld().strokes.length, state: document.getElementById('world-state').textContent, undoDisabled: document.getElementById('undo').disabled }));
    check('slow drag commits interpolated dabs', paint1.strokes > strokesBefore + 3, `${strokesBefore} -> ${paint1.strokes}`);
    check('undo enabled and state marks unsaved', paint1.undoDisabled === false && paint1.state.includes('edit'));
    await shot('03-painted.png');

    const beforeFast = paint1.strokes;
    await page.drag(560, 360, 760, 360, { steps: 1 });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length > ${beforeFast}`, 10000, { label: 'fast drag committed' });
    const afterFast = await page.evaluateJSON(() => window.planetDebug.getWorld().strokes.length);
    check('single-step fast drag is interpolated into multiple dabs', afterFast >= beforeFast + 3, `${beforeFast} -> ${afterFast}`);
    await waitSettled(page, 'after paint settled');

    await page.press('z', 'KeyZ', { modifiers: 'Control' });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${beforeFast}`, 10000, { label: 'undo fast drag' });
    await page.press('z', 'KeyZ', { modifiers: 'Control+Shift' });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${afterFast}`, 10000, { label: 'redo fast drag' });
    check('keyboard undo and redo restore stroke counts', true, `${afterFast}`);
    await page.click('#undo');
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${beforeFast}`, 10000, { label: 'undo button' });
    await page.click('#undo');
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${strokesBefore}`, 10000, { label: 'second undo' });
    await page.click('#redo');
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${beforeFast}`, 10000, { label: 'redo button' });
    check('undo/redo buttons work', true);
    await waitSettled(page, 'after undo/redo');

    section('E. Sea level');
    await page.setValue('#sea', 200);
    await page.waitFor(() => window.planetDebug.getWorld().sea === 200, 10000, { label: 'sea 200 applied' });
    await waitSettled(page, 'sea level settled');
    await page.wait(300);
    await shot('04-sea200.png');
    const seaOut = await page.text('#sea-out');
    check('sea level applied and displayed', seaOut === '200 m', seaOut);
    await page.setValue('#sea', 0);
    await page.waitFor(() => window.planetDebug.getWorld().sea === 0, 10000, { label: 'sea 0 applied' });
    await waitSettled(page, 'sea back settled');

    section('F. Explore forest (centering, Alt-click, survey flight, trees)');
    const forest = await findForest(page);
    check('found a forest location to explore', !!forest, forest ? `h=${Math.round(forest.h)}` : 'none');
    if (forest) {
      const centered = await centerOn(page, forest.d);
      check('centered orbit view on forest', centered);
      await page.wait(400);
      await page.click('#viewport', { modifiers: MODIFIERS.Alt });
      await page.waitFor(() => window.planetDebug.stats().mode === 'survey', 10000, { label: 'entered survey mode' });
      await page.wait(500);
      await shot('05-survey.png');
      const eyeA = await page.evaluateJSON(() => window.planetDebug.stats().eye);
      await page.keyDown('w', 'KeyW');
      await page.wait(700);
      await page.keyUp('w', 'KeyW');
      await page.wait(150);
      const eyeB = await page.evaluateJSON(() => window.planetDebug.stats().eye);
      const moved = Math.hypot(eyeB[0] - eyeA[0], eyeB[1] - eyeA[1], eyeB[2] - eyeA[2]);
      check('survey flight moves the camera', moved > 5, moved.toFixed(1) + ' m');
      await page.waitFor(() => window.planetDebug.stats().tiles > 0, 10000, { label: 'survey terrain' });
      // Descend: hold Q until forest level, then wait for tree patches
      await page.keyDown('q', 'KeyQ');
      await page.wait(1900);
      await page.keyUp('q', 'KeyQ');
      await page.drag(640, 430, 640, 560, { steps: 6 });
      await page.wait(600);
      await waitSettled(page, 'survey terrain settled');
      await page.wait(2600);
      const stSurvey = await page.evaluateJSON(() => window.planetDebug.stats());
      check('trees appear at forest-floor clearance', stSurvey.trees > 0, `trees=${stSurvey.trees}, tiles=${stSurvey.tiles}`);
      await shot('06-survey-forest.png');
      await page.click('#orbit');
      await page.waitFor(() => window.planetDebug.stats().mode === 'orbit', 10000, { label: 'back to orbit' });
      await zoomOutToOverview(page);
    }

    section('G. Variations: archipelago 60%, highlands, random seed');
    await page.setValue('#seed', '42');
    await page.setValue('#land', 60);
    await page.setValue('#style', 'archipelago');
    await page.click('#generate');
    await page.waitFor(() => { const w = window.planetDebug.getWorld(); return w.generated && w.seed === 42 && w.settings.style === 'archipelago'; }, 30000, { label: 'archipelago generated' });
    await waitSettled(page, 'archipelago settled');
    await page.wait(500);
    await shot('07-archipelago.png');
    const st42 = await sampleStats(page);
    check('archipelago 60% land share honoured', st42.landShare > 0.52 && st42.landShare < 0.68, st42.landShare.toFixed(3));
    check('archipelago different biome mix includes lakes', st42.biomes.ocean > 0 && st42.biomes.lake > 0, JSON.stringify(st42.biomes));

    await page.setValue('#seed', '2026');
    await page.setValue('#land', 30);
    await page.setValue('#style', 'highlands');
    await page.click('#generate');
    await page.waitFor(() => { const w = window.planetDebug.getWorld(); return w.seed === 2026 && w.settings.style === 'highlands'; }, 30000, { label: 'highlands generated' });
    await waitSettled(page, 'highlands settled');
    await page.wait(500);
    await shot('08-highlands.png');
    const st2026 = await sampleStats(page);
    check('highlands 30% land share honoured', st2026.landShare > 0.23 && st2026.landShare < 0.37, st2026.landShare.toFixed(3));

    await page.click('#random-seed');
    await page.waitFor(() => window.planetDebug.getWorld().seed !== 2026 && window.planetDebug.getWorld().generated, 30000, { label: 'random seed generated' });
    await waitSettled(page, 'random generated settled');
    const randWorld = await page.evaluateJSON(() => window.planetDebug.getWorld());
    const seedField = await page.eval(() => document.getElementById('seed').value);
    check('random seed updates world and seed field', String(randWorld.seed) === String(seedField) && randWorld.settings.style === 'highlands' && randWorld.settings.landFraction === 0.3);

    // Out-of-range typed seed falls back to a fresh random seed and stays valid.
    await page.setValue('#seed', '999999999999');
    await page.click('#generate');
    await page.waitFor(`window.planetDebug.getWorld().seed !== ${randWorld.seed} && window.planetDebug.getWorld().generated`, 30000, { label: 'invalid seed regenerated' });
    await waitSettled(page, 'fallback seed settled');
    const fallbackWorld = await page.evaluateJSON(() => ({ w: window.planetDebug.getWorld(), field: document.getElementById('seed').value }));
    check('out-of-range seed falls back to a valid random seed', Number.isInteger(fallbackWorld.w.seed) && fallbackWorld.w.seed >= 0 && fallbackWorld.w.seed <= 4294967295 && String(fallbackWorld.w.seed) === String(fallbackWorld.field), `seed=${fallbackWorld.w.seed}`);

    const mon = await readMonitor(page);
    check('no blank terrain frames across all edits/generations', mon.zeroFrames === 0 && mon.minTiles > 0, JSON.stringify(mon));

    section('H. Save and reload');
    await page.setValue('#name', 'QA Realm');
    await page.eval(() => document.getElementById('name').dispatchEvent(new Event('change', { bubbles: true })));
    await page.click('#save');
    await page.wait(300);
    const saved = await page.evaluateJSON(() => ({ raw: localStorage.getItem('living-planet-world-v2'), toast: document.getElementById('toast').textContent, status: document.getElementById('save-stat').textContent }));
    check('save writes v2 key and reports status', !!saved.raw && JSON.parse(saved.raw).name === 'QA Realm' && saved.status === 'Saved locally', saved.status);
    await page.navigate(baseUrl);
    await waitReady(page);
    await waitSettled(page, 'restored terrain settled');
    await shot('09-reloaded.png');
    const restored = await page.evaluateJSON(() => window.planetDebug.getWorld());
    check('reload restores generated world', restored.name === 'QA Realm' && restored.seed === fallbackWorld.w.seed && restored.generated && restored.grid.elevation === fallbackWorld.w.grid.elevation && restored.strokes.length === fallbackWorld.w.strokes.length);

    section('I. Legacy v1 save loads through generator 1');
    await page.eval(`localStorage.clear(); localStorage.setItem('living-planet-world-v1', ${JSON.stringify(JSON.stringify(legacyPainted))});`);
    await page.navigate(baseUrl);
    await waitReady(page);
    await waitSettled(page, 'legacy terrain settled');
    await shot('10-legacy-painted.png');
    const legacy = await page.evaluateJSON(() => ({ w: window.planetDebug.getWorld(), samples: [[0, 0, 1], [0.6, 0.3, 0.7]].map(d => window.planetDebug.sample(d)) }));
    check('legacy v1 file loads as canonical v2 with generator 1', legacy.w.version === 2 && legacy.w.generator === 1 && legacy.w.grid === null && legacy.w.strokes.length === legacyPainted.strokes.length);
    const legacyCompiledSample = await page.evaluateJSON(() => window.planetDebug.sample([0, 0, 1]));
    check('legacy saved world renders terrain', (await page.evaluateJSON(() => window.planetDebug.stats().tiles)) > 0);
    check('legacy sample has v1 field shape', Object.keys(legacyCompiledSample).length === 6 && legacyCompiledSample.h !== undefined);

    section('J. Import (v2 file, invalid file, legacy file), undo');
    await page.setFileInput('#file', importFile);
    await page.waitFor(() => window.planetDebug.getWorld().seed === 99, 15000, { label: 'import 99' });
    await waitSettled(page, 'import 99 settled');
    const imp = await page.evaluateJSON(() => window.planetDebug.getWorld());
    check('import replaces world with v2 file', imp.name === 'Imported Test' && imp.generator === 2 && imp.settings.style === 'highlands' && imp.grid.n === 64);
    await shot('11-imported.png');
    await page.setFileInput('#file', invalidFile);
    await page.waitFor(() => document.getElementById('toast').textContent.includes('Unsupported'), 8000, { label: 'invalid import toast' });
    const stillImp = await page.evaluateJSON(() => window.planetDebug.getWorld().seed);
    check('invalid import rejected with toast and world preserved', stillImp === 99, await page.text('#toast'));
    await page.setFileInput('#file', path.resolve('examples/painted-island.planet.json'));
    await page.waitFor(() => window.planetDebug.getWorld().generator === 1 && window.planetDebug.getWorld().seed !== 99, 15000, { label: 'legacy import' });
    await waitSettled(page, 'legacy import settled');
    const impLegacy = await page.evaluateJSON(() => window.planetDebug.getWorld());
    check('legacy v1 file imports with generator 1', impLegacy.generator === 1 && impLegacy.seed === legacyPainted.seed);
    await page.click('#undo');
    await page.waitFor(() => window.planetDebug.getWorld().seed === 99, 10000, { label: 'undo import' });
    check('import is undoable', true);
    await waitSettled(page, 'undo import settled');

    section('K. Export downloads a valid v2 file');
    let exportOk = false, exportDetail = '';
    try {
      await page.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: outDir });
      await page.click('#export');
      const target = path.join(outDir, 'Imported-Test.planet.json');
      for (let i = 0; i < 50 && !fs.existsSync(target); i++) await sleep(100);
      if (fs.existsSync(target)) {
        const exported = JSON.parse(fs.readFileSync(target, 'utf8'));
        validateWorld(exported);
        exportOk = exported.seed === 99 && exported.grid.n === 64;
        exportDetail = `${fs.statSync(target).size} bytes`;
      } else exportDetail = 'download file not found';
    } catch (err) { exportDetail = String(err && err.message || err); }
    check('export downloads valid v2 planet file', exportOk, exportDetail);

    section('L. Corrupt local save recovery');
    await page.eval(() => { localStorage.clear(); localStorage.setItem('living-planet-world-v2', '{broken json'); });
    await page.navigate(baseUrl);
    await waitReady(page);
    const rec = await page.evaluateJSON(() => ({
      toast: document.getElementById('toast').textContent,
      backup: localStorage.getItem('living-planet-world-v2-backup'),
      world: window.planetDebug.getWorld()
    }));
    check('corrupt save is backed up and app boots a fresh blank world', rec.backup === '{broken json' && rec.world.generated === false && rec.toast.length > 0, rec.toast);

    section('L2. Bird flight (mode, physics controls, water relaunch, input ownership, mobile pad)');
    await waitReady(page);
    await waitSettled(page, 'blank ocean settled for bird flight');
    const blankWorld = JSON.stringify(await page.evaluateJSON(() => window.planetDebug.getWorld()));
    await page.click('#bird');
    await page.waitFor(() => window.planetDebug.stats().mode === 'bird', 10000, { label: 'entered bird mode' });
    await page.waitFor(() => document.getElementById('mode-stat').textContent === 'Bird', 8000, { label: 'bird HUD mode' });
    const bEnter = await page.evaluateJSON(() => ({
      bird: window.planetDebug.stats().bird,
      hudVisible: !document.getElementById('flight-hud').classList.contains('hide'),
      hudDisplay: getComputedStyle(document.getElementById('flight-hud')).display,
      panelHidden: getComputedStyle(document.getElementById('panel')).display === 'none',
      birdActive: document.getElementById('bird').classList.contains('active'),
      birdPadHidden: document.getElementById('bird-pad').classList.contains('hide')
    }));
    check('Bird button enters bird mode with HUD, 3D bird and hidden world panel',
      bEnter.hudVisible && bEnter.hudDisplay === 'flex' && bEnter.panelHidden && bEnter.birdActive && bEnter.bird.visible && bEnter.bird.altitude > 100 && bEnter.bird.speed > 20,
      `alt=${bEnter.bird.altitude.toFixed(0)} speed=${bEnter.bird.speed.toFixed(1)}`);
    await shot('12-bird-entry.png');

    // Flap + climb: Space adds thrust, W+Space climbs with real lift while the bird flaps.
    const entryAlt = bEnter.bird.altitude, entrySpeed = bEnter.bird.speed;
    await page.keyDown(' ', 'Space');
    await page.keyDown('w', 'KeyW');
    let climb = null, climbBaseAlt = entryAlt;
    try {
      await page.waitFor(() => {
        const b = window.planetDebug.stats().bird;
        return b.flapPower > 0.85 && b.thrust > 4 && b.verticalSpeed > 1.2;
      }, 16000, { label: 'flapping climb' });
      climbBaseAlt = (await page.evaluateJSON(() => window.planetDebug.stats().bird)).altitude;
      await page.waitFor(`window.planetDebug.stats().bird.altitude > ${(climbBaseAlt + 1.1).toFixed(2)}`, 12000, { label: 'altitude gained' });
      climb = await page.evaluateJSON(() => ({ b: window.planetDebug.stats().bird, speedText: document.getElementById('flight-speed').textContent, modeText: document.getElementById('flight-mode').textContent, varioText: document.getElementById('flight-vario').textContent }));
    } catch (err) {
      climb = await page.evaluateJSON(() => ({ b: window.planetDebug.stats().bird, speedText: '', modeText: '', varioText: '', error: String(err) }));
    }
    check('flapping thrust (Space) plus climb (W) produces a real climb',
      !!climb && !climb.error && climb.b.thrust > 4 && climb.b.flapPower > 0.85 && climb.b.verticalSpeed > 1.2 && climb.b.altitude > climbBaseAlt + 1 && !climb.b.stalled,
      climb && climb.b ? `thrust=${climb.b.thrust.toFixed(1)}N vario=${climb.b.verticalSpeed.toFixed(1)} alt=${climb.b.altitude.toFixed(1)} (+${(climb.b.altitude - climbBaseAlt).toFixed(1)}m)` : 'timeout');
    const hudFresh = climb && !climb.error
      ? Math.abs(parseFloat(climb.speedText) - climb.b.kmh) < 5 && Math.abs(parseFloat(climb.varioText) - climb.b.verticalSpeed) < 0.6 && climb.modeText.length > 0 && /^[+-]?\d+(\.\d+)?$/.test(climb.varioText)
      : false;
    check('flight HUD shows live speed, vario and wing mode', !!hudFresh,
      climb && !climb.error ? `speed=${climb.speedText}km/h (${climb.b.kmh.toFixed(1)}) vario=${climb.varioText} mode=${climb.modeText}` : 'timeout');
    await shot('12b-bird-flight.png');
    await page.keyUp('w', 'KeyW');
    await page.keyUp(' ', 'Space');
    await page.wait(350);

    // Bank right with D: rolls toward 60° and turns the heading.
    const h0 = (await page.evaluateJSON(() => window.planetDebug.stats().bird)).headingDeg;
    await page.keyDown('d', 'KeyD');
    let bank = null;
    try {
      await page.waitFor(() => {
        const b = window.planetDebug.stats().bird;
        return b.bankDeg > 35 && b.bankDeg <= 61;
      }, 8000, { label: 'bank right' });
      await page.wait(900);
      bank = await page.evaluateJSON(() => window.planetDebug.stats().bird);
    } catch (err) { bank = null; }
    await page.keyUp('d', 'KeyD');
    const dHeading = bank ? ((bank.headingDeg - h0 + 540) % 360) - 180 : 0;
    check('banking right rolls the bird and curves its heading (coordinated turn)',
      !!bank && bank.bankDeg > 35 && bank.bankDeg <= 61 && dHeading > 2,
      bank ? `bank=${bank.bankDeg.toFixed(0)}° heading+${dHeading.toFixed(1)}°` : 'timeout');
    await shot('12c-bird-bank.png');
    await page.wait(500);

    // Tuck dive with S+Shift: speed rises until ocean contact triggers splash + auto relaunch.
    const preDiveSpeed = (await page.evaluateJSON(() => window.planetDebug.stats().bird)).speed;
    await page.keyDown('s', 'KeyS');
    await page.keyDown('Shift', 'ShiftLeft');
    let tuck = null;
    try {
      await page.waitFor(`(() => {
        const b = window.planetDebug.stats().bird;
        return b.tuckPower > 0.8 && b.verticalSpeed < -8 && b.speed > ${(preDiveSpeed + 1.5).toFixed(2)} && b.flightPathDeg < -15;
      })()`, 14000, { label: 'tucked dive' });
      tuck = await page.evaluateJSON(() => window.planetDebug.stats().bird);
    } catch (err) { tuck = null; }
    check('tucking into a dive lowers the wing area, accelerates and descends',
      !!tuck && tuck.tuckPower > 0.8 && tuck.verticalSpeed < -8 && tuck.speed > preDiveSpeed + 1 && tuck.flightPathDeg < -15,
      tuck ? `tuck=${tuck.tuckPower.toFixed(2)} speed=${tuck.speed.toFixed(1)} (was ${preDiveSpeed.toFixed(1)}) vario=${tuck.verticalSpeed.toFixed(1)}` : 'timeout');
    let contact = null;
    try {
      await page.waitFor(() => { const b = window.planetDebug.stats().bird; return b.crashPending || b.contactCount > 0; }, 30000, { label: 'ocean contact' });
      contact = await page.evaluateJSON(() => ({ b: window.planetDebug.stats().bird, toast: document.getElementById('toast').textContent, modeText: document.getElementById('flight-mode').textContent }));
    } catch (err) { contact = null; }
    await page.keyUp('s', 'KeyS');
    await page.keyUp('Shift', 'ShiftLeft');
    check('diving into the ocean splashes, records the impact and freezes for relaunch',
      !!contact && contact.b.impactSpeed > 5 && contact.b.contactCount >= 1 && contact.b.crashPending === true && /Splash|Crash|Touchdown/.test(contact.toast) && contact.b.altitude <= 1.3,
      contact ? `impact=${contact.b.impactSpeed.toFixed(1)}m/s toast="${contact.toast}"` : 'timeout');
    await shot('12d-bird-splash.png');
    let relaunched = null;
    try {
      await page.waitFor(() => { const b = window.planetDebug.stats().bird; return !b.crashPending && b.altitude > 100 && b.speed > 20 && b.contactCount === 0; }, 14000, { label: 'auto relaunch' });
      relaunched = await page.evaluateJSON(() => ({ b: window.planetDebug.stats().bird, toast: document.getElementById('toast').textContent }));
    } catch (err) { relaunched = null; }
    check('after a crash the bird automatically relaunches in a safe glide and clears the crash flag',
      !!relaunched && relaunched.b.altitude > 100 && relaunched.b.speed > 20 && relaunched.b.crashed === false && relaunched.b.grounded === false && /Back in the air|safe glide/.test(relaunched.toast),
      relaunched ? `alt=${relaunched.b.altitude.toFixed(0)}m speed=${relaunched.b.speed.toFixed(1)} toast="${relaunched.toast}"` : 'timeout');
    await shot('12e-bird-relaunched.png');

    // R relaunch + Esc returns control to God view with panel restored.
    await page.press('r', 'KeyR');
    await page.waitFor(() => document.getElementById('toast').textContent.includes('Relaunched'), 5000, { label: 'manual relaunch toast' });
    check('R relaunches the bird on demand with fresh speed and altitude',
      Math.abs((await page.evaluateJSON(() => window.planetDebug.stats().bird)).speed - 26) < 0.5, await page.text('#toast'));
    await page.press('Escape', 'Escape');
    await page.waitFor(() => window.planetDebug.stats().mode === 'orbit', 8000, { label: 'Escape to God view' });
    await page.waitFor(() => document.getElementById('mode-stat').textContent === 'God', 6000, { label: 'God HUD label' });
    const afterFlight = await page.evaluateJSON(() => ({
      mode: window.planetDebug.stats().mode,
      world: JSON.stringify(window.planetDebug.getWorld()),
      modeText: document.getElementById('mode-stat').textContent,
      panelDisplay: getComputedStyle(document.getElementById('panel')).display,
      hudHidden: document.getElementById('flight-hud').classList.contains('hide'),
      birdVisible: window.planetDebug.stats().bird.visible,
      orbitActive: document.getElementById('orbit').classList.contains('active'),
      birdActive: document.getElementById('bird').classList.contains('active')
    }));
    check('Escape returns to God view, restores panel/buttons and leaves the saved world untouched',
      afterFlight.mode === 'orbit' && afterFlight.modeText === 'God' && afterFlight.panelDisplay !== 'none' && afterFlight.hudHidden && !afterFlight.birdVisible && afterFlight.orbitActive && !afterFlight.birdActive && afterFlight.world === blankWorld,
      `panel=${afterFlight.panelDisplay} modeText=${afterFlight.modeText}`);
    await waitSettled(page, 'post-bird orbit settled');

    section('M. Responsive layout');
    await page.viewport(390, 780);
    await page.wait(600);
    const toggleVisible = await page.evaluateJSON(() => {
      const b = document.getElementById('toggle-panel');
      const r = b.getBoundingClientRect();
      return { display: getComputedStyle(b).display, w: r.width, h: r.height };
    });
    check('mobile Tools toggle is visible', toggleVisible.display !== 'none' && toggleVisible.w > 0 && toggleVisible.h > 0, JSON.stringify(toggleVisible));
    await page.click('#toggle-panel');
    const collapsed = await page.eval(() => document.getElementById('panel').classList.contains('collapsed'));
    check('mobile Tools toggle collapses the panel', collapsed === true);
    await shot('12-mobile.png');
    // Enter Bird on the narrow viewport: compact flight HUD and touch pad must not overlap or clip.
    await page.click('#bird');
    await page.waitFor(() => window.planetDebug.stats().mode === 'bird', 10000, { label: 'mobile bird mode' });
    await page.waitFor(() => document.getElementById('mode-stat').textContent === 'Bird', 8000, { label: 'mobile bird hud' });
    await page.wait(600);
    const mobileBird = await page.evaluateJSON(() => {
      const rect = id => { const b = document.getElementById(id).getBoundingClientRect(); return { left: b.left, top: b.top, right: b.right, bottom: b.bottom, width: b.width, height: b.height }; };
      const hud = rect('flight-hud'), pad = rect('bird-pad'), status = document.querySelector('.status').getBoundingClientRect(), header = document.querySelector('header').getBoundingClientRect();
      return { hud, pad, headerBottom: header.bottom, statusTop: status.top, vw: innerWidth, vh: innerHeight, padDisplay: getComputedStyle(document.getElementById('bird-pad')).display, padHidden: document.getElementById('bird-pad').classList.contains('hide') };
    });
    check('mobile Bird mode lays out HUD, touch pad and status without overlap',
      mobileBird.padDisplay !== 'none' && !mobileBird.padHidden && mobileBird.hud.right <= mobileBird.vw + 1 && mobileBird.hud.top >= mobileBird.headerBottom - 1 && mobileBird.pad.bottom <= mobileBird.statusTop - 1 && mobileBird.pad.right <= mobileBird.vw && mobileBird.hud.bottom <= mobileBird.pad.top,
      `hud=${Math.round(mobileBird.hud.top)}-${Math.round(mobileBird.hud.bottom)} pad=${Math.round(mobileBird.pad.top)}-${Math.round(mobileBird.pad.bottom)} statusTop=${Math.round(mobileBird.statusTop)}`);
    await shot('13-mobile-bird.png');
    // Touch Flap button drives the same physics input through pointer events.
    await page.eval(() => {
      const b = document.querySelector('#bird-pad button[data-key="Space"]');
      b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 41, button: 0, pointerType: 'touch' }));
    });
    let touchFlap = false;
    try {
      await page.waitFor(() => window.planetDebug.stats().bird.flapPower > 0.6, 8000, { label: 'touch flap active' });
      touchFlap = true;
    } catch (err) { touchFlap = false; }
    await page.eval(() => {
      const b = document.querySelector('#bird-pad button[data-key="Space"]');
      b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 41, button: 0, pointerType: 'touch' }));
    });
    const afterTouch = await page.evaluateJSON(() => ({ code: 'touch', flap: window.planetDebug.stats().bird.flapPower }));
    check('mobile touch Flap button drives bird thrust (and releases)', touchFlap, `flapPower=${afterTouch.flap.toFixed(2)}`);
    await page.click('#orbit');
    await page.waitFor(() => window.planetDebug.stats().mode === 'orbit', 8000, { label: 'mobile orbit restore' });
    await page.viewport(1280, 800);
    await page.wait(500);

    section('Errors');
    const errs = page.errors();
    check('no console/page errors across the whole session', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
  }, { browser: { width: 1280, height: 800 }, page: { timeoutMs: 45000 } });
});

const report = { ok: !failed, passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, checks, screenshots: fs.readdirSync(outDir).filter(f => f.endsWith('.png')).map(f => path.join(outDir, f)) };
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\nSUMMARY ${report.passed} passed, ${report.failed} failed — screenshots in ${outDir}`);
if (failed) process.exitCode = 1;
