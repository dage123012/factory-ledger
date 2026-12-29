import { launchBrowser, sleep } from './helpers.mjs';

const url = 'file:///D:/github--1/family-ledger/index.html';
const b = await launchBrowser();
let ok = 0;
const bad = [];
function check(cond, name) { if (cond) { ok += 1; console.log('PASS  ' + name); } else { bad.push(name); console.log('FAIL  ' + name); } }
try {
  await b.setViewport(1280, 860, false, 1);
  await b.goto(url);
  await b.waitFor("document.querySelector('.hero-amount')", 6000, 'file home');
  check((await b.eval("JSON.stringify({demo:store.isDemo,records:store.records.length,sw:('serviceWorker' in navigator)})")).indexOf('"demo":true') >= 0, '直接双击打开：示例账本可用');
  await b.click('.page-head [data-action=add]'); await sleep(100);
  await b.click('#confirmOk');
  await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry');
  await b.click('#keypad [data-key="1"]'); await b.click('#keypad [data-key="2"]'); await b.click('#keypad [data-key="5"]');
  await b.click('#entryCategories [data-entry-cat=groceries]');
  await b.click('#entrySave'); await sleep(220);
  check((await b.eval('store.records.length')) === 1, '直接打开也能记一笔');
  check((await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).records.length")) === 1, 'file:// 下能写入 localStorage');
  await b.goto(url + '?reload=1');
  await b.waitFor("document.querySelector('.hero-amount')", 6000, 'file reload');
  check((await b.eval('store.records.length')) === 1, '刷新后账目还在');
  await b.eval("location.hash = '#/settings'"); await sleep(300);
  await b.waitFor("document.querySelector('#checkUpdateBtn')", 3000, 'settings');
  check((await b.text('#currentVersionText')) === 'v1.1.3', '设置页显示当前版本');
  await b.click('[data-action="check-update"]'); await sleep(150);
  check((await b.text('#updateStatus')).indexOf('本地文件') >= 0, '本地文件打开时说明不能在线自动更新');
  const errs = b.errors.filter(function (e) { return !/favicon/.test(e); });
  check(errs.length === 0, 'file:// 下没有运行错误 ' + JSON.stringify(errs));
  console.log('FILE_SMOKE passed=' + ok + ' failed=' + bad.length);
  if (bad.length) process.exitCode = 1;
} catch (err) {
  console.error('FILE_SMOKE_CRASH', err && err.stack ? err.stack : err);
  process.exitCode = 2;
} finally {
  await b.close();
}
