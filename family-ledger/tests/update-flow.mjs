import { startServer, launchBrowser, sleep, ROOT } from './helpers.mjs';
import fs from 'node:fs';
import path from 'node:path';

const appPath = path.join(ROOT, 'app.js');
const verPath = path.join(ROOT, 'version.json');
const appOrig = fs.readFileSync(appPath, 'utf8');
const verOrig = fs.readFileSync(verPath, 'utf8');
const { server, base } = await startServer();
const b = await launchBrowser();
let passed = 0;
const failed = [];
function check(cond, name) { if (cond) { passed += 1; console.log('PASS  ' + name); } else { failed.push(name); console.log('FAIL  ' + name); } }
try {
  await b.setViewport(900, 880, false, 1);
  await b.goto(base + 'index.html');
  await b.waitFor("document.querySelector('.hero-amount')", 8000, 'home');
  await b.eval("navigator.serviceWorker.ready.then(function(){ return true; })", true);
  await b.waitFor("!!navigator.serviceWorker.controller", 6000, 'sw controller');
  check((await b.eval("APP_VERSION")) === '1.1.1', '当前为 v1.1.1');

  await b.goHash('#/settings');
  await b.waitFor("document.querySelector('#checkUpdateBtn')", 4000, 'settings');
  check((await b.text('#currentVersionText')) === 'v1.1.1', '设置页显示当前版本 v1.1.1');
  check((await b.text('#checkUpdateBtnText')) === '检查更新', '存在检查更新按钮');

  await b.click('[data-action="check-update"]');
  await b.waitFor("document.getElementById('updateStatus').textContent.indexOf('已经是最新版本') >= 0", 7000, 'latest message');
  check((await b.text('#updateStatus')).indexOf('v1.1.1') >= 0, '线上同版本时提示已是最新');
  check((await b.eval("document.getElementById('checkUpdateBtn').disabled")) === false, '检查完成后按钮恢复可点');
  check((await b.eval('location.search')).indexOf('updated=') < 0, '无更新时不会刷新页面');

  // 模拟线上发布 v1.2.0：版本号 + 应用版本一起前进
  if (appOrig.indexOf("const APP_VERSION = '1.1.1';") < 0) throw new Error('APP_VERSION anchor not found');
  fs.writeFileSync(verPath, JSON.stringify({ version: '1.2.0', releasedAt: '2026-12-30' }, null, 2) + '\n', 'utf8');
  fs.writeFileSync(appPath, appOrig.replace("const APP_VERSION = '1.1.1';", "const APP_VERSION = '1.2.0';"), 'utf8');

  await b.click('[data-action="check-update"]');
  await b.waitFor("APP_VERSION === '1.2.0' && document.querySelector('#currentVersionText') && document.querySelector('#currentVersionText').textContent === 'v1.2.0'", 15000, 'updated page');
  await sleep(250);
  check((await b.eval('location.search')).indexOf('updated=') >= 0, '更新后带着新参数重新载入');
  check((await b.text('#currentVersionText')) === 'v1.2.0', '重新载入后版本号变为 v1.2.0');
  check((await b.text('.toast-msg')) === '已更新到 v1.2.0', '更新成功提示已更新到 v1.2.0');
  check((await b.eval("sessionStorage.getItem('family-ledger-update-target')")) === null, '更新标记已清理');
  check((await b.eval("ui.route")) === 'settings', '更新后仍停留在设置页');
  check((await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).records.length")) === 120, '更新后本机账目仍在');

  await b.click('[data-action="check-update"]');
  await b.waitFor("document.getElementById('updateStatus').textContent.indexOf('v1.2.0') >= 0 && document.getElementById('updateStatus').textContent.indexOf('已经是最新版本') >= 0", 7000, 'latest after update');
  check(true, '更新后再次检查提示已是最新');
  const errs = b.errors.filter(function (e) { return !/favicon/.test(e); });
  check(errs.length === 0, '检查更新流程无运行错误 ' + JSON.stringify(errs));
} catch (err) {
  failed.push('EXCEPTION: ' + (err && err.message ? err.message : String(err)));
  console.log('UPDATE_FLOW_ERROR', err && err.stack ? err.stack : err);
  console.log('BROWSER_ERRORS', JSON.stringify(b.errors));
} finally {
  fs.writeFileSync(appPath, appOrig, 'utf8');
  fs.writeFileSync(verPath, verOrig, 'utf8');
  await b.close();
  server.close();
}
console.log('UPDATE_FLOW passed=' + passed + ' failed=' + failed.length);
if (failed.length) { for (const f of failed) console.log('  FAILED: ' + f); process.exitCode = 1; }
