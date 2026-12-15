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

function downloadFile(url, dest, redirects) {
  redirects = redirects || 0;
  return new Promise(function (resolve, reject) {
    var lib = url.indexOf('https:') === 0 ? https : http;
    var req = lib.get(url, { headers: { 'User-Agent': 'contract-ledger-updater' } }, function (res) {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location && redirects < 5) {
        res.resume();
        resolve(downloadFile(res.headers.location, dest, redirects + 1));
        return;
      }
      if (res.statusCode !== 200) { reject(new Error('下载失败：HTTP ' + res.statusCode)); return; }
      var file = fs.createWriteStream(dest);
      res.pipe(file);
      file.on('finish', function () { file.close(function () { resolve(dest); }); });
      file.on('error', reject);
    });
    req.setTimeout(30000, function () { req.destroy(new Error('下载超时')); });
    req.on('error', reject);
  });
}

function sha256File(file) {
  return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
}

function runUpdater(zipPath) {
  var appDir = __dirname;
  var resourcesDir = path.dirname(appDir);
  var backup = path.join(resourcesDir, 'app-backup-' + Date.now());
  var tempDir = path.join(app.getPath('temp'), 'contract-update-' + Date.now());
  var script = path.join(tempDir, 'apply-update.ps1');
  fs.mkdirSync(tempDir, { recursive: true });
  var ps = [
    'param([string]$AppDir,[string]$Zip,[string]$Exe,[int]$WaitPid,[string]$Backup)',
    'for($i=0; $i -lt 60; $i++){ if(-not (Get-Process -Id $WaitPid -ErrorAction SilentlyContinue)){ break }; Start-Sleep -Milliseconds 500 }',
    '$tmp = Join-Path $env:TEMP ("contract-update-extract-" + [guid]::NewGuid().ToString("N"))',
    'New-Item -ItemType Directory -Force -Path $tmp | Out-Null',
    '$ok = $false',
    'try {',
    '  Expand-Archive -LiteralPath $Zip -DestinationPath $tmp -Force',
    '  $source = $tmp',
    '  if (Test-Path (Join-Path $tmp "resources\\app\\desktop.html")) { $source = Join-Path $tmp "resources\\app" }',
    '  if (-not (Test-Path (Join-Path $source "desktop.html"))) { throw "Update package missing desktop.html" }',
    '  if (Test-Path $AppDir) {',
    '    if (Test-Path $Backup) { Remove-Item -LiteralPath $Backup -Recurse -Force }',
    '    Rename-Item -LiteralPath $AppDir -NewName (Split-Path $Backup -Leaf)',
    '  }',
    '  New-Item -ItemType Directory -Force -Path $AppDir | Out-Null',
    '  Copy-Item -Path (Join-Path $source "*") -Destination $AppDir -Recurse -Force',
    '  $ok = $true',
    '  Start-Process -FilePath $Exe -ArgumentList @($AppDir)',
    '} catch {',
    '  if (Test-Path $AppDir) { Remove-Item -LiteralPath $AppDir -Recurse -Force -ErrorAction SilentlyContinue }',
    '  if (Test-Path $Backup) { Rename-Item -LiteralPath $Backup -NewName "app" }',
    '  if (Test-Path $AppDir) { Start-Process -FilePath $Exe -ArgumentList @($AppDir) }',
    '} finally {',
    '  if ($ok -and (Test-Path $Backup)) { Remove-Item -LiteralPath $Backup -Recurse -Force -ErrorAction SilentlyContinue }',
    '  if (Test-Path $tmp) { Remove-Item -LiteralPath $tmp -Recurse -Force -ErrorAction SilentlyContinue }',
    '}'
  ].join('\r\n');
  fs.writeFileSync(script, ps, 'utf8');
  var child = spawn('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', script, '-AppDir', appDir, '-Zip', zipPath, '-Exe', process.execPath, '-WaitPid', String(process.pid), '-Backup', backup], { detached: true, stdio: 'ignore' });
  child.unref();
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
    await downloadFile(manifest.url, tmpZip);
    if (manifest.sha256) {
      var actual = sha256File(tmpZip);
      if (actual.toLowerCase() !== String(manifest.sha256).toLowerCase()) throw new Error('更新包校验失败');
    }
    runUpdater(tmpZip);
    setTimeout(function () { app.quit(); }, 500);
    return { ok: true, updating: true, version: manifest.version };
  } catch (err) {
    busy = false;
    if (showDialog && win) await dialog.showMessageBox(win, { type: 'error', title: '更新失败', message: String(err && err.message || err) });
    return { ok: false, message: String(err && err.message || err) };
  }
}

module.exports = { checkForUpdates: checkForUpdates };
