// Visual review screenshots for the art/world-generation pass in headless Chrome.
// Run: node tools/qa/visual-review.mjs [--url http://localhost:5173/]
import path from 'node:path';
import fs from 'node:fs';
import { withServer, withBrowserPage, QA_TMP_DIR, MODIFIERS } from '../browser/cdp.mjs';

const outDir = path.join(QA_TMP_DIR, 'visual-review');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outDir, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function waitSettled(page, label = 'settled') {
  await page.waitFor(() => {
    const s = window.planetDebug.stats();
    return s.tiles > 0 && s.pending === 0 && (s.resolved === undefined || s.resolved);
  }, 45000, { label });
  await page.wait(550);
}
async function waitReady(page) {
  await page.waitFor(() => document.getElementById('loading')?.classList.contains('hide'), 45000, { label: 'loading hidden' });
  await page.waitFor(() => window.planetDebug && window.planetDebug.stats().tiles > 0, 45000, { label: 'terrain visible' });
}
async function generate(page, seed, land, style) {
  await page.setValue('#seed', String(seed));
  await page.setValue('#land', land);
  await page.setValue('#style', style);
  await page.click('#generate');
  await page.waitFor(`(() => { const w = window.planetDebug.getWorld(); return w.generated && w.seed === ${seed} && w.settings.style === '${style}'; })()`, 30000, { label: `generated ${seed}` });
  await waitReady(page);
  await waitSettled(page, `generated ${seed} settled`);
  await page.wait(2900);
}
async function findForest(page) {
  return page.evaluateJSON(() => {
    const dirs = [];
    for (let f = 0; f < 6; f++) for (let i = 0; i < 14; i++) for (let j = 0; j < 14; j++) {
      const u = -1 + 2 * (i + .5) / 14, v = -1 + 2 * (j + .5) / 14;
      let d;
      switch (f) {
        case 0: d = [1, v, -u]; break; case 1: d = [-1, v, u]; break; case 2: d = [u, 1, -v]; break;
        case 3: d = [u, -1, v]; break; case 4: d = [u, v, 1]; break; default: d = [-u, v, -1];
      }
      const l = Math.hypot(...d); d = d.map(x => x / l);
      const s = window.planetDebug.sample(d);
      const sun = [0.596, 0.573, 0.596];
      const lit = d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2];
      if (s.biome === 'forest' && s.h > 140 && s.water <= s.h && s.temperature > 0.35 && lit > 0.22) dirs.push({ d, h: s.h });
    }
    return dirs[Math.floor(dirs.length / 2)] || dirs[0] || null;
  });
}
async function findHighest(page) {
  return page.evaluateJSON(() => {
    let best = null;
    for (let f = 0; f < 6; f++) for (let i = 0; i < 18; i++) for (let j = 0; j < 18; j++) {
      const u = -1 + 2 * (i + .5) / 18, v = -1 + 2 * (j + .5) / 18;
      let d;
      switch (f) {
        case 0: d = [1, v, -u]; break; case 1: d = [-1, v, u]; break; case 2: d = [u, 1, -v]; break;
        case 3: d = [u, -1, v]; break; case 4: d = [u, v, 1]; break; default: d = [-u, v, -1];
      }
      const l = Math.hypot(...d); d = d.map(x => x / l);
      const s = window.planetDebug.sample(d);
      if (!best || s.h > best.h) best = { d, h: s.h };
    }
    return best;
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
    while (dLon > Math.PI) dLon -= 2 * Math.PI; while (dLon < -Math.PI) dLon += 2 * Math.PI;
    const dx = Math.max(-500, Math.min(500, -dLon / 0.005));
    const dy = Math.max(-220, Math.min(220, (tLat - info.lat) / 0.005));
    await page.drag(640, 420, 640 + dx, 420 + dy, { steps: 8, button: 'right' });
    await page.wait(90);
  }
  return false;
}

await withServer(async (baseUrl) => {
  await withBrowserPage(async (page) => {
    const shot = name => page.screenshot(path.join(outDir, name));
    await page.navigate(baseUrl);
    await waitReady(page);

    // 1. Seed 17 overview, then sun terminator angle.
    await generate(page, 17, 38, 'continents');
    await shot('01-seed17-overview.png');
    await page.setValue('#sun', 215);
    await page.wait(600);
    await shot('02-seed17-sun215.png');
    await page.setValue('#sun', 45);
    await page.wait(300);

    // 2. Zoom to a coast / mountain region for detail & specular review.
    for (let i = 0; i < 5; i++) { await page.wheel(-220); await page.wait(80); }
    await waitSettled(page, 'zoom settled');
    await page.wait(400);
    await shot('03-seed17-zoom.png');

    // 3. Other styles / land mixes.
    await page.navigate(baseUrl);
    await waitReady(page);
    await generate(page, 42, 60, 'archipelago');
    await shot('04-archipelago.png');
    await generate(page, 2026, 30, 'highlands');
    await shot('05-highlands.png');
    const peak = await findHighest(page);
    if (peak) {
      await centerOn(page, peak.d);
      await page.wait(300);
      for (let i = 0; i < 5; i++) { await page.wheel(-220); await page.wait(80); }
      await waitSettled(page, 'highlands zoom settled');
      await page.wait(400);
      await shot('05b-highlands-zoom.png');
    }

    // 4. Forest survey on seed 17.
    await generate(page, 17, 38, 'continents');
    const forest = await findForest(page);
    console.log('forest', JSON.stringify(forest));
    if (forest) {
      await centerOn(page, forest.d);
      await page.click('#viewport', { modifiers: MODIFIERS.Alt });
      await page.waitFor(() => window.planetDebug.stats().mode === 'survey', 10000, { label: 'survey' });
      await waitSettled(page, 'survey settled');
      await page.keyDown('q', 'KeyQ');
      await page.wait(2800);
      await page.keyUp('q', 'KeyQ');
      await page.drag(640, 430, 640, 570, { steps: 6 });
      await page.wheel(-220);
      await waitSettled(page, 'survey low settled');
      await page.waitFor(() => window.planetDebug.stats().trees > 5000, 25000, { label: 'trees' }).catch(() => {});
      await page.wait(2200);
      await shot('06-forest-survey.png');
      // Wheel descent is frame-independent: drop close to the canopy for an asset close-up.
      for (let i = 0; i < 6; i++) { await page.wheel(-220); await page.wait(180); }
      await page.wait(1200);
      await waitSettled(page, 'forest close settled');
      await page.wait(1800);
      await shot('06b-forest-close.png');
      for (let i = 0; i < 4; i++) { await page.wheel(220); await page.wait(180); }
      await page.wait(800);
      await waitSettled(page, 'forest higher settled');
      await page.wait(1600);
      await shot('07-forest-higher.png');
      const s = await page.evaluateJSON(() => window.planetDebug.stats());
      console.log('survey stats', JSON.stringify(s));

      // 4b. Bird flight over the same forest: glide, flapping climb, banked turn and close-up.
      await page.click('#bird');
      await page.waitFor(() => window.planetDebug.stats().mode === 'bird', 10000, { label: 'bird mode' });
      await waitSettled(page, 'bird terrain settled');
      await page.waitFor(() => window.planetDebug.stats().trees > 3000, 30000, { label: 'bird trees' }).catch(() => {});
      await page.wait(1500);
      await shot('07b-bird-glide.png');
      console.log('bird glide', JSON.stringify((await page.evaluateJSON(() => window.planetDebug.stats().bird))));
      await page.keyDown(' ', 'Space');
      await page.keyDown('w', 'KeyW');
      await page.wait(1700);
      await shot('07c-bird-flap.png');
      const climbing = await page.evaluateJSON(() => window.planetDebug.stats().bird);
      console.log('bird climb', JSON.stringify({ alt: +climbing.altitude.toFixed(1), vario: +climbing.verticalSpeed.toFixed(1), thrust: +climbing.thrust.toFixed(1), flapPower: +climbing.flapPower.toFixed(2) }));
      await page.keyUp('w', 'KeyW');
      await page.keyUp(' ', 'Space');
      await page.wait(300);
      await page.keyDown('d', 'KeyD');
      await page.waitFor(() => window.planetDebug.stats().bird.bankDeg > 28, 12000, { label: 'bird bank' }).catch(() => {});
      await page.keyDown(' ', 'Space');
      await page.wait(500);
      await shot('07d-bird-bank.png');
      const banking = await page.evaluateJSON(() => window.planetDebug.stats().bird);
      console.log('bird bank', JSON.stringify({ bankDeg: +banking.bankDeg.toFixed(1), headingDeg: +banking.headingDeg.toFixed(1), speed: +banking.speed.toFixed(1) }));
      await page.keyUp(' ', 'Space');
      // Pull in close for the canopy-level asset portrait, then release to glide level.
      for (let i = 0; i < 2; i++) { await page.wheel(-220); await page.wait(180); }
      await page.keyUp('d', 'KeyD');
      await page.wait(900);
      await page.keyDown(' ', 'Space');
      await page.wait(260);
      await shot('07e-bird-close.png');
      await page.keyUp(' ', 'Space');
      await page.press('Escape', 'Escape');
      await page.waitFor(() => window.planetDebug.stats().mode === 'orbit', 10000, { label: 'bird exit orbit' });
      console.log('bird exited', JSON.stringify({ mode: (await page.evaluateJSON(() => window.planetDebug.stats())).mode, errors: page.errors().length }));
    }

    // 5. Mobile layout.
    await page.navigate(baseUrl);
    await waitReady(page);
    await page.viewport(390, 780);
    await page.wait(700);
    await shot('08-mobile.png');
    const errs = page.errors();
    console.log('errors', JSON.stringify(errs.slice(0, 5)));
    fs.writeFileSync(path.join(outDir, 'errors.json'), JSON.stringify(errs, null, 2));
  }, { browser: { width: 1280, height: 800 }, page: { timeoutMs: 45000 } });
});
console.log('screenshots in', outDir);
