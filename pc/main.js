'use strict';

const { app, BrowserWindow, ipcMain, shell, Menu, safeStorage, dialog } = require('electron');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const updater = require('./updater');

let win = null;
let downloadHandlerInstalled = false;
function uniqueDownloadPath(filename) {
  var dir = app.getPath('downloads');
  var ext = path.extname(filename);
  var base = ext ? filename.slice(0, -ext.length) : filename;
  var target = path.join(dir, filename);
  var n = 2;
  while (fs.existsSync(target)) { target = path.join(dir, base + ' (' + n + ')' + ext); n += 1; }
  return target;
}
const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) app.quit();
app.on('second-instance', function () {
  if (win) {
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
  }
});
let backupDir = '';
let dataDir = '';
let usersFile = '';
let auditFile = '';
let auditHeadFile = '';
let dataFile = '';
let configFile = '';
let watchDir = '';
let archiveDir = '';
let watcher = null;
let watchTimer = null;
const seenFiles = {};

function ensureDirs() {
  const docs = app.getPath('documents');
  backupDir = path.join(docs, '厂记电脑备份');
  dataDir = path.join(docs, '厂记电脑数据');
  usersFile = path.join(dataDir, 'users.json');
  auditFile = path.join(dataDir, 'audit.jsonl');
  auditHeadFile = path.join(dataDir, 'audit.head');
  dataFile = path.join(dataDir, 'data.enc');
  configFile = path.join(dataDir, 'config.json');
  watchDir = path.join(docs, '厂记同步');
  archiveDir = path.join(dataDir, '原始备份');
  [backupDir, dataDir, watchDir, archiveDir].forEach(function (d) { fs.mkdirSync(d, { recursive: true }); });
  try {
    const cfg = JSON.parse(fs.readFileSync(configFile, 'utf8'));
    if (cfg && typeof cfg.watchDir === 'string' && cfg.watchDir) watchDir = cfg.watchDir;
  } catch (e) {}
  fs.mkdirSync(watchDir, { recursive: true });
}

// 桌面快捷方式的图标指向安装目录上一级的 厂记.ico；更新只覆盖 resources\app。
// 每次启动时把新图标同步过去，让已经安装旧版的电脑更新后也能换掉旧图标。
function syncOuterShortcutIcon() {
  try {
    const source = path.join(__dirname, '厂记.ico');
    const target = path.join(path.dirname(path.dirname(__dirname)), '厂记.ico');
    if (!fs.existsSync(source) || path.resolve(source) === path.resolve(target)) return;
    let before = null;
    try { before = fs.readFileSync(target); } catch (e) {}
    const next = fs.readFileSync(source);
    if (before && before.equals(next)) return;
    fs.copyFileSync(source, target);
    try {
      const iconCache = require('child_process').spawn(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'ie4uinit.exe'), ['-show'], { stdio: 'ignore', windowsHide: true });
      iconCache.on('error', function () {});
    } catch (e) {}
  } catch (e) {}
}

function loadUsers() {
  try {
    const raw = fs.readFileSync(usersFile, 'utf8');
    const list = JSON.parse(raw);
    return Array.isArray(list) ? list : [];
  } catch (err) { return []; }
}

function saveUsers(users) {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(usersFile, JSON.stringify(Array.isArray(users) ? users : [], null, 2), 'utf8');
}

function readEncryptedFile(file) {
  try {
    if (!fs.existsSync(file)) return null;
    const parsed = JSON.parse(safeStorage.decryptString(fs.readFileSync(file)));
    const data = parsed && parsed.data ? parsed.data : parsed;
    return data && Array.isArray(data.records) ? data : null;
  } catch (err) { return null; }
}

function newestBackup(ext) {
  try {
    const files = fs.readdirSync(backupDir)
      .filter(function (n) { return n.toLowerCase().endsWith(ext); })
      .map(function (n) { const full = path.join(backupDir, n); return { full: full, mtime: fs.statSync(full).mtimeMs }; })
      .sort(function (a, b) { return b.mtime - a.mtime; });
    return files.length ? files[0].full : '';
  } catch (err) { return ''; }
}

function loadSecure() {
  if (!safeStorage.isEncryptionAvailable()) return null;
  const direct = readEncryptedFile(dataFile);
  if (direct) return direct;
  const bak = readEncryptedFile(dataFile + '.bak');
  if (bak) { audit('自动恢复上一版数据', dataFile + '.bak'); return bak; }
  const encBackup = newestBackup('.enc');
  if (encBackup) {
    const restored = readEncryptedFile(encBackup);
    if (restored) { audit('自动恢复加密备份', encBackup); return restored; }
  }
  const jsonBackup = newestBackup('.json');
  if (jsonBackup) {
    try {
      const parsed = JSON.parse(fs.readFileSync(jsonBackup, 'utf8'));
      const data = parsed && parsed.data ? parsed.data : parsed;
      if (data && Array.isArray(data.records)) { audit('自动恢复旧版 JSON 备份', jsonBackup); return data; }
    } catch (err) {}
  }
  return null;
}

function userDataStatus() {
  var hasData = false, hasBackup = false;
  try { hasData = fs.existsSync(dataFile); } catch (e) {}
  try { hasBackup = fs.existsSync(dataFile + '.bak') || !!newestBackup('.enc') || !!newestBackup('.json'); } catch (e) {}
  var encryptionAvailable = false;
  try { encryptionAvailable = safeStorage.isEncryptionAvailable(); } catch (e) {}
  return { hasData: hasData, hasBackup: hasBackup, encryptionAvailable: encryptionAvailable };
}

function saveSecure(data) {
  try {
    if (!safeStorage.isEncryptionAvailable()) return false;
    const buf = safeStorage.encryptString(JSON.stringify(data));
    fs.mkdirSync(dataDir, { recursive: true });
    try { if (fs.existsSync(dataFile)) fs.copyFileSync(dataFile, dataFile + '.bak'); } catch (e) {}
    fs.writeFileSync(dataFile, buf);
    return true;
  } catch (err) { return false; }
}

function auditHash(prev, at, action, detail) {
  return crypto.createHash('sha256').update(String(prev) + '|' + at + '|' + action + '|' + detail).digest('hex');
}

function audit(action, detail) {
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    let prev = '';
    try { prev = fs.readFileSync(auditHeadFile, 'utf8').trim(); } catch (e) {}
    const at = new Date().toISOString();
    const hash = auditHash(prev, at, action, detail || '');
    const line = { v: 2, at: at, action: action, detail: detail || '', prev: prev, hash: hash };
    fs.appendFileSync(auditFile, JSON.stringify(line) + '\n', 'utf8');
    fs.writeFileSync(auditHeadFile, hash, 'utf8');
  } catch (err) {}
}

function verifyAudit() {
  try {
    if (!fs.existsSync(auditFile)) return { ok: true, count: 0 };
    const lines = fs.readFileSync(auditFile, 'utf8').split(/\r?\n/).filter(Boolean);
    let prev = '';
    for (let i = 0; i < lines.length; i++) {
      const entry = JSON.parse(lines[i]);
      if (entry.v !== 2 || entry.prev !== prev) return { ok: false, count: i, brokenAt: i + 1, reason: 'chain' };
      if (entry.hash !== auditHash(prev, entry.at, entry.action, entry.detail)) return { ok: false, count: i, brokenAt: i + 1, reason: 'hash' };
      prev = entry.hash;
    }
    let head = '';
    try { head = fs.readFileSync(auditHeadFile, 'utf8').trim(); } catch (e) {}
    if (head && head !== prev) return { ok: false, count: lines.length, brokenAt: lines.length, reason: 'head' };
    return { ok: true, count: lines.length };
  } catch (err) { return { ok: false, count: 0, reason: String(err && err.message || err) }; }
}

function pruneBackups() {
  try {
    const files = fs.readdirSync(backupDir)
      .filter(function (name) { return name.toLowerCase().endsWith('.enc'); })
      .map(function (name) {
        const full = path.join(backupDir, name);
        return { full: full, mtime: fs.statSync(full).mtimeMs };
      })
      .sort(function (a, b) { return b.mtime - a.mtime; });
    files.slice(30).forEach(function (f) { try { fs.unlinkSync(f.full); } catch (e) {} });
  } catch (e) {}
}

function writeBackup(data) {
  if (!data || !Array.isArray(data.records) || !safeStorage.isEncryptionAvailable()) return '';
  ensureDirs();
  const now = new Date();
  const stamp = now.toISOString().replace(/[-:T]/g, '').slice(0, 17);
  const file = path.join(backupDir, '代加工备份-' + stamp + '.enc');
  const payload = { format: 'contract-ledger-backup', exportedAt: now.toISOString(), data: data };
  fs.writeFileSync(file, safeStorage.encryptString(JSON.stringify(payload)));
  pruneBackups();
  return file;
}

async function restoreBackup() {
  const picked = await dialog.showOpenDialog({
    title: '选择加密备份',
    properties: ['openFile'],
    filters: [{ name: '加密备份', extensions: ['enc'] }]
  });
  if (picked.canceled || !picked.filePaths.length) return { ok: false, cancelled: true };
  try {
    if (!safeStorage.isEncryptionAvailable()) return { ok: false, message: '系统加密不可用' };
    const parsed = JSON.parse(safeStorage.decryptString(fs.readFileSync(picked.filePaths[0])));
    const data = parsed && parsed.data ? parsed.data : parsed;
    if (!data || !Array.isArray(data.records)) return { ok: false, message: '不是有效的备份' };
    audit('恢复加密备份', picked.filePaths[0]);
    return { ok: true, data: data, file: picked.filePaths[0] };
  } catch (err) { return { ok: false, message: String(err && err.message || err) }; }
}

function archiveIncoming(file) {
  const buf = fs.readFileSync(file);
  const hash = crypto.createHash('sha256').update(buf).digest('hex');
  if (seenFiles[hash]) return null;
  seenFiles[hash] = true;
  const parsed = JSON.parse(buf.toString('utf8'));
  const data = parsed && parsed.data ? parsed.data : parsed;
  if (!data || !Array.isArray(data.records)) return null;
  const name = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 17) + '-' + hash.slice(0, 8) + '.enc';
  const dest = path.join(archiveDir, name);
  if (safeStorage.isEncryptionAvailable()) fs.writeFileSync(dest, safeStorage.encryptString(buf.toString('utf8')));
  else fs.copyFileSync(file, dest);
  audit('发现同步备份', path.basename(file));
  return { data: data, file: file, archive: dest };
}

function scanWatch() {
  try {
    const files = fs.readdirSync(watchDir)
      .filter(function (n) { return n.toLowerCase().endsWith('.json'); })
      .map(function (n) { const full = path.join(watchDir, n); return { full: full, mtime: fs.statSync(full).mtimeMs }; })
      .sort(function (a, b) { return a.mtime - b.mtime; });
    files.forEach(function (f) {
      try {
        const snap = archiveIncoming(f.full);
        if (snap && win && !win.isDestroyed()) win.webContents.send('pc:incoming', snap);
      } catch (err) {}
    });
  } catch (err) {}
}

function startWatch() {
  if (watcher) { try { watcher.close(); } catch (e) {} }
  fs.mkdirSync(watchDir, { recursive: true });
  watcher = fs.watch(watchDir, { persistent: true }, function () {
    clearTimeout(watchTimer);
    watchTimer = setTimeout(scanWatch, 500);
  });
  setTimeout(scanWatch, 600);
}

function createWindow() {
  win = new BrowserWindow({
    width: 500,
    height: 660,
    minWidth: 420,
    minHeight: 520,
    title: '代加工账本',
    backgroundColor: '#e8f2ec',
    icon: path.join(__dirname, '厂记.ico'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      devTools: false
    }
  });
  Menu.setApplicationMenu(null);
  win.center();
  if (!downloadHandlerInstalled) {
    downloadHandlerInstalled = true;
    win.webContents.session.on('will-download', function (event, item) {
      try {
        var filename = item.getFilename() || ('导出-' + Date.now() + '.bin');
        item.setSavePath(uniqueDownloadPath(filename));
      } catch (err) {}
    });
  }
  win.loadFile(path.join(__dirname, 'desktop.html'));
  win.webContents.on('before-input-event', function (event, input) {
    const key = String(input.key || '').toLowerCase();
    if (key === 'f12' || (input.control && input.shift && (key === 'i' || key === 'j'))) event.preventDefault();
  });
  win.webContents.on('context-menu', function (event) { event.preventDefault(); });
}

function setWindowMode(mode, width, height) {
  if (!win || win.isDestroyed()) return;
  try {
    if (win.isMaximized()) win.unmaximize();
    if (mode === 'app') {
      win.setMinimumSize(1080, 680);
      win.setSize(1360, 860);
      win.center();
    } else if (mode === 'login') {
      var w = Math.max(360, Math.min(800, Math.round(Number(width) || 500)));
      var h = Math.max(280, Math.min(900, Math.round(Number(height) || 660)));
      win.setMinimumSize(360, 280);
      win.setContentSize(w, h);
      win.center();
    }
  } catch (err) {}
}

app.whenReady().then(function () {
  if (!hasSingleInstanceLock) return;
  ensureDirs();
  syncOuterShortcutIcon();
  createWindow();
  startWatch();
  setTimeout(function () { updater.checkForUpdates(win, false).catch(function () {}); }, 3000);
  app.on('activate', function () {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', function () {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.on('secure:load-sync', function (event) { event.returnValue = loadSecure(); });
ipcMain.on('secure:status-sync', function (event) {
  try { event.returnValue = userDataStatus(); }
  catch (err) { event.returnValue = { hasData: false, hasBackup: false, encryptionAvailable: false }; }
});
ipcMain.on('secure:save-sync', function (event, data) { event.returnValue = saveSecure(data); });
ipcMain.on('auth:load-sync', function (event) { event.returnValue = loadUsers(); });
ipcMain.on('auth:save-sync', function (event, users) {
  try { saveUsers(users); event.returnValue = true; } catch (err) { event.returnValue = false; }
});

ipcMain.on('auth:window-mode', function (_event, mode, width, height) {
  if (mode === 'login') setWindowMode('login', width, height);
  else if (mode === 'app') setWindowMode('app');
});

ipcMain.handle('audit:add', function (_event, entry) {
  if (entry && entry.action) audit(entry.action, entry.detail || '');
  return true;
});
ipcMain.handle('audit:verify', function () { return verifyAudit(); });
ipcMain.handle('audit:open', function () {
  try { fs.mkdirSync(dataDir, { recursive: true }); if (!fs.existsSync(auditFile)) fs.writeFileSync(auditFile, '', 'utf8'); } catch (e) {}
  shell.openPath(auditFile);
  return true;
});

ipcMain.handle('update:check', function () { return updater.checkForUpdates(win, true); });
ipcMain.handle('export:pdf', async function () {
  if (!win || win.isDestroyed()) return { ok: false, message: '窗口未打开' };
  try {
    var pdf = await win.webContents.printToPDF({ printBackground: true, landscape: true, pageSize: 'A4' });
    var d = new Date();
    var stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    var target = uniqueDownloadPath('代加工报表-' + stamp + '.pdf');
    fs.writeFileSync(target, pdf);
    return { ok: true, file: target };
  } catch (err) { return { ok: false, message: String(err && err.message || err) }; }
});

ipcMain.handle('pc:backup', function (_event, data) {
  try { return { ok: true, file: writeBackup(data) }; }
  catch (err) { return { ok: false, message: String(err && err.message || err) }; }
});
ipcMain.handle('pc:restore-backup', function () { return restoreBackup(); });
ipcMain.handle('pc:open-backup', function () { return shell.openPath(backupDir); });
ipcMain.handle('pc:choose-watch', async function () {
  const picked = await dialog.showOpenDialog({ title: '选择同步文件夹', properties: ['openDirectory'] });
  if (picked.canceled || !picked.filePaths.length) return { ok: false, cancelled: true };
  watchDir = picked.filePaths[0];
  fs.mkdirSync(watchDir, { recursive: true });
  try { fs.writeFileSync(configFile, JSON.stringify({ watchDir: watchDir }, null, 2), 'utf8'); } catch (e) {}
  startWatch();
  audit('修改同步文件夹', watchDir);
  return { ok: true, dir: watchDir };
});
ipcMain.handle('pc:get-watch', function () { return { dir: watchDir }; });
