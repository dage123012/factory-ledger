import { startServer, launchBrowser, sleep, BrowserSession } from './helpers.mjs';

const { server, base } = await startServer();
const b1 = await launchBrowser();
let tab2 = null;
try {
  await b1.setViewport(1280, 860, false, 1);
  await b1.goto(base + 'index.html');
  await b1.waitFor("document.querySelector('.hero-amount')", 6000, 'tab1 home');
  await b1.click('.demo-banner [data-action=clear-demo]'); await sleep(100);
  await b1.click('#confirmOk'); await sleep(200);
  const res = await fetch('http://127.0.0.1:' + b1.port + '/json/new?' + encodeURIComponent(base + 'index.html'), { method: 'PUT' });
  const target = await res.json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise(function (resolve, reject) { ws.addEventListener('open', resolve, { once: true }); ws.addEventListener('error', function () { reject(new Error('ws error')); }, { once: true }); });
  tab2 = new BrowserSession(ws, null, null, {});
  await tab2.send('Runtime.enable'); await tab2.send('Page.enable');
  await tab2.send('Emulation.setDeviceMetricsOverride', { width: 1100, height: 800, deviceScaleFactor: 1, mobile: false });
  await tab2.waitFor("document.querySelector('.hero-amount') && store.records.length === 0", 6000, 'tab2 home');
  // add in tab 1
  await b1.click('.quick-btn[data-category=groceries]');
  await b1.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry');
  await b1.click('#keypad [data-key="1"]'); await b1.click('#keypad [data-key="2"]'); await b1.click('#keypad [data-key="3"]'); await b1.click('#keypad [data-key="."]'); await b1.click('#keypad [data-key="4"]');
  await b1.click('#entrySave'); await sleep(300);
  await tab2.waitFor("store.records.length === 1 && document.querySelector('.hero-amount').textContent.indexOf('123.40') >= 0", 5000, 'tab2 synced');
  const toast = await tab2.text('#toastWrap .toast');
  const info = JSON.parse(await tab2.eval("JSON.stringify({count:store.records.length, amount:store.records[0].amountCents, hero:document.querySelector('.hero-amount').textContent.replace(/\\s+/g,''), title:document.title})"));
  console.log('MULTITAB', JSON.stringify(info), 'toast=' + toast);
  if (info.count !== 1 || info.amount !== 12340 || toast.indexOf('另一个窗口更新') < 0) { console.log('MULTITAB_FAIL'); process.exitCode = 1; }
  else console.log('MULTITAB_PASS');
} catch (err) {
  console.error('MULTITAB_CRASH', err && err.stack ? err.stack : err);
  process.exitCode = 2;
} finally {
  if (tab2) { try { tab2.ws.close(); } catch (err) {} }
  await b1.close();
  server.close();
}
