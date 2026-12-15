'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const https = require('https');
const http = require('http');
const { spawn } = require('child_process');
const { app, dialog } = require('electron');

let busy = false;

function configPath() {
  return path.join(app.getPath('documents'), '厂记电脑数据', 'update-config.json');
}

const DEFAULT_MANIFEST_URL = 'https://dage123012.github.io/factory-ledger/update/version.json';

function readConfig() {
  try {
    if (fs.existsSync(configPath())) {
      var cfg = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
      if (cfg && typeof cfg.manifestUrl === 'string') return cfg;
    }
  } catch (err) {}
  return { manifestUrl: DEFAULT_MANIFEST_URL };
}

function compareVersions(a, b) {
  var pa = String(a || '').replace(/^v/i, '').split(/[.+-]/).map(function (x) { return Number(x) || 0; });
  var pb = String(b || '').replace(/^v/i, '').split(/[.+-]/).map(function (x) { return Number(x) || 0; });
  for (var i = 0; i < Math.max(pa.length, pb.length); i++) {
    var x = pa[i] || 0;
    var y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function fetchJson(url, redirects) {
  redirects = redirects || 0;
  return new Promise(function (resolve, reject) {
    var lib = url.indexOf('https:') === 0 ? https : http;
    var req = lib.get(url, { headers: { 'User-Agent': 'contract-ledger-updater' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        resolve(fetchJson(res.headers.location, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('HTTP ' + res.statusCode)); return; }
      var text = '';
      res.setEncoding('utf8');
      res.on('data', function (chunk) { text += chunk; });
      res.on('end', function () { try { resolve(JSON.parse(text)); } catch (err) { reject(new Error('版本文件格式不正确')); } });
    });
    req.setTimeout(15000, function () { req.destroy(new Error('连接超时')); });
    req.on('error', reject);
  });
}

function downloadFile(url, dest, redirects, onProgress) {
  redirects = redirects || 0;
  return new Promise(function (resolve, reject) {
    var lib = url.indexOf('https:') === 0 ? https : http;
    var req = lib.get(url, { headers: { 'User-Agent': 'contract-ledger-updater' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        resolve(downloadFile(res.headers.location, dest, redirects + 1, onProgress));
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('下载失败：HTTP ' + res.statusCode)); return; }
      var total = Number(res.headers['content-length']) || 0;
      var received = 0;
      var lastSent = 0;
      var file = fs.createWriteStream(dest);
      res.on('data', function (chunk) {
        received += chunk.length;
        var now = Date.now();
        if (onProgress && (now - lastSent > 80 || received === total)) {
          lastSent = now;
          onProgress(received, total);
        }
      });
      res.pipe(file);
      file.on('finish', function () { file.close(function () { resolve(dest); }); });
      file.on('error', reject);
      res.on('error', reject);
    });
    req.setTimeout(30000, function () { req.destroy(new Error('下载超时')); });
    req.on('error', reject);
  });
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function sendProgress(win, data) {
  try {
    if (win && !win.isDestroyed()) win.webContents.send('update:progress', data);
  } catch (err) {}
}

function psQuote(value) {
  return "'" + String(value).replace(/'/g, "''") + "'";
}

function expandZip(zipPath, dest) {
  return new Promise(function (resolve, reject) {
    var script = "$ErrorActionPreference = 'Stop'\nExpand-Archive -LiteralPath " + psQuote(zipPath) + " -DestinationPath " + psQuote(dest) + " -Force\n";
    var encoded = Buffer.from(script, 'utf16le').toString('base64');
    var child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', encoded], { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    var err = '';
    child.stderr.on('data', function (chunk) { err += chunk.toString(); });
    child.on('error', reject);
    child.on('exit', function (code) {
      if (code === 0) resolve();
      else reject(new Error('解压更新包失败：' + (err || ('退出码 ' + code))));
    });
  });
}

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  fs.readdirSync(src, { withFileTypes: true }).forEach(function (entry) {
    var from = path.join(src, entry.name);
    var to = path.join(dest, entry.name);
    if (entry.isDirectory()) copyDir(from, to);
    else fs.copyFileSync(from, to);
  });
}

async function applyUpdate(zipPath, expectedVersion, win) {
  var appDir = __dirname;
  var resourcesDir = path.dirname(appDir);
  var extractDir = path.join(app.getPath('temp'), 'contract-update-extract-' + Date.now());
  fs.mkdirSync(extractDir, { recursive: true });
  try {
    sendProgress(win, { phase: 'verifying', percent: 100 });
    await expandZip(zipPath, extractDir);
    var source = extractDir;
    if (fs.existsSync(path.join(extractDir, 'resources', 'app', 'desktop.html'))) source = path.join(extractDir, 'resources', 'app');
    if (!fs.existsSync(path.join(source, 'desktop.html'))) throw new Error('更新包缺少程序文件');
    var pkg = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8'));
    if (compareVersions(pkg.version, expectedVersion) !== 0) throw new Error('更新包版本不一致');
    var backup = path.join(resourcesDir, 'app-backup-' + Date.now());
    copyDir(appDir, backup);
    sendProgress(win, { phase: 'applying', percent: 100 });
    try {
      copyDir(source, appDir);
    } catch (copyErr) {
      try { copyDir(backup, appDir); } catch (rollbackErr) {}
      throw new Error('替换程序文件失败：' + String(copyErr && copyErr.message || copyErr));
    }
    sendProgress(win, { phase: 'restarting', percent: 100 });
    setTimeout(function () {
      try { app.relaunch({ args: process.argv.slice(1) }); } catch (err) {}
      app.exit(0);
    }, 700);
  } finally {
    try { fs.rmSync(extractDir, { recursive: true, force: true }); } catch (err) {}
  }
}

async function checkForUpdates(win, showDialog) {
  if (busy) return { ok: false, busy: true };
  var cfg = readConfig();
  if (!cfg || !cfg.manifestUrl) {
    if (showDialog && win) await dialog.showMessageBox(win, { type: 'info', title: '检查更新', message: '还没有配置更新地址', detail: '请先把 update-config.json 放到 文档\\厂记电脑数据 目录。' });
    return { ok: false, message: '未配置更新地址' };
  }
  try {
    var manifest = await fetchJson(cfg.manifestUrl);
    var localVersion = app.getVersion();
    if (!manifest || !manifest.version || !manifest.url) throw new Error('版本文件缺少 version 或 url');
    if (compareVersions(manifest.version, localVersion) <= 0) {
      if (showDialog && win) await dialog.showMessageBox(win, { type: 'info', title: '检查更新', message: '当前已经是最新版本', detail: '当前版本：' + localVersion });
      return { ok: true, upToDate: true, version: localVersion };
    }
    if (win) {
      const answer = await dialog.showMessageBox(win, { type: 'info', title: '发现新版本', message: '有新版本 ' + manifest.version + '，当前 ' + localVersion, detail: '更新只替换程序文件，不会动账本和备份。', buttons: ['立即更新', '稍后'], defaultId: 0, cancelId: 1 });
      if (answer.response !== 0) return { ok: true, deferred: true };
    }
    busy = true;
    var tmpZip = path.join(app.getPath('temp'), 'contract-update-' + Date.now() + '.zip');
    sendProgress(win, { phase: 'downloading', percent: 0, received: 0, total: 0 });
    await downloadFile(manifest.url, tmpZip, 0, function (received, total) {
      sendProgress(win, { phase: 'downloading', received: received, total: total, percent: total > 0 ? Math.min(99, Math.floor(received / total * 100)) : 0 });
    });
    if (manifest.sha256) {
      sendProgress(win, { phase: 'verifying', percent: 100 });
      var actual = sha256File(tmpZip);
      if (actual.toLowerCase() !== String(manifest.sha256).toLowerCase()) throw new Error('更新包校验失败');
    }
    await applyUpdate(tmpZip, manifest.version, win);
    return { ok: true, updating: true, version: manifest.version };
  } catch (err) {
    busy = false;
    sendProgress(win, { phase: 'error', message: String(err && err.message || err) });
    if (showDialog && win) await dialog.showMessageBox(win, { type: 'error', title: '更新失败', message: String(err && err.message || err) });
    return { ok: false, message: String(err && err.message || err) };
  }
}

module.exports = { checkForUpdates: checkForUpdates };
