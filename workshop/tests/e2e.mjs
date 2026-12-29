// 可选的浏览器端到端检查：需要本机安装 Chrome / Edge，不依赖第三方包。
// 运行：node tests/e2e.mjs
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const shotDir = path.join(__dirname, 'shots');
fs.mkdirSync(shotDir, { recursive: true });
const chromeCandidates = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
].filter(Boolean);
const chromePath = chromeCandidates.find(p => fs.existsSync(p));
if (!chromePath) { console.error('找不到 Chrome 或 Edge，请设置 CHROME_PATH 后重试。'); process.exit(2); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const port = 9400 + Math.floor(Math.random() * 400);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'cj-workshop-e2e-'));
const chrome = spawn(chromePath, [
  '--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions',
  `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, '--window-size=1180,820', 'about:blank'
], { stdio: 'ignore' });

async function getJson(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}
async function waitForDebug() {
  const end = Date.now() + 15000;
  while (Date.now() < end) {
    try { return await getJson(`http://127.0.0.1:${port}/json/list`); } catch (err) { await sleep(200); }
  }
  throw new Error('Chrome 调试端口没有打开');
}

let ws, seq = 0;
let serverRef = null;
const pending = new Map();
const problems = [];
function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const res = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (res.exceptionDetails) throw new Error('页面脚本报错：' + (res.exceptionDetails.exception?.description || res.exceptionDetails.text));
  return res.result.value;
}
async function waitFor(expression, label, timeout = 6000) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try { last = await evaluate(expression); if (last) return last; } catch (err) { last = err.message; }
    await sleep(80);
  }
  throw new Error('等待超时：' + label + '（最后结果：' + JSON.stringify(last) + '）');
}
async function click(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error('找不到可点击元素：' + selector);
  await sleep(60);
}
async function fill(selector, value) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.focus(); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); return true; })()`);
  if (!ok) throw new Error('找不到输入框：' + selector);
}
async function submit(selector) {
  const ok = await evaluate(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return false; el.click(); return true; })()`);
  if (!ok) throw new Error('找不到提交按钮：' + selector);
  await sleep(120);
}
async function viewport(width, height) {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(100);
}
async function shot(name) {
  await sleep(160);
  const layout = await evaluate(`(() => {
    const small = [];
    for (const el of document.querySelectorAll('button, a[href], input:not([type="hidden"]), select, textarea, [role="button"]')) {
      if (el.disabled || el.closest('[hidden]')) continue;
      const s = getComputedStyle(el); const r = el.getBoundingClientRect();
      if (s.display === 'none' || s.visibility === 'hidden' || r.width === 0 || r.height === 0) continue;
      if (r.width < 43.5 || r.height < 43.5) {
        const label = el.id ? '#' + el.id : el.getAttribute('data-action') ? '[' + el.getAttribute('data-action') + ']' : el.getAttribute('data-tab') ? '[tab=' + el.getAttribute('data-tab') + ']' : el.tagName.toLowerCase() + ':' + el.textContent.trim().slice(0, 10);
        small.push(label + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
      }
    }
    return { overflowX: document.documentElement.scrollWidth - window.innerWidth, small: [...new Set(small)] };
  })()`);
  if (layout.overflowX > 1) throw new Error(name + ' 横向溢出 ' + layout.overflowX + 'px');
  if (layout.small.length) throw new Error(name + ' 触控区不足 44px：' + layout.small.join('，'));
  const res = await send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  const file = path.join(shotDir, name + '.png');
  fs.writeFileSync(file, Buffer.from(res.data, 'base64'));
  console.log('  截图 ' + path.relative(root, file));
}
function assert(cond, message) { if (!cond) throw new Error('断言失败：' + message); }
let passed = 0;
function step(name) { passed += 1; console.log('  ok  ' + name); }

try {
  const tabs = await waitForDebug();
  const tab = tabs.find(t => t.type === 'page');
  ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = evt => {
    const msg = JSON.parse(evt.data);
    if (msg.id && pending.has(msg.id)) {
      const p = pending.get(msg.id); pending.delete(msg.id);
      if (msg.error) p.reject(new Error(msg.error.message)); else p.resolve(msg.result);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      problems.push('脚本异常：' + (msg.params.exceptionDetails.exception?.description || msg.params.exceptionDetails.text));
    } else if (msg.method === 'Log.entryAdded' && msg.params.entry.level === 'error') {
      problems.push('控制台错误：' + msg.params.entry.text);
    }
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await viewport(1180, 820);
  // 用脚本内的临时静态服务器，
  const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };
  const server = http.createServer((req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const rel = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
      const file = path.resolve(root, rel);
      if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('not found'); return; }
      res.writeHead(200, { 'Content-Type': mime[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      fs.createReadStream(file).pipe(res);
    } catch (err) { res.writeHead(500); res.end('error'); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${server.address().port}/index.html?strict-auth=1`;
  serverRef = server;
  await send('Page.navigate', { url });
  await sleep(400);

  // 1. 员工首页（无登录）：只看今日件数，点自己名字记工
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-card').length === 6`, '员工记工首页');
  assert(await evaluate(`document.querySelector('#home h1').textContent === '今天记工'`), '首页标题应为今天记工');
  assert(!(await evaluate(`document.querySelector('#home').innerText`)).includes('¥'), '员工首页不应显示工钱');
  await shot('00-home-1180x820');
  await viewport(820, 1180);
  await shot('00-home-820x1180');
  await viewport(1180, 820);
  await click('.staff-card[data-id="w6"]');
  await waitFor(`!!document.querySelector('#staffSaveBtn') && document.querySelectorAll('.staff-proc').length === 8`, '员工记工单');
  await click('.staff-proc[data-id="p4"]');
  await click('.staff-keypad .key[data-key="1"]');
  await click('.staff-keypad .key[data-key="5"]');
  assert((await evaluate(`document.querySelector('#staffTotal').innerText`)).includes('¥18.00'), '员工记工预览应显示 15 × 1.2 = 18 元');
  await shot('00-staff-entry-1180x820');
  await click('#staffSaveBtn');
  await waitFor(`!!document.querySelector('.staff-success')`, '员工保存成功');
  const staffRecord = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.slice(-1)[0]`);
  assert(staffRecord.workerId === 'w6' && staffRecord.processId === 'p4' && staffRecord.qty === 15 && staffRecord.amount === 18 && staffRecord.source === 'employee', '员工自报记录应保存数量、金额和来源');
  await shot('00-staff-saved-1180x820');
  await viewport(820, 1180);
  await shot('00-staff-saved-820x1180');
  await viewport(1180, 820);
  await click('[data-action="staff-summary"]');
  await waitFor(`!!document.querySelector('#overlay .staff-summary-grid')`, '员工个人汇总');
  const staffSummaryText = await evaluate(`document.querySelector('#overlay .modal').innerText`);
  assert(staffSummaryText.includes('周姐') && staffSummaryText.includes('本月工钱'), '个人汇总应显示员工本人的本月工钱');
  await click('#overlay [data-modal="close"]');
  await click('[data-action="staff-again"]');
  await click('.staff-proc[data-id="p4"]');
  await click('.staff-keypad .key[data-key="5"]');
  await click('#staffSaveBtn');
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '员工重复工序确认');
  await click('#overlay [data-modal="confirm"]');
  await waitFor(`!!document.querySelector('.staff-success')`, '员工重复工序保存成功');
  const staffRecords = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.filter(r => r.workerId === 'w6' && r.processId === 'p4' && r.source === 'employee').map(r => r.qty)`);
  assert(staffRecords.length === 2 && staffRecords.includes(15) && staffRecords.includes(5), '员工重复确认后应追加第二笔自报记录');
  await click('[data-action="staff-next"]');
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-card').length === 6`, '换人回到首页');
  assert((await evaluate(`document.querySelector('.staff-card[data-id="w6"]').innerText`)).includes('36 件'), '首页应只显示今日完成件数（16 + 15 + 5 = 36）');
  step('无登录员工首页与自助记工');
  await click('.home-update[data-action="check-update"]');
  await waitFor(`document.querySelector('#toast').innerText.includes('已经是最新版本')`, '首页检查更新提示');
  step('首页右上角可检查更新');

  // 2. 首次设置管理员
  await click('[data-action="open-admin"]');
  await waitFor(`!!document.querySelector('#authWorkshop') && !document.querySelector('#auth').hidden`, '首次设置页面');
  assert(await evaluate(`document.querySelector('#auth h2').textContent === '设置管理员'`), '首次打开应显示设置管理员');
  await shot('00-setup-1180x820');
  await viewport(820, 1180);
  await shot('00-setup-820x1180');
  await viewport(1180, 820);
  await click('#authSubmit');
  assert((await evaluate(`document.querySelector('#authError').textContent`)).includes('车间名称') === false, '车间名称有默认值，应先提示密码');
  await fill('#authWorkshop', '测试座椅厂');
  await fill('#authUser', 'admin');
  await fill('#authPassword', 'pass1234');
  await fill('#authConfirm', 'different');
  await click('#authSubmit');
  assert((await evaluate(`document.querySelector('#authError').textContent`)).includes('不一样'), '两次密码不一致应提示');
  await fill('#authConfirm', 'pass1234');
  await click('#authSubmit');
  await waitFor(`!document.querySelector('#app').hidden && document.querySelector('#view .work-panel')`, '设置成功后进入记工页');
  assert((await evaluate(`document.querySelectorAll('.process-tile').length`)) === 8, '示例应有 8 道工序');
  assert((await evaluate(`document.querySelectorAll('.worker-choice').length`)) === 6, '示例应有 6 位员工');
  assert(await evaluate(`!!document.querySelector('.demo-note')`), '示例数据应有提示条');
  step('首次设置管理员并进入示例车间');
  await shot('01-entry-1180x820');
  assert((await evaluate(`document.querySelector('.side-btn[data-tab="data"] span').textContent`)) === '设置', '导航里的「数据」应改为「设置」');
  assert(await evaluate(`!document.querySelector('.side-update')`), '管理页左下角不应再有检查更新按钮');
  step('管理导航「数据」已改为「设置」');

  // 2. 记工：多选、工钱预览、追加确认、撤销
  const beforeCount = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.length`);
  await click('.process-tile[data-id="p4"]');
  await click('.worker-choice[data-id="w1"]');
  await click('.worker-choice[data-id="w3"]');
  await click('.key[data-key="1"]');
  await click('.key[data-key="5"]');
  await click('#saveWorkBtn');
  await waitFor(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.length === ${beforeCount + 2}`, '保存两笔记工');
  // 今天示例里没有打磨 p4，所以应当直接保存，不应出现重复确认；如果出现弹层则是错误
  const modalText = await evaluate(`document.querySelector('#overlay').hidden ? '' : document.querySelector('#overlay').innerText`);
  assert(!modalText, '首次记打磨不应出现重复确认弹层，实际：' + modalText);
  const afterSave = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records`);
  assert(afterSave.length === beforeCount + 2, '保存后应新增两笔记工');
  assert(afterSave.filter(r => r.date === '2026-12-29' && r.processId === 'p4' && (r.workerId === 'w1' || r.workerId === 'w3')).every(r => r.qty === 15 && r.rate === 1.2 && r.amount === 18), '新记工金额应为 15 × 1.2 = 18');
  const toastText = await evaluate(`document.querySelector('#toast').innerText`);
  assert(toastText.includes('¥36.00') && toastText.includes('撤销'), '提示应显示合计 36 元并带撤销');
  await click('#toastAction');
  await sleep(120);
  const afterUndo = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.length`);
  assert(afterUndo === beforeCount, '撤销后应回到保存前的笔数');
  step('多选两人记工、自动算钱、撤销');
  await evaluate(`document.querySelector('.date-pill[data-action="open-date"]').click()`);
  await waitFor(`!!document.querySelector('#datePick')`, '日期弹层');
  await click('#overlay [data-modal="close"]');

  // 重复追加：示例里 w2 今天已有焊接 p3 24 件
  await click('.process-tile[data-id="p3"]');
  await click('.worker-choice[data-id="w2"]');
  await click('.quick-btn[data-n="10"]');
  await click('#saveWorkBtn');
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '重复记工确认');
  assert((await evaluate(`document.querySelector('#overlay .modal').innerText`)).includes('今天已经记过这道工序'), '重复记工应提示');
  await click('#overlay [data-modal="confirm"]');
  await sleep(120);
  const afterDup = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records`);
  assert(afterDup.length === beforeCount + 1, '确认追加后应新增一笔');
  assert(afterDup[afterDup.length - 1].qty === 10 && afterDup[afterDup.length - 1].workerId === 'w2', '追加的数量和员工应正确');
  step('同一天同一工序重复记工时确认追加');
  await click('#toastAction');

  // 3. 汇总页
  await click('.side-btn[data-tab="summary"]');
  await waitFor(`!!document.querySelector('.worker-layout')`, '汇总页');
  assert((await evaluate(`document.querySelectorAll('.worker-list-item').length`)) === 6, '汇总应有 6 位员工');
  const sum1 = await evaluate(`document.querySelector('.worker-total').innerText`);
  assert(/^¥/.test(sum1), '个人工钱应带 ¥');
  assert((await evaluate(`document.querySelector('.stats-grid').innerText`)).includes('员工自报 2 笔'), '管理员汇总应显示员工自报笔数');
  await evaluate(`document.querySelector('.worker-list-item[data-id="w6"]').click()`);
  await sleep(80);
  assert((await evaluate(`document.querySelector('.worker-detail').innerText`)).includes('员工自报'), '员工自报记录在管理员汇总里应有标记');
  await shot('02-summary-1180x820');
  // 点选第二位员工
  await evaluate(`document.querySelectorAll('.worker-list-item')[1].click()`);
  await sleep(80);
  assert((await evaluate(`document.querySelector('.worker-total').innerText`)) !== '', '切换员工后应显示个人工钱');
  step('月度汇总与员工切换');
  await click('.side-btn[data-tab="entry"]');

  // 4. 员工 / 工序管理
  await click('.side-btn[data-tab="workers"]');
  await waitFor(`!!document.querySelector('.master-grid')`, '员工页');
  await click('#topbar [data-action="add-worker"]');
  await waitFor(`!!document.querySelector('#workerName')`, '添加员工弹层');
  await fill('#workerName', '小王');
  await fill('#workerTeam', '质检组');
  await submit('#workerForm button[type="submit"]');
  await sleep(120);
  assert(await evaluate(`!!document.querySelector('#overlay').hidden`), '添加员工后弹层应关闭');
  assert((await evaluate(`document.querySelectorAll('.master-grid .card-row').length`)) === 7, '添加后应有 7 位员工');
  await shot('03-workers-1180x820');
  await evaluate(`document.querySelector('.card-row [data-action="edit-worker"][data-id]').click()`);
  await waitFor(`!!document.querySelector('#workerForm')`, '编辑员工弹层');
  assert((await evaluate(`!!document.querySelector('#workerForm [data-modal="close"]')`)), '编辑弹层应有取消按钮');
  await fill('#workerName', '张三丰');
  await submit('#workerForm button[type="submit"]');
  await sleep(100);
  assert((await evaluate(`document.querySelector('#view').innerText`)).includes('张三丰'), '员工改名后应显示新名字');
  step('添加、编辑员工');
  await click('.side-btn[data-tab="rates"]');
  await waitFor(`!!document.querySelector('.master-grid')`, '工序页');
  await click('#topbar [data-action="add-process"]');
  await waitFor(`!!document.querySelector('#processName')`, '添加工序弹层');
  await fill('#processName', '质检');
  await fill('#processRate', '0.35');
  await submit('#processForm button[type="submit"]');
  await sleep(120);
  assert((await evaluate(`document.querySelectorAll('.master-grid .card-row').length`)) === 9, '添加后应有 9 道工序');
  await shot('04-rates-1180x820');
  // 改工价：p1 下料从 0.8 改为 1.00，选择「只改以后」
  const oldP1 = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.filter(r=>r.processId==='p1')[0].rate`);
  await evaluate(`document.querySelector('.card-row [data-action="edit-process"][data-id="p1"]').click()`);
  await waitFor(`!!document.querySelector('#processRate')`, '编辑工序弹层');
  await fill('#processRate', '1');
  await submit('#processForm button[type="submit"]');
  await waitFor(`!!document.querySelector('#overlay [data-modal="rate-future"]')`, '改工价历史选择');
  await click('#overlay [data-modal="rate-future"]');
  await sleep(120);
  const p1data = await evaluate(`(() => { const d=JSON.parse(localStorage.getItem('cj-workshop-data-v1')); return { rate: d.processes.find(p=>p.id==='p1').rate, oldRate: d.records.filter(r=>r.processId==='p1')[0].rate }; })()`);
  assert(p1data.rate === 1, '工序新工价应为 1');
  assert(p1data.oldRate === oldP1, '只改以后时旧记录工价应保持');
  // 改历史：把 p1 改回 0.8 并选择连历史一起重算
  await evaluate(`document.querySelector('.card-row [data-action="edit-process"][data-id="p1"]').click()`);
  await waitFor(`!!document.querySelector('#processRate')`, '再次编辑工序');
  await fill('#processRate', '0.8');
  await submit('#processForm button[type="submit"]');
  await waitFor(`!!document.querySelector('#overlay [data-modal="rate-history"]')`, '重算历史选择');
  await click('#overlay [data-modal="rate-history"]');
  await sleep(120);
  const allP1 = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.filter(r=>r.processId==='p1')`);
  assert(allP1.every(r => r.rate === 0.8 && r.amount === Math.round(r.qty * 0.8 * 100) / 100), '连历史一起重算应更新所有 p1 旧记录');
  step('添加工序、改工价「只改以后」与「连历史重算」');

  // 5. 数据页 / 修改密码 / 无限次错误登录
  await click('.side-btn[data-tab="data"]');
  await waitFor(`!!document.querySelector('#passwordForm')`, '数据设置页');
  await shot('05-data-1180x820');
  await fill('#curPassword', 'wrong-old');
  await fill('#newPassword', 'newpass1');
  await fill('#confirmPassword', 'newpass1');
  await submit('#passwordForm button[type="submit"]');
  await waitFor(`document.querySelector('#passwordError').textContent.includes('当前密码不对')`, '当前密码错误提示');
  await fill('#curPassword', 'pass1234');
  await submit('#passwordForm button[type="submit"]');
  await waitFor(`document.querySelector('#toast').innerText.includes('登录密码已修改')`, '密码修改成功提示');
  await click('.side-lock[data-action="lock"]');
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-card').length >= 7`, '退出管理后回到员工首页');
  assert(!(await evaluate(`document.querySelector('#home').innerText`)).includes('¥'), '退出管理后的员工首页仍不应显示工钱');
  await click('[data-action="open-admin"]');
  await waitFor(`!document.querySelector('#auth').hidden && !!document.querySelector('#authUser')`, '管理员登录页');
  assert((await evaluate(`document.querySelector('#auth h2').textContent`)) === '管理员登录', '从管理员入口进入应为登录页');
  await shot('00-login-1180x820');
  await viewport(820, 1180);
  await shot('00-login-820x1180');
  await viewport(1180, 820);
  for (let i = 1; i <= 7; i++) {
    await fill('#authUser', 'admin');
    await fill('#authPassword', 'wrongpass' + i);
    await click('#authSubmit');
    await waitFor(`document.querySelector('#authError').textContent.includes('可以继续重试')`, '第 ' + i + ' 次错误登录');
    assert(await evaluate(`!document.querySelector('#authForm').hidden && !!document.querySelector('#authSubmit') && !document.querySelector('#authSubmit').disabled`), '错误后仍可继续登录');
  }
  await fill('#authUser', 'admin');
  await fill('#authPassword', 'pass1234');
  await click('#authSubmit');
  await waitFor(`document.querySelector('#authError').textContent.includes('可以继续重试')`, '旧密码应失效');
  await fill('#authPassword', 'newpass1');
  await click('#authSubmit');
  await waitFor(`!document.querySelector('#app').hidden && !!document.querySelector('#view .work-panel')`, '新密码登录成功');
  step('修改密码、锁定后错误登录 7 次仍可继续、新密码登录');

  // 6. 清空示例并开始真实使用
  await click('.side-btn[data-tab="entry"]');
  await waitFor(`!!document.querySelector('.demo-note')`, '示例提示条');
  await click('.demo-note [data-action="clear-demo"]');
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '清空示例确认');
  await click('#overlay [data-modal="confirm"]');
  await sleep(150);
  const cleared = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1'))`);
  assert(cleared.workers.length === 0 && cleared.processes.length === 0 && cleared.records.length === 0, '清空示例后员工、工序、记工都应为空');
  assert(cleared.workshop === '测试座椅厂' && cleared.demo === false, '清空示例应保留车间名称并退出示例状态');
  assert((await evaluate(`document.querySelectorAll('.setup-inline').length`)) === 2, '空员工、空工序应有下一步引导');
  step('清空示例并进入空白车间引导');
  // 从空状态建立自己的数据
  // 当前在记工页且员工为空：使用引导里的「添加员工」
  await click('.setup-inline [data-action="add-worker"]');
  await waitFor(`!!document.querySelector('#workerName')`, '空状态添加员工');
  await fill('#workerName', '小王');
  await fill('#workerTeam', '组装组');
  await submit('#workerForm button[type="submit"]');
  await sleep(120);
  await click('.setup-inline [data-action="add-process"]');
  await waitFor(`!!document.querySelector('#processName')`, '空状态添加工序');
  await fill('#processName', '组装');
  await fill('#processRate', '2');
  await submit('#processForm button[type="submit"]');
  await sleep(120);
  await click('.process-tile[data-id]');
  await click('.worker-choice[data-id]');
  await click('.key[data-key="1"]');
  await click('.key[data-key="5"]');
  await click('#saveWorkBtn');
  await sleep(150);
  const real = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1'))`);
  assert(real.records.length === 1 && real.records[0].qty === 15 && real.records[0].rate === 2 && real.records[0].amount === 30, '空白车间记第一笔 15 件×2 元=30 元');
  step('空白车间添加员工、工序并记第一笔工');
  await shot('06-entry-empty-to-real-1180x820');
  await viewport(820, 1180);
  await shot('07-entry-real-820x1180');
  await click('.side-btn[data-tab="summary"]');
  await waitFor(`!!document.querySelector('.worker-layout')`, '真实数据汇总');
  assert((await evaluate(`document.querySelector('.day-hero-amount, .stat-card.gold b').innerText`)).length > 0, '应有汇总金额');
  assert((await evaluate(`document.querySelector('.stat-card.gold b').innerText`)) === '¥30.00', '汇总金额应为 30 元');
  await shot('08-summary-real-820x1180');
  await viewport(1180, 820);
  await shot('09-summary-real-1180x820');
  // 编辑单笔记工：改成 20 件
  await evaluate(`document.querySelector('.detail-record-list .log-row').click()`);
  await waitFor(`!!document.querySelector('#editQty')`, '修改记工弹层');
  await fill('#editQty', '20');
  await submit('#recordEditForm button[type="submit"]');
  await sleep(120);
  assert((await evaluate(`document.querySelector('.stat-card.gold b').innerText`)) === '¥40.00', '改数量为 20 后汇总应为 40 元');
  step('修改单笔记工数量并重新汇总');
  // 删除单笔记工
  await evaluate(`document.querySelector('.detail-record-list .log-row').click()`);
  await waitFor(`!!document.querySelector('#editQty')`, '再次修改记工弹层');
  await click('#overlay [data-modal="delete-record"]');
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '删除记工确认');
  await click('#overlay [data-modal="confirm"]');
  await sleep(120);
  assert((await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).records.length`)) === 0, '删除后记工应为 0 笔');
  assert((await evaluate(`document.querySelector('#view').innerText`)).includes('还没有记工'), '删除后应显示空状态');
  step('删除单笔记工并回到空状态');
  // 导出提示（真实数据为空时不导出；重新记一笔再测导出）
  await click('.side-btn[data-tab="entry"]');
  await waitFor(`!!document.querySelector('.process-tile')`, '回到记工页');
  await click('.process-tile[data-id]');
  await click('.worker-choice[data-id]');
  await click('.quick-btn[data-n="10"]');
  await click('#saveWorkBtn');
  await sleep(120);
  await click('.side-btn[data-tab="data"]');
  await waitFor(`!!document.querySelector('#workshopForm')`, '数据页');
  // 备份导出、清空全部、再导入恢复：备份文件应能完整覆盖数据，同时保留当前登录。
  const backupForImport = await evaluate(`WorkCore.exportable(JSON.parse(localStorage.getItem('cj-workshop-data-v1')))`);
  await click('[data-action="clear-all"]');
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '清空全部确认');
  await click('#overlay [data-modal="confirm"]');
  await sleep(150);
  const clearedAll = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1'))`);
  assert(clearedAll.workers.length === 0 && clearedAll.processes.length === 0 && clearedAll.records.length === 0, '清空全部后员工、工序、记工都应为空');
  step('清空全部数据');
  const backupText = JSON.stringify(backupForImport);
  await evaluate(`(() => { const dt = new DataTransfer(); dt.items.add(new File([${JSON.stringify(backupText)}], 'backup.json', { type: 'application/json' })); const input = document.querySelector('#importFile'); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '导入备份确认');
  assert((await evaluate(`document.querySelector('#overlay .modal').innerText`)).includes('员工 1 人、工序 1 道、记工 1 笔'), '导入确认应显示备份中的数据量');
  await click('#overlay [data-modal="confirm"]');
  await sleep(150);
  const imported = await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1'))`);
  assert(imported.workers.length === 1 && imported.processes.length === 1 && imported.records.length === 1, '导入备份后应恢复员工、工序和记工');
  assert(imported.workers[0].name === '小王' && imported.records[0].qty === 10, '导入备份的内容应与导出一致');
  assert((await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-auth-v1')).username`)) === 'admin', '导入备份不应覆盖登录账号');
  step('JSON 备份可完整覆盖恢复且不改登录账号');
  await evaluate(`document.querySelector('[data-action="export-backup"]').click()`);
  await sleep(200);
  assert((await evaluate(`document.querySelector('#toast').innerText`)).includes('备份已导出'), '应提示备份导出');
  await click('.side-btn[data-tab="summary"]');
  await waitFor(`!!document.querySelector('.worker-layout')`, '带一笔数据的汇总');
  await click('#topbar [data-action="export-month"]');
  await sleep(200);
  assert((await evaluate(`document.querySelector('#toast').innerText`)).includes('工资表'), '应提示工资表导出');
  step('导出 JSON 备份与本月 Excel');
  // 切回数据页，测试恢复示例，再锁定
  await click('.side-btn[data-tab="data"]');
  await waitFor(`!!document.querySelector('#workshopForm')`, '数据页');
  await viewport(820, 1180);
  await shot('10-data-820x1180');
  await click('.side-btn[data-tab="data"]');
  await evaluate(`document.querySelector('[data-action="restore-demo"]').click()`);
  await waitFor(`!!document.querySelector('#overlay [data-modal="confirm"]')`, '恢复示例确认');
  await click('#overlay [data-modal="confirm"]');
  await sleep(150);
  assert((await evaluate(`JSON.parse(localStorage.getItem('cj-workshop-data-v1')).demo`)) === true, '恢复示例后 demo 应为 true');
  step('恢复示例数据');

  // 7. PWA：Service Worker 缓存完整资源，断网重载后仍能打开并保留本机数据。
  const swInfo = await evaluate(`(async () => {
    try {
      const reg = await Promise.race([navigator.serviceWorker.ready, new Promise(resolve => setTimeout(() => resolve(null), 5000))]);
      if (!reg || !reg.active) return { ok: false, reason: 'service worker 未就绪' };
      const name = (await caches.keys()).find(key => key.indexOf('changji-workshop-') === 0);
      if (!name) return { ok: false, reason: '没有车间记工缓存' };
      const cache = await caches.open(name);
      const reqs = await cache.keys();
      return { ok: true, cached: reqs.map(r => new URL(r.url).pathname) };
    } catch (err) { return { ok: false, reason: String(err) }; }
  })()`);
  assert(swInfo.ok, 'Service Worker 应已就绪：' + swInfo.reason);
  assert(swInfo.cached.some(p => p.endsWith('/index.html')) && swInfo.cached.some(p => p.endsWith('/app.js')) && swInfo.cached.some(p => p.endsWith('/version.json')) && swInfo.cached.some(p => p.endsWith('/assets/logo-256.png')), '离线缓存应包含页面、脚本、版本清单和 Logo');
  await send('Network.enable');
  await send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await send('Page.reload');
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-card').length > 0`, '断网重载后仍应进入员工记工首页', 10000);
  await click('.staff-card[data-id]');
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-proc').length > 0`, '断网后员工记工单仍应打开');
  await send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  step('Service Worker 缓存资源、断网后可重新打开');
  await sleep(200);

  // 8. 本地测试模式：去掉 strict-auth 后，管理员入口直接进入管理页。
  const testUrl = url.replace('?strict-auth=1', '');
  await send('Page.navigate', { url: testUrl });
  await waitFor(`!document.querySelector('#home').hidden && document.querySelectorAll('.staff-card').length > 0`, '本地测试模式员工首页', 10000);
  await click('[data-action="open-admin"]');
  await waitFor(`!document.querySelector('#app').hidden && !!document.querySelector('#view .work-panel')`, '本地测试模式管理员入口免登录');
  step('本地测试模式点击管理员入口免登录');

  // 9. 损坏的本机数据：员工首页也要提示，并安全回退到示例数据。
  await evaluate(`localStorage.setItem('cj-workshop-data-v1', '{broken')`);
  await send('Page.navigate', { url: testUrl });
  await waitFor(`!document.querySelector('#home').hidden && document.querySelector('#toast').innerText.includes('本机数据读取失败')`, '损坏本机数据在员工首页的提示', 10000);
  step('损坏本机数据在员工首页有提示');
  if (problems.length) {
    console.error('浏览器错误：\n' + problems.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('\nE2E 通过，共 ' + passed + ' 组检查；无脚本异常和控制台错误。');
  }
} catch (err) {
  console.error('\nE2E 失败：' + (err && err.stack || err));
  if (problems.length) console.error('浏览器错误：\n' + problems.join('\n'));
  try { await shot('_failure'); } catch (e) {}
  process.exitCode = 1;
} finally {
  try { ws && ws.close(); } catch (err) {}
  try { serverRef && serverRef.close(); } catch (err) {}
  try { chrome.kill(); } catch (err) {}
  await sleep(400);
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch (err) {}
}
