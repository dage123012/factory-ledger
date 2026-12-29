(function () {
  'use strict';

  var Core = window.WorkCore;
  var DATA_KEY = 'cj-workshop-data-v1';
  var AUTH_KEY = 'cj-workshop-auth-v1';
  var TAB_NAMES = { entry: '记工', summary: '汇总', workers: '员工', rates: '工序工价', data: '设置' };
  var APP_VERSION = '1.0.1';
  var UPDATE_CACHE_PREFIX = 'changji-workshop-';

  var state = {
    data: null, auth: null, tab: 'entry', admin: false,
    date: Core.dateKey(new Date()), month: Core.monthKey(Core.dateKey(new Date())),
    selectedProcessId: null, selectedWorkerIds: [], qty: '',
    summaryWorkerId: null, _scrollDetail: false, _loadError: '',
    staffId: null, staffProcessId: null, staffQty: '', staffSaved: null
  };
  var confirmAction = null;
  var pendingRateChange = null;
  var toastTimer = null;
  var toastAction = null;

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }
  function ic(name, cls) { return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true"><use href="#ic-' + name + '"></use></svg>'; }
  function today() { return Core.dateKey(new Date()); }
  function currentMonth() { return Core.monthKey(today()); }
  function rateText(n) { return '¥' + (Math.round(Number(n) * 1000) / 1000).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 3 }); }
  function timeLabel(ts) {
    ts = Number(ts);
    if (!(ts > 1e12)) return '';
    try { return new Date(ts).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', hour12: false }); } catch (e) { return ''; }
  }
  function safeFile(s) { return String(s || '车间记工').replace(/[\\/:*?"<>|]/g, '-').replace(/\s+/g, '').slice(0, 60); }
  function preferredAlgo() { return (window.crypto && window.crypto.subtle && window.TextEncoder) ? 'sha256' : 'fallback'; }

  function fallbackHash(text) {
    var h1 = 0xdeadbeef ^ 0x6a09e667, h2 = 0x41c6ce57 ^ 0xbb67ae85, h3 = 0xc2b2ae35 ^ 0x3c6ef372, h4 = 0x165667b1 ^ 0xa54ff53a;
    for (var i = 0; i < text.length; i++) {
      var c = text.charCodeAt(i);
      h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677);
      h3 = Math.imul(h3 ^ c, 2246822519); h4 = Math.imul(h4 ^ c, 3266489917);
    }
    var hex = function (n) { return (n >>> 0).toString(16).padStart(8, '0'); };
    return hex(h1) + hex(h2) + hex(h3) + hex(h4) + hex(h1 ^ h3) + hex(h2 ^ h4);
  }
  function hashSecret(text, salt, algo) {
    var msg = String(salt) + '\n' + String(text);
    var want = algo || preferredAlgo();
    if (want === 'fallback') return Promise.resolve(fallbackHash(msg));
    if (!(window.crypto && window.crypto.subtle && window.TextEncoder)) return Promise.reject(new Error('当前浏览器无法核对密码，请用 https 地址打开。'));
    return window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(msg)).then(function (buf) {
      var a = new Uint8Array(buf), out = '';
      for (var i = 0; i < a.length; i++) out += a[i].toString(16).padStart(2, '0');
      return out;
    });
  }
  function verifySecret(password, auth) {
    var fallback = fallbackHash(String(auth.salt) + '\n' + String(password));
    if (auth.algo === 'fallback') return Promise.resolve(fallback === auth.hash);
    if (window.crypto && window.crypto.subtle && window.TextEncoder) {
      return hashSecret(password, auth.salt, 'sha256').then(function (hash) {
        return hash === auth.hash || (!!auth.fallback && fallback === auth.fallback);
      });
    }
    // 从 file:// 打开时没有 crypto.subtle，用创建账号时同时保存的备用校验值核对
    return Promise.resolve(!!auth.fallback && fallback === auth.fallback);
  }
  function makeSalt() {
    var bytes = new Uint8Array(16);
    if (window.crypto && window.crypto.getRandomValues) window.crypto.getRandomValues(bytes);
    else for (var i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    var s = '';
    for (var j = 0; j < bytes.length; j++) s += bytes[j].toString(16).padStart(2, '0');
    return s;
  }

  /* ---------- 本地存储 ---------- */
  function saveAuth() {
    try { localStorage.setItem(AUTH_KEY, JSON.stringify(state.auth)); return true; }
    catch (err) { return false; }
  }
  function readAuth() {
    try {
      var a = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null');
      if (a && a.username && a.salt && a.hash) return a;
    } catch (err) {}
    return null;
  }
  function persistData() {
    try {
      state.data.rev = Core.uid('rev');
      state.data.updatedAt = Date.now();
      localStorage.setItem(DATA_KEY, JSON.stringify(state.data));
      return true;
    } catch (err) {
      toast('保存失败：本机存储不可用或空间已满，请先导出备份');
      return false;
    }
  }
  function loadData() {
    var rawText = null;
    try { rawText = localStorage.getItem(DATA_KEY); } catch (err) {}
    try {
      if (rawText) return Core.normalize(JSON.parse(rawText));
    } catch (err) {
      if (rawText) { try { localStorage.setItem(DATA_KEY + '-broken-' + Date.now(), rawText); } catch (e) {} }
      state._loadError = '本机数据读取失败，已先载入示例数据；原数据已另存。';
    }
    return Core.normalize(Core.makeSeed());
  }

  /* ---------- 提示与弹层 ---------- */
  function hideToast() { var el = $('#toast'); if (el) el.classList.remove('show'); toastAction = null; }
  function toast(message, opts) {
    opts = opts || {};
    var el = $('#toast');
    el.innerHTML = '<span>' + esc(message) + '</span>' + (opts.actionLabel ? '<button type="button" id="toastAction">' + esc(opts.actionLabel) + '</button>' : '');
    el.classList.add('show');
    toastAction = opts.onAction || null;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, opts.duration || (opts.actionLabel ? 6500 : 2800));
  }
  function openModal(html) {
    var overlay = $('#overlay');
    overlay.innerHTML = '<div class="modal" role="dialog" aria-modal="true">' + html + '</div>';
    overlay.hidden = false;
    document.body.style.overflow = 'hidden';
  }
  function closeModal() {
    var overlay = $('#overlay');
    overlay.hidden = true; overlay.innerHTML = '';
    document.body.style.overflow = '';
    confirmAction = null; pendingRateChange = null;
  }
  function modalHead(title, desc) {
    return '<div class="modal-head"><div><h2>' + esc(title) + '</h2>' + (desc ? '<p>' + desc + '</p>' : '') + '</div><button type="button" class="icon-btn plain" data-modal="close" aria-label="关闭">' + ic('x') + '</button></div>';
  }
  function openConfirm(title, bodyHtml, opts) {
    opts = opts || {};
    confirmAction = opts.onConfirm || null;
    openModal(modalHead(title) + '<div class="confirm-body">' + bodyHtml + '</div><div class="modal-actions"><button type="button" class="btn" data-modal="close">取消</button><button type="button" class="btn ' + (opts.danger ? 'btn-danger' : 'btn-primary') + '" data-modal="confirm">' + esc(opts.confirmLabel || '确定') + '</button></div>');
  }
  function field(label, html) { return '<div class="field"><label>' + esc(label) + '</label>' + html + '</div>'; }

  /* ---------- 登录 / 首次设置 ---------- */
  function authBrandHtml(setup) {
    return '<section class="auth-brand">' +
      '<div class="auth-brand-top"><img src="assets/logo-256.png" alt="厂记 Logo"><div><b>厂记</b><small>户外桌椅 · 车间记工</small></div></div>' +
      '<div class="auth-brand-copy"><p class="auth-kicker">厂记 · 车间记工</p><h1>' + (setup ? '把车间的工，<br>记得明明白白。' : '车间记工，<br>一笔一笔算清楚。') + '</h1>' +
      '<p>员工点自己的名字就能记工；管理员只管工序工价、汇总和核对。</p>' +
      '<ul class="auth-points"><li>点自己的名字，选工序、点数量就行</li><li>工价管理员定，改价不糊涂</li><li>工资汇总、明细一键导出</li></ul></div>' +
      '<div class="auth-brand-foot">数据只保存在这台设备，不用联网；换设备前请导出备份。</div>' +
      '</section>';
  }
  function renderAuth(opts) {
    opts = opts || {};
    var setup = !state.auth;
    var auth = $('#auth');
    var workshop = setup ? ((state.data && state.data.workshop) || '户外座椅厂') : '';
    var defaultUser = setup ? ((state.data && state.data.adminName) || 'admin') : '';
    var userVal = opts.username != null ? opts.username : defaultUser;
    auth.innerHTML = authBrandHtml(setup) +
      '<section class="auth-panel"><div class="auth-card">' +
      '<div class="auth-card-head"><span class="auth-seal" aria-hidden="true">记</span><h2>' + (setup ? '设置管理员' : '管理员登录') + '</h2>' +
      '<p>' + (setup ? '第一次使用，先设置车间名称和管理员登录账号。' : '输入账号和密码，进入管理页。') + '</p></div>' +
      '<form id="authForm" class="auth-form" autocomplete="off" novalidate>' +
      (setup ? field('车间名称', '<input id="authWorkshop" name="workshop" type="text" maxlength="40" autocomplete="organization" value="' + esc(workshop) + '" placeholder="例如：户外座椅厂">') : '') +
      field('管理员账号', '<input id="authUser" name="username" type="text" maxlength="30" autocomplete="username" autocapitalize="off" spellcheck="false" value="' + esc(userVal) + '" placeholder="输入管理员账号">') +
      field('密码', '<input id="authPassword" name="password" type="password" maxlength="100" autocomplete="' + (setup ? 'new-password' : 'current-password') + '" placeholder="' + (setup ? '至少 4 位' : '输入登录密码') + '">') +
      (setup ? field('再输一次密码', '<input id="authConfirm" name="confirm" type="password" maxlength="100" autocomplete="new-password" placeholder="确认登录密码">') : '') +
      '<div class="auth-error" id="authError" role="alert">' + esc(opts.error || '') + '</div>' +
      '<button class="btn btn-primary btn-lg auth-btn" id="authSubmit" type="submit">' + (setup ? '保存并进入车间' : '进入车间') + '</button>' +
      '<p class="auth-hint">' + (setup ? '员工记工不用登录；管理员账号和密码只保存在这台设备。' : '员工记工不用登录；密码输错可以继续重试，不限次数。') + '</p>' +
      '<button type="button" class="auth-back" data-action="back-home">' + ic('back') + '返回记工首页</button>' +
      '</form></div></section>';
    auth.hidden = false;
    $('#home').hidden = true;
    $('#app').hidden = true;
    var form = $('#authForm');
    form.addEventListener('submit', onAuthSubmit);
    if (opts.focus === 'password') { try { $('#authPassword').focus(); } catch (e) {} }
  }
  function onAuthSubmit(e) {
    e.preventDefault();
    var setup = !state.auth;
    var errEl = $('#authError');
    var btn = $('#authSubmit');
    var username = (($('#authUser') || {}).value || '').trim();
    var password = ($('#authPassword') || {}).value || '';
    if (setup) {
      var workshop = (($('#authWorkshop') || {}).value || '').trim();
      var confirmPw = ($('#authConfirm') || {}).value || '';
      if (!workshop) { errEl.textContent = '请填写车间名称'; $('#authWorkshop').focus(); return; }
      if (username.length < 2) { errEl.textContent = '管理员账号至少 2 个字'; $('#authUser').focus(); return; }
      if (/\s/.test(username)) { errEl.textContent = '管理员账号不要有空格'; $('#authUser').focus(); return; }
      if (password.length < 4) { errEl.textContent = '密码至少 4 位'; $('#authPassword').focus(); return; }
      if (password !== confirmPw) { errEl.textContent = '两次输入的密码不一样'; $('#authConfirm').focus(); return; }
      btn.disabled = true; btn.textContent = '正在保存…';
      var salt = makeSalt();
      var algo = preferredAlgo();
      hashSecret(password, salt, algo).then(function (hash) {
        state.auth = { username: username, salt: salt, hash: hash, fallback: fallbackHash(salt + '\n' + password), algo: algo, createdAt: Date.now() };
        if (!saveAuth()) {
          state.auth = null; btn.disabled = false; btn.textContent = '保存并进入车间';
          errEl.textContent = '无法写入本机存储，请检查浏览器设置后再试。'; return;
        }
        state.data.workshop = workshop.slice(0, 40);
        state.data.adminName = username;
        persistData();
        state.tab = 'entry'; state.date = today(); state.month = currentMonth();
        state.admin = true;
        showApp();
      }).catch(function (err) {
        btn.disabled = false; btn.textContent = '保存并进入车间';
        errEl.textContent = (err && err.message) || '保存失败，请再试一次。';
      });
      return;
    }
    if (!username || !password) { errEl.textContent = '请输入账号和密码'; $('#authUser').focus(); return; }
    var oldLabel = btn.textContent;
    btn.disabled = true; btn.textContent = '正在核对…';
    var userOk = username.toLowerCase() === String(state.auth.username).toLowerCase();
    verifySecret(password, state.auth).then(function (passOk) {
      if (!userOk || !passOk) {
        errEl.textContent = '账号或密码不对，可以继续重试。';
        btn.disabled = false; btn.textContent = oldLabel;
        var pw = $('#authPassword'); pw.value = ''; pw.focus();
        return;
      }
      state.admin = true;
      showApp();
    }).catch(function (err) {
      errEl.textContent = (err && err.message) || '登录失败，请再试一次。';
      btn.disabled = false; btn.textContent = oldLabel;
    });
  }
  function showApp() {
    if (!state.data) state.data = loadData();
    state.admin = true;
    $('#home').hidden = true; $('#auth').hidden = true; $('#boot').hidden = true; $('#app').hidden = false;
    state.data.adminName = state.auth.username;
    render();
    window.scrollTo(0, 0);
    notifyLoadError();
  }
  function notifyLoadError() {
    if (!state._loadError) return;
    var m = state._loadError; state._loadError = '';
    setTimeout(function () { toast(m, { duration: 4500 }); }, 350);
  }
  function lockApp() {
    closeModal(); hideToast();
    state.admin = false; state.tab = 'entry'; state.selectedProcessId = null; state.selectedWorkerIds = []; state.qty = ''; state.summaryWorkerId = null; state.date = today(); state.month = currentMonth();
    state.staffId = null; state.staffProcessId = null; state.staffQty = ''; state.staffSaved = null;
    $('#app').hidden = true; $('#auth').hidden = true; $('#boot').hidden = true;
    showHome();
  }
  function isLocalTestMode() {
    if (location.protocol === 'file:') return true;
    if (location.protocol !== 'http:' && location.protocol !== 'https:') return false;
    var host = location.hostname;
    if (host !== 'localhost' && host !== '127.0.0.1' && host !== '::1' && host !== '[::1]') return false;
    return !/[?&]strict-auth=1(?:&|$)/.test(location.search);
  }
  function openAdminEntry() {
    if (isLocalTestMode() && state.auth) { showApp(); return; }
    renderAuth();
  }

  /* ---------- 员工自助记工首页 ---------- */
  function showHome() {
    closeModal(); hideToast();
    if (!state.data) state.data = loadData();
    state.admin = false;
    $('#auth').hidden = true; $('#app').hidden = true; $('#boot').hidden = true; $('#home').hidden = false;
    renderHome();
    window.scrollTo(0, 0);
    notifyLoadError();
  }
  function homeTopHtml() {
    return '<header class="home-top">' +
      '<div class="home-brand"><img src="assets/logo-256.png" alt=""><div><b>厂记 · 车间记工</b><small>' + esc(state.data.workshop || '车间记工') + '</small></div></div>' +
      '<div class="home-actions">' +
        '<button type="button" class="home-update" data-action="check-update">' + ic('refresh') + '<span>检查更新</span></button>' +
        '<button type="button" class="home-admin" data-action="open-admin">' + ic('lock') + '<span>管理员入口</span></button>' +
      '</div>' +
      '</header>';
  }
  function renderHome() {
    if (!state.data) state.data = loadData();
    if (state.staffId) {
      var worker = activeWorkers().filter(function (w) { return w.id === state.staffId; })[0];
      if (!worker) { state.staffId = null; state.staffProcessId = null; state.staffQty = ''; state.staffSaved = null; }
    }
    if (state.staffId) renderStaffEntry();
    else renderStaffPicker();
  }
  function renderStaffPicker() {
    var workers = activeWorkers();
    var todayStr = today();
    var qtyMap = {};
    Core.recordsOn(state.data, todayStr).forEach(function (r) { qtyMap[r.workerId] = (qtyMap[r.workerId] || 0) + (Number(r.qty) || 0); });
    var cards = workers.map(function (w) {
      var qty = qtyMap[w.id] || 0;
      return '<button type="button" class="staff-card" data-action="staff-open" data-id="' + esc(w.id) + '" aria-label="给 ' + esc(w.name) + ' 记工">' +
        avatarHtml(w.name, w.id) +
        '<span class="staff-card-main"><b>' + esc(w.name) + '</b><small>' + esc(w.team || '未分班组') + '</small></span>' +
        '<span class="staff-count' + (qty > 0 ? '' : ' is-empty') + '"><span>' + (qty > 0 ? '今天已记' : '今天还没记') + '</span>' + (qty > 0 ? '<b>' + Core.intNum(qty) + ' 件</b>' : '') + '</span></button>';
    }).join('');
    $('#home').innerHTML = homeTopHtml() +
      '<main class="home-main">' +
        '<div class="home-head"><div><h1>今天记工</h1><p>找到自己的名字，点一下，记上今天做了多少件。</p></div>' +
          '<div class="home-date">' + ic('calendar') + '<b>' + Core.dateLabel(todayStr) + ' ' + Core.weekday(todayStr) + '</b></div></div>' +
        (workers.length ? '<div class="staff-grid">' + cards + '</div>' :
          '<section class="panel staff-empty"><div class="empty-state"><b>还没有员工</b><span>请管理员先添加员工，员工就能在这里点名字记工。</span><br><button type="button" class="btn btn-primary" data-action="open-admin">管理员入口</button></div></section>') +
      '</main>';
  }
  function staffSelectedProcess() {
    var id = state.staffProcessId;
    return activeProcesses().filter(function (p) { return p.id === id; })[0] || null;
  }
  function staffLogRowHtml(r) {
    var proc = Core.processName(state.data, r.processId, r.processName);
    var time = timeLabel(r.createdAt) || '今天';
    return '<div class="log-row staff-log-row"><span class="log-main"><b>' + esc(proc) + (r.source === 'employee' ? '<span class="log-source">员工自报</span>' : '') + '</b><small><span>' + esc(time) + '</span><span>' + Core.intNum(r.qty) + ' 件 × ' + rateText(r.rate) + ' / 件</span></small></span><span class="log-amount"><strong>' + Core.yuan(r.amount) + '</strong><small>' + Core.intNum(r.qty) + ' 件</small></span></div>';
  }
  function renderStaffEntry() {
    var w = activeWorkers().filter(function (x) { return x.id === state.staffId; })[0];
    if (!w) { state.staffId = null; renderStaffPicker(); return; }
    var procs = activeProcesses(), todayStr = today(), month = currentMonth();
    var detail = Core.workerDetail(state.data, w.id, month);
    var dayRecords = detail.records.filter(function (r) { return r.date === todayStr; }).sort(function (a, b) { return b.createdAt - a.createdAt; });
    var saved = state.staffSaved;
    var procHtml = procs.length ? '<div class="staff-proc-grid">' + procs.map(function (p) {
      var on = state.staffProcessId === p.id;
      return '<button type="button" class="staff-proc' + (on ? ' active' : '') + '" data-action="staff-process" data-id="' + esc(p.id) + '" aria-pressed="' + on + '"><b>' + esc(p.name) + '</b><span>' + rateText(p.rate) + ' / 件</span></button>';
    }).join('') + '</div>' : '<div class="setup-inline"><span>管理员还没有设置工序，暂时不能记工。</span></div>';
    var keypadHtml = [1, 2, 3].map(function (n) { return '<button type="button" class="key" data-action="staff-key" data-key="' + n + '">' + n + '</button>'; }).join('') +
      '<button type="button" class="key util" data-action="staff-key" data-key="back" aria-label="退格">退格</button>' +
      [4, 5, 6].map(function (n) { return '<button type="button" class="key" data-action="staff-key" data-key="' + n + '">' + n + '</button>'; }).join('') +
      '<button type="button" class="key util" data-action="staff-key" data-key="clear" aria-label="清空数量">清空</button>' +
      [7, 8, 9, 0].map(function (n) { return '<button type="button" class="key" data-action="staff-key" data-key="' + n + '">' + n + '</button>'; }).join('');
    var headHtml = '<div class="staff-entry-head">' +
      '<button type="button" class="staff-back" data-action="staff-back">' + ic('back') + '<span>换人</span></button>' +
      '<div class="staff-who">' + avatarHtml(w.name, w.id) + '<div><h1>' + esc(w.name) + '</h1><p>' + esc(w.team || '未分班组') + ' · 今天 ' + Core.dateLabel(todayStr) + ' ' + Core.weekday(todayStr) + '</p></div></div>' +
      '<button type="button" class="staff-summary-btn" data-action="staff-summary">' + ic('chart') + '<span>我的本月汇总</span></button>' +
      '</div>';
    var successHtml = saved ? '<section class="staff-success" role="status"><span class="staff-success-icon">' + ic('check') + '</span><div><h2>记好了！</h2><p><strong>' + esc(saved.workerName) + '</strong> 今天「' + esc(saved.processName) + '」记了 <strong>' + Core.intNum(saved.qty) + ' 件</strong>，工钱 ' + Core.yuan(saved.amount) + '。</p></div><div class="staff-success-actions"><button type="button" class="btn btn-primary" data-action="staff-again">再记一笔</button><button type="button" class="btn" data-action="staff-next">完成，换人</button></div></section>' : '';
    var formHtml = saved ? '' : '<section class="staff-entry-card">' +
      '<div class="staff-step"><div class="step-head"><span class="step-no">1</span><b>今天做的是哪道工序？</b><small>点一下选中</small></div>' + procHtml + '</div>' +
      (procs.length ? '<div class="staff-step"><div class="step-head"><span class="step-no">2</span><b>今天做了多少件？</b><small>按下面数字键输入</small></div>' +
        '<div class="staff-qty-layout"><div class="staff-qty-box"><label>完成数量（件）</label><div class="staff-qty-value" id="staffQtyDisplay" aria-live="polite">' + (state.staffQty ? esc(state.staffQty) : '0') + '</div><div class="staff-qty-unit">件</div><div class="staff-quick"><button type="button" class="quick-btn" data-action="staff-quick" data-n="10">+10</button><button type="button" class="quick-btn" data-action="staff-quick" data-n="50">+50</button><button type="button" class="quick-btn" data-action="staff-quick" data-n="100">+100</button></div></div>' +
        '<div class="keypad staff-keypad" aria-label="数量键盘">' + keypadHtml + '</div></div>' +
        '<div class="staff-submit"><div class="staff-total" id="staffTotal"></div><button type="button" class="btn btn-primary staff-save-btn" id="staffSaveBtn" data-action="staff-save" disabled>记上今天这一笔</button></div>' +
      '</div>' : '') +
      '</section>';
    var logHtml = dayRecords.length ? dayRecords.map(staffLogRowHtml).join('') : '<div class="empty-state"><b>今天还没有记工</b><span>选好工序，再按数字键填今天做了多少件。</span></div>';
    $('#home').innerHTML = homeTopHtml() + '<main class="home-main staff-main">' + headHtml + successHtml + formHtml +
      '<section class="panel staff-today"><div class="panel-head"><div><h2>今天我已经记的工</h2><p>只能记今天；记错了找管理员修改，自己不能改。</p></div><span class="tag">' + dayRecords.length + ' 笔</span></div><div class="staff-today-list">' + logHtml + '</div></section>' +
      '</main>';
    if (!saved) updateStaffPreview();
  }
  function updateStaffPreview() {
    var w = activeWorkers().filter(function (x) { return x.id === state.staffId; })[0];
    var p = staffSelectedProcess();
    var q = Core.validateQty(state.staffQty);
    var display = $('#staffQtyDisplay');
    if (display) display.textContent = state.staffQty || '0';
    var total = $('#staffTotal'), btn = $('#staffSaveBtn');
    if (total) {
      if (!w) total.textContent = '';
      else if (!p) total.innerHTML = '<span class="staff-total-hint">先点选一道工序，再输入数量</span>';
      else if (!q.ok) total.innerHTML = '<span class="staff-total-hint">按数字输入今天做了多少件</span>';
      else total.innerHTML = '这次记 <b>' + esc(p.name) + '</b> ' + Core.intNum(q.value) + ' 件 · 工钱 <strong>' + Core.yuan(Core.roundMoney(q.value * p.rate)) + '</strong>';
    }
    if (btn) btn.disabled = !(w && p && q.ok);
  }
  function applyStaffQtyKey(key) {
    if (key === 'clear') { state.staffQty = ''; }
    else if (key === 'back') { state.staffQty = state.staffQty.slice(0, -1); }
    else if (/^\d$/.test(key)) {
      var next = state.staffQty === '0' ? key : (state.staffQty + key);
      state.staffQty = next.replace(/^0+(?=\d)/, '').slice(0, 5);
    }
    updateStaffPreview();
  }
  function addStaffQty(n) {
    var cur = parseInt(state.staffQty, 10) || 0;
    state.staffQty = String(Math.min(99999, cur + n));
    updateStaffPreview();
  }
  function openStaff(id) {
    var w = activeWorkers().filter(function (x) { return x.id === id; })[0];
    if (!w) { toast('这位员工当前不能记工'); return; }
    state.staffId = id; state.staffProcessId = null; state.staffQty = ''; state.staffSaved = null;
    renderHome(); window.scrollTo(0, 0);
  }
  function backToStaffPicker() {
    state.staffId = null; state.staffProcessId = null; state.staffQty = ''; state.staffSaved = null;
    renderHome(); window.scrollTo(0, 0);
  }
  function attemptSaveStaff() {
    var w = activeWorkers().filter(function (x) { return x.id === state.staffId; })[0];
    var p = staffSelectedProcess();
    var q = Core.validateQty(state.staffQty);
    if (!w) { backToStaffPicker(); return; }
    if (!p) { toast('先点一下今天做的工序'); return; }
    if (!q.ok) { toast('按数字输入今天做了多少件'); return; }
    var todayStr = today();
    var dups = state.data.records.some(function (r) { return r.date === todayStr && r.workerId === w.id && r.processId === p.id; });
    if (dups) {
      openConfirm('今天已经记过这道工序', '<p><strong>' + esc(w.name) + '</strong> 今天已经记过「' + esc(p.name) + '」。</p><p>继续保存会再追加 <strong>' + q.value + ' 件</strong>；如果是点错了，请返回修改。</p>', {
        confirmLabel: '继续添加', onConfirm: commitStaffWork
      });
      return;
    }
    commitStaffWork();
  }
  function commitStaffWork() {
    var w = activeWorkers().filter(function (x) { return x.id === state.staffId; })[0];
    var p = staffSelectedProcess();
    var q = Core.validateQty(state.staffQty);
    if (!w || !p || !q.ok) { return; }
    var made = Core.makeRecord(state.data, { workerId: w.id, processId: p.id, date: today(), qty: q.value, source: 'employee' }, Date.now());
    if (!made.ok) { toast(made.message); return; }
    state.data.records.push(made.record);
    if (!persistData()) { state.data.records.pop(); return; }
    state.staffSaved = { workerName: w.name, processName: p.name, qty: q.value, amount: made.record.amount };
    state.staffProcessId = null; state.staffQty = '';
    renderHome(); window.scrollTo(0, 0);
  }
  function openStaffSummary() {
    var w = activeWorkers().filter(function (x) { return x.id === state.staffId; })[0];
    if (!w) return;
    var month = currentMonth();
    var detail = Core.workerDetail(state.data, w.id, month);
    var rows = detail.breakdown.length ? detail.breakdown.map(function (b) {
      var how = b.rate != null ? Core.intNum(b.qty) + ' 件 × ' + rateText(b.rate) + ' / 件' : Core.intNum(b.qty) + ' 件 · 多档工价（以记工时为准）';
      return '<div class="breakdown-row"><div class="breakdown-main"><b>' + esc(b.name) + '</b><small>' + esc(how) + ' · ' + b.entries + ' 笔</small></div><span class="breakdown-amount">' + Core.yuan(b.amount) + '</span></div>';
    }).join('') : '<div class="empty-state"><b>本月还没有记工</b><span>今天记上第一笔后，这里会自动汇总。</span></div>';
    openModal(modalHead(w.name + ' · ' + Core.monthLabel(month) + '汇总', '只显示你自己的本月记工和工钱。') +
      '<div class="staff-summary-grid"><div><span>本月工钱</span><b>' + Core.yuan(detail.amount) + '</b></div><div><span>完成件数</span><b>' + Core.intNum(detail.qty) + ' 件</b></div><div><span>记工笔数</span><b>' + detail.entries + ' 笔</b></div></div>' +
      '<div class="breakdown-list staff-breakdown">' + rows + '</div>' +
      '<div class="modal-actions"><button type="button" class="btn btn-primary" data-modal="close">知道了</button></div>');
  }

  /* ---------- 通用渲染 ---------- */
  function avatarHtml(name, seed, extra) {
    var ch = String(name || '?').trim().slice(0, 1) || '?';
    var s = String(seed || name || '?'), n = 0;
    for (var i = 0; i < s.length; i++) n = (n * 31 + s.charCodeAt(i)) >>> 0;
    return '<span class="avatar c' + (n % 5) + (extra ? ' ' + extra : '') + '" aria-hidden="true">' + esc(ch) + '</span>';
  }
  function activeWorkers() { return (state.data.workers || []).filter(function (w) { return w.active !== false; }); }
  function activeProcesses() { return (state.data.processes || []).filter(function (p) { return p.active !== false; }); }
  function selectedProcess() {
    var id = state.selectedProcessId;
    return activeProcesses().filter(function (p) { return p.id === id; })[0] || null;
  }
  function demoBanner() {
    if (!state.data.demo) return '';
    return '<div class="demo-note"><span>' + ic('alert') + '当前含示例数据，先试一试；正式记工前可一键清空。</span><button type="button" class="btn btn-sm btn-gold" data-action="clear-demo">清空示例</button></div>';
  }
  function switchTab(tab) {
    if (!state.data || !TAB_NAMES[tab]) return;
    state.tab = tab;
    if (tab === 'summary' && (!state.month || state.month > currentMonth())) state.month = currentMonth();
    render();
    window.scrollTo(0, 0);
  }
  function syncNav() {
    $$('[data-tab]').forEach(function (b) {
      var on = b.dataset.tab === state.tab;
      b.classList.toggle('active', on);
      if (on) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var admin = (state.auth && state.auth.username) || (state.data && state.data.adminName) || '管理员';
    var nameEl = $('#sideAdminName'); if (nameEl) nameEl.textContent = admin;
    var av = $('#sideAvatar'); if (av) av.textContent = admin.trim().slice(0, 1) || '管';
  }
  function renderTopbar() {
    var tab = state.tab, title = '', sub = '', ctx = '';
    if (tab === 'entry') {
      title = '车间记工';
      sub = Core.fullDateLabel(state.date) + ' · 管理员登记';
      var nextDate = Core.addDays(state.date, 1);
      ctx = '<div class="nav-step" aria-label="记工日期">' +
        '<button type="button" class="arrow" data-action="date-prev" aria-label="前一天">' + ic('left') + '</button>' +
        '<button type="button" class="date-pill" data-action="open-date" aria-label="选择记工日期">' + ic('calendar') + Core.dateLabel(state.date) + ' ' + Core.weekday(state.date) + '</button>' +
        '<button type="button" class="arrow" data-action="date-next" aria-label="后一天"' + (nextDate <= today() ? '' : ' disabled') + '>' + ic('right') + '</button>' +
        (state.date !== today() ? '<button type="button" class="day-jump" data-action="date-today">今天</button>' : '') +
        '</div>';
    } else if (tab === 'summary') {
      title = '工资汇总';
      sub = '按员工、按工序、按日期，工钱自动汇总';
      var nextMonth = Core.shiftMonth(state.month, 1);
      var current = currentMonth();
      ctx = '<div class="nav-step" aria-label="汇总月份">' +
        '<button type="button" class="arrow" data-action="month-prev" aria-label="上一个月">' + ic('left') + '</button>' +
        '<button type="button" class="date-pill" data-action="open-month" aria-label="选择汇总月份">' + ic('calendar') + Core.monthLabel(state.month) + '</button>' +
        '<button type="button" class="arrow" data-action="month-next" aria-label="下一个月"' + (nextMonth <= current ? '' : ' disabled') + '>' + ic('right') + '</button>' +
        (state.month !== current ? '<button type="button" class="day-jump" data-action="month-current">本月</button>' : '') +
        '</div>' +
        '<button type="button" class="btn btn-primary btn-sm" data-action="export-month">' + ic('download') + '<span>导出 Excel</span></button>';
    } else if (tab === 'workers') {
      title = '员工'; sub = '维护员工和班组，记工时直接点选';
      ctx = '<button type="button" class="btn btn-primary btn-sm" data-action="add-worker">' + ic('plus') + '<span>添加员工</span></button>';
    } else if (tab === 'rates') {
      title = '工序工价'; sub = '管理员设置工序单价，记工时自动算钱';
      ctx = '<button type="button" class="btn btn-primary btn-sm" data-action="add-process">' + ic('plus') + '<span>添加工序</span></button>';
    } else {
      title = '设置'; sub = '车间信息、登录密码、本机备份与重置';
    }
    var status = tab === 'data' ? '' : '<span class="top-status" title="数据保存在这台设备">已存本机</span>';
    $('#topbar').innerHTML = '<div class="top-title"><strong>' + title + '</strong><small>' + esc(sub) + '</small></div><div class="top-context">' + ctx + status + '</div>';
  }
  function render() {
    if (!state.data) return;
    syncNav();
    renderTopbar();
    if (state.tab === 'entry') renderEntry();
    else if (state.tab === 'summary') renderSummary();
    else if (state.tab === 'workers') renderWorkers();
    else if (state.tab === 'rates') renderRates();
    else renderData();
  }

  /* ---------- 记工页 ---------- */
  function logRowHtml(r, showDate) {
    var name = Core.workerName(state.data, r.workerId, r.workerName);
    var proc = Core.processName(state.data, r.processId, r.processName);
    var wm = Core.workerMap(state.data);
    var team = wm[r.workerId] ? wm[r.workerId].team : '';
    var meta = showDate ? Core.shortDate(r.date) : timeLabel(r.createdAt);
    return '<button type="button" class="log-row" data-action="edit-record" data-id="' + esc(r.id) + '" aria-label="修改 ' + esc(name) + ' 的 ' + esc(proc) + ' 记工">' +
      avatarHtml(name, r.workerId, 'sm') +
      '<span class="log-main"><b>' + esc(name) + '<em>' + esc(proc) + '</em>' + (r.source === 'employee' ? '<span class="log-source">员工自报</span>' : '') + '</b><small><span>' + esc(team || '未分班组') + '</span><span>' + Core.intNum(r.qty) + ' 件 × ' + rateText(r.rate) + ' / 件</span>' + (meta ? '<span>' + esc(meta) + '</span>' : '') + '<span class="log-edit">点按修改</span></small></span>' +
      '<span class="log-amount"><strong>' + Core.yuan(r.amount) + '</strong><small>' + Core.intNum(r.qty) + ' 件</small></span></button>';
  }
  function renderEntry() {
    var data = state.data;
    var procs = activeProcesses(), workers = activeWorkers();
    if (state.selectedProcessId && !procs.some(function (p) { return p.id === state.selectedProcessId; })) state.selectedProcessId = null;
    state.selectedWorkerIds = state.selectedWorkerIds.filter(function (id) { return workers.some(function (w) { return w.id === id; }); });
    var p = selectedProcess();
    var todayStr = today(), isToday = state.date === todayStr;
    var dayRecords = Core.recordsOn(data, state.date).slice().sort(function (a, b) { return b.createdAt - a.createdAt; });
    var ds = Core.dayStats(data, state.date);
    var existing = {};
    if (p) dayRecords.forEach(function (r) { if (r.processId === p.id) existing[r.workerId] = (existing[r.workerId] || 0) + r.qty; });

    var processHtml;
    if (procs.length) {
      processHtml = '<div class="process-grid">' + procs.map(function (x) {
        var on = state.selectedProcessId === x.id;
        return '<button type="button" class="process-tile' + (on ? ' active' : '') + '" data-action="pick-process" data-id="' + esc(x.id) + '" aria-pressed="' + on + '"><b>' + esc(x.name) + '</b><span>' + rateText(x.rate) + ' / 件</span></button>';
      }).join('') + '</div>';
    } else {
      processHtml = '<div class="setup-inline"><span>还没有可用的工序，先添加一道并设好单价。</span><button type="button" class="btn btn-sm btn-primary" data-action="add-process">' + ic('plus') + '添加工序</button></div>';
    }
    var workerHtml;
    if (workers.length) {
      workerHtml = '<div class="worker-grid">' + workers.map(function (w) {
        var on = state.selectedWorkerIds.indexOf(w.id) >= 0;
        var recorded = existing[w.id];
        var small = recorded ? ((isToday ? '今日已记 ' : Core.shortDate(state.date) + ' 已记 ') + Core.intNum(recorded) + ' 件') : (w.team || '未分班组');
        return '<button type="button" class="worker-choice' + (on ? ' active' : '') + '" data-action="pick-worker" data-id="' + esc(w.id) + '" aria-pressed="' + on + '">' +
          avatarHtml(w.name, w.id) + '<span class="wc-main"><b>' + esc(w.name) + '</b><small>' + esc(small) + '</small></span><span class="check">' + ic('check') + '</span></button>';
      }).join('') + '</div>';
    } else {
      workerHtml = '<div class="setup-inline"><span>还没有员工，先加一位员工再记工。</span><button type="button" class="btn btn-sm btn-primary" data-action="add-worker">' + ic('plus') + '添加员工</button></div>';
    }

    var keypadHtml = [1, 2, 3].map(function (n) { return '<button type="button" class="key" data-action="qty-key" data-key="' + n + '">' + n + '</button>'; }).join('') +
      '<button type="button" class="key util" data-action="qty-key" data-key="back" aria-label="退格">退格</button>' +
      [4, 5, 6].map(function (n) { return '<button type="button" class="key" data-action="qty-key" data-key="' + n + '">' + n + '</button>'; }).join('') +
      '<button type="button" class="key util" data-action="qty-key" data-key="clear" aria-label="清空数量">清空</button>' +
      [7, 8, 9, 0].map(function (n) { return '<button type="button" class="key" data-action="qty-key" data-key="' + n + '">' + n + '</button>'; }).join('');

    var logHtml = dayRecords.length ? dayRecords.map(function (r) { return logRowHtml(r, false); }).join('') :
      '<div class="empty-state"><b>' + (isToday ? '今天还没有记工' : Core.dateLabel(state.date) + '还没有记工') + '</b><span>在左边选工序、点员工、填数量，第一笔就记上了。</span></div>';

    $('#view').innerHTML = demoBanner() +
      '<div class="entry-layout">' +
        '<section class="panel work-panel" aria-label="记工单">' +
          '<div class="panel-head"><div><h2>记一笔工</h2><p>选工序、点员工、填数量，工钱自动算</p></div><span class="tag blue">按件计酬</span></div>' +
          '<div class="panel-body">' +
            '<div class="work-step"><div class="step-head"><span class="step-no">1</span><b>选工序</b><small>单价由管理员设置</small>' + (procs.length ? '<button type="button" class="btn btn-sm btn-soft step-link" data-action="open-rates">改工价</button>' : '') + '</div>' + processHtml + '</div>' +
            '<div class="work-step"><div class="step-head"><span class="step-no">2</span><b>点员工</b><small>可多选，每人记相同数量</small>' + (workers.length ? '<button type="button" class="btn btn-sm btn-soft step-link" data-action="add-worker">＋ 员工</button>' : '') + '</div>' + workerHtml + '</div>' +
            '<div class="work-step"><div class="step-head"><span class="step-no">3</span><b>填数量</b><small>每人做了多少件</small></div>' +
              '<div class="qty-layout"><div class="qty-box">' +
                '<div class="qty-line"><label for="qtyInput">完成数量（件/人）</label><input class="qty-input" id="qtyInput" type="text" inputmode="numeric" pattern="[0-9]*" maxlength="5" autocomplete="off" placeholder="0" value="' + esc(state.qty) + '" aria-label="每人完成的件数"></div>' +
                '<div class="qty-quick"><button type="button" class="quick-btn" data-action="qty-quick" data-n="10">+10</button><button type="button" class="quick-btn" data-action="qty-quick" data-n="50">+50</button><button type="button" class="quick-btn" data-action="qty-quick" data-n="100">+100</button></div>' +
              '</div><div class="keypad" aria-label="数量键盘">' + keypadHtml + '</div></div>' +
            '</div>' +
            '<div class="entry-submit"><div class="entry-total" id="entryTotal"></div><button type="button" class="btn btn-primary btn-lg" id="saveWorkBtn" data-action="save-work">记上这一笔</button></div>' +
          '</div>' +
        '</section>' +
        '<div class="entry-side">' +
          '<section class="day-hero" aria-label="当日合计">' +
            '<div class="day-hero-top"><span>' + (isToday ? '今日已记工钱' : Core.dateLabel(state.date) + ' · 已记工钱') + '</span><span class="tag">' + (isToday ? '今天' : Core.weekday(state.date)) + '</span></div>' +
            '<div class="day-hero-amount"><small>¥</small>' + Core.roundMoney(ds.amount).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '</div>' +
            '<div class="day-hero-grid"><div><span>记工笔数</span><b>' + Core.intNum(ds.entries) + '</b></div><div><span>参与员工</span><b>' + Core.intNum(ds.workers) + '</b></div><div><span>完成件数</span><b>' + Core.intNum(ds.qty) + '</b></div></div>' +
          '</section>' +
          '<section class="panel log-panel"><div class="panel-head"><div><h2>' + (isToday ? '今天的记工' : Core.dateLabel(state.date) + ' 的记工') + '</h2><p>点任意一笔可以修改或删除</p></div><button type="button" class="btn btn-sm btn-soft" data-action="go-summary">看汇总</button></div><div class="log-list">' + logHtml + '</div></section>' +
        '</div>' +
      '</div>';
    updateEntryPreview(true);
  }
  function updateEntryPreview(skipInput) {
    var input = $('#qtyInput'), totalEl = $('#entryTotal'), btn = $('#saveWorkBtn');
    if (!totalEl || !btn) return;
    if (input && !skipInput) input.value = state.qty;
    var p = selectedProcess();
    var workers = activeWorkers().filter(function (w) { return state.selectedWorkerIds.indexOf(w.id) >= 0; });
    var q = Core.validateQty(state.qty);
    var qty = q.ok ? q.value : 0;
    var per = p ? Core.roundMoney(qty * p.rate) : 0;
    var total = Core.roundMoney(per * workers.length);
    var hint;
    if (!p && !workers.length) hint = '选好工序和员工，工钱自动算';
    else if (!p) hint = '再选一道工序';
    else if (!workers.length) hint = '再点选员工';
    else if (!q.ok) hint = '再填每人完成的数量';
    else hint = workers.length + ' 人 × ' + qty + ' 件 × ' + rateText(p.rate) + ' / 件';
    var detail = (p && workers.length && q.ok) ? ('<span>每人 ' + Core.yuan(per) + ' · ' + esc(hint) + '</span>') : ('<small>' + esc(hint) + '</small>');
    totalEl.innerHTML = '<span>这一笔合计</span><strong>' + Core.yuan(total) + '</strong>' + detail;
    btn.disabled = !(p && workers.length && q.ok);
  }
  function applyQtyKey(key) {
    if (key === 'clear') { state.qty = ''; return; }
    if (key === 'back') { state.qty = state.qty.slice(0, -1); return; }
    if (!/^\d$/.test(key)) return;
    var next = state.qty === '0' ? key : (state.qty + key);
    next = next.replace(/^0+(?=\d)/, '').slice(0, 5);
    state.qty = next;
  }
  function addQty(n) {
    var cur = parseInt(state.qty, 10) || 0;
    state.qty = String(Math.min(99999, cur + n));
  }
  function attemptSaveWork() {
    var p = selectedProcess();
    var workers = activeWorkers().filter(function (w) { return state.selectedWorkerIds.indexOf(w.id) >= 0; });
    var q = Core.validateQty(state.qty);
    if (!p) { toast('先选一道工序'); return; }
    if (!workers.length) { toast('再点选员工，可以多选'); return; }
    if (!q.ok) { toast('数量要填大于 0 的整数'); return; }
    var dups = workers.filter(function (w) {
      return state.data.records.some(function (r) { return r.date === state.date && r.workerId === w.id && r.processId === p.id; });
    });
    if (dups.length) {
      var names = dups.map(function (w) { return w.name; }).join('、');
      openConfirm('今天已经记过这道工序', '<p><strong>' + esc(names) + '</strong> 在 ' + esc(Core.dateLabel(state.date)) + ' 已经记过「' + esc(p.name) + '」。</p><p>继续保存会再追加一笔 <strong>' + q.value + ' 件/人</strong>；如果是点错了，请返回修改。</p>', {
        confirmLabel: '继续追加', onConfirm: function () { commitWork(p, workers, q.value); }
      });
      return;
    }
    commitWork(p, workers, q.value);
  }
  function commitWork(p, workers, qty) {
    var stamp = Date.now();
    var added = [];
    workers.forEach(function (w, i) {
      var made = Core.makeRecord(state.data, { workerId: w.id, processId: p.id, date: state.date, qty: qty, source: 'admin' }, stamp + i);
      if (made.ok) { state.data.records.push(made.record); added.push(made.record.id); }
    });
    if (!added.length) { toast('没有记上，请再试一次'); return; }
    if (!persistData()) return;
    var perWorker = Core.roundMoney(qty * p.rate);
    var total = Core.roundMoney(perWorker * added.length);
    var who = workers.length === 1 ? workers[0].name : (workers[0].name + ' 等 ' + workers.length + ' 人');
    state.selectedWorkerIds = []; state.qty = '';
    render();
    toast('已记：' + who + ' · ' + p.name + ' ' + qty + ' 件 · ' + Core.yuan(total), {
      actionLabel: '撤销', duration: 7000, onAction: function () {
        var ids = added.slice();
        var before = state.data.records.length;
        state.data.records = state.data.records.filter(function (r) { return ids.indexOf(r.id) < 0; });
        if (state.data.records.length === before) return;
        persistData(); render(); toast('已撤销刚才这一笔');
      }
    });
  }

  /* ---------- 日期 / 月份 ---------- */
  function openDateModal() {
    var td = today();
    openModal(modalHead('选择记工日期', '可以补记以前漏掉的工，不能记到未来。') +
      '<div class="date-quick"><button type="button" class="btn btn-sm" data-modal="date-set" data-date="' + td + '">今天</button><button type="button" class="btn btn-sm" data-modal="date-set" data-date="' + Core.addDays(td, -1) + '">昨天</button><button type="button" class="btn btn-sm" data-modal="date-set" data-date="' + Core.addDays(td, -2) + '">前天</button></div>' +
      field('日期', '<input id="datePick" type="date" value="' + esc(state.date) + '" max="' + td + '">') +
      '<div class="form-error" id="dateError"></div>' +
      '<div class="modal-actions"><button type="button" class="btn" data-modal="close">取消</button><button type="button" class="btn btn-primary" data-modal="date-apply">用这一天</button></div>');
  }
  function openMonthModal() {
    var cm = currentMonth();
    openModal(modalHead('选择汇总月份', '只能查看已经开始的月份。') +
      field('月份', '<input id="monthPick" type="month" value="' + esc(state.month) + '" max="' + cm + '">') +
      '<div class="form-error" id="monthError"></div>' +
      '<div class="modal-actions"><button type="button" class="btn" data-modal="close">取消</button><button type="button" class="btn btn-primary" data-modal="month-apply">看这个月</button></div>');
  }

  /* ---------- 汇总页 ---------- */
  function renderSummary() {
    var data = state.data, month = state.month;
    var rows = Core.summarizeWorkers(data, month);
    var ms = Core.monthStats(data, month);
    var selfCount = Core.recordsInMonth(data, month).filter(function (r) { return r.source === 'employee'; }).length;
    if (!rows.some(function (r) { return r.workerId === state.summaryWorkerId; })) state.summaryWorkerId = rows.length ? rows[0].workerId : null;
    var html = '<div class="stats-grid">' +
      '<div class="stat-card gold"><span>' + ic('wallet') + '本月工钱合计</span><b>' + Core.yuan(ms.amount) + '</b><small>' + Core.monthLabel(month) + ' · ' + rows.length + ' 位员工有记工</small></div>' +
      '<div class="stat-card"><span>' + ic('clipboard') + '记工笔数</span><b>' + Core.intNum(ms.entries) + '</b><small>每保存一次算一笔' + (selfCount ? ' · 员工自报 ' + selfCount + ' 笔' : '') + '</small></div>' +
      '<div class="stat-card"><span>' + ic('list') + '完成件数</span><b>' + Core.intNum(ms.qty) + '</b><small>按工序件数累计</small></div>' +
      '<div class="stat-card"><span>' + ic('user') + '参与员工</span><b>' + Core.intNum(ms.workers) + '</b><small>在册员工共 ' + data.workers.length + ' 人</small></div>' +
      '</div>';
    if (!rows.length) {
      var setupMissing = !data.workers.length || !data.processes.length;
      html += '<section class="panel"><div class="empty-state"><b>' + (Core.monthLabel(month) + '还没有记工') + '</b><span>' + (setupMissing ? '先把员工和工序工价设好，再开始第一笔记工。' : '选好工序和员工，记上第一笔，这里会自动按人、按工序汇总。') + '</span><div style="margin-top:12px"><button type="button" class="btn btn-primary" data-action="go-entry">去记工</button>' + (setupMissing ? ' <button type="button" class="btn" data-action="go-workers">员工</button> <button type="button" class="btn" data-action="go-rates">工序工价</button>' : '') + '</div></div></section>';
      $('#view').innerHTML = html;
      return;
    }
    var detail = Core.workerDetail(data, state.summaryWorkerId, month);
    var workersHtml = rows.map(function (r) {
      var on = r.workerId === state.summaryWorkerId;
      return '<button type="button" class="worker-list-item' + (on ? ' active' : '') + '" data-action="select-worker" data-id="' + esc(r.workerId) + '" aria-pressed="' + on + '">' + avatarHtml(r.name, r.workerId) +
        '<span class="worker-list-main"><b>' + esc(r.name) + '</b><small>' + esc(r.team || '未分班组') + ' · ' + r.entries + ' 笔 / ' + Core.intNum(r.qty) + ' 件</small></span><strong>' + Core.yuan(r.amount) + '</strong></button>';
    }).join('');
    var breakdownHtml = detail.breakdown.length ? detail.breakdown.map(function (b) {
      var how = b.rate != null ? Core.intNum(b.qty) + ' 件 × ' + rateText(b.rate) + ' / 件' : Core.intNum(b.qty) + ' 件 · 多档工价（已记工时为准）';
      return '<div class="breakdown-row"><div class="breakdown-main"><b>' + esc(b.name) + '</b><small>' + esc(how) + ' · ' + b.entries + ' 笔</small></div><span class="breakdown-amount">' + Core.yuan(b.amount) + '</span></div>';
    }).join('') : '<div class="empty-state"><b>还没有工序明细</b></div>';
    var recordHtml = detail.records.map(function (r) { return logRowHtml(r, true); }).join('');
    html += '<div class="worker-layout">' +
      '<aside class="panel worker-side"><div class="panel-head"><div><h2>' + Core.monthLabel(month) + ' · 员工</h2><p>按工钱从高到低排</p></div><span class="tag">' + rows.length + ' 人</span></div><div class="worker-list">' + workersHtml + '</div></aside>' +
      '<section class="worker-detail">' +
        '<div class="worker-detail-head"><div><h2>' + esc(detail.name) + '</h2><p>' + esc(detail.team || '未分班组') + ' · ' + Core.monthLabel(month) + ' · ' + detail.entries + ' 笔记工</p></div>' +
        '<div class="worker-head-side"><div class="worker-total-wrap"><span class="worker-total-label">本月工钱</span><strong class="worker-total">' + Core.yuan(detail.amount) + '</strong></div><button type="button" class="btn btn-primary btn-sm" data-action="go-entry-for" data-id="' + esc(detail.workerId) + '">' + ic('plus') + '给 TA 记一笔</button></div></div>' +
        '<div class="worker-summary-grid"><div class="mini"><span>完成件数</span><b>' + Core.intNum(detail.qty) + '</b></div><div class="mini"><span>涉及工序</span><b>' + detail.breakdown.length + '</b></div><div class="mini gold"><span>记工笔数</span><b>' + detail.entries + '</b></div></div>' +
        '<section class="panel"><div class="panel-head"><div><h2>工序明细</h2><p>同一个工序的不同工价分开算</p></div></div><div class="breakdown-list">' + breakdownHtml + '</div></section>' +
        '<section class="panel"><div class="panel-head"><div><h2>本月记工</h2><p>点任意一笔可以修改或删除；员工自报会标出来</p></div><span class="tag">' + detail.entries + ' 笔</span></div><div class="detail-record-list">' + recordHtml + '</div></section>' +
      '</section></div>';
    $('#view').innerHTML = html;
    if (state._scrollDetail) {
      state._scrollDetail = false;
      if (window.innerWidth <= 1060) {
        var target = $('.worker-detail');
        if (target) setTimeout(function () { target.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);
      }
    }
  }

  /* ---------- 员工页 ---------- */
  function renderWorkers() {
    var data = state.data, cm = currentMonth();
    var stats = {};
    Core.summarizeWorkers(data, cm).forEach(function (s) { stats[s.workerId] = s; });
    var enabled = data.workers.filter(function (w) { return w.active !== false; }).length;
    var list = data.workers.slice().sort(function (a, b) {
      if ((a.active !== false) !== (b.active !== false)) return a.active !== false ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    var grid = list.length ? '<div class="master-grid">' + list.map(function (w) {
      var st = stats[w.id];
      var off = w.active === false;
      return '<div class="card-row' + (off ? ' is-off' : '') + '">' + avatarHtml(w.name, w.id, 'lg') +
        '<div class="card-row-main"><b>' + esc(w.name) + (off ? '<span class="tag">已停用</span>' : '') + '</b><small>' + esc(w.team || '未分班组') + ' · ' + (st ? '本月 ' + st.entries + ' 笔 / ' + Core.intNum(st.qty) + ' 件' : '本月还没记工') + '</small></div>' +
        '<div class="card-row-side"><strong>' + Core.yuan(st ? st.amount : 0) + '</strong><small>本月工钱</small></div>' +
        '<button type="button" class="icon-btn edit-btn" data-action="edit-worker" data-id="' + esc(w.id) + '" aria-label="编辑员工 ' + esc(w.name) + '">' + ic('pencil') + '</button></div>';
    }).join('') + '</div>' : '<div class="empty-state"><b>还没有员工</b><span>先添加员工，记工时就能直接点选。</span><br><button type="button" class="btn btn-primary btn-sm" data-action="add-worker">' + ic('plus') + '添加员工</button></div>';
    $('#view').innerHTML = '<section class="panel"><div class="panel-head"><div><h2>员工名单</h2><p>共 ' + data.workers.length + ' 人，启用 ' + enabled + ' 人；已有记工的员工建议停用，不要删除。</p></div><span class="tag">' + Core.monthLabel(cm) + '</span></div>' + grid + '</section>';
  }
  function openWorkerModal(worker) {
    var editing = !!worker;
    var count = editing ? state.data.records.filter(function (r) { return r.workerId === worker.id; }).length : 0;
    openModal(modalHead(editing ? '编辑员工' : '添加员工', editing ? '改名字、班组，或者停用员工。' : '加好后，记工时就能直接点到这位员工。') +
      '<form id="workerForm" autocomplete="off" novalidate>' +
      field('姓名', '<input id="workerName" type="text" maxlength="20" value="' + esc(editing ? worker.name : '') + '" placeholder="例如：张三">') +
      field('班组 / 工种（可不填）', '<input id="workerTeam" type="text" maxlength="20" value="' + esc(editing ? worker.team : '') + '" placeholder="例如：木工组">') +
      (editing ? '<label class="check-row"><input id="workerActive" type="checkbox"' + (worker.active !== false ? ' checked' : '') + '><span>参与记工<small>取消勾选后，记工页不再显示这位员工；历史记工和汇总都保留。</small></span></label>' : '') +
      '<div class="form-error" id="workerError"></div>' +
      '<div class="modal-actions"' + (editing && count === 0 ? ' style="justify-content:space-between"' : '') + '>' +
      (editing && count === 0 ? '<button type="button" class="btn btn-danger-soft" data-modal="delete-worker" data-id="' + esc(worker.id) + '">删除员工</button>' : '') +
      '<span style="display:flex;gap:8px;flex:1;justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn" data-modal="close">取消</button><button type="submit" class="btn btn-primary">' + (editing ? '保存修改' : '添加员工') + '</button></span></div>' +
      (editing && count > 0 ? '<p class="form-hint">这位员工已有 ' + count + ' 笔记工，不能删除；不需要时取消勾选「参与记工」即可。</p>' : '') +
      '</form>');
    $('#workerForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = ($('#workerName').value || '').trim();
      var team = ($('#workerTeam').value || '').trim();
      var active = editing ? $('#workerActive').checked : true;
      var err = $('#workerError');
      if (!name) { err.textContent = '请填写员工姓名'; $('#workerName').focus(); return; }
      if (state.data.workers.some(function (w) { return w.id !== (editing ? worker.id : '') && w.name === name; })) { err.textContent = '已经有同名员工，换一个名字吧'; $('#workerName').focus(); return; }
      if (editing) {
        worker.name = name; worker.team = team; worker.active = active;
        if (!active) state.selectedWorkerIds = state.selectedWorkerIds.filter(function (id) { return id !== worker.id; });
      } else {
        state.data.workers.push({ id: Core.uid('w'), name: name, team: team, active: true });
      }
      if (!persistData()) return;
      closeModal(); render();
      toast(editing ? '员工资料已保存' : '已添加员工：' + name);
    });
  }

  /* ---------- 工序工价页 ---------- */
  function renderRates() {
    var data = state.data, cm = currentMonth();
    var stats = {};
    Core.summarizeProcesses(data, cm).forEach(function (s) { stats[s.processId] = s; });
    var enabled = data.processes.filter(function (p) { return p.active !== false; }).length;
    var list = data.processes.slice().sort(function (a, b) {
      if ((a.active !== false) !== (b.active !== false)) return a.active !== false ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
    var grid = list.length ? '<div class="master-grid">' + list.map(function (p) {
      var st = stats[p.id];
      var off = p.active === false;
      return '<div class="card-row' + (off ? ' is-off' : '') + '">' +
        '<div class="card-row-main"><b>' + esc(p.name) + (off ? '<span class="tag">已停用</span>' : '') + '</b><small>' + (st ? '本月 ' + st.entries + ' 笔 · ' + Core.intNum(st.qty) + ' 件 · ' + Core.yuan(st.amount) : '本月还没记过') + '</small></div>' +
        '<div class="card-row-side"><strong class="price-big">' + rateText(p.rate) + '<small>/ 件</small></strong></div>' +
        '<button type="button" class="icon-btn edit-btn" data-action="edit-process" data-id="' + esc(p.id) + '" aria-label="编辑工序 ' + esc(p.name) + '">' + ic('pencil') + '</button></div>';
    }).join('') + '</div>' : '<div class="empty-state"><b>还没有工序</b><span>先添加工序并设好每件工价，记工时自动算钱。</span><br><button type="button" class="btn btn-primary btn-sm" data-action="add-process">' + ic('plus') + '添加工序</button></div>';
    $('#view').innerHTML = '<section class="panel"><div class="panel-head"><div><h2>工序单价</h2><p>共 ' + data.processes.length + ' 道，启用 ' + enabled + ' 道 · 查看 ' + Core.monthLabel(cm) + '</p></div><span class="tag gold">管理员设置</span></div>' +
      '<div class="section-note">' + ic('alert') + '<span>改工价时可以选择只改以后，或连历史一起重算；旧记工永远保留当时的工价。</span></div>' + grid + '</section>';
  }
  function openProcessModal(process) {
    var editing = !!process, data = state.data;
    var count = editing ? data.records.filter(function (r) { return r.processId === process.id; }).length : 0;
    openModal(modalHead(editing ? '编辑工序工价' : '添加工序', editing ? '改名称、单价，或者停用这道工序。' : '名称写车间里常叫的，单价按每件算。') +
      '<form id="processForm" autocomplete="off" novalidate>' +
      field('工序名称', '<input id="processName" type="text" maxlength="20" value="' + esc(editing ? process.name : '') + '" placeholder="例如：焊接">') +
      field('每件工价（元）', '<input id="processRate" type="number" inputmode="decimal" min="0.001" step="0.001" value="' + esc(editing ? process.rate : '') + '" placeholder="例如：2.50">') +
      (editing ? '<label class="check-row"><input id="processActive" type="checkbox"' + (process.active !== false ? ' checked' : '') + '><span>参与记工<small>取消勾选即停用，记工页不再显示；历史记工和汇总都保留。</small></span></label>' : '') +
      '<div class="form-error" id="processError"></div>' +
      '<div class="modal-actions"' + (editing && count === 0 ? ' style="justify-content:space-between"' : '') + '>' +
      (editing && count === 0 ? '<button type="button" class="btn btn-danger-soft" data-modal="delete-process" data-id="' + esc(process.id) + '">删除工序</button>' : '') +
      '<span style="display:flex;gap:8px;flex:1;justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn" data-modal="close">取消</button><button type="submit" class="btn btn-primary">' + (editing ? '保存修改' : '添加工序') + '</button></span></div>' +
      (editing && count > 0 ? '<p class="form-hint">这道工序已有 ' + count + ' 笔记工，不能删除；不需要时取消勾选「参与记工」即可。</p>' : '') +
      '</form>');
    $('#processForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var name = ($('#processName').value || '').trim();
      var rateRaw = ($('#processRate').value || '').trim();
      var rate = Number(rateRaw);
      var active = editing ? $('#processActive').checked : true;
      var err = $('#processError');
      if (!name) { err.textContent = '请填写工序名称'; $('#processName').focus(); return; }
      if (!(rate > 0) || !isFinite(rate) || rate > 100000) { err.textContent = '每件工价要填大于 0 的数字'; $('#processRate').focus(); return; }
      if (data.processes.some(function (p) { return p.id !== (editing ? process.id : '') && p.name === name; })) { err.textContent = '已经有同名工序，换一个名字吧'; $('#processName').focus(); return; }
      rate = Math.round(rate * 1000) / 1000;
      if (!editing) {
        data.processes.push({ id: Core.uid('p'), name: name, rate: rate, active: true });
        if (!persistData()) return;
        closeModal(); render(); toast('已添加工序：' + name + ' ' + rateText(rate) + ' / 件');
        return;
      }
      var rateChanged = Math.abs(rate - process.rate) > 1e-9;
      if (rateChanged && count > 0) {
        pendingRateChange = { id: process.id, name: name, rate: rate, active: active };
        openModal(modalHead('工价改了，以前的怎么算？', '这道工序以前已经有 ' + count + ' 笔记工（含以前月份）。') +
          '<div class="choice-list">' +
          '<button type="button" class="choice-btn primary" data-modal="rate-future"><b>只改以后</b><small>以前的 ' + count + ' 笔保持原工价、原工钱，不重算；以后新记的按 ' + rateText(rate) + ' / 件。</small></button>' +
          '<button type="button" class="choice-btn" data-modal="rate-history"><b>连历史一起重算</b><small>以前的 ' + count + ' 笔也按 ' + rateText(rate) + ' / 件重算，所有月份汇总都会变。</small></button>' +
          '</div><div class="modal-actions"><button type="button" class="btn" data-modal="close">取消</button></div>');
        return;
      }
      process.name = name; process.rate = rate; process.active = active;
      if (active === false) state.selectedProcessId = null;
      if (!persistData()) return;
      closeModal(); render(); toast('工序已保存');
    });
  }
  function applyRateChange(mode) {
    var change = pendingRateChange; if (!change) return;
    var proc = state.data.processes.filter(function (p) { return p.id === change.id; })[0];
    if (!proc) { closeModal(); render(); return; }
    proc.name = change.name; proc.rate = change.rate; proc.active = change.active;
    if (change.active === false) state.selectedProcessId = null;
    if (mode === 'history') {
      state.data.records.forEach(function (r) {
        if (r.processId === proc.id) { r.processName = proc.name; r.rate = proc.rate; r.amount = Core.roundMoney((Number(r.qty) || 0) * proc.rate); }
      });
    }
    if (!persistData()) return;
    closeModal(); render();
    toast(mode === 'history' ? '工序工价已更新，历史记工已重算' : '工序工价已更新，历史记工不变');
  }

  /* ---------- 编辑 / 删除单笔记工 ---------- */
  function openRecordModal(id) {
    var r = state.data.records.filter(function (x) { return x.id === id; })[0];
    if (!r) { toast('这条记工已经不存在了'); render(); return; }
    var data = state.data;
    var workers = data.workers.slice();
    if (!workers.some(function (w) { return w.id === r.workerId; })) workers.push({ id: r.workerId, name: r.workerName || '已删除员工', team: '', active: false });
    var processes = data.processes.slice();
    if (!processes.some(function (p) { return p.id === r.processId; })) processes.push({ id: r.processId, name: r.processName || '已删除工序', rate: r.rate, active: false });
    var workerOptions = workers.map(function (w) { return '<option value="' + esc(w.id) + '"' + (w.id === r.workerId ? ' selected' : '') + '>' + esc(w.name) + (w.active === false ? '（已停用）' : '') + '</option>'; }).join('');
    var processOptions = processes.map(function (p) { return '<option value="' + esc(p.id) + '"' + (p.id === r.processId ? ' selected' : '') + '>' + esc(p.name) + ' · ' + rateText(p.id === r.processId ? r.rate : p.rate) + ' / 件' + (p.active === false ? '（已停用）' : '') + '</option>'; }).join('');
    openModal(modalHead('修改记工', r.source === 'employee' ? '员工自报（' + esc(timeLabel(r.createdAt) || '今天') + '），请核对后修改或删除。' : '可以改数量、换人或换工序；删除后不能恢复。') +
      '<form id="recordEditForm" autocomplete="off" novalidate>' +
      '<div class="field-row">' + field('日期', '<input id="editDate" type="date" max="' + today() + '" value="' + esc(r.date) + '">') + field('数量（件）', '<input id="editQty" type="text" inputmode="numeric" maxlength="5" value="' + esc(r.qty) + '">') + '</div>' +
      field('员工', '<select id="editWorker">' + workerOptions + '</select>') +
      field('工序', '<select id="editProcess">' + processOptions + '</select>') +
      '<p class="form-hint" id="editRateHint">按记工时的工价 ' + rateText(r.rate) + ' / 件 计算；如果换了工序，会按所选工序的当前工价重算。</p>' +
      '<div class="form-error" id="editError"></div>' +
      '<div class="modal-actions" style="justify-content:space-between"><button type="button" class="btn btn-danger-soft" data-modal="delete-record" data-id="' + esc(r.id) + '">删除这条</button><span style="display:flex;gap:8px;flex:1;justify-content:flex-end;flex-wrap:wrap"><button type="button" class="btn" data-modal="close">取消</button><button type="submit" class="btn btn-primary">保存修改</button></span></div>' +
      '</form>');
    $('#editProcess').addEventListener('change', function () {
      var pid = this.value;
      var p = data.processes.filter(function (x) { return x.id === pid; })[0];
      var useRate = pid === r.processId ? r.rate : (p ? p.rate : null);
      $('#editRateHint').textContent = pid === r.processId ? ('按记工时的工价 ' + rateText(r.rate) + ' / 件 计算；如果换了工序，会按所选工序的当前工价重算。') : (useRate != null ? ('换了工序，按「' + p.name + '」当前工价 ' + rateText(useRate) + ' / 件 重算。') : '找不到所选工序的当前工价，请重新选择。');
    });
    $('#recordEditForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('#editError');
      var date = ($('#editDate').value || '').trim();
      var q = Core.validateQty($('#editQty').value);
      var wid = $('#editWorker').value, pid = $('#editProcess').value;
      var w = data.workers.filter(function (x) { return x.id === wid; })[0];
      var p = data.processes.filter(function (x) { return x.id === pid; })[0];
      var oldWid = r.workerId, oldPid = r.processId, oldRate = r.rate;
      var fallbackW = workers.filter(function (x) { return x.id === wid; })[0];
      var fallbackP = processes.filter(function (x) { return x.id === pid; })[0];
      if (!Core.isDateKey(date)) { err.textContent = '请选择有效日期'; return; }
      if (date > today()) { err.textContent = '日期不能晚于今天'; return; }
      if (!q.ok) { err.textContent = q.message; $('#editQty').focus(); return; }
      if (!w && !fallbackW) { err.textContent = '请选择员工'; return; }
      if (!p && !fallbackP) { err.textContent = '请选择工序'; return; }
      if (!p && pid !== oldPid) { err.textContent = '这道工序已经不存在，请重新选择'; return; }
      var rate = pid === oldPid ? oldRate : (p ? p.rate : 0);
      if (!(rate > 0)) { err.textContent = '找不到所选工序的当前工价，请重新选择'; return; }
      r.date = date; r.qty = q.value; r.workerId = wid; r.processId = pid;
      r.workerName = (w ? w.name : fallbackW.name) || r.workerName;
      r.processName = (p ? p.name : fallbackP.name) || r.processName;
      r.rate = rate; r.amount = Core.roundMoney(q.value * rate);
      if (!persistData()) return;
      closeModal(); render(); toast('记工已修改');
    });
  }

  /* ---------- 数据与设置 ---------- */
  function renderData() {
    var d = state.data, auth = state.auth;
    var authRows = '<div class="backup-list">' +
      '<div class="backup-row"><span><b>导出整本备份</b>员工、工序、全部记工都在一个 JSON 文件里；不包含登录密码。</span><button type="button" class="btn btn-soft btn-sm" data-action="export-backup">' + ic('download') + '导出备份</button></div>' +
      '<div class="backup-row"><span><b>从备份恢复</b>导入会覆盖本机现有的员工、工序和全部记工，请确认文件来源。</span><button type="button" class="btn btn-soft btn-sm" data-action="import-backup">' + ic('upload') + '导入备份</button></div>' +
      '<div class="backup-row"><span><b>导出全部 Excel</b>按月份生成工资汇总、工序明细和记工明细。</span><button type="button" class="btn btn-soft btn-sm" data-action="export-all">' + ic('download') + '导出 Excel</button></div>' +
      '</div>' +
      '<div class="data-facts"><div class="data-fact"><span>员工</span><b>' + d.workers.length + ' 人</b></div><div class="data-fact"><span>工序</span><b>' + d.processes.length + ' 道</b></div><div class="data-fact"><span>全部记工</span><b>' + Core.intNum(d.records.length) + ' 笔</b></div></div>';
    var resetRows = '<div class="backup-list">' +
      (d.demo ? '<div class="backup-row"><span><b>清空示例，开始记自己的账</b>会清空当前所有员工、工序和记工（含你已经添加的），保留车间名称与管理员账号。</span><button type="button" class="btn btn-danger-soft btn-sm" data-action="clear-demo">清空示例</button></div>' : '') +
      (d.demo ? '' : '<div class="backup-row"><span><b>恢复示例数据</b>用示例员工、工序和记工覆盖当前全部数据，方便先试用或演示。</span><button type="button" class="btn btn-danger-soft btn-sm" data-action="restore-demo">恢复示例</button></div>') +
      '<div class="backup-row"><span><b>清空全部记工数据</b>删除全部员工、工序和记工；车间名称、管理员账号和登录密码保留。</span><button type="button" class="btn btn-danger-soft btn-sm" data-action="clear-all">清空全部</button></div>' +
      '</div>';
    $('#view').innerHTML = '<div class="settings-grid">' +
      '<section class="panel settings-card"><div class="panel-head"><div><h2>车间与账号</h2><p>车间名称和管理员账号，改完立即生效。</p></div></div><div class="panel-body">' +
        '<form id="workshopForm" autocomplete="off" novalidate>' +
          field('车间名称', '<input id="setWorkshop" type="text" maxlength="40" value="' + esc(d.workshop) + '" placeholder="例如：户外座椅厂">') +
          field('管理员账号（登录用）', '<input id="setUsername" type="text" maxlength="30" autocomplete="username" autocapitalize="off" spellcheck="false" value="' + esc(auth.username) + '" placeholder="管理员账号">') +
          '<div class="form-error" id="workshopError"></div>' +
          '<div class="settings-actions"><button type="submit" class="btn btn-primary">保存车间信息</button></div>' +
        '</form></div></section>' +
      '<section class="panel settings-card"><div class="panel-head"><div><h2>登录密码</h2><p>密码只保存在这台设备；输错不会锁定，可以一直重试。</p></div></div><div class="panel-body">' +
        '<form id="passwordForm" autocomplete="off" novalidate>' +
          field('当前密码', '<input id="curPassword" type="password" maxlength="100" autocomplete="current-password" placeholder="输入当前密码">') +
          '<div class="field-row">' + field('新密码', '<input id="newPassword" type="password" maxlength="100" autocomplete="new-password" placeholder="至少 4 位">') + field('再输一次新密码', '<input id="confirmPassword" type="password" maxlength="100" autocomplete="new-password" placeholder="确认新密码">') + '</div>' +
          '<p class="form-hint">忘记密码无法找回；修改前建议先导出备份。</p><div class="form-error" id="passwordError"></div>' +
          '<div class="settings-actions"><button type="submit" class="btn btn-primary">修改密码</button></div>' +
        '</form></div></section>' +
      '<section class="panel settings-card span-2"><div class="panel-head"><div><h2>备份与迁移</h2><p>换设备、换浏览器或清理缓存前，先导出一份备份。</p></div></div><div class="panel-body">' + authRows + '</div></section>' +
      '<section class="panel settings-card span-2 danger-zone"><div class="panel-head"><div><h2>清空与重置</h2><p>这些操作会覆盖或删除当前数据，做之前建议先导出备份。</p></div></div><div class="panel-body">' + resetRows + '</div></section>' +
      '</div>';
    bindDataForms();
  }
  function bindDataForms() {
    $('#workshopForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('#workshopError');
      var workshop = ($('#setWorkshop').value || '').trim();
      var username = ($('#setUsername').value || '').trim();
      if (!workshop) { err.textContent = '请填写车间名称'; $('#setWorkshop').focus(); return; }
      if (username.length < 2) { err.textContent = '管理员账号至少 2 个字'; $('#setUsername').focus(); return; }
      if (/\s/.test(username)) { err.textContent = '管理员账号不要有空格'; $('#setUsername').focus(); return; }
      state.data.workshop = workshop.slice(0, 40);
      state.data.adminName = username;
      state.auth.username = username;
      if (!saveAuth()) { err.textContent = '无法写入本机存储，请检查浏览器设置'; return; }
      if (!persistData()) return;
      render(); toast('车间信息已保存，下次登录请用新的管理员账号');
    });
    $('#passwordForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var err = $('#passwordError');
      var cur = $('#curPassword').value || '';
      var next = $('#newPassword').value || '';
      var confirmPw = $('#confirmPassword').value || '';
      var btn = $('#passwordForm button[type="submit"]');
      if (!cur) { err.textContent = '请输入当前密码'; $('#curPassword').focus(); return; }
      if (next.length < 4) { err.textContent = '新密码至少 4 位'; $('#newPassword').focus(); return; }
      if (next !== confirmPw) { err.textContent = '两次输入的新密码不一样'; $('#confirmPassword').focus(); return; }
      btn.disabled = true; btn.textContent = '正在核对…'; err.textContent = '';
      verifySecret(cur, state.auth).then(function (passOk) {
        if (!passOk) {
          err.textContent = '当前密码不对，可以继续重试。'; btn.disabled = false; btn.textContent = '修改密码'; $('#curPassword').focus(); return;
        }
        var salt = makeSalt(), algo = preferredAlgo();
        return hashSecret(next, salt, algo).then(function (hash) {
          state.auth.salt = salt; state.auth.hash = hash; state.auth.fallback = fallbackHash(salt + '\n' + next); state.auth.algo = algo; state.auth.updatedAt = Date.now();
          if (!saveAuth()) { err.textContent = '无法写入本机存储，请检查浏览器设置'; btn.disabled = false; btn.textContent = '修改密码'; return; }
          $('#curPassword').value = ''; $('#newPassword').value = ''; $('#confirmPassword').value = '';
          btn.disabled = false; btn.textContent = '修改密码';
          toast('登录密码已修改');
        });
      }).catch(function (ex) {
        err.textContent = (ex && ex.message) || '修改失败，请再试一次。'; btn.disabled = false; btn.textContent = '修改密码';
      });
    });
  }

  /* ---------- 导出 / 备份 / 清空 ---------- */
  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url; a.download = filename; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }
  function exportMonth() {
    var month = state.month;
    if (!Core.recordsInMonth(state.data, month).length) { toast(Core.monthLabel(month) + '还没有记工，暂时没有可导出的'); return; }
    try {
      var sheets = Core.monthSheets(state.data, month);
      var bytes = XLSXLite.buildXlsx({ sheets: sheets });
      downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), safeFile(state.data.workshop) + '-' + month + '-工资表.xlsx');
      toast('已导出 ' + Core.monthLabel(month) + ' 工资表');
    } catch (err) { toast('导出 Excel 失败，请再试一次'); }
  }
  function exportAllExcel() {
    if (!state.data.records.length) { toast('还没有记工可导出'); return; }
    try {
      var months = {};
      state.data.records.forEach(function (r) { months[Core.monthKey(r.date)] = true; });
      var sheets = [];
      Object.keys(months).sort().forEach(function (m) {
        Core.monthSheets(state.data, m).forEach(function (s) { s.name = m + ' ' + s.name; sheets.push(s); });
      });
      var bytes = XLSXLite.buildXlsx({ sheets: sheets });
      downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), safeFile(state.data.workshop) + '-全部记工-' + today() + '.xlsx');
      toast('已导出全部 Excel');
    } catch (err) { toast('导出 Excel 失败，请再试一次'); }
  }
  function exportBackup() {
    try {
      var payload = Core.exportable(state.data);
      downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), safeFile(state.data.workshop) + '-车间记工备份-' + today() + '.json');
      toast('备份已导出，请妥善保存');
    } catch (err) { toast('导出备份失败，请再试一次'); }
  }
  function onImportFile(e) {
    var input = e.target, file = input.files && input.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('备份文件太大了，无法导入'); input.value = ''; return; }
    var reader = new FileReader();
    reader.onload = function () {
      input.value = '';
      var raw;
      try { raw = JSON.parse(String(reader.result || '')); } catch (err) { toast('这不是有效的备份文件（JSON 读取失败）'); return; }
      if (!raw || typeof raw !== 'object' || !Array.isArray(raw.workers) || !Array.isArray(raw.processes) || !Array.isArray(raw.records)) { toast('这个文件不是车间记工的备份'); return; }
      var imported;
      try { imported = Core.normalize(raw); } catch (err) { toast('备份内容不完整，无法恢复'); return; }
      imported.adminName = state.auth.username; imported.demo = false;
      openConfirm('恢复这份备份？', '<p>将覆盖本机现有的员工、工序和全部记工。</p><ul><li>备份里：员工 <strong>' + imported.workers.length + '</strong> 人、工序 <strong>' + imported.processes.length + '</strong> 道、记工 <strong>' + imported.records.length + '</strong> 笔</li><li>登录账号和密码保持不变</li></ul>', {
        confirmLabel: '覆盖并恢复', onConfirm: function () {
          state.data = imported; resetSelections();
          if (!persistData()) return;
          render(); window.scrollTo(0, 0); toast('备份已恢复，共 ' + imported.records.length + ' 笔记工');
        }
      });
    };
    reader.onerror = function () { input.value = ''; toast('读取备份文件失败'); };
    reader.readAsText(file, 'utf-8');
  }
  function resetSelections() {
    state.date = today(); state.month = currentMonth(); state.selectedProcessId = null; state.selectedWorkerIds = []; state.qty = ''; state.summaryWorkerId = null;
  }
  function clearDemoDialog() {
    openConfirm('清空示例，开始记自己的账？', '<p>会清空当前<strong>所有员工、工序和全部记工</strong>（包括你已经添加的），不会删除车间名称、管理员账号和登录密码。</p><p>清空后，到「员工」和「工序工价」里添加自己的员工和单价，再开始记工。</p>', {
      confirmLabel: '清空并开始使用', danger: true, onConfirm: function () {
        state.data.workers = []; state.data.processes = []; state.data.records = []; state.data.demo = false; resetSelections();
        if (!persistData()) return;
        render(); window.scrollTo(0, 0); toast('示例已清空，先添加自己的员工和工序吧');
      }
    });
  }
  function clearAllDialog() {
    openConfirm('清空全部记工数据？', '<p>将删除<strong>全部员工、工序和记工记录</strong>，不能撤销。</p><p>车间名称、管理员账号和登录密码会保留；如果只是想重新试用，可以之后在「设置」里恢复示例。</p>', {
      confirmLabel: '清空全部数据', danger: true, onConfirm: function () {
        state.data.workers = []; state.data.processes = []; state.data.records = []; state.data.demo = false; resetSelections();
        if (!persistData()) return;
        render(); window.scrollTo(0, 0); toast('全部记工数据已清空');
      }
    });
  }
  function restoreDemoDialog() {
    openConfirm('恢复示例数据？', '<p>示例会<strong>覆盖当前全部员工、工序和记工</strong>，现在的数据将无法恢复。</p><p>如果当前数据有用，请先在「设置」导出备份。</p>', {
      confirmLabel: '覆盖并恢复示例', danger: true, onConfirm: function () {
        var seeded = Core.normalize(Core.makeSeed());
        seeded.workshop = state.data.workshop; seeded.adminName = state.auth.username; seeded.demo = true;
        state.data = seeded; resetSelections();
        if (!persistData()) return;
        render(); window.scrollTo(0, 0); toast('已恢复示例数据');
      }
    });
  }
  function compareVersion(a, b) {
    var pa = String(a).split('.'), pb = String(b).split('.');
    var n = Math.max(pa.length, pb.length);
    for (var i = 0; i < n; i++) {
      var x = parseInt(pa[i] || '0', 10), y = parseInt(pb[i] || '0', 10);
      if (x !== y) return x > y ? 1 : -1;
    }
    return 0;
  }
  function setUpdateBusy(busy) {
    var btn = document.querySelector('[data-action="check-update"]');
    if (!btn) return;
    btn.disabled = busy;
    btn.classList.toggle('is-busy', busy);
    btn.innerHTML = ic('refresh') + '<span>' + (busy ? '正在检查…' : '检查更新') + '</span>';
  }
  function clearWorkshopCaches() {
    if (!window.caches || !caches.keys) return Promise.resolve();
    return caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (key) { return key.indexOf(UPDATE_CACHE_PREFIX) === 0; }).map(function (key) { return caches.delete(key); }));
    });
  }
  function checkForUpdates() {
    var btn = document.querySelector('[data-action="check-update"]');
    if (btn && btn.disabled) return;
    if (navigator.onLine === false) { toast('当前没有网络，联网后再检查更新'); return; }
    setUpdateBusy(true);
    fetch('./version.json?t=' + Date.now(), { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('http');
      return res.json();
    }).then(function (info) {
      var latest = String((info && info.version) || '').replace(/^v/i, '');
      if (!/^\d+(?:\.\d+)*$/.test(latest)) throw new Error('format');
      if (compareVersion(latest, APP_VERSION) <= 0) { setUpdateBusy(false); toast('已经是最新版本'); return; }
      toast('发现新版本，正在更新…');
      clearWorkshopCaches().catch(function () {}).then(function () { setTimeout(function () { location.reload(); }, 700); });
    }).catch(function () {
      setUpdateBusy(false);
      if (location.protocol === 'file:') toast('本地文件打开时，重新打开页面即可获取最新版本');
      else toast('检查更新失败，请检查网络后再试');
    });
  }

  /* ---------- 交互事件 ---------- */
  function handleAction(action, el) {
    switch (action) {
      case 'lock': lockApp(); break;
      case 'open-admin': openAdminEntry(); break;
      case 'back-home': showHome(); break;
      case 'staff-open': openStaff(el.dataset.id); break;
      case 'staff-back': backToStaffPicker(); break;
      case 'staff-process': state.staffProcessId = el.dataset.id; renderHome(); break;
      case 'staff-key': applyStaffQtyKey(el.dataset.key); break;
      case 'staff-quick': addStaffQty(Number(el.dataset.n) || 0); break;
      case 'staff-save': attemptSaveStaff(); break;
      case 'staff-again': state.staffSaved = null; state.staffProcessId = null; state.staffQty = ''; renderHome(); break;
      case 'staff-next': backToStaffPicker(); break;
      case 'staff-summary': openStaffSummary(); break;
      case 'date-prev': state.date = Core.addDays(state.date, -1); state.qty = ''; render(); break;
      case 'date-next': { var nd = Core.addDays(state.date, 1); if (nd <= today()) { state.date = nd; state.qty = ''; render(); } break; }
      case 'date-today': state.date = today(); state.qty = ''; render(); break;
      case 'open-date': openDateModal(); break;
      case 'month-prev': state.month = Core.shiftMonth(state.month, -1); render(); break;
      case 'month-next': { var nm = Core.shiftMonth(state.month, 1); if (nm <= currentMonth()) { state.month = nm; render(); } break; }
      case 'month-current': state.month = currentMonth(); render(); break;
      case 'open-month': openMonthModal(); break;
      case 'pick-process': { state.selectedProcessId = el.dataset.id; render(); break; }
      case 'pick-worker': {
        var wid = el.dataset.id;
        var at = state.selectedWorkerIds.indexOf(wid);
        if (at >= 0) state.selectedWorkerIds.splice(at, 1); else state.selectedWorkerIds.push(wid);
        render(); break;
      }
      case 'qty-quick': addQty(Number(el.dataset.n) || 0); updateEntryPreview(); break;
      case 'qty-key': applyQtyKey(el.dataset.key); updateEntryPreview(); break;
      case 'save-work': attemptSaveWork(); break;
      case 'edit-record': openRecordModal(el.dataset.id); break;
      case 'go-summary': switchTab('summary'); break;
      case 'go-entry': switchTab('entry'); break;
      case 'open-rates': switchTab('rates'); break;
      case 'go-workers': switchTab('workers'); break;
      case 'go-rates': switchTab('rates'); break;
      case 'add-worker': openWorkerModal(null); break;
      case 'edit-worker': {
        var w = state.data.workers.filter(function (x) { return x.id === el.dataset.id; })[0];
        if (w) openWorkerModal(w); break;
      }
      case 'add-process': openProcessModal(null); break;
      case 'edit-process': {
        var p = state.data.processes.filter(function (x) { return x.id === el.dataset.id; })[0];
        if (p) openProcessModal(p); break;
      }
      case 'select-worker': state.summaryWorkerId = el.dataset.id; state._scrollDetail = true; renderSummary(); break;
      case 'go-entry-for': goEntryFor(el.dataset.id); break;
      case 'export-month': exportMonth(); break;
      case 'export-all': exportAllExcel(); break;
      case 'export-backup': exportBackup(); break;
      case 'import-backup': { var fi = $('#importFile'); fi.value = ''; fi.click(); break; }
      case 'check-update': checkForUpdates(); break;
      case 'clear-demo': clearDemoDialog(); break;
      case 'clear-all': clearAllDialog(); break;
      case 'restore-demo': restoreDemoDialog(); break;
    }
  }
  function goEntryFor(workerId) {
    var w = state.data.workers.filter(function (x) { return x.id === workerId; })[0];
    if (!w) { toast('找不到这位员工'); return; }
    if (w.active === false) { toast('这位员工已停用，先在「员工」里启用再记工'); return; }
    var m = state.month;
    if (m === currentMonth()) state.date = today();
    else {
      var y = Number(m.slice(0, 4)), mm = Number(m.slice(5, 7));
      var lastDay = new Date(y, mm, 0).getDate();
      var d = m + '-' + Core.pad(lastDay);
      if (d > today()) d = today();
      state.date = d;
    }
    state.selectedWorkerIds = [workerId]; state.qty = '';
    if (!selectedProcess()) { var first = activeProcesses()[0]; if (first) state.selectedProcessId = first.id; }
    state.tab = 'entry'; render(); window.scrollTo(0, 0);
    toast('已选好 ' + w.name + '（' + Core.dateLabel(state.date) + '），接着选工序和数量');
  }
  function handleModal(action, el) {
    if (action === 'close') { closeModal(); return; }
    if (action === 'confirm') { var fn = confirmAction; if (fn) { closeModal(); fn(); } return; }
    if (action === 'date-set') { state.date = el.dataset.date; state.qty = ''; closeModal(); render(); return; }
    if (action === 'date-apply') {
      var dv = ($('#datePick') || {}).value || '';
      if (!Core.isDateKey(dv)) { $('#dateError').textContent = '请选择有效日期'; return; }
      if (dv > today()) { $('#dateError').textContent = '日期不能晚于今天'; return; }
      state.date = dv; state.qty = ''; closeModal(); render(); return;
    }
    if (action === 'month-apply') {
      var mv = ($('#monthPick') || {}).value || '';
      if (!/^\d{4}-\d{2}$/.test(mv)) { $('#monthError').textContent = '请选择有效月份'; return; }
      if (mv > currentMonth()) { $('#monthError').textContent = '不能查看还没到的月份'; return; }
      state.month = mv; state.summaryWorkerId = null; closeModal(); render(); return;
    }
    if (action === 'rate-future') { applyRateChange('future'); return; }
    if (action === 'rate-history') { applyRateChange('history'); return; }
    if (action === 'delete-record') {
      var rid = el.dataset.id;
      var rec = state.data.records.filter(function (r) { return r.id === rid; })[0];
      if (!rec) { closeModal(); render(); return; }
      var nm = Core.workerName(state.data, rec.workerId, rec.workerName);
      var pn = Core.processName(state.data, rec.processId, rec.processName);
      openConfirm('删除这条记工？', '<div class="record-peek"><div><b>' + esc(nm) + ' · ' + esc(pn) + '</b><small>' + esc(Core.dateLabel(rec.date)) + ' · ' + Core.intNum(rec.qty) + ' 件 × ' + rateText(rec.rate) + ' / 件</small></div><strong>' + Core.yuan(rec.amount) + '</strong></div><p>删除后不能恢复，员工和本月的汇总工钱会重新计算。</p>', {
        confirmLabel: '删除这条', danger: true, onConfirm: function () {
          state.data.records = state.data.records.filter(function (r) { return r.id !== rid; });
          if (!persistData()) return;
          render(); toast('已删除这条记工');
        }
      });
      return;
    }
    if (action === 'delete-worker') {
      var dwid = el.dataset.id;
      var dw = state.data.workers.filter(function (w) { return w.id === dwid; })[0];
      if (!dw) { closeModal(); return; }
      if (state.data.records.some(function (r) { return r.workerId === dwid; })) { toast('这位员工已有记工，不能删除，只能停用'); return; }
      openConfirm('删除员工「' + dw.name + '」？', '<p>这位员工还没有记工记录，删除后不能恢复。</p>', {
        confirmLabel: '删除员工', danger: true, onConfirm: function () {
          state.data.workers = state.data.workers.filter(function (w) { return w.id !== dwid; });
          state.selectedWorkerIds = state.selectedWorkerIds.filter(function (id) { return id !== dwid; });
          if (!persistData()) return;
          render(); toast('已删除员工：' + dw.name);
        }
      });
      return;
    }
    if (action === 'delete-process') {
      var dpid = el.dataset.id;
      var dp = state.data.processes.filter(function (p) { return p.id === dpid; })[0];
      if (!dp) { closeModal(); return; }
      if (state.data.records.some(function (r) { return r.processId === dpid; })) { toast('这道工序已有记工，不能删除，只能停用'); return; }
      openConfirm('删除工序「' + dp.name + '」？', '<p>这道工序还没有记工记录，删除后不能恢复。</p>', {
        confirmLabel: '删除工序', danger: true, onConfirm: function () {
          state.data.processes = state.data.processes.filter(function (p) { return p.id !== dpid; });
          if (state.selectedProcessId === dpid) state.selectedProcessId = null;
          if (!persistData()) return;
          render(); toast('已删除工序：' + dp.name);
        }
      });
      return;
    }
  }
  function onDocumentClick(e) {
    var overlay = $('#overlay');
    if (!overlay.hidden && e.target === overlay) { closeModal(); return; }
    if (e.target.closest('#toastAction')) { var act = toastAction; hideToast(); if (act) act(); return; }
    var tabBtn = e.target.closest('[data-tab]');
    if (tabBtn && tabBtn.closest('.side, .mtab')) { switchTab(tabBtn.dataset.tab); return; }
    var modalBtn = e.target.closest('[data-modal]');
    if (modalBtn) { handleModal(modalBtn.dataset.modal, modalBtn); return; }
    var actBtn = e.target.closest('[data-action]');
    if (actBtn) { handleAction(actBtn.dataset.action, actBtn); return; }
  }
  function onViewInput(e) {
    if (e.target && e.target.id === 'qtyInput') {
      var val = String(e.target.value || '').replace(/\D/g, '').slice(0, 5).replace(/^0+(?=\d)/, '');
      if (e.target.value !== val) e.target.value = val;
      state.qty = val;
      updateEntryPreview(true);
    }
  }
  function onKeydown(e) {
    var overlay = $('#overlay');
    if (!overlay.hidden) {
      if (e.key === 'Escape') { closeModal(); return; }
      if (e.key === 'Enter' && e.target && (e.target.id === 'datePick' || e.target.id === 'monthPick')) {
        e.preventDefault();
        if (e.target.id === 'datePick') { var b = overlay.querySelector('[data-modal="date-apply"]'); if (b) handleModal('date-apply', b); }
        else { var b2 = overlay.querySelector('[data-modal="month-apply"]'); if (b2) handleModal('month-apply', b2); }
      }
      return;
    }
    if ($('#auth').hidden === false || $('#app').hidden || !state.data) return;
    if (state.tab !== 'entry') return;
    var ae = document.activeElement;
    var editing = ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA' || ae.tagName === 'SELECT' || ae.isContentEditable);
    if (ae && ae.id === 'qtyInput') {
      if (e.key === 'Enter') { e.preventDefault(); attemptSaveWork(); }
      return;
    }
    if (editing) return;
    if (/^\d$/.test(e.key)) { applyQtyKey(e.key); updateEntryPreview(); e.preventDefault(); }
    else if (e.key === 'Backspace') { applyQtyKey('back'); updateEntryPreview(); e.preventDefault(); }
    else if (e.key === 'Delete') { applyQtyKey('clear'); updateEntryPreview(); e.preventDefault(); }
    else if (e.key === 'Enter') { if (!$('#saveWorkBtn').disabled) { e.preventDefault(); attemptSaveWork(); } }
  }

  function bindEvents() {
    document.addEventListener('click', onDocumentClick);
    document.addEventListener('keydown', onKeydown);
    $('#view').addEventListener('input', onViewInput);
    $('#importFile').addEventListener('change', onImportFile);
  }

  function init() {
    bindEvents();
    state.data = loadData();
    state.auth = readAuth();
    $('#boot').hidden = true;
    showHome();
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  init();
})();
