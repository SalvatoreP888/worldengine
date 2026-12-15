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
    await page.viewport(1280, 800);

    section('Errors');
    const errs = page.errors();
    check('no console/page errors across the whole session', errs.length === 0, JSON.stringify(errs.slice(0, 5)));
  }, { browser: { width: 1280, height: 800 }, page: { timeoutMs: 45000 } });
});

const report = { ok: !failed, passed: checks.filter(c => c.ok).length, failed: checks.filter(c => !c.ok).length, checks, screenshots: fs.readdirSync(outDir).filter(f => f.endsWith('.png')).map(f => path.join(outDir, f)) };
fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\nSUMMARY ${report.passed} passed, ${report.failed} failed — screenshots in ${outDir}`);
if (failed) process.exitCode = 1;
