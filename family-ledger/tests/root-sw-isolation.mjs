import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { launchBrowser, sleep, ROOT } from './helpers.mjs';

/* 回归测试：厂记（根应用）的 Service Worker 不能拦截同一域名下的家账本 / 车间记工 */
const REPO = path.resolve(ROOT, '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
let down = false;
const server = http.createServer(function (req, res) {
  if (down) { if (req.socket) req.socket.destroy(); return; }
  try {
    const p = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
    let file = path.resolve(REPO, p.replace(/^\/+/, ''));
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!file.startsWith(REPO) || !fs.existsSync(file)) { res.writeHead(404); res.end('Not found'); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  } catch (err) { res.writeHead(500); res.end(String(err)); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = 'http://127.0.0.1:' + server.address().port + '/';
const b = await launchBrowser();
let passed = 0;
const failed = [];
function check(cond, name) { if (cond) { passed += 1; console.log('PASS  ' + name); } else { failed.push(name); console.log('FAIL  ' + name); } }
try {
  await b.setViewport(390, 844, true, 2);
  await b.goto(base + '?visit=1');
  await b.waitFor("document.readyState === 'complete'", 8000, 'root load');
  await b.eval("navigator.serviceWorker.register('sw.js').then(function (r) { return r.scope; })", true);
  await b.waitFor("!!navigator.serviceWorker.controller", 10000, 'root sw control');
  await b.goto(base + '?visit=2');
  await sleep(500);
  check((await b.eval("document.title")) === '代加工账本', '厂记首页正常打开并由自己的 Service Worker 控制');
  const cacheNames = await b.eval("caches.keys()", true);
  check(cacheNames.indexOf('factory-contract-v1-offline-3') >= 0, '厂记启用新缓存 factory-contract-v1-offline-3');
  check(cacheNames.every(function (k) { return k.indexOf('factory-contract-') !== 0 || k === 'factory-contract-v1-offline-3'; }), '厂记清理了自己的旧缓存');

  // 断网（服务器不可达）：厂记自己仍可离线打开
  down = true;
  await sleep(200);
  await b.send('Page.navigate', { url: base + '?offline=1' });
  await sleep(1500);
  check((await b.eval("document.title")) === '代加工账本', '断网时厂记自己的页面仍可离线打开');

  // 同一浏览器、同一目录下首次打开家账本（家账本尚未安装过自己的 SW）
  const nav = await b.send('Page.navigate', { url: base + 'family-ledger/?first-offline=' + Date.now() });
  await sleep(1500);
  let familyOffline = { title: '', href: '', errorText: nav.errorText || '' };
  try {
    familyOffline.title = await b.eval("document.title");
    familyOffline.href = await b.eval("location.href");
  } catch (err) { familyOffline.evalError = String(err).slice(0, 120); }
  console.log('FIRST_OFFLINE', JSON.stringify(familyOffline));
  check(familyOffline.title !== '代加工账本', '断网时厂记 SW 不会把家账本链接替换成厂记页面');
  check(!!familyOffline.errorText || /^chrome-error:/.test(familyOffline.href) || familyOffline.href.indexOf('family-ledger/') < 0, '断网首次打开家账本时走正常网络请求（不会错误显示其他应用）');

  // 网络恢复：打开家账本，家账本自己的 Service Worker 接管
  down = false;
  await b.goto(base + 'family-ledger/index.html?online=1');
  await b.waitFor("document.querySelector('.hero-amount')", 8000, 'family home');
  check((await b.eval("document.title")) === '总览 · 家账本', '网络恢复后家账本正常打开');
  await b.waitFor("!!navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL.indexOf('/family-ledger/sw.js') >= 0", 10000, 'family sw control');
  check(true, '家账本自己的 Service Worker 接管页面（作用域 /family-ledger/）');
  await sleep(500);

  // 断网后家账本仍可离线使用
  down = true;
  await sleep(200);
  await b.goto(base + 'family-ledger/index.html?offline=2');
  await b.waitFor("document.querySelector('.hero-amount')", 8000, 'family offline home');
  check((await b.eval("document.title")) === '总览 · 家账本', '断网后家账本仍可离线打开');
  down = false;

  const errs = b.errors.filter(function (e) { return !/favicon|ERR_CONNECTION|Failed to load resource/.test(e); });
  check(errs.length === 0, '隔离测试无运行错误 ' + JSON.stringify(errs).slice(0, 200));
  console.log('ROOT_SW_ISOLATION passed=' + passed + ' failed=' + failed.length + ' failedList=' + JSON.stringify(failed));
  if (failed.length) process.exitCode = 1;
} catch (err) {
  console.error('ROOT_SW_ISOLATION_CRASH', err && err.stack ? err.stack : err);
  process.exitCode = 2;
} finally {
  try { server.close(); } catch (err) { /* ignore */ }
  await b.close();
}
