#!/usr/bin/env node
// Startup smoke scenario for Living Planet.
// Works against the baseline UI and the planned World Generation v2 UI.
//
// Usage:
//   node tools/browser/smoke.mjs                  # starts project/server.mjs on a free port
//   node tools/browser/smoke.mjs --url http://localhost:5173/
//   node tools/browser/smoke.mjs --new-ui         # also reports presence of new generator controls
//   node tools/browser/smoke.mjs --out <dir> --timeout <ms>
//
// Prints a JSON summary { ok, consoleErrors, stats, screenshots, note } and exits non-zero on failure.

import { readFileSync } from 'node:fs';
import path from 'node:path';
import { inflateSync } from 'node:zlib';
import { QA_TMP_DIR, ensureDir, launchBrowser, withServer } from './cdp.mjs';

function parseArgs(argv) {
  const args = { url: null, newUi: false, outDir: null, timeout: 30000, help: false, bad: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--url') args.url = argv[++i] ?? null;
    else if (arg.startsWith('--url=')) args.url = arg.slice('--url='.length);
    else if (arg === '--new-ui') args.newUi = true;
    else if (arg === '--out') args.outDir = argv[++i] ?? null;
    else if (arg.startsWith('--out=')) args.outDir = arg.slice('--out='.length);
    else if (arg === '--timeout') args.timeout = Number(argv[++i]);
    else if (arg.startsWith('--timeout=')) args.timeout = Number(arg.slice('--timeout='.length));
    else if (arg === '--help' || arg === '-h') args.help = true;
    else {
      console.error(`Unknown argument: ${arg}`);
      args.help = true;
      args.bad = true;
    }
  }
  if (!Number.isFinite(args.timeout) || args.timeout <= 0) args.timeout = 30000;
  return args;
}

const HELP = `Living Planet browser smoke test

Options:
  --url <url>       Use an already-running server (default: spawn project/server.mjs on a free port)
  --new-ui          Also inspect and report the planned generator control ids (seed, land, style, random-seed)
  --out <dir>       Screenshot directory (default: ${QA_TMP_DIR})
  --timeout <ms>    Per-wait timeout in milliseconds (default: 30000)
  -h, --help        Show this help

Exit code is 0 only when the page boots, WebGL renders, terrain tiles appear, and no page/console errors occurred.
`;

// Minimal PNG decoder (8-bit RGB/RGBA, non-interlaced, as produced by Page.captureScreenshot) for a not-black check.
function analyzePng(buffer) {
  if (buffer.length < 33 || buffer.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') {
    throw new Error('not a PNG file');
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat = [];
  while (offset + 8 <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd > buffer.length) break;
    if (type === 'IHDR') {
      width = buffer.readUInt32BE(dataStart);
      height = buffer.readUInt32BE(dataStart + 4);
      bitDepth = buffer[dataStart + 8];
      colorType = buffer[dataStart + 9];
      interlace = buffer[dataStart + 12];
    } else if (type === 'IDAT') {
      idat.push(buffer.subarray(dataStart, dataEnd));
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4; // skip CRC
  }
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`unsupported PNG layout (bitDepth=${bitDepth}, colorType=${colorType}, interlace=${interlace})`);
  }
  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  const raw = inflateSync(Buffer.concat(idat));
  const expected = (stride + 1) * height;
  if (raw.length < expected) throw new Error(`truncated PNG data (${raw.length} < ${expected})`);

  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const value = raw[src + x];
      const left = x >= channels ? pixels[dst + x - channels] : 0;
      const up = y > 0 ? pixels[dst - stride + x] : 0;
      const upLeft = y > 0 && x >= channels ? pixels[dst - stride + x - channels] : 0;
      let decoded;
      switch (filter) {
        case 0:
          decoded = value;
          break;
        case 1:
          decoded = value + left;
          break;
        case 2:
          decoded = value + up;
          break;
        case 3:
          decoded = value + ((left + up) >> 1);
          break;
        case 4: {
          const p = left + up - upLeft;
          const pa = Math.abs(p - left);
          const pb = Math.abs(p - up);
          const pc = Math.abs(p - upLeft);
          const predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upLeft;
          decoded = value + predictor;
          break;
        }
        default:
          throw new Error(`unknown PNG filter ${filter}`);
      }
      pixels[dst + x] = decoded & 0xff;
    }
  }

  const stepX = Math.max(1, Math.floor(width / 320));
  const stepY = Math.max(1, Math.floor(height / 200));
  let count = 0;
  let sumLuma = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let lit = 0;
  let bright = 0;
  for (let y = 0; y < height; y += stepY) {
    for (let x = 0; x < width; x += stepX) {
      const i = y * stride + x * channels;
      const r = pixels[i];
      const g = pixels[i + 1];
      const b = pixels[i + 2];
      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      count++;
      sumLuma += luma;
      sumR += r;
      sumG += g;
      sumB += b;
      if (luma > 24) lit++;
      if (luma > 140) bright++;
    }
  }
  return {
    width,
    height,
    channels,
    meanLuma: Number((sumLuma / count).toFixed(1)),
    litFraction: Number((lit / count).toFixed(3)),
    brightFraction: Number((bright / count).toFixed(3)),
    meanRGB: [Math.round(sumR / count), Math.round(sumG / count), Math.round(sumB / count)],
  };
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function runSmoke(args) {
  const outDir = path.resolve(args.outDir || QA_TMP_DIR);
  ensureDir(outDir);
  const screenshots = [];
  const failures = [];
  const summary = { ok: false, consoleErrors: [], stats: {}, screenshots, note: '' };
  let browser = null;
  let page = null;
  let runError = null;

  const collectPageErrors = () => {
    if (!page) return;
    try {
      summary.consoleErrors = page.errors();
      summary.stats.logs = {
        consoleMessages: page.consoleMessages.length,
        logEntries: page.logEntries.length,
        exceptions: page.exceptions.length,
        warnings:
          page.consoleMessages.filter((m) => m.type === 'warning').length +
          page.logEntries.filter((l) => l.level === 'warning').length,
      };
    } catch {
      /* page may already be gone */
    }
  };

  try {
    await withServer(
      async (baseUrl) => {
        const targetUrl = args.url || baseUrl;
        summary.stats.url = targetUrl;
        browser = await launchBrowser({ width: 1280, height: 800 });
        summary.stats.chrome = browser.versionInfo?.product ?? null;

        try {
          page = await browser.newPage({ width: 1280, height: 800 });
          await page.navigate(targetUrl, { timeoutMs: args.timeout });

          // 1. Loading overlay hidden (tolerates missing #loading on future layouts).
          await page
            .waitFor(
              () => {
                const el = document.getElementById('loading');
                if (!el) return true;
                const cs = getComputedStyle(el);
                return el.classList.contains('hide') || el.hidden || cs.display === 'none' || cs.visibility === 'hidden';
              },
              args.timeout,
              { label: '#loading hidden (app booted)' },
            )
            .catch(async (err) => {
              const boot = await page
                .evaluateJSON(() => ({
                  msg: document.getElementById('loading-msg')?.textContent?.trim() ?? null,
                  error: document.getElementById('loading-error')?.textContent?.trim() ?? null,
                }))
                .catch(() => null);
              const detail = boot ? ` | loading-msg=${JSON.stringify(boot.msg)} loading-error=${JSON.stringify(boot.error)}` : '';
              throw new Error(`${err.message}${detail}`);
            });

          // 2. Debug surface present.
          await page.waitFor(() => Boolean(window.planetDebug), args.timeout, { label: 'window.planetDebug present' });

          // 3. Terrain has started rendering: tiles > 0 from planetDebug.stats() or the #tile-stat HUD text.
          await page.waitFor(
            () => {
              let tiles = 0;
              try {
                const stats = window.planetDebug?.stats?.();
                if (stats && Number.isFinite(Number(stats.tiles))) tiles = Number(stats.tiles);
              } catch {
                /* ignore */
              }
              const text = document.getElementById('tile-stat')?.textContent ?? '';
              const match = text.match(/(\d[\d,]*)\s*tiles?/i);
              if (match) tiles = Math.max(tiles, Number(match[1].replace(/,/g, '')));
              return tiles > 0;
            },
            args.timeout,
            { label: 'terrain tiles > 0' },
          );

          // 4. Let at least two frames present (with a timer guard in case rAF is throttled).
          await page.eval(
            () =>
              new Promise((resolve) => {
                let done = false;
                const finish = () => {
                  if (done) return;
                  done = true;
                  resolve(true);
                };
                requestAnimationFrame(() => requestAnimationFrame(finish));
                setTimeout(finish, 1500);
              }),
          );
          await page.wait(350);

          // 5. Screenshot + inspection.
          const shot = await page.screenshot(path.join(outDir, '01-start.png'));
          screenshots.push(shot.path);
          let pngStats = null;
          try {
            pngStats = analyzePng(readFileSync(shot.path));
          } catch (err) {
            pngStats = { error: err.message };
          }

          const snapshot = await page.evaluateJSON(() => {
            const canvas = document.querySelector('#viewport canvas');
            const rect = canvas?.getBoundingClientRect();
            let webglVersion = null;
            let webglRenderer = null;
            if (canvas) {
              const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
              if (gl) {
                webglVersion = gl.getParameter(gl.VERSION);
                const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
                webglRenderer = debugInfo ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
              }
            }
            const loading = document.getElementById('loading');
            const debug = window.planetDebug || null;
            let debugStats = null;
            let world = null;
            if (debug) {
              try {
                debugStats = typeof debug.stats === 'function' ? debug.stats() : null;
              } catch (err) {
                debugStats = { error: String(err?.message || err) };
              }
              try {
                world = typeof debug.getWorld === 'function' ? debug.getWorld() : null;
              } catch (err) {
                world = { error: String(err?.message || err) };
              }
            }
            return {
              title: document.title,
              readyState: document.readyState,
              loadingHidden: !loading || loading.classList.contains('hide') || loading.hidden || getComputedStyle(loading).display === 'none',
              dom: {
                tileStat: document.getElementById('tile-stat')?.textContent?.trim() ?? null,
                modeStat: document.getElementById('mode-stat')?.textContent?.trim() ?? null,
                fpsStat: document.getElementById('fps-stat')?.textContent?.trim() ?? null,
                saveStat: document.getElementById('save-stat')?.textContent?.trim() ?? null,
              },
              canvas: canvas
                ? {
                    cssWidth: Math.round(rect.width),
                    cssHeight: Math.round(rect.height),
                    bufferWidth: canvas.width,
                    bufferHeight: canvas.height,
                    webglVersion,
                    webglRenderer,
                  }
                : null,
              debugShape: debug ? Object.keys(debug) : null,
              debugStats,
              world:
                world && typeof world === 'object' && !world.error
                  ? {
                      version: world.version ?? null,
                      generator: world.generator ?? null,
                      name: world.name ?? null,
                      seed: world.seed ?? null,
                      generated: world.generated ?? null,
                      sea: world.sea ?? null,
                      strokes: Array.isArray(world.strokes) ? world.strokes.length : null,
                      settings: world.settings ?? null,
                      hasGrid: Boolean(world.grid),
                    }
                  : world,
            };
          });

          if (args.newUi) {
            snapshot.newUi = await page.evaluateJSON(() => {
              const report = {};
              for (const id of ['seed', 'land', 'style', 'random-seed']) {
                const el = document.getElementById(id);
                if (!el) {
                  report[id] = { present: false };
                  continue;
                }
                const entry = {
                  present: true,
                  tag: el.tagName.toLowerCase(),
                  type: el.getAttribute('type'),
                  value: 'value' in el ? el.value : null,
                };
                if (el.tagName === 'SELECT') entry.options = Array.from(el.options).map((option) => option.value);
                if (el.tagName === 'INPUT') {
                  entry.min = el.min || null;
                  entry.max = el.max || null;
                  entry.step = el.step || null;
                }
                report[id] = entry;
              }
              const landOut = document.getElementById('land-out');
              report['land-out'] = landOut ? { present: true, text: landOut.textContent.trim() } : { present: false };
              return report;
            });
          }

          summary.stats.world = snapshot.world;
          summary.stats.debug = snapshot.debugStats;
          summary.stats.dom = {
            title: snapshot.title,
            readyState: snapshot.readyState,
            loadingHidden: snapshot.loadingHidden,
            ...snapshot.dom,
            debugShape: snapshot.debugShape,
          };
          summary.stats.canvas = snapshot.canvas;
          summary.stats.screenshot = { path: shot.path, bytes: shot.bytes, ms: shot.ms, ...pngStats };
          if (snapshot.newUi) summary.stats.newUi = snapshot.newUi;

          // 6. Explicit checks.
          if (!snapshot.canvas) {
            failures.push('WebGL canvas #viewport canvas not found');
          } else {
            if (!snapshot.canvas.webglVersion) failures.push('Canvas has no WebGL context');
            if (snapshot.canvas.cssWidth < 100 || snapshot.canvas.cssHeight < 100) {
              failures.push(`Canvas too small: ${snapshot.canvas.cssWidth}x${snapshot.canvas.cssHeight}`);
            }
          }
          if (!snapshot.loadingHidden) failures.push('Loading overlay is still visible after boot');
          if (pngStats && pngStats.error) failures.push(`Screenshot analysis failed: ${pngStats.error}`);
          if (pngStats && !pngStats.error && pngStats.litFraction === 0) failures.push('Screenshot is completely dark');
        } finally {
          collectPageErrors();
        }
      },
      { url: args.url, timeoutMs: Math.min(args.timeout, 15000) },
    );
  } catch (err) {
    runError = err.message;
    if (page && browser) {
      try {
        const failShot = await page.screenshot(path.join(outDir, '99-failure.png'));
        screenshots.push(failShot.path);
      } catch {
        /* ignore failure screenshot errors */
      }
    }
  } finally {
    if (browser) {
      try {
        await browser.close();
      } catch (err) {
        failures.push(`Browser cleanup failed: ${err.message}`);
      }
    }
    collectPageErrors();
  }

  if (summary.consoleErrors.length) failures.push(`${summary.consoleErrors.length} page/console error(s) logged`);
  const notes = [];
  if (runError) notes.push(runError);
  notes.push(...failures);
  summary.ok = notes.length === 0;
  summary.note = notes.length
    ? notes.join(' | ')
    : 'Startup smoke passed: WebGL canvas rendered, loading hidden, terrain tiles present, no page errors.';
  return summary;
}

const args = parseArgs(process.argv.slice(2));
if (args.help) {
  console.log(HELP);
  process.exit(args.bad ? 2 : 0);
}

let summary;
try {
  summary = await runSmoke(args);
} catch (err) {
  summary = {
    ok: false,
    consoleErrors: [],
    stats: {},
    screenshots: [],
    note: `Smoke harness crashed: ${err?.stack || err}`,
  };
}
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) {
  // Make sure stderr/stdout flush before exiting (undici keep-alive sockets can delay natural exit).
  await sleep(10);
}
process.exit(summary.ok ? 0 : 1);
