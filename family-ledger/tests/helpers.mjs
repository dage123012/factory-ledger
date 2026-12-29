import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SHOTS = path.join(ROOT, 'tests', 'screenshots');
const CHROME = process.env.CHROME_PATH || 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.csv': 'text/csv; charset=utf-8'
};

export function sleep(ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); }

export function startServer() {
  const server = http.createServer(function (req, res) {
    try {
      const urlPath = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      let rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      const file = path.resolve(ROOT, rel);
      if (!file.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }
      if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('Not found'); return; }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch (err) {
      res.writeHead(500); res.end(String(err));
    }
  });
  return new Promise(function (resolve) {
    server.listen(0, '127.0.0.1', function () {
      resolve({ server: server, port: server.address().port, base: 'http://127.0.0.1:' + server.address().port + '/' });
    });
  });
}

export class BrowserSession {
  constructor(ws, proc, profile, extra) {
    this.ws = ws; this.proc = proc; this.profile = profile; this.seq = 1;
    this.pending = new Map(); this.listeners = new Map(); this.errors = [];
    Object.assign(this, extra || {});
    ws.addEventListener('message', (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (err) { return; }
      if (msg.id) {
        const p = this.pending.get(msg.id);
        if (!p) return;
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else p.resolve(msg.result);
      } else if (msg.method) {
        const list = this.listeners.get(msg.method);
        if (list) list.slice().forEach(function (fn) { fn(msg.params); });
        if (msg.method === 'Runtime.exceptionThrown') {
          const d = msg.params.exceptionDetails;
          this.errors.push('EXCEPTION: ' + (d.exception && d.exception.description ? d.exception.description : d.text));
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          this.errors.push('CONSOLE ERROR: ' + msg.params.args.map(function (a) { return a.value !== undefined ? String(a.value) : (a.description || ''); }).join(' '));
        } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
          if (!/favicon/.test(msg.params.entry.text || '')) this.errors.push('LOG ERROR: ' + msg.params.entry.text);
        }
      }
    });
  }

  send(method, params) {
    return new Promise((resolve, reject) => {
      const id = this.seq++;
      this.pending.set(id, { resolve: resolve, reject: reject });
      this.ws.send(JSON.stringify({ id: id, method: method, params: params || {} }));
    });
  }

  on(method, fn) { if (!this.listeners.has(method)) this.listeners.set(method, []); this.listeners.get(method).push(fn); }
  once(method) {
    return new Promise((resolve) => {
      const fn = (params) => { const list = this.listeners.get(method) || []; this.listeners.set(method, list.filter(function (f) { return f !== fn; })); resolve(params); };
      this.on(method, fn);
    });
  }

  async eval(expression, awaitPromise) {
    const res = await this.send('Runtime.evaluate', { expression: expression, returnByValue: true, awaitPromise: !!awaitPromise });
    if (res.exceptionDetails) {
      const d = res.exceptionDetails;
      throw new Error('Eval failed: ' + (d.exception && d.exception.description ? d.exception.description : d.text) + '\nExpr: ' + expression.slice(0, 400));
    }
    return res.result ? res.result.value : undefined;
  }

  async waitFor(expr, timeout, label) {
    const limit = timeout || 7000;
    const start = Date.now();
    let last;
    while (Date.now() - start < limit) {
      try {
        last = await this.eval('!!(' + expr + ')');
        if (last) return true;
      } catch (err) { last = err.message; }
      await sleep(90);
    }
    throw new Error('waitFor timeout [' + (label || expr) + '] last=' + String(last));
  }

  async goto(url) {
    this.lastNav = this.once('Page.loadEventFired');
    await this.send('Page.navigate', { url: url });
    await Promise.race([this.lastNav, sleep(700)]);
    await sleep(150);
  }

  async goHash(hash) {
    await this.eval('location.hash = ' + JSON.stringify(hash));
    await sleep(280);
  }

  async click(selector) {
    return this.eval('(function(){var el=document.querySelector(' + JSON.stringify(selector) + ');if(!el)throw new Error("missing "+' + JSON.stringify(selector) + ');el.click();return true;})()');
  }

  async clickText(selector, text) {
    return this.eval('(function(){var nodes=Array.from(document.querySelectorAll(' + JSON.stringify(selector) + '));var el=nodes.find(function(n){return (n.textContent||"").indexOf(' + JSON.stringify(text) + ')>=0;});if(!el)throw new Error("missing text "+' + JSON.stringify(text) + ');el.click();return true;})()');
  }

  async text(selector) {
    return this.eval('(function(){var el=document.querySelector(' + JSON.stringify(selector) + ');return el?el.textContent.trim():null;})()');
  }

  async screenshot(filename, fullPage, dir) {
    const outDir = dir || SHOTS;
    fs.mkdirSync(outDir, { recursive: true });
    const params = { format: 'png', fromSurface: true, captureBeyondViewport: !!fullPage };
    if (fullPage) {
      const m = await this.send('Page.getLayoutMetrics');
      const s = m.cssContentSize || m.contentSize;
      params.clip = { x: 0, y: 0, width: s.width, height: s.height, scale: 1 };
    }
    const shot = await this.send('Page.captureScreenshot', params);
    const file = path.join(outDir, filename);
    fs.writeFileSync(file, Buffer.from(shot.data, 'base64'));
    return file;
  }

  async setViewport(width, height, mobile, dsf) {
    await this.send('Emulation.setDeviceMetricsOverride', { width: width, height: height, deviceScaleFactor: dsf || 1, mobile: !!mobile });
  }

  async pressKey(key, code, keyCode, text) {
    const base = { key: key, code: code || key, windowsVirtualKeyCode: keyCode || 0, nativeVirtualKeyCode: keyCode || 0 };
    if (text !== undefined) base.text = text;
    await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, base));
    await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyUp' }, base));
  }

  async typeDigits(str) {
    for (const ch of String(str)) {
      const code = ch === '.' ? 'Period' : 'Digit' + ch;
      const vk = ch === '.' ? 190 : ch.charCodeAt(0);
      await this.pressKey(ch, code, vk, ch);
    }
  }

  async close() {
    try { await Promise.race([this.send('Browser.close'), sleep(1500)]); } catch (err) { /* ignore */ }
    try { this.ws.close(); } catch (err) { /* ignore */ }
    await sleep(300);
    try {
      if (this.proc && !this.proc.killed) this.proc.kill();
    } catch (err) { /* ignore */ }
    await sleep(300);
    try { if (this.profile) fs.rmSync(this.profile, { recursive: true, force: true }); } catch (err) { /* ignore */ }
  }
}

export async function launchBrowser(extraFlags) {
  const port = 9320 + Math.floor(Math.random() * 500);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'family-ledger-chrome-'));
  const args = [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run', '--no-default-browser-check',
    '--remote-debugging-port=' + port, '--user-data-dir=' + profile, '--window-size=1440,960',
    '--force-device-scale-factor=1', 'about:blank'
  ].concat(extraFlags || []);
  const proc = spawn(CHROME, args, { stdio: 'ignore' });
  let targets = null;
  for (let i = 0; i < 80; i++) {
    try {
      const res = await fetch('http://127.0.0.1:' + port + '/json/list');
      const list = await res.json();
      const page = list.find(function (t) { return t.type === 'page'; });
      if (page && page.webSocketDebuggerUrl) { targets = page; break; }
    } catch (err) { /* retry */ }
    await sleep(150);
  }
  if (!targets) {
    try { proc.kill(); } catch (err) { /* ignore */ }
    throw new Error('Chrome did not start remote debugging on port ' + port);
  }
  const ws = new WebSocket(targets.webSocketDebuggerUrl);
  await new Promise(function (resolve, reject) {
    ws.addEventListener('open', resolve, { once: true });
    ws.addEventListener('error', function (e) { reject(new Error('WebSocket error')); }, { once: true });
  });
  const session = new BrowserSession(ws, proc, profile, { port: port });
  await session.send('Page.enable');
  await session.send('Runtime.enable');
  await session.send('Log.enable');
  await session.send('Network.enable');
  return session;
}
