// Small, zero-dependency Chrome DevTools Protocol harness for Living Planet browser QA.
// Uses only Node 24 built-ins (global WebSocket, fetch, child_process, zlib-free PNG handling lives in scenarios).
//
// Typical use:
//   import { withServer, launchBrowser, CdpPage } from './cdp.mjs';
//   await withServer(async (baseUrl) => {
//     const browser = await launchBrowser();
//     try {
//       const page = await browser.newPage();
//       await page.navigate(baseUrl);
//       ...
//     } finally {
//       await browser.close();
//     }
//   });

import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

export const REPO_ROOT = path.resolve(HERE, '..', '..');
export const PROJECT_DIR = path.join(REPO_ROOT, 'project');
export const QA_TMP_DIR = process.env.LP_QA_TMP || path.join(os.tmpdir(), 'opencode', 'lp-qa');

// CDP Input modifiers bitmask (see Input.dispatchKeyEvent / Input.dispatchMouseEvent).
export const MODIFIERS = Object.freeze({
  Alt: 1,
  Control: 2,
  Meta: 4,
  Shift: 8,
});

const BUTTON_MASK = Object.freeze({
  left: 1,
  right: 2,
  middle: 4,
  back: 8,
  forward: 16,
});

// ---------------------------------------------------------------------------
// Generic helpers
// ---------------------------------------------------------------------------

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function ensureDir(dir) {
  mkdirSync(dir, { recursive: true });
  return dir;
}

function truncate(text, max) {
  const value = String(text ?? '');
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

function firstLine(text) {
  return String(text ?? '').split(/\r?\n/)[0];
}

function normalizeModifiers(value) {
  if (value === undefined || value === null || value === 0) return 0;
  if (typeof value === 'number') return value;
  let mask = 0;
  const parts = Array.isArray(value) ? value : String(value).split('+');
  for (const raw of parts) {
    const name = String(raw).trim().toLowerCase();
    if (!name) continue;
    if (name === 'alt') mask |= MODIFIERS.Alt;
    else if (name === 'ctrl' || name === 'control') mask |= MODIFIERS.Control;
    else if (name === 'meta' || name === 'cmd' || name === 'command') mask |= MODIFIERS.Meta;
    else if (name === 'shift') mask |= MODIFIERS.Shift;
    else throw new Error(`Unknown modifier "${raw}" (use Alt, Control, Meta or Shift)`);
  }
  return mask;
}

function toExpression(expressionOrFn) {
  if (typeof expressionOrFn === 'function') return `(${expressionOrFn.toString()})()`;
  return String(expressionOrFn);
}

function formatRemoteObject(arg) {
  if (!arg || typeof arg !== 'object') return String(arg);
  if (arg.type === 'string') return arg.value ?? '';
  if (arg.type === 'undefined') return 'undefined';
  if (arg.subtype === 'null') return 'null';
  if (Object.prototype.hasOwnProperty.call(arg, 'value')) {
    if (arg.value === null) return 'null';
    if (typeof arg.value === 'object') {
      try {
        return JSON.stringify(arg.value);
      } catch {
        return String(arg.value);
      }
    }
    return String(arg.value);
  }
  if (arg.unserializableValue !== undefined) return String(arg.unserializableValue);
  if (arg.preview && Array.isArray(arg.preview.properties) && arg.preview.properties.length) {
    const props = arg.preview.properties
      .map((p) => `${p.name}: ${p.type === 'string' ? JSON.stringify(p.value) : p.value}`)
      .join(', ');
    return `${arg.description || arg.className || arg.type} {${props}}`;
  }
  if (arg.description) return arg.description;
  if (arg.className) return arg.className;
  return arg.type || '';
}

function describeException(details) {
  if (!details) return 'Unknown exception';
  const ex = details.exception;
  let text = '';
  if (ex && typeof ex === 'object') {
    if (ex.description) text = ex.description;
    else if ('value' in ex) text = ex.value === null ? 'null' : String(ex.value);
    else if (ex.unserializableValue !== undefined) text = String(ex.unserializableValue);
  }
  if (!text) text = details.text || 'Uncaught exception';
  if (!ex?.description) {
    const location = [
      details.url || null,
      details.lineNumber !== undefined && details.lineNumber !== null ? `line ${details.lineNumber + 1}` : null,
      details.columnNumber !== undefined && details.columnNumber !== null ? `col ${details.columnNumber + 1}` : null,
    ]
      .filter(Boolean)
      .join(':');
    if (location) text += ` (${location})`;
  }
  return text;
}

function remoteToValue(remote) {
  if (!remote) return undefined;
  if (remote.type === 'undefined') return undefined;
  if (remote.unserializableValue !== undefined) {
    switch (remote.unserializableValue) {
      case 'NaN':
        return NaN;
      case 'Infinity':
        return Infinity;
      case '-Infinity':
        return -Infinity;
      case '-0':
        return -0;
      default:
        return String(remote.unserializableValue).replace(/n$/, '');
    }
  }
  return remote.value;
}

function normalizeErrorText(text) {
  return String(text ?? '')
    .replace(/^Uncaught\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function errorHeadline(text) {
  return normalizeErrorText(String(text ?? '').split(/\r?\n/)[0]);
}

// Browser-generated favicon 404s are noise, not app failures.
function isBenignLogError(entry) {
  const haystack = `${entry.text || ''} ${entry.url || ''}`;
  return /favicon\.ico/i.test(haystack);
}

// ---------------------------------------------------------------------------
// Process / server helpers
// ---------------------------------------------------------------------------

function killProcessTree(pid) {
  if (!pid) return;
  try {
    if (process.platform === 'win32') {
      spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    } else {
      try {
        process.kill(-pid, 'SIGKILL');
      } catch {
        try {
          process.kill(pid, 'SIGKILL');
        } catch {
          /* already gone */
        }
      }
    }
  } catch {
    /* best-effort cleanup */
  }
}

function processExited(child) {
  return child.exitCode !== null || child.signalCode !== null;
}

function waitForExit(child, timeoutMs) {
  if (processExited(child)) return Promise.resolve(true);
  return new Promise((resolve) => {
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      child.off('exit', onExit);
      resolve(value);
    };
    const onExit = () => finish(true);
    const timer = setTimeout(() => finish(false), timeoutMs);
    child.once('exit', onExit);
  });
}

export async function freePort() {
  return await new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function tailLogs(stdout, stderr) {
  const text = [stderr, stdout].filter((s) => s && s.trim()).join('\n').trim();
  if (!text) return '';
  return `\nServer/Chrome output:\n${text.slice(-2000)}`;
}

/**
 * Run `fn(baseUrl)` with the Living Planet app server available.
 *
 * - With `options.url` (or env LP_URL), verifies that server responds and uses it (never starts/kills anything).
 * - Otherwise spawns `project/server.mjs` with PORT set to a free loopback port, waits for HTTP, then kills it in finally.
 */
export async function withServer(fn, options = {}) {
  const {
    url = null,
    port = 0,
    projectDir = PROJECT_DIR,
    serverScript = null,
    timeoutMs = 15000,
    quiet = true,
  } = options;

  const existing = url || process.env.LP_URL || null;
  if (existing) {
    const deadline = Date.now() + Math.min(timeoutMs, 6000);
    let lastError = null;
    while (true) {
      try {
        const res = await fetch(existing, { signal: AbortSignal.timeout(1500), cache: 'no-store' });
        await res.arrayBuffer().catch(() => {});
        if (res.ok) break;
        lastError = new Error(`HTTP ${res.status}`);
      } catch (err) {
        lastError = err;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `No server responding at ${existing} (${lastError?.message || 'no response'}). ` +
            'Start it with "node server.mjs" inside project/, or omit --url so the harness starts its own free-port server.',
        );
      }
      await sleep(100);
    }
    return await fn(existing);
  }

  const script = serverScript || path.join(projectDir, 'server.mjs');
  if (!existsSync(script)) throw new Error(`Server script not found: ${script}`);
  const chosenPort = port || (await freePort());
  const child = spawn(process.execPath, [script], {
    cwd: projectDir,
    env: { ...process.env, PORT: String(chosenPort) },
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    detached: process.platform !== 'win32',
  });

  let stdout = '';
  let stderr = '';
  let exited = false;
  let exitInfo = null;
  let spawnError = null;
  child.stdout.on('data', (chunk) => {
    stdout = (stdout + chunk.toString()).slice(-8192);
  });
  child.stderr.on('data', (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-8192);
    if (!quiet) process.stderr.write(chunk);
  });
  child.on('error', (err) => {
    spawnError = err;
  });
  child.on('exit', (code, signal) => {
    exited = true;
    exitInfo = { code, signal };
  });

  const baseUrl = `http://127.0.0.1:${chosenPort}/`;
  const onProcessExit = () => {
    if (!processExited(child) && child.pid) killProcessTree(child.pid);
  };
  process.once('exit', onProcessExit);

  try {
    const deadline = Date.now() + timeoutMs;
    let lastError = null;
    while (true) {
      if (spawnError) throw new Error(`Could not start server ${script}: ${spawnError.message}`);
      if (exited) {
        throw new Error(
          `Server exited before it began listening (code ${exitInfo?.code}, signal ${exitInfo?.signal ?? 'none'}).` + tailLogs(stdout, stderr),
        );
      }
      try {
        const res = await fetch(baseUrl, { signal: AbortSignal.timeout(1500), cache: 'no-store' });
        await res.arrayBuffer().catch(() => {});
        if (res.ok) break;
        lastError = new Error(`HTTP ${res.status}`);
      } catch (err) {
        lastError = err;
      }
      if (Date.now() >= deadline) {
        throw new Error(
          `Server at ${baseUrl} did not respond within ${timeoutMs} ms (${lastError?.message || 'no response'}).` + tailLogs(stdout, stderr),
        );
      }
      await sleep(60);
    }
    return await fn(baseUrl);
  } finally {
    process.off('exit', onProcessExit);
    if (!processExited(child)) {
      try {
        child.kill('SIGTERM');
      } catch {
        /* ignore */
      }
      const stopped = await waitForExit(child, 2000);
      if (!stopped) {
        killProcessTree(child.pid);
        await waitForExit(child, 1000);
      }
    }
  }
}

// ---------------------------------------------------------------------------
// CDP connection (one WebSocket; requests matched by id; flattened page sessions)
// ---------------------------------------------------------------------------

class CdpConnection {
  constructor(ws, url) {
    this.ws = ws;
    this.url = url;
    this.nextId = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.closeHandlers = new Set();
    this.closed = false;
    this.closeReason = null;
    this.lastError = null;
    this.lastHandlerError = null;

    ws.addEventListener('message', (event) => this._onMessage(event));
    ws.addEventListener('error', (event) => {
      this.lastError = event?.message || event?.error?.message || 'WebSocket error';
    });
    ws.addEventListener('close', (event) => {
      const code = event?.code;
      const reason = event?.reason ? `: ${event.reason}` : '';
      this._onClose(`WebSocket closed (code ${code ?? '?'}${reason})`);
    });
  }

  static connect(url, { timeoutMs = 10000 } = {}) {
    return new Promise((resolve, reject) => {
      let ws;
      try {
        ws = new WebSocket(url);
      } catch (err) {
        reject(new Error(`Invalid CDP WebSocket URL "${url}": ${err.message}`));
        return;
      }
      let settled = false;
      const settle = (fn, value) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        fn(value);
      };
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          /* ignore */
        }
        settle(reject, new Error(`Timed out after ${timeoutMs} ms connecting to Chrome DevTools at ${url}`));
      }, timeoutMs);
      ws.addEventListener('open', () => settle(resolve, new CdpConnection(ws, url)), { once: true });
      ws.addEventListener(
        'error',
        (event) => settle(reject, new Error(`Could not connect to Chrome DevTools at ${url}: ${event?.message || event?.error?.message || 'WebSocket error'}`)),
        { once: true },
      );
      ws.addEventListener(
        'close',
        (event) => settle(reject, new Error(`Chrome DevTools WebSocket closed before opening (code ${event?.code ?? '?'}): ${url}`)),
        { once: true },
      );
    });
  }

  _onMessage(event) {
    const data = event.data;
    if (typeof data === 'string') {
      this._handleMessage(data);
      return;
    }
    if (typeof Blob !== 'undefined' && data instanceof Blob) {
      data.text().then(
        (text) => this._handleMessage(text),
        () => {},
      );
      return;
    }
    if (data instanceof ArrayBuffer) {
      this._handleMessage(new TextDecoder().decode(data));
      return;
    }
    if (ArrayBuffer.isView(data)) {
      this._handleMessage(new TextDecoder().decode(data));
      return;
    }
    this._handleMessage(String(data));
  }

  _handleMessage(text) {
    let message;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (message.id !== undefined) {
      const entry = this.pending.get(message.id);
      if (!entry) return;
      this.pending.delete(message.id);
      clearTimeout(entry.timer);
      if (message.error) {
        const code = message.error.code !== undefined ? ` (code ${message.error.code})` : '';
        const data = message.error.data ? ` — ${message.error.data}` : '';
        const error = new Error(`${entry.method}: ${message.error.message || 'CDP error'}${code}${data}`);
        error.cdpError = message.error;
        entry.reject(error);
      } else {
        entry.resolve(message.result ?? {});
      }
      return;
    }
    if (message.method) {
      const handlers = this.handlers.get(message.method);
      if (!handlers) return;
      for (const handler of [...handlers]) {
        try {
          handler(message.params ?? {}, message.sessionId ?? null, message);
        } catch (err) {
          this.lastHandlerError = err;
        }
      }
    }
  }

  _onClose(reason) {
    if (this.closed) return;
    this.closed = true;
    this.closeReason = reason;
    for (const entry of this.pending.values()) {
      clearTimeout(entry.timer);
      this.pending.clear();
      entry.reject(new Error(`${entry.method} failed: ${reason}`));
    }
    const closers = [...this.closeHandlers];
    this.closeHandlers.clear();
    for (const handler of closers) {
      try {
        handler(reason);
      } catch {
        /* ignore */
      }
    }
  }

  send(method, params = {}, { sessionId = null, timeoutMs = 30000 } = {}) {
    if (this.closed) {
      return Promise.reject(new Error(`Cannot send ${method}: CDP connection is closed (${this.closeReason || 'closed'})`));
    }
    const id = ++this.nextId;
    const message = { id, method, params };
    if (sessionId) message.sessionId = sessionId;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (!this.pending.has(id)) return;
        this.pending.delete(id);
        reject(new Error(`CDP timeout after ${timeoutMs} ms waiting for ${method}${sessionId ? ` (session ${sessionId})` : ''}`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      try {
        this.ws.send(JSON.stringify(message));
      } catch (err) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error(`Failed to send ${method}: ${err.message}`));
      }
    });
  }

  on(method, handler) {
    let set = this.handlers.get(method);
    if (!set) {
      set = new Set();
      this.handlers.set(method, set);
    }
    set.add(handler);
    return () => {
      const current = this.handlers.get(method);
      if (!current) return;
      current.delete(handler);
      if (!current.size) this.handlers.delete(method);
    };
  }

  onClose(handler) {
    if (this.closed) {
      queueMicrotask(() => handler(this.closeReason));
      return () => {};
    }
    this.closeHandlers.add(handler);
    return () => this.closeHandlers.delete(handler);
  }

  _waitForEvent(method, { sessionId = null, predicate = null, timeoutMs = 30000, label = method } = {}) {
    let offEvent = () => {};
    let offClose = () => {};
    let timer = null;
    let settled = false;
    let cancel = () => {};
    const promise = new Promise((resolve, reject) => {
      const finish = (fn, value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        offEvent();
        offClose();
        fn(value);
      };
      offEvent = this.on(method, (params, eventSessionId, raw) => {
        if (sessionId && eventSessionId !== sessionId) return;
        if (predicate) {
          let matches = false;
          try {
            matches = Boolean(predicate(params, raw));
          } catch {
            matches = false;
          }
          if (!matches) return;
        }
        finish(resolve, params);
      });
      offClose = this.onClose((reason) => finish(reject, new Error(`${label} failed: ${reason}`)));
      timer = setTimeout(() => finish(reject, new Error(`Timed out after ${timeoutMs} ms waiting for ${label}`)), timeoutMs);
      cancel = () => finish(reject, new Error(`Cancelled while waiting for ${label}`));
    });
    // Cancellation should not surface as an unhandled rejection when the caller discards the promise.
    promise.catch(() => {});
    return { promise, cancel };
  }

  close() {
    if (this.closed) return;
    try {
      this.ws.close();
    } catch {
      /* ignore */
    }
    this._onClose('Connection closed by harness');
  }
}

// ---------------------------------------------------------------------------
// Page wrapper
// ---------------------------------------------------------------------------

export class CdpPage {
  constructor(connection, sessionId, targetId, { width = 1280, height = 800 } = {}) {
    this.connection = connection;
    this.sessionId = sessionId;
    this.targetId = targetId;
    this.viewportSize = { width, height };
    this.consoleMessages = [];
    this.exceptions = [];
    this.logEntries = [];
    this.events = [];
    this._off = [];
    this._closed = false;
  }

  async _initialize({ width, height }) {
    const listen = (method, handler) => {
      const off = this.connection.on(method, (params, eventSessionId) => {
        if (eventSessionId !== this.sessionId) return;
        handler(params);
      });
      this._off.push(off);
    };

    listen('Runtime.consoleAPICalled', (params) => {
      const args = (params.args ?? []).map(formatRemoteObject);
      const frame = params.stackTrace?.callFrames?.[0];
      const record = {
        type: params.type || 'log',
        text: args.join(' '),
        args,
        timestamp: params.timestamp ?? null,
        url: frame?.url ?? null,
        line: frame?.lineNumber !== undefined ? frame.lineNumber + 1 : null,
      };
      this.consoleMessages.push(record);
      this.events.push({ kind: 'console', ...record });
    });

    listen('Runtime.exceptionThrown', (params) => {
      const details = params.exceptionDetails ?? {};
      const frame = details.stackTrace?.callFrames?.[0];
      const record = {
        text: describeException(details),
        rawText: details.text ?? '',
        url: details.url || frame?.url || null,
        line: details.lineNumber !== undefined ? details.lineNumber + 1 : null,
        column: details.columnNumber !== undefined ? details.columnNumber + 1 : null,
        timestamp: params.timestamp ?? null,
      };
      this.exceptions.push(record);
      this.events.push({ kind: 'exception', ...record });
    });

    listen('Log.entryAdded', (params) => {
      const entry = params.entry ?? {};
      const record = {
        level: entry.level || 'info',
        source: entry.source || 'other',
        text: entry.text || '',
        url: entry.url || null,
        line: entry.lineNumber !== undefined ? entry.lineNumber + 1 : null,
        timestamp: entry.timestamp ?? null,
      };
      this.logEntries.push(record);
      this.events.push({ kind: 'log', ...record });
    });

    await Promise.all([
      this.send('Page.enable'),
      this.send('Runtime.enable'),
      this.send('Log.enable'),
      this.send('DOM.enable'),
    ]);
    await this.viewport(width, height);
    await this.send('Page.bringToFront', {}, { timeoutMs: 5000 }).catch(() => {});
  }

  send(method, params = {}, options = {}) {
    return this.connection.send(method, params, { sessionId: this.sessionId, ...options });
  }

  _evaluateRaw(expression, { awaitPromise = true, returnByValue = true, timeoutMs = 30000 } = {}) {
    return this.send(
      'Runtime.evaluate',
      {
        expression,
        awaitPromise,
        returnByValue,
        userGesture: true,
      },
      { timeoutMs },
    );
  }

  // ----- console / error collection -----

  /**
   * Returns collected failures: uncaught exceptions, console.error/console.assert calls and Log errors.
   * Benign favicon 404s and JavaScript Log entries that merely duplicate an exception are filtered out.
   */
  errors() {
    const out = [];
    const exceptionHeads = new Set();
    const seenText = new Set();

    for (const entry of this.exceptions) {
      const head = errorHeadline(entry.text);
      if (exceptionHeads.has(head) && seenText.has(normalizeErrorText(entry.text))) continue;
      exceptionHeads.add(head);
      seenText.add(normalizeErrorText(entry.text));
      out.push({
        kind: 'exception',
        text: entry.text,
        url: entry.url,
        line: entry.line,
        column: entry.column,
      });
    }

    for (const message of this.consoleMessages) {
      if (message.type !== 'error' && message.type !== 'assert') continue;
      const key = normalizeErrorText(message.text);
      if (seenText.has(key)) continue;
      seenText.add(key);
      out.push({
        kind: 'console',
        type: message.type,
        text: message.text,
        url: message.url,
        line: message.line,
      });
    }

    for (const entry of this.logEntries) {
      if (entry.level !== 'error') continue;
      if (isBenignLogError(entry)) continue;
      const key = normalizeErrorText(entry.text);
      if (entry.source === 'javascript' && (exceptionHeads.has(errorHeadline(entry.text)) || seenText.has(key))) continue;
      if (seenText.has(key)) continue;
      seenText.add(key);
      out.push({
        kind: 'log',
        source: entry.source,
        text: entry.text,
        url: entry.url,
        line: entry.line,
      });
    }

    return out;
  }

  /** Clears all collected console messages, exceptions, log entries and events. */
  clearErrors() {
    this.consoleMessages.length = 0;
    this.exceptions.length = 0;
    this.logEntries.length = 0;
    this.events.length = 0;
  }

  // ----- navigation & evaluation -----

  async navigate(url, { timeoutMs = 30000, waitForLoad = true } = {}) {
    const load = waitForLoad
      ? this.connection._waitForEvent('Page.loadEventFired', {
          sessionId: this.sessionId,
          timeoutMs,
          label: `page load event for ${url}`,
        })
      : null;
    let result;
    try {
      result = await this.send('Page.navigate', { url }, { timeoutMs });
    } catch (err) {
      load?.cancel();
      throw err;
    }
    if (result.errorText) {
      load?.cancel();
      throw new Error(`Navigation to ${url} failed: ${result.errorText}`);
    }
    if (load) await load.promise;
    return { url, frameId: result.frameId ?? null, loaderId: result.loaderId ?? null };
  }

  /**
   * Evaluates an expression or a zero-argument function in the page.
   * Strings can be normal expressions; functions are stringified and invoked in the page (no closures).
   * Throws if the page throws.
   */
  async eval(expressionOrFn, { awaitPromise = true, returnByValue = true, timeoutMs = 30000 } = {}) {
    const expression = toExpression(expressionOrFn);
    const response = await this._evaluateRaw(expression, { awaitPromise, returnByValue, timeoutMs });
    if (response.exceptionDetails) {
      const error = new Error(`Page eval failed: ${firstLine(describeException(response.exceptionDetails))}`);
      error.exceptionDetails = response.exceptionDetails;
      throw error;
    }
    if (!returnByValue) return response.result;
    return remoteToValue(response.result);
  }

  /** Like eval(), explicitly requesting a JSON-serializable value. */
  async evaluateJSON(expressionOrFn, options = {}) {
    return await this.eval(expressionOrFn, { awaitPromise: true, returnByValue: true, ...options });
  }

  /**
   * Polls the expression/function until it returns a truthy value or the timeout elapses.
   * Evaluation errors while the page is loading are treated as "not ready yet".
   */
  async waitFor(expressionOrFn, timeoutMs = 15000, options = {}) {
    if (timeoutMs && typeof timeoutMs === 'object') {
      options = timeoutMs;
      timeoutMs = options.timeoutMs ?? 15000;
    }
    const { intervalMs = 100, label = null } = options;
    const expression = toExpression(expressionOrFn);
    const display = label || truncate(expression.replace(/\s+/g, ' '), 160);
    if (this._closed) throw new Error(`waitFor "${display}" failed: page is closed`);
    const deadline = Date.now() + timeoutMs;
    let lastValue;
    let lastError = null;

    while (true) {
      let response = null;
      try {
        response = await this._evaluateRaw(expression, {
          awaitPromise: true,
          returnByValue: true,
          timeoutMs: Math.max(1000, Math.min(10000, timeoutMs)),
        });
      } catch (err) {
        if (this._closed) throw new Error(`waitFor "${display}" aborted: page closed (${firstLine(err.message)})`);
        lastError = err;
      }
      if (response) {
        if (response.exceptionDetails) {
          lastError = new Error(firstLine(describeException(response.exceptionDetails)));
          lastValue = undefined;
        } else {
          const value = remoteToValue(response.result);
          lastError = null;
          if (value) return value;
          lastValue = value;
        }
      }
      if (Date.now() >= deadline) {
        let detail = '';
        if (lastError) {
          detail = `; last error: ${truncate(firstLine(lastError.message), 200)}`;
        } else if (lastValue !== undefined) {
          let rendered;
          try {
            rendered = JSON.stringify(lastValue);
          } catch {
            rendered = String(lastValue);
          }
          detail = `; last value: ${truncate(rendered ?? String(lastValue), 160)}`;
        }
        throw new Error(`waitFor timed out after ${timeoutMs} ms: ${display}${detail}`);
      }
      await sleep(intervalMs);
    }
  }

  async waitForSelector(selector, timeoutMs = 10000) {
    const sel = JSON.stringify(String(selector));
    return await this.waitFor(
      `(() => { const el = document.querySelector(${sel}); if (!el) return false; const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden'; })()`,
      timeoutMs,
      { label: `selector ${selector} visible` },
    );
  }

  // ----- DOM interaction -----

  async _prepareElement(selector) {
    const sel = JSON.stringify(String(selector));
    return await this.eval(`(() => {
      const el = document.querySelector(${sel});
      if (!el) return { found: false };
      if (typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      const visible = r.width > 0 && r.height > 0 && cs.display !== 'none' && cs.visibility !== 'hidden';
      return {
        found: true,
        x: r.x,
        y: r.y,
        width: r.width,
        height: r.height,
        visible,
        disabled: Boolean(el.disabled),
        tag: el.tagName.toLowerCase(),
      };
    })()`);
  }

  async _elementCenter(selector, info) {
    const sel = String(selector);
    const inside = (x, y) =>
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      x >= info.x - 1 &&
      x <= info.x + info.width + 1 &&
      y >= info.y - 1 &&
      y <= info.y + info.height + 1;
    try {
      const { root } = await this.send('DOM.getDocument', { depth: 0 });
      const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector: sel });
      if (nodeId) {
        const { model } = await this.send('DOM.getBoxModel', { nodeId });
        const quad = model?.border;
        if (quad && quad.length === 8) {
          // Center of a parallelogram = average of its four corners.
          const x = (quad[0] + quad[2] + quad[4] + quad[6]) / 4;
          const y = (quad[1] + quad[3] + quad[5] + quad[7]) / 4;
          if (inside(x, y)) return { x, y };
        }
      }
    } catch {
      /* fall back to the DOM rect center below */
    }
    const rect = await this.eval(
      `(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`,
    );
    if (!rect) throw new Error(`Element ${JSON.stringify(sel)} disappeared before it could be clicked`);
    return rect;
  }

  /** Real mouse click at the element's box-model center (pointerdown/up, mousedown/up, click all fire). */
  async click(selector, { button = 'left', modifiers = 0, timeoutMs = 5000, delayMs = 25 } = {}) {
    if (!(button in BUTTON_MASK)) throw new Error(`click: unknown mouse button "${button}"`);
    const mods = normalizeModifiers(modifiers);
    const info = await this._prepareElement(selector);
    if (!info.found) throw new Error(`click: no element matches selector ${JSON.stringify(selector)}`);
    if (!info.visible) {
      throw new Error(`click: element ${JSON.stringify(selector)} is not visible (${info.width}x${info.height}, display/visibility hidden or zero size)`);
    }
    const point = await this._elementCenter(selector, info);
    const vp = this.viewportSize;
    if (point.x < 0 || point.y < 0 || point.x > vp.width || point.y > vp.height) {
      throw new Error(
        `click: element ${JSON.stringify(selector)} center (${point.x.toFixed(1)}, ${point.y.toFixed(1)}) is outside the ${vp.width}x${vp.height} viewport`,
      );
    }
    const buttons = BUTTON_MASK[button];
    await this.send(
      'Input.dispatchMouseEvent',
      { type: 'mouseMoved', x: point.x, y: point.y, button: 'none', buttons: 0, modifiers: mods },
      { timeoutMs },
    );
    await sleep(delayMs);
    await this.send(
      'Input.dispatchMouseEvent',
      { type: 'mousePressed', x: point.x, y: point.y, button, buttons, clickCount: 1, modifiers: mods },
      { timeoutMs },
    );
    await sleep(delayMs);
    await this.send(
      'Input.dispatchMouseEvent',
      { type: 'mouseReleased', x: point.x, y: point.y, button, buttons: 0, clickCount: 1, modifiers: mods },
      { timeoutMs },
    );
    await sleep(delayMs);
    return { x: point.x, y: point.y, button, disabled: info.disabled };
  }

  /**
   * Sets an input/textarea/select value using the native setter and dispatches bubbling `input` + `change` events.
   * Works for range sliders, selects, number/text inputs and checkboxes.
   */
  async fill(selector, value) {
    const script = `(() => {
      const selector = ${JSON.stringify(String(selector))};
      const value = ${JSON.stringify(value)};
      const el = document.querySelector(selector);
      if (!el) throw new Error('no element matches selector ' + selector);
      const tag = el.tagName.toLowerCase();
      const type = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'select') {
        const next = String(value);
        const options = Array.from(el.options).map((o) => o.value);
        if (!options.includes(next)) {
          throw new Error('select ' + selector + ' has no option ' + JSON.stringify(next) + ' (options: ' + options.join(', ') + ')');
        }
        el.focus?.();
        el.value = next;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { tag, type, value: el.value, label: el.selectedOptions?.[0]?.textContent?.trim() ?? '' };
      }
      if (tag !== 'input' && tag !== 'textarea') {
        throw new Error('fill: ' + selector + ' is not an input, textarea or select (got <' + tag + '>)');
      }
      if (type === 'file') throw new Error('fill: use setFileInput() for <input type=file>');
      if (type === 'checkbox' || type === 'radio') {
        el.focus?.();
        el.checked = Boolean(value);
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        return { tag, type, checked: el.checked, value: el.value };
      }
      el.focus?.();
      const proto = tag === 'textarea' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
      if (setter) setter.call(el, String(value));
      else el.value = String(value);
      el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
      return { tag, type, value: el.value };
    })()`;
    return await this.eval(script);
  }

  /** Alias of fill(): sets value + dispatches input/change. */
  async setValue(selector, value) {
    return await this.fill(selector, value);
  }

  /** Sets files on a file input (fires input/change as the browser does). */
  async setFileInput(selector, files) {
    const list = (Array.isArray(files) ? files : [files]).map((file) => path.resolve(String(file)));
    for (const file of list) {
      if (!existsSync(file)) throw new Error(`setFileInput: file not found: ${file}`);
    }
    const { root } = await this.send('DOM.getDocument', { depth: 0 });
    const { nodeId } = await this.send('DOM.querySelector', { nodeId: root.nodeId, selector: String(selector) });
    if (!nodeId) throw new Error(`setFileInput: no element matches selector ${JSON.stringify(selector)}`);
    await this.send('DOM.setFileInputFiles', { files: list, nodeId });
    return list;
  }

  async text(selector) {
    const sel = JSON.stringify(String(selector));
    return await this.eval(`(() => { const el = document.querySelector(${sel}); return el ? (el.textContent ?? '').trim() : null; })()`);
  }

  // ----- keyboard / mouse / wheel -----

  async _sendKeyEvent(type, spec) {
    const params = {
      type,
      key: spec.key,
      code: spec.code,
      windowsVirtualKeyCode: spec.keyCode,
      nativeVirtualKeyCode: spec.keyCode,
      modifiers: spec.modifiers,
      autoRepeat: false,
      location: 0,
      isKeypad: false,
    };
    if (type === 'keyDown' || type === 'rawKeyDown') {
      if (spec.text) {
        params.text = spec.text;
        params.unmodifiedText = spec.text;
      }
    }
    await this.send('Input.dispatchKeyEvent', params);
  }

  _resolveKey(key, code = null, options = {}) {
    if (code && typeof code === 'object') {
      options = code;
      code = null;
    }
    const mods = normalizeModifiers(options.modifiers);
    let spec;
    if (SPECIAL_KEYS[key]) {
      spec = { ...SPECIAL_KEYS[key] };
      if (code) spec.code = code;
    } else if (code) {
      spec = { key, code, keyCode: keyCodeFor(code, key) };
    } else if (/^Key[A-Z]$/.test(key)) {
      const letter = key.slice(3);
      spec = { code: key, key: letter.toLowerCase(), keyCode: letter.charCodeAt(0), text: letter.toLowerCase() };
    } else if (/^Digit[0-9]$/.test(key)) {
      const digit = key.slice(5);
      spec = { code: key, key: digit, keyCode: 48 + Number(digit), text: digit };
    } else if (key.length === 1) {
      const upper = key.toUpperCase();
      spec = {
        code: /[A-Z]/.test(upper) ? `Key${upper}` : /[0-9]/.test(key) ? `Digit${key}` : '',
        key,
        keyCode: upper.charCodeAt(0),
        text: key,
      };
    } else {
      spec = { code: key, key, keyCode: 0 };
    }
    if (options.keyCode !== undefined) spec.keyCode = options.keyCode;
    if (options.text !== undefined) spec.text = options.text;
    // Ctrl/Meta/Alt combinations are shortcuts, not text entry.
    if (mods & (MODIFIERS.Control | MODIFIERS.Meta | MODIFIERS.Alt)) spec.text = '';
    return {
      key: spec.key ?? key,
      code: spec.code ?? '',
      keyCode: spec.keyCode ?? 0,
      text: spec.text ?? '',
      modifiers: mods,
    };
  }

  /** Presses and holds a key (use keyUp to release it). */
  async keyDown(key, code = null, options = {}) {
    const spec = this._resolveKey(key, code, options);
    await this._sendKeyEvent(spec.text ? 'keyDown' : 'rawKeyDown', spec);
    return spec;
  }

  /** Releases a key previously pressed with keyDown or press. */
  async keyUp(key, code = null, options = {}) {
    const spec = this._resolveKey(key, code, options);
    await this._sendKeyEvent('keyUp', spec);
    return spec;
  }

  /**
   * Presses and releases a key. Examples:
   *   press('Enter')
   *   press('KeyW')                       // hold-less press of W (code KeyW, key w)
   *   press('s', 'KeyS', { modifiers: 2 }) // Ctrl+S  (modifiers may be a bitmask, "Ctrl", ["Shift"])
   */
  async press(key, code = null, options = {}) {
    if (code && typeof code === 'object') {
      options = code;
      code = null;
    }
    const delayMs = options.delayMs ?? 25;
    const spec = this._resolveKey(key, code, options);
    await this._sendKeyEvent(spec.text ? 'keyDown' : 'rawKeyDown', spec);
    await sleep(delayMs);
    await this._sendKeyEvent('keyUp', spec);
    await sleep(Math.min(delayMs, 15));
    return spec;
  }

  /** Drags the mouse with intermediate mouseMoved steps so pointermove/drag handlers run. */
  async drag(fromX, fromY, toX, toY, { steps = 12, button = 'left', modifiers = 0, delayMs = 16 } = {}) {
    if (!(button in BUTTON_MASK)) throw new Error(`drag: unknown mouse button "${button}"`);
    const mods = normalizeModifiers(modifiers);
    const buttons = BUTTON_MASK[button];
    const count = Math.max(1, Math.floor(steps));
    const move = async (type, x, y, extra = {}) => {
      await this.send('Input.dispatchMouseEvent', { type, x, y, modifiers: mods, ...extra });
    };
    await move('mouseMoved', fromX, fromY, { button: 'none', buttons: 0 });
    await sleep(delayMs);
    await move('mousePressed', fromX, fromY, { button, buttons, clickCount: 1 });
    await sleep(delayMs);
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      const x = fromX + (toX - fromX) * t;
      const y = fromY + (toY - fromY) * t;
      await move('mouseMoved', x, y, { button, buttons });
      await sleep(delayMs);
    }
    await move('mouseReleased', toX, toY, { button, buttons: 0, clickCount: 1 });
    await sleep(delayMs);
    return { from: [fromX, fromY], to: [toX, toY], steps: count, button };
  }

  /** Dispatches a mouse wheel event at (x, y) or the viewport center. */
  async wheel(deltaY, { deltaX = 0, x = null, y = null, modifiers = 0 } = {}) {
    const mods = normalizeModifiers(modifiers);
    const vp = this.viewportSize;
    const px = x ?? vp.width / 2;
    const py = y ?? vp.height / 2;
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: px,
      y: py,
      button: 'none',
      buttons: 0,
      modifiers: mods,
    });
    await this.send('Input.dispatchMouseEvent', {
      type: 'mouseWheel',
      x: px,
      y: py,
      deltaX,
      deltaY,
      modifiers: mods,
    });
    return { x: px, y: py, deltaX, deltaY };
  }

  // ----- rendering / misc -----

  /** Captures a PNG screenshot, optionally to disk. Returns {path, bytes, width, height, ms}. */
  async screenshot(filePath = null, { clip = null, format = 'png', quality = undefined, captureBeyondViewport = false } = {}) {
    const started = Date.now();
    const params = { format, fromSurface: true, captureBeyondViewport };
    if (clip) params.clip = { scale: 1, ...clip };
    if (quality !== undefined) params.quality = quality;
    const { data } = await this.send('Page.captureScreenshot', params, { timeoutMs: 30000 });
    const buffer = Buffer.from(data, 'base64');
    const info = { bytes: buffer.length, format };
    if (format === 'png' && buffer.length > 24) {
      info.width = buffer.readUInt32BE(16);
      info.height = buffer.readUInt32BE(20);
    }
    if (!filePath) return { ...info, data, ms: Date.now() - started };
    const absolute = path.resolve(String(filePath));
    mkdirSync(path.dirname(absolute), { recursive: true });
    writeFileSync(absolute, buffer);
    return { ...info, path: absolute, ms: Date.now() - started };
  }

  /** Resizes the emulated viewport (CSS pixels). */
  async viewport(width, height, { deviceScaleFactor = 1, mobile = false } = {}) {
    const w = Math.round(Number(width));
    const h = Math.round(Number(height));
    if (!(w > 0) || !(h > 0)) throw new Error(`viewport: invalid size ${width}x${height}`);
    await this.send('Emulation.setDeviceMetricsOverride', {
      width: w,
      height: h,
      deviceScaleFactor,
      mobile,
    });
    this.viewportSize = { width: w, height: h };
    return this.viewportSize;
  }

  async wait(ms) {
    await sleep(ms);
  }

  async close() {
    if (this._closed) return;
    this._closed = true;
    for (const off of this._off.splice(0)) {
      try {
        off();
      } catch {
        /* ignore */
      }
    }
    try {
      await this.connection.send('Target.closeTarget', { targetId: this.targetId }, { timeoutMs: 1500 });
    } catch {
      /* ignore */
    }
    try {
      await this.connection.send('Target.detachFromTarget', { sessionId: this.sessionId }, { timeoutMs: 1000 });
    } catch {
      /* ignore */
    }
  }
}

const SPECIAL_KEYS = {
  Enter: { code: 'Enter', keyCode: 13, text: '\r' },
  Escape: { code: 'Escape', keyCode: 27 },
  Tab: { code: 'Tab', keyCode: 9 },
  Backspace: { code: 'Backspace', keyCode: 8 },
  Delete: { code: 'Delete', keyCode: 46 },
  Insert: { code: 'Insert', keyCode: 45 },
  Home: { code: 'Home', keyCode: 36 },
  End: { code: 'End', keyCode: 35 },
  PageUp: { code: 'PageUp', keyCode: 33 },
  PageDown: { code: 'PageDown', keyCode: 34 },
  ArrowUp: { code: 'ArrowUp', keyCode: 38 },
  ArrowDown: { code: 'ArrowDown', keyCode: 40 },
  ArrowLeft: { code: 'ArrowLeft', keyCode: 37 },
  ArrowRight: { code: 'ArrowRight', keyCode: 39 },
  Space: { code: 'Space', key: ' ', keyCode: 32, text: ' ' },
  ' ': { code: 'Space', key: ' ', keyCode: 32, text: ' ' },
  Shift: { code: 'ShiftLeft', key: 'Shift', keyCode: 16 },
  ShiftLeft: { code: 'ShiftLeft', key: 'Shift', keyCode: 16 },
  Control: { code: 'ControlLeft', key: 'Control', keyCode: 17 },
  ControlLeft: { code: 'ControlLeft', key: 'Control', keyCode: 17 },
  Alt: { code: 'AltLeft', key: 'Alt', keyCode: 18 },
  AltLeft: { code: 'AltLeft', key: 'Alt', keyCode: 18 },
  Meta: { code: 'MetaLeft', key: 'Meta', keyCode: 91 },
  MetaLeft: { code: 'MetaLeft', key: 'Meta', keyCode: 91 },
};
for (let i = 1; i <= 12; i++) SPECIAL_KEYS[`F${i}`] = { code: `F${i}`, keyCode: 111 + i };

function keyCodeFor(code, key) {
  if (/^Key[A-Z]$/.test(code)) return code.charCodeAt(3);
  if (/^Digit[0-9]$/.test(code)) return 48 + Number(code.slice(5));
  if (typeof key === 'string' && key.length === 1) return key.toUpperCase().charCodeAt(0);
  return 0;
}

// ---------------------------------------------------------------------------
// Browser (one spawned Chrome process + one browser-level CDP WebSocket)
// ---------------------------------------------------------------------------

export function resolveChromePath(explicit = null) {
  const candidates = [];
  if (explicit) candidates.push(explicit);
  if (process.env.LP_CHROME) candidates.push(process.env.LP_CHROME);
  if (process.env.CHROME_PATH) candidates.push(process.env.CHROME_PATH);
  if (process.platform === 'win32') {
    candidates.push(
      'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
      'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
      process.env.LOCALAPPDATA ? path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
    );
  } else if (process.platform === 'darwin') {
    candidates.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
  } else {
    candidates.push(
      '/usr/bin/google-chrome',
      '/usr/bin/google-chrome-stable',
      '/usr/bin/chromium',
      '/usr/bin/chromium-browser',
    );
  }
  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) return candidate;
  }
  throw new Error(
    `Chrome executable not found. Tried: ${candidates.filter(Boolean).join(', ')}. ` +
      'Set LP_CHROME to the full path of chrome.exe (or pass { chromePath }).',
  );
}

export class Browser {
  constructor({ child, connection, userDataDir, ownsProfile, wsUrl, width, height, startUrl, versionInfo, onProcessExit }) {
    this.child = child;
    this.connection = connection;
    this.userDataDir = userDataDir;
    this.ownsProfile = ownsProfile;
    this.wsUrl = wsUrl;
    this.width = width;
    this.height = height;
    this._startUrl = startUrl;
    this.versionInfo = versionInfo;
    this._onProcessExit = onProcessExit;
    this._attachedTargets = new Set();
    this._closed = false;
    this._closePromise = null;
  }

  /** Creates (or reuses the initial) page target, attaches a flattened session and enables Page/Runtime/Log/DOM. */
  async newPage({ url = null, width = null, height = null, attachExisting = true, timeoutMs = 30000 } = {}) {
    if (this._closed) throw new Error('Browser is closed');
    const w = width ?? this.width;
    const h = height ?? this.height;
    let targetId = null;
    if (attachExisting) {
      try {
        const { targetInfos } = await this.connection.send('Target.getTargets');
        const reusable = targetInfos.find(
          (target) =>
            target.type === 'page' &&
            !this._attachedTargets.has(target.targetId) &&
            (target.url === 'about:blank' ||
              /^chrome:\/\/newtab/.test(target.url || '') ||
              (this._attachedTargets.size === 0 && target.url === this._startUrl)),
        );
        if (reusable) targetId = reusable.targetId;
      } catch {
        /* fall through to Target.createTarget */
      }
    }
    if (!targetId) {
      const created = await this.connection.send('Target.createTarget', { url: 'about:blank' });
      targetId = created.targetId;
    }
    const { sessionId } = await this.connection.send('Target.attachToTarget', { targetId, flatten: true });
    this._attachedTargets.add(targetId);
    const page = new CdpPage(this.connection, sessionId, targetId, { width: w, height: h });
    await page._initialize({ width: w, height: h });
    if (url) await page.navigate(url, { timeoutMs });
    return page;
  }

  /** Lists page targets known to Chrome. */
  async pages() {
    const { targetInfos } = await this.connection.send('Target.getTargets');
    return targetInfos.filter((target) => target.type === 'page').map((t) => ({ targetId: t.targetId, url: t.url, title: t.title }));
  }

  async close() {
    if (this._closePromise) return this._closePromise;
    this._closePromise = this._closeInternal();
    return this._closePromise;
  }

  async _closeInternal() {
    this._closed = true;
    try {
      await this.connection.send('Browser.close', {}, { timeoutMs: 1500 });
    } catch {
      /* Chrome may drop the socket before replying; that is normal during shutdown */
    }
    try {
      this.connection.close();
    } catch {
      /* ignore */
    }
    const exited = await waitForExit(this.child, 2500);
    if (!exited) {
      killProcessTree(this.child.pid);
      await waitForExit(this.child, 2000);
    }
    if (this._onProcessExit) {
      try {
        process.off('exit', this._onProcessExit);
      } catch {
        /* ignore */
      }
    }
    if (this.ownsProfile) {
      try {
        rmSync(this.userDataDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
      } catch {
        /* Windows may briefly hold profile locks; leaving the temp dir is harmless */
      }
    }
  }
}

/**
 * Launches headless Chrome with a fresh profile and a browser-level CDP connection.
 * Always call `await browser.close()` (or use withBrowserPage) so the spawned process tree and profile are cleaned up.
 */
export async function launchBrowser(options = {}) {
  const {
    chromePath = null,
    headless = true,
    width = 1280,
    height = 800,
    startUrl = 'about:blank',
    userDataDir = null,
    extraArgs = [],
    launchTimeoutMs = 20000,
    verbose = false,
    tmpDir = QA_TMP_DIR,
  } = options;

  const exe = resolveChromePath(chromePath);
  ensureDir(tmpDir);
  const ownsProfile = !userDataDir;
  const profileDir = userDataDir || mkdtempSync(path.join(tmpDir, 'chrome-profile-'));
  ensureDir(profileDir);

  const args = [];
  if (headless) args.push('--headless=new');
  args.push(
    '--remote-debugging-port=0',
    `--user-data-dir=${profileDir}`,
    `--window-size=${width},${height}`,
    '--enable-unsafe-swiftshader',
    '--use-angle=swiftshader',
    '--ignore-gpu-blocklist',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--hide-scrollbars',
    '--mute-audio',
    '--disable-background-timer-throttling',
    '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows',
    ...extraArgs,
    startUrl,
  );

  let child;
  try {
    child = spawn(exe, args, {
      stdio: ['ignore', 'ignore', 'pipe'],
      windowsHide: true,
      detached: process.platform !== 'win32',
    });
  } catch (err) {
    if (ownsProfile) {
      try {
        rmSync(profileDir, { recursive: true, force: true });
      } catch {
        /* ignore */
      }
    }
    throw new Error(`Could not launch Chrome (${exe}): ${err.message}`);
  }

  let stderr = '';
  let exited = false;
  let exitInfo = null;
  let spawnError = null;
  child.on('error', (err) => {
    spawnError = err;
  });
  child.on('exit', (code, signal) => {
    exited = true;
    exitInfo = { code, signal };
  });
  child.stderr?.on('data', (chunk) => {
    stderr = (stderr + chunk.toString()).slice(-16384);
    if (verbose) process.stderr.write(chunk);
  });

  const onProcessExit = () => {
    if (!processExited(child) && child.pid) killProcessTree(child.pid);
  };
  process.once('exit', onProcessExit);

  const fail = (message) => {
    process.off('exit', onProcessExit);
    killProcessTree(child.pid);
    if (ownsProfile) {
      try {
        rmSync(profileDir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 });
      } catch {
        /* ignore */
      }
    }
    return new Error(message);
  };

  let wsUrl = null;
  const deadline = Date.now() + launchTimeoutMs;
  while (Date.now() < deadline) {
    if (spawnError) throw fail(`Failed to start Chrome (${exe}): ${spawnError.message}`);
    const stderrMatch = stderr.match(/DevTools listening on (ws:\/\/[^\s]+)/);
    if (stderrMatch) {
      wsUrl = stderrMatch[1];
      break;
    }
    const activePortFile = path.join(profileDir, 'DevToolsActivePort');
    if (existsSync(activePortFile)) {
      try {
        const lines = readFileSync(activePortFile, 'utf8')
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter(Boolean);
        if (lines.length >= 2 && Number(lines[0]) > 0) {
          const port = Number(lines[0]);
          const wsPath = lines[1].startsWith('/') ? lines[1] : `/${lines[1]}`;
          wsUrl = `ws://127.0.0.1:${port}${wsPath}`;
          break;
        }
      } catch {
        /* Chrome may still be writing the file */
      }
    }
    if (exited) {
      throw fail(
        `Chrome exited before DevTools became ready (code ${exitInfo?.code}, signal ${exitInfo?.signal ?? 'none'}).` +
          (stderr.trim() ? `\nChrome stderr:\n${stderr.trim().slice(-2000)}` : ''),
      );
    }
    await sleep(50);
  }
  if (!wsUrl) {
    throw fail(
      `Timed out after ${launchTimeoutMs} ms waiting for Chrome DevTools (${exe}).` +
        (stderr.trim() ? `\nChrome stderr:\n${stderr.trim().slice(-2000)}` : ''),
    );
  }

  let connection = null;
  let lastConnectError = null;
  const connectDeadline = Date.now() + 8000;
  while (true) {
    try {
      connection = await CdpConnection.connect(wsUrl, { timeoutMs: Math.max(1000, connectDeadline - Date.now()) });
      break;
    } catch (err) {
      lastConnectError = err;
      if (exited || Date.now() >= connectDeadline) break;
      await sleep(100);
    }
  }
  if (!connection) {
    throw fail(`Could not connect to Chrome DevTools at ${wsUrl}: ${lastConnectError?.message || 'unknown error'}`);
  }

  let versionInfo = null;
  try {
    versionInfo = await connection.send('Browser.getVersion', {}, { timeoutMs: 5000 });
  } catch {
    /* informational only */
  }

  return new Browser({
    child,
    connection,
    userDataDir: profileDir,
    ownsProfile,
    wsUrl,
    width,
    height,
    startUrl,
    versionInfo,
    onProcessExit,
  });
}

/** Convenience wrapper: launch a browser + page, run fn(page, browser), always clean up. */
export async function withBrowserPage(fn, { browser: browserOptions = {}, page: pageOptions = {} } = {}) {
  const browser = await launchBrowser(browserOptions);
  try {
    const page = await browser.newPage(pageOptions);
    return await fn(page, browser);
  } finally {
    await browser.close();
  }
}
