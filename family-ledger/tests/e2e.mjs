import { startServer, launchBrowser, sleep, SHOTS } from './helpers.mjs';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'family-ledger-e2e-'));
const TMP = path.join(WORK, 'tmp');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOTS, { recursive: true });

let passed = 0;
const failures = [];
function ok(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }
function eq(actual, expected, msg) {
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error((msg || 'equal') + ' | expected=' + JSON.stringify(expected) + ' actual=' + JSON.stringify(actual));
  }
}
function includes(hay, needle, msg) {
  if (String(hay).indexOf(needle) < 0) throw new Error((msg || 'includes') + ' | ' + JSON.stringify(needle) + ' not in ' + JSON.stringify(String(hay).slice(0, 260)));
}
async function step(name, fn) {
  try { await fn(); passed += 1; console.log('PASS  ' + name); }
  catch (err) { failures.push({ name: name, error: err.message }); console.log('FAIL  ' + name + ' :: ' + err.message); }
}

const { server, base } = await startServer();
const b = await launchBrowser();
await b.send('DOM.enable');
const downloads = {};

async function go(route) {
  await b.goHash('#/' + route);
  await b.waitFor("document.querySelector('.page-head')", 4000, 'route ' + route);
}
async function confirmState() {
  return b.eval("(function(){var l=document.getElementById('confirmLayer');return {open:!l.hidden,title:document.getElementById('confirmTitle').textContent,message:document.getElementById('confirmMessage').textContent,ok:document.getElementById('confirmOk').textContent,cancel:document.getElementById('confirmCancel').textContent,active:document.activeElement&&document.activeElement.id};})()");
}
async function entryState() {
  return b.eval("(function(){var l=document.getElementById('entryLayer');var a=document.querySelector('[data-entry-type].active');return {open:!l.hidden,eyebrow:document.getElementById('entryEyebrow').textContent,title:document.getElementById('entryTitle').textContent,amount:document.getElementById('amountInput').value,saveText:document.getElementById('entrySaveText').textContent,deleteHidden:document.getElementById('entryDelete').hidden,deleteVisible:getComputedStyle(document.getElementById('entryDelete')).display!=='none',type:a?a.dataset.entryType:null,catCount:document.querySelectorAll('#entryCategories [data-entry-cat]').length,selectedCat:(document.querySelector('#entryCategories .selected')||{}).dataset?document.querySelector('#entryCategories .selected').dataset.entryCat:null,active:document.activeElement&&(document.activeElement.id||document.activeElement.tagName)};})()");
}
async function clickKey(k) { await b.click('#keypad [data-key="' + k + '"]'); }
async function setValue(selector, value) {
  return b.eval('(function(){var el=document.querySelector(' + JSON.stringify(selector) + ');if(!el)throw new Error("missing "+' + JSON.stringify(selector) + ');var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value");d.set.call(el,' + JSON.stringify(value) + ');el.dispatchEvent(new Event("input",{bubbles:true}));return el.value;})()');
}
async function setDownloadDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  try { await b.send('Browser.setDownloadBehavior', { behavior: 'allow', downloadPath: dir, eventsEnabled: true }); }
  catch (err) { await b.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dir }); }
}
async function waitForFile(dir, ext, timeout) {
  const limit = timeout || 7000;
  const start = Date.now();
  while (Date.now() - start < limit) {
    const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
    const f = files.find(function (n) { return n.endsWith(ext) && !n.endsWith('.crdownload') && !n.endsWith('.tmp'); });
    if (f) {
      const full = path.join(dir, f);
      const st = fs.statSync(full);
      if (st.size > 0) { await sleep(180); return full; }
    }
    await sleep(120);
  }
  throw new Error('download not found in ' + dir + ' files=' + JSON.stringify(fs.existsSync(dir) ? fs.readdirSync(dir) : []));
}
async function downloadWith(dir, ext, action) {
  await setDownloadDir(dir);
  await action();
  return waitForFile(dir, ext);
}
async function importFile(filePath) {
  await b.eval('hideToast()');
  await b.eval("document.getElementById('importFile').value = ''");
  const doc = await b.send('DOM.getDocument', { depth: -1 });
  const q = await b.send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#importFile' });
  await b.send('DOM.setFileInputFiles', { files: [filePath], nodeId: q.nodeId });
  await sleep(450);
  const done = await b.eval("!document.getElementById('confirmLayer').hidden || !!document.querySelector('#toastWrap .toast')");
  if (!done) {
    await b.eval("document.getElementById('importFile').dispatchEvent(new Event('change',{bubbles:true}))");
    await sleep(300);
  }
  await b.waitFor("!document.getElementById('confirmLayer').hidden || !!document.querySelector('#toastWrap .toast')", 5000, 'import result');
}
async function toastText() {
  return b.eval("(function(){var el=document.querySelector('#toastWrap .toast');return el?el.textContent.trim():null;})()");
}
async function overflowCheck(label) {
  const res = await b.eval("(function(){var vw=document.documentElement.clientWidth;var bad=[];var els=document.querySelectorAll('body *');for(var i=0;i<els.length;i++){var el=els[i];if(el.closest('[hidden]')||el.closest('.modal-layer'))continue;var r=el.getBoundingClientRect();if(r.width<1||r.height<1)continue;if(r.right>vw+1.5||r.left<-1.5){bad.push((el.id?'#'+el.id:el.tagName.toLowerCase()+'.'+String(el.className).split(' ').join('.'))+':'+Math.round(r.left)+'..'+Math.round(r.right));}}return {vw:vw,sw:document.documentElement.scrollWidth,bad:bad.slice(0,12)};})()");
  ok(res.sw <= res.vw + 1, label + ' scrollWidth ' + res.sw + ' > ' + res.vw);
  eq(res.bad, [], label + ' overflowing elements');
}

await b.setViewport(1440, 900, false, 1);
/* 固定虚拟时钟：测试预期不随真实日期漂移，跨月/月初也不再偶然失败 */
await b.send('Page.addScriptToEvaluateOnNewDocument', { source: "(function(){\n  var NativeDate = Date;\n  var start = new NativeDate(2026, 11, 29, 19, 0, 0).getTime();\n  var t = Number(window.name || 0) || start;\n  function next() { t += 1; try { window.name = String(t); } catch (err) {} return t; }\n  function FakeDate(...args) {\n    if (!(this instanceof FakeDate)) return new NativeDate(next()).toString();\n    if (args.length === 0) return new NativeDate(next());\n    return new NativeDate(...args);\n  }\n  FakeDate.prototype = NativeDate.prototype;\n  FakeDate.now = function () { return next(); };\n  FakeDate.parse = NativeDate.parse;\n  FakeDate.UTC = NativeDate.UTC;\n  window.Date = FakeDate;\n})();" });
await b.goto(base + 'index.html');
await b.waitFor("document.querySelector('.hero-amount')", 6000, 'initial load');

const today = await b.eval('todayISO()');
const prevMonth = await b.eval('shiftMonthKey(currentMonthKey(), -1)');
const yesterday = await b.eval("addDaysISO(todayISO(), -1)");
const curMonth = await b.eval('currentMonthKey()');

try {
  await b.setViewport(1440, 900, false, 1);

  await step('首次打开：示例账本与合计算得对', async () => {
    await b.goto(base + 'index.html');
    await b.waitFor("document.querySelector('.hero-amount')", 6000, 'home');
    const info = await b.eval("JSON.stringify({title:document.title,isDemo:store.isDemo,font:store.font,records:store.records.length,totals:summarize(recordsForMonth(currentMonthKey())),members:store.members})");
    const data = JSON.parse(info);
    eq(data.title, '总览 · 家账本');
    eq(data.isDemo, true);
    eq(data.font, 'large');
    eq(data.records, 120);
    eq(data.totals, { income: 860000, expense: 328650, balance: 531350, incomeCount: 5, expenseCount: 30, count: 35 });
    includes(await b.text('.hero-amount'), '3,286.50');
    includes(await b.text('.hero-pill'), '35 笔');
    eq(await b.eval("document.querySelectorAll('[data-nav][aria-current=page]').length >= 1"), true);
    includes(await b.text('.demo-banner'), '示例账本');
    eq(await b.eval("document.querySelector('.quick-btn').getBoundingClientRect().height >= 100"), true);
    eq(await b.eval("homeCompareHtml({ expense: 100, count: 1 }, { expense: 150 }, true).indexOf('比上月同期少花') >= 0"), true);
    eq(await b.eval("homeCompareHtml({ expense: 150, count: 1 }, { expense: 100 }, false).indexOf('比上月多花') >= 0"), true);
    eq(await b.eval("homeCompareHtml({ expense: 100, count: 1 }, { expense: 100 }, true).indexOf('和上月同期花得一样多') >= 0"), true);
    eq(await b.eval("homeCompareHtml({ expense: 150, count: 1 }, { expense: 100 }, true).indexOf('比上月同期多花') >= 0"), true);
    await b.screenshot('final-desktop-home-demo.png');
    await b.screenshot('final-desktop-home-demo-full.png', true);
    await overflowCheck('desktop home');
  });

  await step('示例账本：切换月份、上月的账目和小结', async () => {
    eq(await b.eval("document.querySelector('.head-actions [data-action=next-month]').disabled"), true);
    await b.click('.head-actions [data-action=prev-month]');
    await sleep(150);
    eq(await b.eval("ui.month"), prevMonth);
    includes(await b.text('.hero-amount'), '3,772.50');
    includes(await b.text('.hero-compare'), '比上月多花');
    includes(await b.text('.hero-compare'), '232.30');
    eq(await b.eval("document.querySelector('.head-actions [data-action=next-month]').disabled"), false);
    await b.click('.head-actions [data-action=next-month]');
    await sleep(150);
    eq(await b.eval('ui.month'), curMonth);
    includes(await b.text('.hero-amount'), '3,286.50');
    eq(await b.eval("document.querySelectorAll('.recent-list .record-row').length"), 5);
  });

  await step('示例保护：直接记一笔会先询问，取消则不丢示例', async () => {
    await b.click('.quick-btn[data-category=groceries]');
    let c = await confirmState();
    ok(c.open, 'confirm should open');
    includes(c.title, '先清空示例，再记自家的账');
    eq(c.active, 'confirmCancel');
    eq(await b.eval("document.querySelector('.app-shell').inert"), true);
    eq(await b.eval("document.getElementById('entryDialog').inert"), true);
    await b.click('#confirmCancel');
    await sleep(80);
    ok(!(await confirmState()).open, 'confirm should close');
    eq(await b.eval("document.querySelector('.app-shell').inert"), false);
    eq(await b.eval("document.getElementById('entryDialog').inert"), false);
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
    eq(await b.eval('store.records.length'), 120);
    await b.click('.demo-banner [data-action=clear-demo]');
    c = await confirmState();
    includes(c.title, '清空示例');
    await b.click('#confirmCancel');
    await sleep(80);
    eq(await b.eval('store.isDemo'), true);
  });

  await step('预览：明细、月报、设置与记一笔弹窗', async () => {
    await b.click('.recent-list .record-row');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit open');
    let es = await entryState();
    eq(es.open, true); eq(es.eyebrow, '修改这笔账'); eq(es.type, 'expense'); eq(es.catCount, 12); eq(es.saveText, '保存修改'); eq(es.deleteHidden, false); eq(es.deleteVisible, true);
    ok(es.amount.length > 0, 'edit should show amount');
    eq(await b.eval('entry.original === entrySnapshot()'), true);
    eq(await b.eval("document.querySelector('.app-shell').inert"), true);
    eq(await b.eval("document.getElementById('entryDialog').inert"), false);
    await sleep(300);
    await b.screenshot('final-desktop-entry-edit.png');
    await overflowCheck('entry modal during edit is excluded; page behind');
    await b.click('#entryClose'); await sleep(150);
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
    eq(await b.eval("!document.getElementById('confirmLayer').hidden"), false);
    eq(await b.eval("document.querySelector('.app-shell').inert"), false);

    await go('records');
    await b.waitFor("document.querySelector('.day-group')", 3000, 'records');
    eq(await b.eval("document.querySelectorAll('.month-switch').length"), 1);
    eq(await b.eval("document.querySelectorAll('.stat-card').length"), 3);
    await b.screenshot('final-desktop-records-demo.png');
    await overflowCheck('desktop records');
    await go('report');
    await b.waitFor("document.querySelector('.trend-chart')", 3000, 'report');
    await b.screenshot('final-desktop-report-demo.png');
    await overflowCheck('desktop report');
    await go('settings');
    await b.waitFor("document.querySelector('#householdForm')", 3000, 'settings');
    await b.screenshot('final-desktop-settings-demo.png');
    await overflowCheck('desktop settings');
  });

  await step('清空示例：进入空白真实账本', async () => {
    await go('home');
    await b.click('.demo-banner [data-action=clear-demo]');
    let c = await confirmState();
    includes(c.title, '清空示例');
    await b.click('#confirmOk'); await sleep(160);
    eq(await b.eval('store.isDemo'), false);
    eq(await b.eval('store.records.length'), 0);
    eq(await b.eval("document.querySelectorAll('.demo-banner').length"), 0);
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥0.00');
    includes(await b.text('.hero-pill'), '还没记账');
    includes(await b.text('.recent-panel'), '这个月还没有记账');
    includes(await toastText(), '示例已经清空');
  });

  await step('快速记一笔支出：点「买菜」、数字键盘输入 28.50 并保存', async () => {
    await b.click('.quick-btn[data-category=groceries]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    let es = await entryState();
    eq(es.eyebrow, '记一笔'); eq(es.title, '把这一笔记清楚'); eq(es.saveText, '记好了'); eq(es.deleteHidden, true); eq(es.deleteVisible, false);
    eq(es.selectedCat, 'groceries'); eq(es.amount, ''); eq(es.active, 'entryDialog');
    eq(await b.eval('entry.date'), today);
    eq(await b.eval('entry.member'), '我');
    eq(await b.eval("document.getElementById('entryDate').value"), today);
    eq(await b.eval("document.querySelector('#dateRow [data-date-preset=today]').classList.contains('active')"), true);
    await clickKey('2'); await clickKey('8'); await clickKey('.'); await clickKey('5');
    eq((await entryState()).amount, '28.5');
    eq(await b.eval("document.getElementById('amountInput').getAttribute('aria-label')"), '金额 28.5 元');
    await b.screenshot('final-desktop-entry-new.png');
    await b.click('#entrySave'); await sleep(200);
    ok(!(await entryState()).open, 'entry should close');
    eq(await b.eval('store.records.length'), 1);
    const rec = JSON.parse(await b.eval('JSON.stringify(store.records[0])'));
    eq(rec.type, 'expense'); eq(rec.amountCents, 2850); eq(rec.category, 'groceries'); eq(rec.date, today); eq(rec.member, '我'); eq(rec.note, '');
    includes(await toastText(), '已记好：买菜 ¥28.50');
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥28.50');
    eq(await b.eval("document.querySelectorAll('.recent-list .record-row').length"), 1);
    includes(await b.text('.recent-list .record-amount'), '−¥28.50');
    eq(await b.eval('ui.route'), 'home');
    eq(await b.eval('JSON.parse(localStorage.getItem(STORAGE_KEY)).records.length'), 1);
    eq(await b.eval("document.querySelectorAll('.demo-banner').length"), 0);
  });

  await step('刷新后账目还在：本机持久化', async () => {
    await b.goto(base + 'index.html?persist=1');
    await b.waitFor("document.querySelector('.hero-amount')", 5000, 'reload home');
    eq(await b.eval('store.records.length'), 1);
    eq(await b.eval('store.isDemo'), false);
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥28.50');
    eq(await b.eval("document.querySelectorAll('.recent-list .record-row').length"), 1);
  });

  await step('表单校验与键盘：空金额提示、数字上限、清零、退格', async () => {
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    let es = await entryState();
    eq(es.selectedCat, null); eq(es.catCount, 12); eq(es.amount, '');
    eq(await b.eval("document.getElementById('amountClear').disabled"), true);
    await b.click('#entrySave'); await sleep(100);
    ok((await entryState()).open, 'empty amount should keep modal open');
    includes(await b.text('#amountHelp'), '还没输入金额');
    eq(await b.eval("document.getElementById('amountBox').classList.contains('is-error')"), true);
    for (const ch of '123456789012') await clickKey(ch);
    eq(await b.eval('entry.amountRaw'), '123456789');
    eq((await entryState()).amount, '123,456,789');
    await clickKey('back');
    eq((await entryState()).amount, '12,345,678');
    await b.click('#amountClear');
    eq((await entryState()).amount, '');
    eq(await b.eval('entry.amountRaw'), '');
    eq(await b.eval("document.getElementById('amountClear').disabled"), true);
    for (const ch of '128.55') await clickKey(ch);
    eq((await entryState()).amount, '128.55');
    await b.click('#amountClear');
    for (const ch of '128.5') await clickKey(ch);
    eq((await entryState()).amount, '128.5');
    eq(await b.eval("document.getElementById('amountBox').classList.contains('is-error')"), false);
  });

  await step('记一笔支出：改分类、改家里人、改昨天、填备注并保存', async () => {
    await b.click('#entryCategories [data-entry-cat=meals]');
    eq(await b.eval("document.getElementById('categoryHint').textContent"), '已选：吃饭');
    eq((await entryState()).selectedCat, 'meals');
    await b.click('#entryMembers [data-entry-member="老伴"]');
    eq(await b.eval('entry.member'), '老伴');
    await b.click('#dateRow [data-date-preset=yesterday]');
    eq(await b.eval('entry.date'), yesterday);
    eq(await b.eval("document.getElementById('entryDate').value"), yesterday);
    eq(await b.eval("document.querySelector('#dateRow [data-date-preset=today]').classList.contains('active')"), false);
    eq(await b.eval("document.querySelector('#dateRow [data-date-preset=yesterday]').classList.contains('active')"), true);
    await setValue('#entryNote', '周末聚餐');
    eq(await b.eval('entry.note'), '周末聚餐');
    await b.click('#entrySave'); await sleep(200);
    ok(!(await entryState()).open, 'entry closes after save');
    eq(await b.eval('store.records.length'), 2);
    const rec = JSON.parse(await b.eval("JSON.stringify(store.records.find(function(r){return r.note==='周末聚餐';}))"));
    ok(!!rec, 'second record found');
    eq(rec.type, 'expense'); eq(rec.amountCents, 12850); eq(rec.category, 'meals'); eq(rec.date, yesterday); eq(rec.member, '老伴'); eq(rec.note, '周末聚餐');
    includes(await toastText(), '已记好：吃饭 ¥128.50');
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥157.00');
    eq(await b.eval("document.querySelectorAll('.recent-list .record-row').length"), 2);
    const metas = await b.eval("JSON.stringify(Array.from(document.querySelectorAll('.recent-list .record-meta')).map(function(e){return e.textContent;}))");
    includes(metas, '昨天 · 老伴 · 周末聚餐');
  });

  await step('记一笔收入：切换收支文案、必须先选分类', async () => {
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await b.click('[data-entry-type=income]');
    let es = await entryState();
    eq(es.type, 'income'); eq(es.selectedCat, null); eq(es.catCount, 6);
    eq(await b.text('#categoryLabel'), '2. 钱从哪儿来？');
    eq(await b.text('#memberLabel'), '谁收的？');
    includes(await b.eval("document.getElementById('entryNote').placeholder"), '退休金');
    for (const ch of '500') await clickKey(ch);
    await b.click('#entrySave'); await sleep(100);
    ok((await entryState()).open, 'missing category should keep modal open');
    includes(await b.text('#categoryHint'), '先点选一个分类');
    eq(await b.eval("document.getElementById('entryCategories').classList.contains('is-error')"), true);
    eq(await b.eval("document.activeElement === document.querySelector('#entryCategories button')"), true);
    await b.click('#entryCategories [data-entry-cat=pension]');
    eq(await b.eval("document.getElementById('entryCategories').classList.contains('is-error')"), false);
    eq((await entryState()).selectedCat, 'pension');
    await b.click('#entrySave'); await sleep(200);
    ok(!(await entryState()).open, 'entry closes after save');
    eq(await b.eval('store.records.length'), 3);
    const inc = JSON.parse(await b.eval("JSON.stringify(store.records.find(function(r){return r.type==='income';}))"));
    eq(inc.amountCents, 50000); eq(inc.category, 'pension'); eq(inc.date, today); eq(inc.member, '我'); eq(inc.note, '');
    includes(await toastText(), '已记好：退休金 ¥500.00');
    const totals = JSON.parse(await b.eval('JSON.stringify(summarize(store.records))'));
    eq(totals, { income: 50000, expense: 15700, balance: 34300, incomeCount: 1, expenseCount: 2, count: 3 });
    eq(await b.eval("[document.querySelector('.hero-stat-value').textContent, document.querySelectorAll('.hero-stat-value')[1].textContent].join('|')"), '¥500.00|¥343.00');
  });

  await step('收支明细：按日分组、合计正确、搜索与筛选', async () => {
    await go('records');
    await b.waitFor("document.querySelector('.day-group')", 3000, 'records');
    await b.click('.skip-link'); await sleep(80);
    eq(await b.eval('ui.route'), 'records');
    eq(await b.eval('location.hash'), '#/records');
    eq(await b.eval("document.activeElement && document.activeElement.id"), 'app');
    eq(await b.eval("document.querySelectorAll('.month-switch').length"), 1);
    eq(await b.eval("document.querySelectorAll('.stat-card').length"), 3);
    eq(await b.eval("document.querySelectorAll('.day-title').length > 0 && document.querySelector('.day-title').tagName"), 'H2');
    eq(await b.text('.stat-card.is-expense .stat-value'), '¥157.00');
    eq(await b.text('.stat-card.is-income .stat-value'), '¥500.00');
    eq(await b.text('.stat-card.is-balance .stat-value'), '¥343.00');
    eq(await b.eval("document.querySelectorAll('.day-group').length"), 2);
    eq(await b.eval("document.querySelectorAll('.record-panel .record-row').length"), 3);
    includes(await b.text('.details-wrap, #detailsResults'), '这个月共 3 笔账');
    await setValue('#detailSearch', '周末');
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 1);
    includes(await b.text('#detailsResults .results-meta'), '找到 1 笔符合条件的账');
    includes(await b.text('#detailsResults .record-meta'), '周末聚餐');
    await setValue('#detailSearch', '');
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 3);
    await b.click('[data-action=detail-type][data-value=expense]');
    await sleep(80);
    eq(await b.eval('ui.detailType'), 'expense');
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 2);
    eq(await b.eval("document.activeElement.dataset.value"), 'expense');
    await setValue('#detailSearch', '退休金');
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 0);
    includes(await b.text('#detailsResults'), '没找到符合条件的账');
    await b.click('[data-action=clear-filters]');
    await sleep(80);
    eq(await b.eval('ui.detailType'), 'all'); eq(await b.eval('ui.detailSearch'), '');
    eq(await b.eval("document.getElementById('detailSearch').value"), '');
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 3);
    await b.click('[data-action=detail-type][data-value=income]');
    await sleep(80);
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 1);
    includes(await b.text('#detailsResults .record-row'), '退休金');
    await b.click('[data-action=detail-type][data-value=all]');
    await sleep(80);
    await b.click('.head-actions [data-action=prev-month]');
    await sleep(120);
    includes(await b.text('#detailsResults'), '这个月还没有记账');
    await b.click('.head-actions [data-action=next-month]');
    await sleep(120);
    eq(await b.eval("document.querySelectorAll('#detailsResults .record-row').length"), 3);
  });

  await step('修改账目：金额与备注更新，合计同步变化', async () => {
    const targetId = await b.eval("store.records.find(function(r){return r.note==='周末聚餐';}).id");
    await b.click('.record-panel [data-action=edit][data-id="' + targetId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit open');
    let es = await entryState();
    eq(es.eyebrow, '修改这笔账'); eq(es.amount, '128.5'); eq(es.selectedCat, 'meals'); eq(es.saveText, '保存修改'); eq(es.deleteHidden, false); eq(es.deleteVisible, true);
    eq(await b.eval('entry.date'), yesterday);
    eq(await b.eval('entry.member'), '老伴');
    eq(await b.eval("document.getElementById('entryNote').value"), '周末聚餐');
    await b.click('#amountClear');
    for (const ch of '138.8') await clickKey(ch);
    await setValue('#entryNote', '周末聚餐改');
    await b.click('#entrySave'); await sleep(200);
    ok(!(await entryState()).open, 'edit closes after save');
    eq(await b.eval('store.records.length'), 3);
    const rec = JSON.parse(await b.eval("JSON.stringify(store.records.find(function(r){return r.note==='周末聚餐改';}) || null)"));
    eq(rec.amountCents, 13880); eq(rec.note, '周末聚餐改'); eq(rec.category, 'meals'); eq(rec.date, yesterday);
    includes(await toastText(), '已改好：吃饭 ¥138.80');
    eq(await b.text('.stat-card.is-expense .stat-value'), '¥167.30');
    eq(await b.text('.stat-card.is-balance .stat-value'), '¥332.70');
    eq(await b.eval('ui.route'), 'records');
    includes(await b.text('#detailsResults'), '周末聚餐改');
  });

  await step('删除与撤销：先确认再删除，点撤销恢复', async () => {
    const incId = await b.eval("store.records.find(function(r){return r.type==='income';}).id");
    await b.click('.record-panel [data-action=edit][data-id="' + incId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit open');
    await b.click('#entryDelete');
    let c = await confirmState();
    ok(c.open, 'delete confirm opens'); includes(c.title, '要删除这笔账吗？'); eq(c.active, 'confirmCancel'); includes(c.message, '退休金 ¥500.00');
    await b.click('#confirmCancel'); await sleep(80);
    ok(!(await confirmState()).open, 'confirm cancelled');
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), true);
    eq(await b.eval('store.records.length'), 3);
    await b.click('#entryDelete'); await sleep(60);
    await b.click('#confirmOk'); await sleep(200);
    eq(await b.eval('store.records.length'), 2);
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
    eq(await b.eval("!document.getElementById('confirmLayer').hidden"), false);
    includes(await toastText(), '已删除：退休金 ¥500.00');
    eq(await b.text('#toastWrap .toast-action'), '撤销');
    eq(await b.text('.stat-card.is-income .stat-value'), '¥0.00');
    eq(await b.text('.stat-card.is-balance .stat-value'), '−¥167.30');
    eq(await b.eval("document.querySelector('.stat-card.is-balance .stat-value').classList.contains('is-negative')"), true);
    await b.click('#toastWrap .toast-action'); await sleep(200);
    eq(await b.eval('store.records.length'), 3);
    eq(await b.text('.stat-card.is-income .stat-value'), '¥500.00');
    includes(await toastText(), '已经恢复这笔账');
    await b.screenshot('final-desktop-records-real.png');
  });

  await step('没改完就关闭：会先问要不要接着记；没改动则直接关', async () => {
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await b.click('#keypad [data-key="5"]'); await b.click('#keypad [data-key="0"]');
    await b.click('#entryClose'); await sleep(80);
    let c = await confirmState();
    ok(c.open, 'dirty close confirm opens'); includes(c.title, '这笔账还没记好'); eq(c.active, 'confirmOk');
    await b.click('#confirmOk'); await sleep(80);
    ok(!(await confirmState()).open, 'confirm closed');
    eq((await entryState()).open, true);
    eq((await entryState()).amount, '50');
    await b.click('#entryCancel'); await sleep(80);
    c = await confirmState(); ok(c.open, 'second confirm opens');
    eq(c.cancel, '先不记了');
    await b.click('#confirmCancel'); await sleep(120);
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
    ok(!(await confirmState()).open, 'confirm closed');
    eq(await b.eval('store.records.length'), 3);
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open again');
    await b.click('#entryClose'); await sleep(80);
    ok(!(await confirmState()).open, 'clean close should not ask');
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
  });

  await step('键盘操作：直接打数字、退格、Esc 询问、回车保存', async () => {
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await b.typeDigits('12.5');
    eq((await entryState()).amount, '12.5');
    await b.pressKey('Backspace', 'Backspace', 8);
    eq((await entryState()).amount, '12.');
    await b.pressKey('Escape', 'Escape', 27);
    await sleep(100);
    let c = await confirmState(); ok(c.open, 'Esc on dirty form opens confirm');
    await b.click('#confirmOk'); await sleep(80);
    eq((await entryState()).open, true);
    eq((await entryState()).amount, '12.');
    await b.click('#amountClear'); await sleep(40);
    await b.click('#entryClose'); await sleep(80);
    ok(!(await confirmState()).open, 'cleared form is clean');
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);

    await go('home');
    await b.click('.quick-btn[data-category=gift]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await b.typeDigits('99');
    await b.pressKey('Enter', 'Enter', 13, '\r');
    await sleep(200);
    ok(!(await entryState()).open, 'Enter saves');
    eq(await b.eval('store.records.length'), 4);
    const last = JSON.parse(await b.eval('JSON.stringify(store.records[store.records.length - 1])'));
    eq(last.amountCents, 9900); eq(last.category, 'gift'); eq(last.type, 'expense');
    const newId = last.id;
    await go('records');
    await b.click('.record-panel [data-action=edit][data-id="' + newId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit new');
    await b.click('#entryDelete'); await sleep(60);
    await b.click('#confirmOk'); await sleep(180);
    eq(await b.eval('store.records.length'), 3);
    eq(await b.eval("document.querySelectorAll('#toastWrap .toast-action').length"), 1);
  });

  await step('存储写不进时：不假装保存，新增/修改都回滚并保留弹窗', async () => {
    await go('home');
    eq(await b.eval('store.records.length'), 3);
    await b.eval("window.__origSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function(){ throw new DOMException('QuotaExceededError'); };");
    try {
      await b.click('.quick-btn[data-category=groceries]');
      await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
      await clickKey('7'); await clickKey('7');
      await b.click('#entrySave'); await sleep(140);
      let es = await entryState();
      eq(es.open, true);
      eq(es.amount, '77');
      includes(await toastText(), '这笔账没有保存成功');
      includes(await toastText(), '存储');
      eq(await b.eval("document.querySelector('#toastWrap .toast').classList.contains('is-error')"), true);
      eq(await b.eval('store.records.length'), 3);
      includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥167.30');
      await b.click('#amountClear'); await sleep(30);
      await b.click('#entryClose'); await sleep(80);
      ok(!(await confirmState()).open, 'cleared failed draft closes cleanly');

      const editId = await b.eval("store.records.find(function(r){return r.note==='周末聚餐改';}).id");
      await b.click('.recent-list .record-row[data-id="' + editId + '"]');
      await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit open');
      await b.click('#amountClear');
      await clickKey('9'); await clickKey('9'); await clickKey('9');
      await b.click('#entrySave'); await sleep(140);
      es = await entryState();
      eq(es.open, true); eq(es.amount, '999');
      includes(await toastText(), '这笔账没有保存成功');
      eq(await b.eval("store.records.find(function(r){return r.note==='周末聚餐改';}).amountCents"), 13880);
      eq(await b.eval('store.records.length'), 3);
      includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥167.30');
    } finally {
      await b.eval('Storage.prototype.setItem = window.__origSetItem; delete window.__origSetItem;');
    }
    await b.click('#entryClose'); await sleep(80);
    let cc = await confirmState(); ok(cc.open, 'failed edit is still dirty on close');
    await b.click('#confirmCancel'); await sleep(120);
    eq(await b.eval("!document.getElementById('entryLayer').hidden"), false);
    ok(!(await confirmState()).open, 'discard confirm closes');
    eq(await b.eval('store.records.length'), 3);

    await b.click('.quick-btn[data-category=groceries]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await clickKey('6'); await clickKey('6');
    await b.click('#entrySave'); await sleep(200);
    eq(await b.eval('store.records.length'), 4);
    eq(await b.eval('JSON.parse(localStorage.getItem(STORAGE_KEY)).records.length'), 4);
    const newId = await b.eval('store.records[store.records.length - 1].id');
    await go('records');
    await b.click('.record-panel [data-action=edit][data-id="' + newId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit cleanup');
    await b.click('#entryDelete'); await sleep(50);
    await b.click('#confirmOk'); await sleep(160);
    eq(await b.eval('store.records.length'), 3);
  });

  await step('月度报表：统计、分类切换、6 个月趋势与小结', async () => {
    await go('report');
    await b.waitFor("document.querySelector('.trend-chart')", 3000, 'report');
    eq(await b.text('.stat-card.is-expense .stat-value'), '¥167.30');
    eq(await b.text('.stat-card.is-income .stat-value'), '¥500.00');
    eq(await b.text('.stat-card.is-balance .stat-value'), '¥332.70');
    eq(await b.eval("Array.from(document.querySelectorAll('.breakdown-name')).map(function(e){return e.textContent;})"), ['吃饭', '买菜']);
    includes(await b.text('.breakdown-row'), '吃饭');
    includes(await b.text('.breakdown-row'), '¥138.80');
    includes(await b.text('.breakdown-row'), '占 83%');
    eq(await b.eval("document.querySelectorAll('.trend-chart .trend-col').length"), 6);
    eq(await b.eval("document.querySelectorAll('.trend-chart .trend-col.is-active').length"), 1);
    eq(await b.eval("document.querySelectorAll('.trend-chart .trend-col.is-zero').length"), 5);
    eq(await b.text('.trend-month.is-active'), '12月');
    eq(await b.eval("document.querySelectorAll('.insight-tile').length"), 4);
    eq(await b.eval("Array.from(document.querySelectorAll('.insight-value')).map(function(e){return e.textContent;})"), ['3 笔', '¥5.77', '吃饭', '¥138.80']);
    await b.click('[data-action=report-type][data-value=income]');
    await sleep(90);
    eq(await b.eval('ui.reportType'), 'income'); eq(await b.eval("document.activeElement.dataset.value"), 'income');
    includes(await b.text('.report-grid .panel h2'), '收入从哪儿来');
    eq(await b.eval("Array.from(document.querySelectorAll('.breakdown-name')).map(function(e){return e.textContent;})"), ['退休金']);
    await b.click('[data-action=report-type][data-value=expense]'); await sleep(90);
    eq(await b.eval('ui.reportType'), 'expense');
    eq(await b.eval("document.querySelectorAll('.breakdown-name').length"), 2);
    await b.screenshot('final-desktop-report-real.png');
    await b.click('.head-actions [data-action=prev-month]'); await sleep(150);
    includes(await b.text('.report-grid'), '这 6 个月还没有支出记录');
    eq(await b.eval("document.querySelectorAll('.breakdown-row').length"), 0);
    includes(await b.text('.report-grid'), '这个月还没有支出');
    await b.click('.head-actions [data-action=next-month]'); await sleep(150);
    eq(await b.eval("document.querySelectorAll('.breakdown-row').length"), 2);
  });

  await step('设置：大字切换立即生效并保存', async () => {
    await go('settings');
    await b.waitFor("document.querySelector('#householdForm')", 3000, 'settings');
    eq(await b.text('#currentVersionText'), 'v1.1.4');
    eq(await b.text('#checkUpdateBtnText'), '检查更新');
    includes(await b.text('#updateStatus'), '检查更新');
    eq(await b.eval("document.documentElement.dataset.font"), 'large');
    eq(await b.eval("document.querySelector('.font-option.active').dataset.value"), 'large');
    await b.click('.font-option[data-value=xlarge]'); await sleep(100);
    eq(await b.eval('store.font'), 'xlarge');
    eq(await b.eval("document.documentElement.dataset.font"), 'xlarge');
    eq(await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).font"), 'xlarge');
    eq(await b.eval("document.querySelector('.font-option[data-value=xlarge]').getAttribute('aria-pressed')"), 'true');
    eq(await b.eval("document.querySelector('.font-option[data-value=large]').getAttribute('aria-pressed')"), 'false');
    await b.screenshot('final-desktop-settings-xlarge.png');
    await overflowCheck('desktop settings xlarge');
    await b.click('.font-option[data-value=normal]'); await sleep(80);
    eq(await b.eval("document.documentElement.dataset.font"), 'normal');
    await b.click('.font-option[data-value=large]'); await sleep(80);
    eq(await b.eval('store.font'), 'large');
    eq(await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).font"), 'large');
  });

  await step('称呼与家里人：校验、保存、侧栏同步', async () => {
    await setValue('#householdMembersInput', ' ，， ');
    await b.eval("document.getElementById('householdForm').requestSubmit()"); await sleep(100);
    eq(await b.eval("document.getElementById('membersError').hidden"), false);
    includes(await b.text('#membersError'), '至少留一位家里人');
    eq(await b.eval('store.members.length'), 3);
    await setValue('#householdMembersInput', '一，二，三，四，五，六，七，八，九，十，十一');
    await b.eval("document.getElementById('householdForm').requestSubmit()"); await sleep(100);
    includes(await b.text('#membersError'), '最多添加 10 位');
    eq(await b.eval('store.members.length'), 3);
    await setValue('#householdMembersInput', '我，名字超过八个字的人');
    await b.eval("document.getElementById('householdForm').requestSubmit()"); await sleep(100);
    includes(await b.text('#membersError'), '最多 8 个字');
    eq(await b.eval('store.members.length'), 3);
    eq(await b.eval('document.getElementById("householdMembersInput").getAttribute("aria-invalid")'), 'true');
    await setValue('#householdNameInput', '陈家小账本');
    await setValue('#householdMembersInput', '我 老伴 女儿 外孙');
    await b.eval("document.getElementById('householdForm').requestSubmit()"); await sleep(150);
    eq(await b.eval('store.householdName'), '陈家小账本');
    eq(await b.eval('store.members'), ['我', '老伴', '女儿', '外孙']);
    eq(await b.text('#sideHouseholdName'), '陈家小账本');
    eq(await b.text('#sideMembers .member-count'), '4 位家里人');
    eq(await b.eval("document.getElementById('householdNameInput').value"), '陈家小账本');
    eq(await b.eval("document.getElementById('householdMembersInput').value"), '我，老伴，女儿，外孙');
    eq(await b.eval("document.getElementById('membersError').hidden"), true);
    includes(await toastText(), '称呼已经保存好了');
    eq(await b.eval('JSON.parse(localStorage.getItem(STORAGE_KEY)).householdName'), '陈家小账本');
  });

  await step('自定义分类：添加支出/收入、重名校验、切换分类页', async () => {
    eq(await b.eval('ui.route'), 'settings');
    eq(await b.eval("document.querySelector('.category-settings-panel') !== null"), true);
    eq(await b.eval('store.quickExpenseIds'), ['groceries', 'meals', 'medical', 'utility', 'transport', 'gift']);

    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(70);
    includes(await b.text('#customCategoryError'), '先给分类起个名字');
    eq(await b.eval('store.customCategories.length'), 0);

    await setValue('#customCategoryName', '五个字的名字');
    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(70);
    includes(await b.text('#customCategoryError'), '最多 4 个字');
    eq(await b.eval('store.customCategories.length'), 0);

    await setValue('#customCategoryName', '旅游');
    await b.click('[data-action="pick-custom-icon"][data-value="i-ticket"]'); await sleep(50);
    eq(await b.eval('ui.customIcon'), 'i-ticket');
    eq(await b.text('#customIconHelpText'), '娱乐');
    eq(await b.eval("document.querySelector('[data-action=pick-custom-icon][data-value=i-ticket]').getAttribute('aria-pressed')"), 'true');
    eq(await b.eval("document.getElementById('customCategoryError').hidden"), true);

    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(160);
    const travel = JSON.parse(await b.eval("JSON.stringify(store.customCategories.find(function(c){return c.name==='旅游';}) || null)"));
    ok(!!travel, 'custom expense category saved');
    eq(travel.type, 'expense'); eq(travel.icon, 'i-ticket'); eq(travel.custom, true); eq(travel.archived, false);
    ok(typeof travel.tone === 'string' && travel.tone.length > 0, 'custom tone assigned');
    eq(await b.eval('store.quickExpenseIds.length'), 7);
    eq(await b.eval("store.quickExpenseIds[6] === store.customCategories.find(function(c){return c.name==='旅游';}).id"), true);
    includes(await toastText(), '已经添加「旅游」');
    includes(await toastText(), '放到首页快捷');
    eq(await b.eval("document.getElementById('customCategoryName').value"), '');
    eq(await b.eval("Array.from(document.querySelectorAll('.cat-row')).some(function(r){return r.textContent.indexOf('旅游')>=0 && r.textContent.indexOf('自定义支出分类')>=0;})"), true);

    await setValue('#customCategoryName', '旅游');
    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(80);
    includes(await b.text('#customCategoryError'), '已经有叫「旅游」的分类了');
    eq(await b.eval("store.customCategories.filter(function(c){return c.type==='expense';}).length"), 1);

    await setValue('#customCategoryName', '买菜');
    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(80);
    includes(await b.text('#customCategoryError'), '已经有叫「买菜」的分类了');

    await b.click('[data-action="toggle-quick"][data-id="snacks"]'); await sleep(130);
    eq(await b.eval('store.quickExpenseIds.length'), 8);
    eq(await b.eval("document.activeElement.dataset.id"), 'snacks');
    includes(await toastText(), '已经放到首页快捷');
    await b.click('[data-action="toggle-quick"][data-id="leisure"]'); await sleep(110);
    includes(await toastText(), '首页快捷最多放 8 个');
    eq(await b.eval('store.quickExpenseIds.length'), 8);
    eq(await b.eval("store.quickExpenseIds.indexOf('leisure')"), -1);
    await b.click('[data-action="toggle-quick"][data-id="snacks"]'); await sleep(130);
    eq(await b.eval('store.quickExpenseIds.length'), 7);
    eq(await b.eval("store.quickExpenseIds.indexOf('snacks')"), -1);

    await b.click('[data-action="settings-cat-type"][data-value="income"]'); await sleep(130);
    eq(await b.eval('ui.settingsCatType'), 'income');
    eq(await b.eval("document.activeElement.dataset.value"), 'income');
    eq(await b.eval("document.querySelectorAll('.cat-row [data-action=toggle-quick]').length"), 0);

    await setValue('#customCategoryName', '房租');
    await b.click('[data-action="pick-custom-icon"][data-value="i-wallet"]'); await sleep(50);
    await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(160);
    const rent = JSON.parse(await b.eval("JSON.stringify(store.customCategories.find(function(c){return c.name==='房租';}) || null)"));
    ok(!!rent, 'custom income category saved');
    eq(rent.type, 'income'); eq(rent.icon, 'i-wallet'); eq(rent.archived, false);
    eq(await b.eval('store.quickExpenseIds.length'), 7);
    includes(await toastText(), '记收入时就能选');
    eq(await b.eval("Array.from(document.querySelectorAll('.cat-row-name')).some(function(n){return n.textContent==='房租';})"), true);
    eq(await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).customCategories.length"), 2);

    await b.click('[data-action="settings-cat-type"][data-value="expense"]'); await sleep(130);
    eq(await b.eval('ui.settingsCatType'), 'expense');
  });

  await step('自定义分类实战：首页快捷、记账、删除后旧账保留', async () => {
    const travelId = await b.eval("store.customCategories.find(function(c){return c.name==='旅游';}).id");
    await go('home'); await sleep(150);
    eq(await b.eval("document.querySelectorAll('.quick-btn').length"), 7);
    eq(await b.eval("(function(){var b=Array.from(document.querySelectorAll('.quick-btn')).find(function(x){return x.dataset.category==='" + travelId + "';});return b?b.textContent.trim():null;})()"), '旅游');
    eq(await b.eval("document.querySelector('.quick-grid').getAttribute('style').indexOf('--quick-cols:4') >= 0"), true);

    await b.eval("(function(){var btn=Array.from(document.querySelectorAll('.quick-btn')).find(function(x){return x.dataset.category==='" + travelId + "';}); if(!btn) throw new Error('custom quick missing'); btn.click(); return true;})()");
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'custom entry');
    let es = await entryState();
    eq(es.selectedCat, travelId); eq(es.catCount, 13);
    await clickKey('3'); await clickKey('2'); await clickKey('1');
    await b.click('#entrySave'); await sleep(200);
    eq(await b.eval('store.records.length'), 4);
    const added = JSON.parse(await b.eval('JSON.stringify(store.records[store.records.length - 1])'));
    const tripRecordId = added.id;
    eq(added.category, travelId); eq(added.amountCents, 32100);
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥488.30');
    includes(await b.text('.recent-list'), '旅游');

    await go('report'); await b.waitFor("document.querySelector('.trend-chart')", 3000, 'report');
    eq(await b.eval("Array.from(document.querySelectorAll('.breakdown-name')).some(function(n){return n.textContent==='旅游';})"), true);

    await go('settings'); await sleep(130);
    await b.click('[data-action="archive-category"][data-id="' + travelId + '"]'); await sleep(90);
    let c = await confirmState(); ok(c.open, 'archive confirm opens');
    eq(c.title, '删除这个自定义分类？');
    includes(c.message, '已经用它记过的 1 笔账仍会照常显示');
    eq(c.active, 'confirmCancel');
    await b.click('#confirmCancel'); await sleep(70);
    eq(await b.eval("store.customCategories.find(function(c){return c.name==='旅游';}).archived"), false);

    await b.click('[data-action="archive-category"][data-id="' + travelId + '"]'); await sleep(70);
    await b.click('#confirmOk'); await sleep(170);
    eq(await b.eval("store.customCategories.find(function(c){return c.name==='旅游';}).archived"), true);
    eq(await b.eval("store.quickExpenseIds.indexOf('" + travelId + "')"), -1);
    eq(await b.eval('store.quickExpenseIds.length'), 6);
    eq(await b.eval("Array.from(document.querySelectorAll('.cat-row-name')).some(function(n){return n.textContent==='旅游';})"), false);
    includes(await toastText(), '以前记过的账仍会照常显示');

    await go('home'); await sleep(150);
    eq(await b.eval("document.querySelectorAll('.quick-btn').length"), 6);
    eq(await b.eval("Array.from(document.querySelectorAll('.quick-btn')).some(function(x){return x.dataset.category==='" + travelId + "';})"), false);
    includes(await b.text('.recent-list'), '旅游');
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥488.30');

    await go('records'); await b.waitFor("document.querySelector('.record-panel .record-row')", 3000, 'records');
    includes(await b.text('.record-panel [data-id="' + tripRecordId + '"]'), '旅游');
    await b.click('.record-panel [data-action="edit"][data-id="' + tripRecordId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit archived category');
    es = await entryState();
    eq(es.selectedCat, travelId); eq(es.catCount, 13);
    eq(await b.eval("document.getElementById('categoryHint').textContent"), '已选：旅游');
    await b.click('#entrySave'); await sleep(200);
    ok(!(await entryState()).open, 'old record with archived category can still be saved');
    eq(await b.eval('store.records.length'), 4);
    eq(await b.eval("store.records.find(function(r){return r.id==='" + tripRecordId + "';}).category"), travelId);

    await b.click('.record-panel [data-action="edit"][data-id="' + tripRecordId + '"]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'edit test record cleanup');
    await b.click('#entryDelete'); await sleep(60);
    await b.click('#confirmOk'); await sleep(180);
    eq(await b.eval('store.records.length'), 3);
    eq(await b.text('.stat-card.is-expense .stat-value'), '¥167.30');
    eq(await b.eval("JSON.parse(localStorage.getItem(STORAGE_KEY)).customCategories.length"), 2);
    await go('settings'); await sleep(120);
  });

  await step('导出备份：下载真实的 .json 文件并可再次解析', async () => {
    const file = await downloadWith(path.join(WORK, 'dl-backup'), '.json', async () => {
      await b.click('[data-action=export-json]');
    });
    downloads.backup = file;
    ok(/^家账本-备份-\d{4}-\d{2}-\d{2}\.json$/.test(path.basename(file)), 'backup filename ' + path.basename(file));
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    eq(parsed.app, '家账本'); eq(parsed.version, 1);
    eq(parsed.data.householdName, '陈家小账本');
    eq(parsed.data.members, ['我', '老伴', '女儿', '外孙']);
    eq(parsed.data.records.length, 3);
    eq(parsed.data.isDemo, false);
    eq(parsed.data.quickExpenseIds, ['groceries', 'meals', 'medical', 'utility', 'transport', 'gift']);
    eq(parsed.data.customCategories.length, 2);
    const backupTrip = parsed.data.customCategories.find(function (c) { return c.name === '旅游'; });
    ok(!!backupTrip && backupTrip.type === 'expense' && backupTrip.archived === true && backupTrip.icon === 'i-ticket', 'archived custom expense in backup');
    const backupRent = parsed.data.customCategories.find(function (c) { return c.name === '房租'; });
    ok(!!backupRent && backupRent.type === 'income' && backupRent.archived === false && backupRent.icon === 'i-wallet', 'custom income in backup');
    includes(await toastText(), '备份已经导出');
    eq(await b.eval("validateBackupText(buildBackupText()).ok"), true);
  });

  await step('导出表格：全部明细 CSV 与按筛选导出本月', async () => {
    const allFile = await downloadWith(path.join(WORK, 'dl-csv-all'), '.csv', async () => {
      await b.click('[data-action=export-csv-all]');
    });
    const raw = fs.readFileSync(allFile, 'utf8');
    ok(raw.charCodeAt(0) === 0xFEFF, 'CSV starts with UTF-8 BOM');
    const lines = raw.slice(1).split('\r\n').filter(Boolean);
    eq(lines.length, 4);
    eq(lines[0], '日期,收支类型,分类,金额（元）,家里谁,备注');
    includes(raw, '周末聚餐改');
    includes(raw, '138.80');
    includes(raw, '退休金');
    eq(await b.eval("csvCell('=SUM(A1)')"), "'=SUM(A1)");
    eq(await b.eval("csvCell('a,b\"c')"), '"a,b""c"');
    eq(await b.eval("csvCell('+8613800000000')"), "'+8613800000000");
    eq(await b.eval("csvCell(' =1+1')"), "' =1+1");
    eq(await b.eval("csvCell('   @SUM(A1)')"), "'   @SUM(A1)");

    await go('records'); await b.waitFor("document.querySelector('.day-group')", 3000, 'records');
    const monthAll = await downloadWith(path.join(WORK, 'dl-csv-month-all'), '.csv', async () => { await b.click('[data-action=export-month]'); });
    const monthAllLines = fs.readFileSync(monthAll, 'utf8').slice(1).split('\r\n').filter(Boolean);
    eq(monthAllLines.length, 4);
    includes(path.basename(monthAll), '明细.csv');
    await b.click('[data-action=detail-type][data-value=income]'); await sleep(90);
    const monthInc = await downloadWith(path.join(WORK, 'dl-csv-month-inc'), '.csv', async () => { await b.click('[data-action=export-month]'); });
    includes(path.basename(monthInc), '-收入-明细.csv');
    const incLines = fs.readFileSync(monthInc, 'utf8').slice(1).split('\r\n').filter(Boolean);
    eq(incLines.length, 2);
    includes(incLines[1], '收入,退休金,500.00,我');
    await b.click('[data-action=detail-type][data-value=all]'); await sleep(90);
  });

  await step('恢复备份：覆盖前确认、取消不丢数据、确认后完整恢复', async () => {
    await go('home');
    await b.click('.page-head [data-action=add]');
    await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry open');
    await clickKey('1');
    await b.click('#entryCategories [data-entry-cat=other_expense]');
    await b.click('#entrySave'); await sleep(160);
    eq(await b.eval('store.records.length'), 4);

    await go('settings');
    await importFile(downloads.backup);
    let c = await confirmState(); ok(c.open, 'restore confirm opens');
    eq(c.title, '从备份恢复账本？'); includes(c.message, '3 笔账目、4 位家里人'); eq(c.active, 'confirmCancel');
    await b.click('#confirmCancel'); await sleep(80);
    eq(await b.eval('store.records.length'), 4);

    await importFile(downloads.backup);
    c = await confirmState(); ok(c.open, 'restore confirm opens again');
    await b.click('#confirmOk'); await sleep(220);
    eq(await b.eval('store.records.length'), 3);
    eq(await b.eval('store.householdName'), '陈家小账本');
    eq(await b.eval('store.members'), ['我', '老伴', '女儿', '外孙']);
    eq(await b.eval('store.quickExpenseIds'), ['groceries', 'meals', 'medical', 'utility', 'transport', 'gift']);
    eq(await b.eval("store.customCategories.map(function(c){return c.name+':'+c.type+':'+c.archived;})"), ['旅游:expense:true', '房租:income:false']);
    eq(await b.eval("document.getElementById('householdNameInput').value"), '陈家小账本');
    eq(await b.eval('JSON.parse(localStorage.getItem(STORAGE_KEY)).records.length'), 3);
    includes(await toastText(), '已经恢复 3 笔账目');
  });

  await step('导入异常文件：给出人话提示且不破坏现有账本', async () => {
    const badJson = path.join(TMP, 'not-a-backup.json');
    fs.writeFileSync(badJson, JSON.stringify({ hello: 'world' }), 'utf8');
    await importFile(badJson);
    ok(!(await confirmState()).open, 'bad backup should not open confirm');
    includes(await toastText(), '没有找到家账本的账目');
    eq(await b.eval('store.records.length'), 3);

    const badRecord = path.join(TMP, 'bad-record.json');
    fs.writeFileSync(badRecord, JSON.stringify({ app: '家账本', version: 1, data: { records: [{ type: 'expense', amountCents: 'oops', date: '2026-13-99' }] } }), 'utf8');
    await importFile(badRecord);
    includes(await toastText(), '第 1 笔账目无法识别');
    eq(await b.eval('store.records.length'), 3);

    const badCategory = path.join(TMP, 'bad-category.json');
    fs.writeFileSync(badCategory, JSON.stringify({ app: '家账本', version: 1, data: { records: [{ id: 'bad-cat-1', type: 'expense', amountCents: 500, category: 'no-such-category', date: today, member: '我', note: '' }] } }), 'utf8');
    await importFile(badCategory);
    ok(!(await confirmState()).open, 'unknown category should not open confirm');
    includes(await toastText(), '第 1 笔账目的分类无法识别');
    eq(await b.eval('store.records.length'), 3);

    const tomorrow = await b.eval("addDaysISO(todayISO(), 1)");
    const futureBackup = path.join(TMP, 'future-date.json');
    fs.writeFileSync(futureBackup, JSON.stringify({ app: '家账本', version: 1, data: { records: [{ id: 'future-1', type: 'expense', amountCents: 500, category: 'groceries', date: tomorrow, member: '我', note: '' }] } }), 'utf8');
    await importFile(futureBackup);
    ok(!(await confirmState()).open, 'future-dated backup should not open confirm');
    includes(await toastText(), '第 1 笔账目的日期晚于今天');
    eq(await b.eval('store.records.length'), 3);

    const broken = path.join(TMP, 'broken.json');
    fs.writeFileSync(broken, '{ this is not json', 'utf8');
    await importFile(broken);
    includes(await toastText(), '不是有效的备份文件');
    eq(await b.eval('store.records.length'), 3);
    eq(await b.eval('store.householdName'), '陈家小账本');
  });

  await step('安全：导入含 HTML 的称呼、成员、备注时只显示文字不执行', async () => {
    const evil = path.join(TMP, 'escape-test.json');
    const payload = {
      app: '家账本', version: 1,
      data: {
        version: 1, householdName: '<img src=x onerror="window.__xss=1">', members: ['我', '<b onmouseover="window.__xss=2">老伴</b>'], font: 'large', isDemo: false,
        records: [{ id: 'xss-1', type: 'expense', amountCents: 1234, category: 'groceries', date: today, member: '<i>我</i>', note: '<img src=x onerror="window.__xss=3">', createdAt: Date.now(), updatedAt: Date.now() }]
      }
    };
    fs.writeFileSync(evil, JSON.stringify(payload), 'utf8');
    await importFile(evil);
    const c = await confirmState(); ok(c.open, 'confirm opens');
    includes(c.message, '1 笔账目、2 位家里人');
    await b.click('#confirmOk'); await sleep(200);
    eq(await b.eval('window.__xss === undefined'), true);
    eq(await b.eval("document.querySelectorAll('#app img').length"), 0);
    eq(await b.eval("document.getElementById('householdNameInput').value === store.householdName"), true);
    ok((await b.eval('store.householdName')).indexOf('<img src=x') === 0, 'raw HTML kept as plain text in stored name');
    await go('records'); await b.waitFor("document.querySelector('.record-row')", 3000, 'record');
    eq(await b.eval('window.__xss === undefined'), true);
    eq(await b.eval("document.querySelectorAll('#app img').length"), 0);
    includes(await b.text('.record-meta'), '<img src=x onerror="window.__xss=3">');
    eq(await b.eval('store.records.length'), 1);

    await go('settings');
    await importFile(downloads.backup);
    const c2 = await confirmState(); ok(c2.open, 'restore confirm opens');
    await b.click('#confirmOk'); await sleep(200);
    eq(await b.eval('store.records.length'), 3);
    eq(await b.eval('store.householdName'), '陈家小账本');
  });

  let errorsBeforeOffline = 0;
  await step('离线可用：Service Worker 接管后断网仍能打开并保留账目', async () => {
    errorsBeforeOffline = b.errors.length;
    eq(JSON.stringify(b.errors), '[]', 'no runtime errors before offline test');
    const ready = await b.eval("navigator.serviceWorker.ready.then(function(reg){return !!(reg && reg.active);})", true);
    ok(ready, 'service worker active');
    const controlled = await b.eval("!!navigator.serviceWorker.controller");
    if (!controlled) {
      await b.goto(base + 'index.html?sw=1');
      await b.waitFor("document.querySelector('.hero-amount')", 6000, 'home');
      await b.waitFor("!!navigator.serviceWorker.controller", 5000, 'sw controller');
    }
    eq(await b.eval("!!navigator.serviceWorker.controller"), true);
    const cacheNames = await b.eval("caches.keys()", true);
    ok(cacheNames.indexOf('family-ledger-v6') >= 0, 'cache family-ledger-v6 exists');
    ok(cacheNames.every(function (k) { return k.indexOf('family-ledger-') !== 0 || k === 'family-ledger-v6'; }), 'no stale family-ledger caches');
    await b.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await b.goto(base + 'index.html?offline=1');
    await b.waitFor("document.querySelector('.hero-amount')", 7000, 'offline render');
    const info = JSON.parse(await b.eval("JSON.stringify({count:store.records.length,name:store.householdName,title:document.title,online:navigator.onLine})"));
    eq(info.count, 3); eq(info.name, '陈家小账本'); eq(info.online, false); includes(info.title, '家账本');
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥167.30');
    await b.screenshot('final-offline-home.png');
    await b.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await sleep(250);
    eq(await b.eval('navigator.onLine'), true);
  });

  await step('所有页面零运行错误', async () => {
    const relevant = b.errors.slice(0).filter(function (e) { return !/ERR_INTERNET_DISCONNECTED|ERR_FAILED|net::ERR/.test(e); });
    eq(relevant, [], 'runtime/console errors');
  });

  await step('手机 390 宽：底部导航、总览与弹窗布局正常', async () => {
    await b.setViewport(390, 844, true, 2);
    await b.goto(base + 'index.html?mobile=1');
    await b.waitFor("document.querySelector('.hero-amount')", 6000, 'mobile home');
    eq(await b.eval("getComputedStyle(document.querySelector('.sidebar')).display"), 'none');
    ok(await b.eval("document.querySelector('.nav-fab').getClientRects().length > 0"), 'FAB visible');
    eq(await b.eval("getComputedStyle(document.querySelector('.bottom-nav')).display"), 'grid');
    eq(await b.eval("document.querySelector('.page-head [data-action=add]').getClientRects().length"), 0);
    await overflowCheck('mobile 390 home');
    await b.click('.nav-fab'); await sleep(100);
    let es = await entryState(); ok(es.open, 'FAB opens entry for real ledger'); eq(es.eyebrow, '记一笔'); eq(es.amount, ''); eq(await b.eval("document.getElementById('entryDate').value"), today);
    await b.click('#entryClose'); await sleep(100);
    ok(!(await confirmState()).open, 'clean mobile entry closes immediately');
    await go('records'); await overflowCheck('mobile 390 records');
    await go('report'); await overflowCheck('mobile 390 report');
    await go('settings'); await overflowCheck('mobile 390 settings');
  });

  await step('特大字 + 窄屏（360 与 320）：五个页面都不横向溢出', async () => {
    await b.eval("document.documentElement.dataset.font = 'xlarge'");
    for (const w of [360, 320]) {
      await b.setViewport(w, 760, true, 2);
      for (const route of ['home', 'records', 'report', 'settings']) {
        await go(route);
        if (route === 'records') await b.waitFor("document.querySelector('#detailsResults')", 3000, 'records results');
        await overflowCheck('mobile ' + w + ' xlarge ' + route);
      }
    }
    await b.setViewport(390, 844, true, 2);
    await b.eval("document.documentElement.dataset.font = 'large'");
    await go('settings');
  });

  await step('手机实测：载入示例、底部弹窗与底部导航记一笔', async () => {
    await b.click('[data-action=load-demo]'); await sleep(80);
    let c = await confirmState(); ok(c.open, 'load demo asks before replacing');
    await b.click('#confirmOk'); await sleep(220);
    eq(await b.eval('store.isDemo'), true);
    eq(await b.eval('store.records.length'), 120);
    eq(await b.eval('store.householdName'), '陈家小账本');
    eq(await b.eval('store.members'), ['我', '老伴', '女儿', '外孙']);
    eq(await b.eval('store.font'), 'large');
    await go('home'); await sleep(250);
    await b.screenshot('final-mobile-home.png');
    await b.click('.recent-list .record-row'); await sleep(300);
    let es = await entryState(); eq(es.open, true);
    eq(await b.eval("Math.round(document.getElementById('entryDialog').getBoundingClientRect().width)"), 390);
    eq(await b.eval("document.getElementById('entryBody').scrollWidth <= document.getElementById('entryBody').clientWidth + 1"), true);
    const footer = JSON.parse(await b.eval("JSON.stringify(document.getElementById('entrySave').getBoundingClientRect())"));
    ok(footer.bottom <= 844 + 1 && footer.left >= 0 && footer.right <= 390 + 1, 'save button visible in mobile footer: ' + JSON.stringify(footer));
    await b.screenshot('final-mobile-entry-edit.png');
    await b.eval("document.getElementById('entryBody').scrollTop = 520"); await sleep(120);
    await b.screenshot('final-mobile-entry-edit-lower.png');
    await b.click('#entryClose'); await sleep(150);
    await go('records'); await sleep(200); await b.screenshot('final-mobile-records.png');
    await go('report'); await sleep(200); await b.screenshot('final-mobile-report.png');
    await go('settings'); await sleep(200); await b.screenshot('final-mobile-settings.png');

    await go('home'); await sleep(150);
    await b.click('.nav-fab'); await sleep(80);
    c = await confirmState(); ok(c.open, 'FAB guard'); includes(c.title, '先清空示例');
    await b.click('#confirmOk'); await sleep(250);
    es = await entryState();
    eq(es.open, true); eq(es.selectedCat, null); eq(es.amount, '');
    eq(await b.eval('store.isDemo'), false);
    eq(await b.eval('store.records.length'), 0);
    eq(await b.eval('store.householdName'), '陈家小账本');
    eq(await b.eval('store.members'), ['我', '老伴', '女儿', '外孙']);
    eq(await b.eval("document.activeElement && document.activeElement.id"), 'entryDialog');
    eq(await b.eval("document.getElementById('entryDate').value"), today);
    for (const ch of '125') await clickKey(ch);
    await b.click('#entryCategories [data-entry-cat=groceries]');
    await b.click('#entrySave'); await sleep(250);
    es = await entryState(); eq(es.open, false);
    eq(await b.eval('store.records.length'), 1);
    const rec = JSON.parse(await b.eval('JSON.stringify(store.records[0])'));
    eq(rec.amountCents, 12500); eq(rec.category, 'groceries'); eq(rec.date, today);
    includes((await b.text('.hero-amount')).replace(/\s+/g, ''), '¥125.00');
    eq(await b.eval("document.querySelectorAll('.demo-banner').length"), 0);
    await b.screenshot('final-mobile-home-real.png');
    await overflowCheck('mobile 390 real home');
  });

  await step('方向跟随手机系统：清单不指定方向，横屏也能正常使用', async () => {
    const manifestInfo = await b.eval("fetch('manifest.webmanifest').then(function(r){return r.json();}).then(function(m){return JSON.stringify({hasOrientation:Object.prototype.hasOwnProperty.call(m,'orientation'), display:m.display});})", true);
    eq(JSON.parse(manifestInfo).hasOrientation, false);
    eq(JSON.parse(manifestInfo).display, 'standalone');
    eq(await b.eval("!!document.getElementById('rotateOverlay')"), false);
    eq(await b.eval("!!document.querySelector('meta[name=screen-orientation]')"), false);
    eq(await b.eval("typeof lockPortraitIfSupported"), 'undefined');
    await b.setViewport(844, 390, true, 2);
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
    await b.send('Emulation.setEmitTouchEventsForMouse', { enabled: true, configuration: 'mobile' });
    await sleep(350);
    eq(await b.eval("JSON.stringify([window.innerWidth, window.innerHeight])"), '[844,390]');
    eq(await b.eval("!!document.querySelector('.hero-amount')"), true);
    await overflowCheck('mobile 844 landscape home');
    await b.screenshot('final-mobile-landscape-home.png');
    await go('settings'); await overflowCheck('mobile 844 landscape settings'); await go('home');
    await b.setViewport(390, 844, true, 2); await sleep(280);
    await b.send('Emulation.setTouchEmulationEnabled', { enabled: false });
    await b.send('Emulation.setEmitTouchEventsForMouse', { enabled: false });
    eq(await b.eval("JSON.stringify([window.innerWidth, window.innerHeight])"), '[390,844]');
    eq((await b.text('.hero-amount')).replace(/\s+/g, '').indexOf('¥125.00') >= 0, true);
  });

  await step('同一链接安装到手机：安装提示可弹出系统安装，设置页有安装入口', async () => {
    await b.send('Emulation.setUserAgentOverride', { userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Mobile Safari/537.36' });
    await b.setViewport(390, 844, true, 2);
    await b.goto(base + 'index.html?installtest=1');
    await b.waitFor("document.querySelector('.hero-amount')", 6000, 'mobile UA home');
    eq(await b.eval("typeof installBannerHtml === 'function' && canOfferInstall()"), true);
    const firePrompt = "window.__installPromptCalls = 0; var e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = function(){ window.__installPromptCalls += 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e); true";
    let naturalPrompt = false;
    try { await b.waitFor("!!document.getElementById('installBanner')", 4000, 'natural install banner'); naturalPrompt = true; } catch (err) { naturalPrompt = false; }
    console.log('INFO 真实浏览器安装提示触发=' + naturalPrompt);
    if (!naturalPrompt) { await b.eval('(function(){ ' + firePrompt + ' })()'); }
    await b.waitFor("!!document.getElementById('installBanner')", 3000, 'install banner');
    includes(await b.text('#installBanner'), '把家账本装到手机');
    includes(await b.text('#installBanner [data-action="install-app"]'), '安装到手机');
    await overflowCheck('mobile 390 install banner');
    await b.screenshot('final-mobile-install-banner.png');
    await b.click('#installBanner [data-action="dismiss-install"]');
    await b.waitFor("!document.getElementById('installBanner')", 3000, 'banner dismissed');
    // 关掉提示条后，系统仍可能再次发出安装事件；从设置页的安装入口也能触发
    await b.eval('(function(){ ' + firePrompt + ' })()');
    await go('settings');
    await b.waitFor("document.querySelector('.install-panel')", 3000, 'install panel');
    includes(await b.text('.install-panel'), '安装到手机');
    includes(await b.text('#installPanelText'), '点下面的按钮');
    await overflowCheck('mobile 390 install settings');
    await b.screenshot('final-mobile-install-settings.png');
    await b.click('.install-panel [data-action="install-app"]');
    await sleep(180);
    eq(await b.eval("window.__installPromptCalls"), 1);
    includes(await b.eval("Array.from(document.querySelectorAll('#toastWrap .toast')).map(function(t){return t.textContent;}).join(' | ')"), '按手机提示确认安装');
    await b.waitFor("document.querySelector('.install-panel')", 3000, 'install panel after prompt');
    includes(await b.text('#installPanelText'), '浏览器菜单');
    await b.click('.install-panel [data-action="install-app"]');
    await sleep(140);
    includes(await b.eval("Array.from(document.querySelectorAll('#toastWrap .toast')).map(function(t){return t.textContent;}).join(' | ')"), '安装应用');
    await b.eval("window.dispatchEvent(new Event('appinstalled'))");
    await sleep(160);
    includes(await b.eval("Array.from(document.querySelectorAll('#toastWrap .toast')).map(function(t){return t.textContent;}).join(' | ')"), '已经装到手机桌面');
    await go('home');
  });

  console.log('');
  console.log('RESULT passed=' + passed + ' failed=' + failures.length);
  if (failures.length) {
    for (const f of failures) console.log('  FAILED: ' + f.name + ' -> ' + f.error);
  }
  console.log('BROWSER_ERRORS ' + JSON.stringify(b.errors));
  if (failures.length) process.exitCode = 1;
} catch (err) {
  console.error('E2E RUNNER CRASHED:', err && err.stack ? err.stack : err);
  process.exitCode = 2;
} finally {
  await b.close();
  server.close();
  try { fs.rmSync(WORK, { recursive: true, force: true }); } catch (err) { /* ignore */ }
}
