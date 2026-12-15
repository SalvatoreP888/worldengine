# Browser QA harness (Chrome DevTools Protocol, zero npm dependencies)

Small headless-Chrome harness for verifying Living Planet in a real browser without Playwright or Puppeteer.
It talks directly to Chrome over the DevTools Protocol using only Node 24 built-ins (`WebSocket`, `fetch`, `child_process`).

Files:

- `cdp.mjs` — reusable library: spawns an isolated headless Chrome, starts/serves the app, and drives a page (clicks, drags, keys, sliders, screenshots, console/error capture).
- `smoke.mjs` — startup smoke test for the baseline UI **and** the World Generation v2 UI.
- `README.md` — this file.

## Requirements

- Node 24 (on this machine: `C:\Users\sal\.unsloth\node\node.exe`, not on `PATH`).
- Chrome at `C:\Program Files\Google\Chrome\Application\chrome.exe` (override with `LP_CHROME` or `{ chromePath }`).
- `project/` runnable with its pinned Three.js under `project/node_modules/` (already installed).

## Run the smoke test

From the repository root:

```powershell
# Starts project/server.mjs on a free loopback port, runs Chrome headless, cleans both up:
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs

# Or point it at a server you already started (e.g. "node server.mjs" in project/, port 5173):
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs --url http://localhost:5173/

# Also inspect and report the planned v2 generator control ids (report-only; passes on baseline too):
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs --new-ui

# Optional: change screenshot directory or per-wait timeout (default 30000 ms):
& 'C:\Users\sal\.unsloth\node\node.exe' tools/browser/smoke.mjs --out C:\temp\shots --timeout 45000
```

What `smoke.mjs` does:

1. Boots the app (starting `project/server.mjs` on a free port unless `--url` is given).
2. Waits for `#loading` to be hidden (class `hide`, `hidden`, or `display:none`), `window.planetDebug` to exist, and terrain tiles > 0 (from `planetDebug.stats().tiles` or `#tile-stat` text).
3. Waits two animation frames, saves `01-start.png`, and checks the `#viewport canvas` has a live WebGL context and non-zero size.
4. Decodes the PNG and reports basic brightness stats (so a black screenshot is caught automatically).
5. Collects `Runtime.consoleAPICalled`, `Runtime.exceptionThrown` and `Log.entryAdded`.
6. Prints one JSON object and exits `0` only if everything passed:

```json
{
  "ok": true,
  "consoleErrors": [],
  "stats": {
    "url": "http://127.0.0.1:5199/",
    "chrome": "Chrome/158.0.8127.108",
    "world": { "version": 1, "seed": 13428, "generated": false, "strokes": 0, "...": "..." },
    "debug": { "mode": "orbit", "tiles": 51, "cache": 66, "trees": 0, "radius": 100000, "...": "..." },
    "dom": { "tileStat": "51 tiles", "fpsStat": "47 fps", "loadingHidden": true, "...": "..." },
    "canvas": { "cssWidth": 1280, "cssHeight": 800, "webglVersion": "WebGL 2.0 ...", "...": "..." },
    "screenshot": { "path": "...\\lp-qa\\01-start.png", "bytes": 353823, "meanLuma": 26.4, "litFraction": 0.455, "...": "..." },
    "logs": { "consoleMessages": 0, "exceptions": 0, "warnings": 4 }
  },
  "screenshots": ["C:\\Users\\sal\\AppData\\Local\\Temp\\opencode\\lp-qa\\01-start.png"],
  "note": "Startup smoke passed: WebGL canvas rendered, loading hidden, terrain tiles present, no page errors."
}
```

- Screenshots default to `C:\Users\sal\AppData\Local\Temp\opencode\lp-qa\` (`QA_TMP_DIR`, overridable with `--out` or `LP_QA_TMP`).
- On failure, an extra `99-failure.png` is saved next to the screenshots and `note` explains what timed out (including `#loading-msg` / `#loading-error` when the app failed to import modules).
- With `--new-ui`, `stats.newUi` reports whether `#seed`, `#land`, `#style`, `#random-seed` (and `#land-out`) exist, their types/values/ranges/options. It is report-only and never fails the run.

Failures that make `ok` false: uncaught exceptions, `console.error` / `console.assert`, non-favicon `Log` errors (e.g. failed module loads / 404s), missing or non-WebGL canvas, loading overlay stuck, a completely dark screenshot, or any timeout/navigation error.

Notes:
- Benign noise is ignored as a failure: the browser's automatic `/favicon.ico` 404, and SwiftShader's `GL Driver Message ... ReadPixels` rendering warnings. Warnings are still counted in `stats.logs.warnings`.
- Rendering uses software WebGL (`--enable-unsafe-swiftshader --use-angle=swiftshader`), so frame rate is not a hardware benchmark.

## Writing your own scenario

Import the library from `tools/browser/cdp.mjs`. Example for the planned v2 UI (adjust selectors/wait conditions as the shell lands):

```js
// tools/browser/my-scenario.mjs — run with: node tools/browser/my-scenario.mjs
import path from 'node:path';
import { withServer, withBrowserPage, QA_TMP_DIR } from './cdp.mjs';

await withServer(async (baseUrl) => {
  await withBrowserPage(async (page) => {
    await page.navigate(baseUrl);
    await page.waitFor(() => document.getElementById('loading')?.classList.contains('hide'), 30000, { label: 'app ready' });

    // 1. Generator controls (set value + dispatch input/change so handlers run).
    await page.setValue('#seed', '20261215');
    await page.setValue('#land', 55);
    await page.setValue('#style', 'archipelago');
    await page.click('#generate'); // real mouse press/release at the button center
    await page.waitFor(() => window.planetDebug.getWorld().generated === true, 60000, { label: 'world generated' });
    await page.waitFor(() => window.planetDebug.stats().tiles > 0, 30000, { label: 'terrain visible' });

    const world = await page.evaluateJSON(() => window.planetDebug.getWorld());
    console.log('seed', world.seed, 'settings', world.settings, 'strokes', world.strokes.length);

    // 2. Paint a stroke by dragging across the globe, then undo with Ctrl+Z.
    const before = world.strokes.length;
    await page.drag(640, 400, 760, 460, { steps: 16 });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length > ${before}`, 10000, { label: 'stroke saved' });
    await page.screenshot(path.join(QA_TMP_DIR, 'my-generated-painted.png'));

    await page.press('z', 'KeyZ', { modifiers: 'Control' });
    await page.waitFor(`window.planetDebug.getWorld().strokes.length === ${before}`, 10000, { label: 'undo' });

    // 3. Wheel zoom + survey flight holding W for a moment.
    await page.wheel(-220);
    await page.click('#survey');
    await page.keyDown('w', 'KeyW');
    await page.wait(600);
    await page.keyUp('w', 'KeyW');

    // 4. Always inspect errors before declaring success.
    if (page.errors().length) {
      console.error(page.errors());
      process.exitCode = 1;
    }
  }, { browser: { width: 1280, height: 800 } });
});
```

Important `waitFor`/`eval` rule: functions are converted with `fn.toString()` and executed inside the page, so they cannot capture Node-side variables. Use an expression string to inject values, e.g. ``page.waitFor(`window.planetDebug.getWorld().strokes.length > ${before}`)``.

## Library reference (`cdp.mjs`)

Exports: `launchBrowser`, `Browser`, `CdpPage`, `withServer`, `withBrowserPage`, `resolveChromePath`, `freePort`, `sleep`, `ensureDir`, `MODIFIERS`, `QA_TMP_DIR`, `PROJECT_DIR`, `REPO_ROOT`.

### Servers

- `await withServer(async (baseUrl) => { ... }, { url?, port?, projectDir?, timeoutMs? })`
  - With `url` (or env `LP_URL`): verifies that server responds and uses it; never spawns or kills anything.
  - Otherwise spawns `node project/server.mjs` with `PORT=<free loopback port>`, waits for HTTP 200, and kills the child in `finally` (and on process exit).
- `withServer(fn)` returns whatever `fn` returns.

### Browser lifecycle

- `const browser = await launchBrowser(options?)` → `Browser`
  - Defaults: headless Chrome with `--headless=new --remote-debugging-port=0 --user-data-dir=<fresh temp dir> --window-size=1280,800 --enable-unsafe-swiftshader --use-angle=swiftshader --ignore-gpu-blocklist --no-first-run --no-default-browser-check --disable-extensions --hide-scrollbars --mute-audio`.
  - Options: `chromePath`, `headless`, `width`, `height`, `startUrl`, `userDataDir`, `extraArgs`, `launchTimeoutMs`, `tmpDir`, `verbose`.
  - Reads the DevTools WebSocket URL from Chrome's stderr (`DevTools listening on ws://...`) or the `DevToolsActivePort` file. Times out with a clear error and cleans up if Chrome dies early.
  - Temp profile lives under `QA_TMP_DIR\chrome-profile-*` and is removed on close.
- `await browser.newPage({ url?, width?, height? })` → `CdpPage` (reuses the initial blank target, enables Page/Runtime/Log/DOM, sets the viewport).
- `await browser.close()` — sends `Browser.close`, closes the socket, waits, then kills only this spawned Chrome process tree (`taskkill /PID <pid> /T /F` on Windows) and removes its profile. Idempotent; also called from `withBrowserPage` `finally`.
- `await withBrowserPage(async (page, browser) => { ... }, { browser: {...}, page: {...} })` — convenience wrapper that always closes the browser.
- `await browser.pages()` / `browser.versionInfo`.

### `CdpPage` methods

| Method | Behavior |
|---|---|
| `navigate(url, { timeoutMs, waitForLoad })` | Navigates and waits for `Page.loadEventFired`; throws on `errorText` or timeout. |
| `waitFor(exprOrFn, timeoutMs = 15000, { intervalMs, label })` | Polls via `Runtime.evaluate` (`awaitPromise`, `returnByValue`) until truthy. Load-time evaluation errors are retried; timeout message includes the label, last value/error. |
| `waitForSelector(selector, timeoutMs)` | Waits until the element exists and has a non-zero box. |
| `eval(exprOrFn, { awaitPromise, returnByValue, timeoutMs })` | Evaluates in the page, awaits promises, returns the value, throws with the page error text on exception. |
| `evaluateJSON(exprOrFn)` | `eval` with `returnByValue: true`; use for JSON-serializable results (e.g. `planetDebug.getWorld()`). |
| `click(selector, { button, modifiers, timeoutMs, delayMs })` | Scrolls into view, finds the center via `DOM.getBoxModel` (falls back to rect center), dispatches real `mouseMoved`/`mousePressed`/`mouseReleased` (`Input.dispatchMouseEvent`) so pointer/mouse/click handlers fire. Throws clearly if missing, hidden, or outside the viewport. |
| `fill(selector, value)` / `setValue(selector, value)` | Sets the value of an `input`/`textarea`/`select` (range, number, text, select, checkbox) and dispatches bubbling `input` and `change` events. |
| `setFileInput(selector, fileOrFiles)` | Sets a file input via `DOM.setFileInputFiles` (useful for `#file` import tests). |
| `press(key, code?, { modifiers, text, keyCode, delayMs })` | Sends `keyDown` + `keyUp`. Examples: `press('Enter')`, `press('KeyW')`, `press('z', 'KeyZ', { modifiers: 'Control' })`. Modifiers: bitmask or `'Control+Shift'` / `['Alt']`. |
| `keyDown(key, code?, opts)` / `keyUp(key, code?, opts)` | Hold a key (e.g. survey flight with `KeyW`). |
| `drag(fromX, fromY, toX, toY, { steps, button, modifiers, delayMs })` | Press, intermediate `mouseMoved` steps, release — triggers pointer drag/paint gestures. |
| `wheel(deltaY, { deltaX, x, y, modifiers })` | `mouseWheel` at `(x, y)` or viewport center. |
| `screenshot(path?, { clip, format, captureBeyondViewport })` | `Page.captureScreenshot` → PNG. Returns `{ path, bytes, width, height, ms }` (base64 `data` when no path). `clip` is `{ x, y, width, height }`. |
| `viewport(width, height, { deviceScaleFactor, mobile })` | `Emulation.setDeviceMetricsOverride`. |
| `wait(ms)` | Sleep on the Node side. |
| `errors()` | Collected failures: `{ kind: 'exception' | 'console' | 'log', text, ... }`. Excludes benign favicon 404s and JS `Log` entries duplicating an exception. |
| `clearErrors()` | Clears collected console/log/exception records (e.g. between scenario phases). |
| `text(selector)` | Trimmed `textContent` or `null`. |
| `consoleMessages`, `exceptions`, `logEntries`, `events` | Raw collected protocol records. |
| `close()` | Closes/detaches the page target (optional; `browser.close()` covers it). |

`MODIFIERS` constant: `{ Alt: 1, Control: 2, Meta: 4, Shift: 8 }`.

## Cleanup and safety

- Only the Chrome process spawned by `launchBrowser` (and its process tree, identified by its own PID) and the `project/server.mjs` child spawned by `withServer` are ever killed. Existing Chrome windows/processes are never touched.
- Both children have `process.once('exit')` guards that force-kill their trees if the Node script dies unexpectedly; normal paths clean up in `finally` and remove the exit guard.
- Each launch uses a fresh profile directory, so it can never attach to or modify the user's real browser profile or saved worlds. `localStorage` changes stay inside the disposable profile.
