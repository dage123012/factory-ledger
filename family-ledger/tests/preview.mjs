import { startServer, launchBrowser, sleep, ROOT } from './helpers.mjs';
import path from 'node:path';

const PREVIEW = path.join(ROOT, 'screenshots');
const { server, base } = await startServer();
const b = await launchBrowser();
try {
  await b.setViewport(1440, 900, false, 1);
  await b.goto(base + 'index.html');
  await b.waitFor("document.querySelector('.hero-amount')", 6000, 'home');
  await sleep(500);
  await b.screenshot('preview-desktop-home.png', false, PREVIEW);

  for (const route of ['records', 'report', 'settings']) {
    await b.goHash('#/' + route);
    await sleep(480);
    await b.screenshot('preview-desktop-' + route + '.png', false, PREVIEW);
  }

  await b.eval("document.querySelector('.category-settings-panel').scrollIntoView({block:'start'})"); await sleep(280);
  await b.screenshot('preview-desktop-categories.png', false, PREVIEW);
  await b.eval("document.querySelector('.quick-picker-panel').scrollIntoView({block:'start'})"); await sleep(280);
  await b.screenshot('preview-desktop-quick-picker.png', false, PREVIEW);
  await b.eval("document.querySelector('.category-settings-panel').scrollIntoView({block:'start'})"); await sleep(200);
  await b.eval("(function(){var el=document.getElementById('customCategoryName');var d=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value');d.set.call(el,'旅游');el.dispatchEvent(new Event('input',{bubbles:true}));return el.value;})()");
  await b.click('[data-action="pick-custom-icon"][data-value="i-ticket"]'); await sleep(70);
  await b.eval("document.getElementById('customCategoryForm').requestSubmit()"); await sleep(300);
  await b.eval("document.querySelector('.category-settings-panel').scrollIntoView({block:'start'})"); await sleep(260);
  await b.screenshot('preview-desktop-categories-custom.png', false, PREVIEW);
  await b.eval("document.querySelector('.quick-picker-panel').scrollIntoView({block:'start'})"); await sleep(280);
  await b.screenshot('preview-desktop-quick-picker-custom.png', false, PREVIEW);
  await b.goHash('#/home'); await sleep(500);
  await b.screenshot('preview-desktop-home-custom.png', false, PREVIEW);

  await b.goHash('#/home');
  await sleep(350);
  await b.click('.quick-btn[data-category=groceries]');
  await sleep(250);
  await b.click('#confirmOk');
  await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'entry');
  await sleep(450);
  await b.click('#keypad [data-key="2"]'); await b.click('#keypad [data-key="8"]');
  await b.click('#keypad [data-key="."]'); await b.click('#keypad [data-key="5"]');
  await sleep(180);
  await b.screenshot('preview-desktop-entry.png', false, PREVIEW);
  await b.click('#amountClear'); await sleep(60);
  await b.click('#entryClose'); await sleep(180);

  // Mobile, fresh demo
  await b.setViewport(390, 844, true, 2);
  await b.eval("localStorage.removeItem(STORAGE_KEY)");
  await b.goto(base + 'index.html?preview=mobile1');
  await b.waitFor("document.querySelector('.hero-amount')", 6000, 'mobile home');
  await sleep(500);
  await b.screenshot('preview-mobile-home.png', false, PREVIEW);

  await b.click('.nav-fab');
  await sleep(260);
  await b.click('#confirmOk');
  await b.waitFor("!document.getElementById('entryLayer').hidden", 3000, 'mobile entry');
  await sleep(500);
  await b.screenshot('preview-mobile-entry.png', false, PREVIEW);
  await b.click('#entryClose'); await sleep(220);

  await b.eval("localStorage.removeItem(STORAGE_KEY)");
  await b.goto(base + 'index.html?preview=mobile2');
  await b.waitFor("document.querySelector('.hero-amount')", 6000, 'mobile home 2');
  await sleep(400);
  for (const route of ['records', 'report', 'settings']) {
    await b.goHash('#/' + route);
    await sleep(480);
    await b.screenshot('preview-mobile-' + route + '.png', false, PREVIEW);
  }
  await b.eval("document.querySelector('.quick-picker-panel').scrollIntoView({block:'start'})"); await sleep(280);
  await b.screenshot('preview-mobile-quick-picker.png', false, PREVIEW);
  await b.eval("document.querySelector('.category-settings-panel').scrollIntoView({block:'start'})"); await sleep(280);
  await b.screenshot('preview-mobile-categories.png', false, PREVIEW);
  console.log('PREVIEW_DONE errors=' + JSON.stringify(b.errors));
} finally {
  await b.close();
  server.close();
}
