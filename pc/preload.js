const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('pcDesktop', {
  backup: function (data) { return ipcRenderer.invoke('pc:backup', data); },
  restoreBackup: function () { return ipcRenderer.invoke('pc:restore-backup'); },
  openBackup: function () { return ipcRenderer.invoke('pc:open-backup'); },
  checkUpdate: function () { return ipcRenderer.invoke('update:check'); },
  savePdf: function () { return ipcRenderer.invoke('export:pdf'); },
  onUpdateProgress: function (callback) { ipcRenderer.on('update:progress', function (_event, data) { callback(data); }); },
  chooseWatch: function () { return ipcRenderer.invoke('pc:choose-watch'); },
  getWatch: function () { return ipcRenderer.invoke('pc:get-watch'); },
  onIncoming: function (callback) { ipcRenderer.on('pc:incoming', function (_event, payload) { callback(payload); }); }
});

contextBridge.exposeInMainWorld('pcSecure', {
  status: function () { return ipcRenderer.sendSync('secure:status-sync'); },
  load: function () { return ipcRenderer.sendSync('secure:load-sync'); },
  save: function (data) { return ipcRenderer.sendSync('secure:save-sync', data); }
});

contextBridge.exposeInMainWorld('pcAuth', {
  loadUsers: function () { return ipcRenderer.sendSync('auth:load-sync'); },
  saveUsers: function (users) { return ipcRenderer.sendSync('auth:save-sync', users); },
  setWindowMode: function (mode, width, height) { ipcRenderer.send('auth:window-mode', mode, width, height); },
  audit: function (entry) { return ipcRenderer.invoke('audit:add', entry); },
  verifyAudit: function () { return ipcRenderer.invoke('audit:verify'); },
  openAudit: function () { return ipcRenderer.invoke('audit:open'); }
});
