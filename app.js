(function () {
  'use strict';

  var KEY = 'factory-contract-v1';
  var PENDING_KEY = 'factory-contract-pending';
  var VERSION = 1;
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var iso = function (d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
  var now = new Date();
  var today = iso(now);
  var thisMonth = now.getFullYear() + '-' + pad(now.getMonth() + 1);
  var money = function (n) { return '¥' + (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var rateMoney = function (n) { return '¥' + (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 3 }); };
  var roundCents = function (n) { return Math.round((Number(n) || 0) * 100 + 1e-7) / 100; };
  var payoutMoney = function (n) { return '¥' + Math.round((Number(n) || 0) + 1e-9).toLocaleString('zh-CN'); };
  var num = function (n) { return Number(n || 0).toLocaleString('zh-CN', { maximumFractionDigits: 2 }); };
  var uid = function (p) { return (p || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var isAdmin = true;
  var canEdit = true;
  var lockedFactoryId = '';
  var initialTab = window.__START_TAB === 'workers' ? 'workers' : 'home';
  var state = { data: null, factoryId: lockedFactoryId || 'all', tab: initialTab, filter: 'all', yearMonth: thisMonth, masterOpen: false, masterTab: 'workers', workerName: '', workerDate: '', ledgerDate: '', ledgerSearch: '', overviewType: 'materialIn', openFolder: 'home', subFocus: '' };

  function allowedFactories() {
    return isAdmin ? state.data.factories : state.data.factories.filter(function (f) { return f.id === lockedFactoryId; });
  }

  var TYPE = {
    materialIn: { label: '入库', icon: '入', cls: 'in' },
    materialOut: { label: '来料退料', icon: '退', cls: 'in' },
    finishedIn: { label: '成品', icon: '成', cls: 'finish' },
    out: { label: '出库', icon: '出', cls: 'out' },
    receipt: { label: '客户实收', icon: '收', cls: 'money' },
    expense: { label: '支出', icon: '支', cls: 'expense' },
    wage: { label: '工资', icon: '工', cls: 'wage' },
    work: { label: '记工', icon: '记', cls: 'wage' }
  };
  var CATEGORIES = ['水电', '辅料', '运费', '维修', '房租', '其他'];

  function seed() {
    var factories = [
      { id: 'f1', name: '一厂' }, { id: 'f2', name: '二厂' },
      { id: 'f3', name: '三厂' }, { id: 'f4', name: '四厂' }
    ];
    var materials = [
      { id: 'm1', name: '面料', unit: '米' },
      { id: 'm2', name: '填充棉', unit: '公斤' },
      { id: 'm3', name: '五金件', unit: '套' }
    ];
    var products = [
      { id: 'p1', name: '户外单椅', unit: '把', price: 80 },
      { id: 'p2', name: '双人秋千', unit: '张', price: 150 },
      { id: 'p3', name: '户外长凳', unit: '条', price: 120 },
      { id: 'p4', name: '折叠桌', unit: '张', price: 90 }
    ];
    var records = [];
    var d = function (n) { var x = new Date(now); x.setDate(x.getDate() - n); return iso(x); };
    var add = function (factoryId, type, date, extra) {
      records.push(Object.assign({ id: uid('r'), factoryId: factoryId, type: type, date: date, createdAt: records.length + 1 }, extra));
    };
    add('f1', 'materialIn', d(10), { materialId: 'm1', qty: 120, client: '森屿家居', note: '' });
    add('f1', 'finishedIn', d(5), { productId: 'p1', qty: 20, client: '森屿家居', note: '' });
    add('f1', 'out', d(3), { productId: 'p1', qty: 10, client: '森屿家居', price: 80, amount: 800, note: '' });
    add('f1', 'receipt', d(2), { client: '森屿家居', amount: 800, note: '' });
    add('f1', 'expense', d(2), { category: '辅料', amount: 200, note: '' });
    add('f1', 'wage', thisMonth + '-02', { worker: '张三', amount: 300, note: '计件工资' });
    add('f2', 'materialIn', d(9), { materialId: 'm2', qty: 80, client: '云栖民宿', note: '' });
    add('f2', 'finishedIn', d(6), { productId: 'p2', qty: 6, client: '云栖民宿', note: '' });
    add('f2', 'out', d(4), { productId: 'p2', qty: 4, client: '云栖民宿', price: 150, amount: 600, note: '' });
    add('f2', 'receipt', d(2), { client: '云栖民宿', amount: 300, note: '' });
    add('f2', 'expense', d(3), { category: '运费', amount: 100, note: '' });
    add('f2', 'wage', thisMonth + '-03', { worker: '李四', amount: 350, note: '' });
    add('f3', 'materialIn', d(8), { materialId: 'm3', qty: 30, client: '山隐营地', note: '' });
    add('f3', 'finishedIn', d(4), { productId: 'p3', qty: 12, client: '山隐营地', note: '' });
    add('f3', 'out', d(2), { productId: 'p3', qty: 8, client: '山隐营地', price: 120, amount: 960, note: '' });
    add('f3', 'receipt', d(1), { client: '山隐营地', amount: 960, note: '' });
    add('f3', 'expense', d(1), { category: '水电', amount: 180, note: '' });
    add('f3', 'wage', thisMonth + '-04', { worker: '王五', amount: 300, note: '' });
    add('f4', 'finishedIn', d(7), { productId: 'p4', qty: 8, client: '木白家居', note: '' });
    add('f4', 'out', d(1), { productId: 'p4', qty: 6, client: '木白家居', price: 90, amount: 540, note: '' });
    add('f4', 'expense', d(1), { category: '其他', amount: 120, note: '' });
    add('f4', 'wage', thisMonth + '-05', { worker: '赵六', amount: 250, note: '' });
    return { version: VERSION, rev: 'seed', seedVersion: 4, client: '客户', factories: factories, materials: materials, products: products, processes: [], workers: [], records: records, demo: true };
  }

  function normalize(raw) {
    if (!raw || !Array.isArray(raw.factories) || !Array.isArray(raw.products) || !Array.isArray(raw.records)) throw new Error('bad data');
    var data = {
      version: VERSION, rev: raw.rev || uid('rev'),
      client: raw.client || '客户',
      factories: raw.factories.filter(function (f) { return f && f.id && f.name; }).slice(0, 8),
      materials: Array.isArray(raw.materials) ? raw.materials.filter(function (m) { return m && m.id && m.name; }) : [],
      products: raw.products.filter(function (p) { return p && p.id && p.name; }).map(function (p) { return { id: p.id, name: p.name, unit: p.unit || '件', price: Number(p.price) || 0 }; }),
      processes: (Array.isArray(raw.processes) ? raw.processes : []).filter(function (p) { return p && p.id && p.name; }).map(function (p) { var rates = {}; if (p.rates && typeof p.rates === 'object') Object.keys(p.rates).forEach(function (k) { var v = Number(p.rates[k]); if (v > 0) rates[k] = v; }); return { id: p.id, name: p.name, price: Number(p.price) || 0, rates: rates }; }),
      workers: (Array.isArray(raw.workers) ? raw.workers : []).filter(function (w) { return w && w.id && w.name; }).map(function (w) { return { id: w.id, name: String(w.name).trim(), factoryId: w.factoryId || '' }; }),
      wagePays: (Array.isArray(raw.wagePays) ? raw.wagePays : []).filter(function (p) { return p && p.id && p.worker && p.month; }).map(function (p) { return { id: p.id, worker: String(p.worker), month: String(p.month), amount: Number(p.amount) || 0, date: p.date || '', note: p.note || '', factoryId: p.factoryId || '', createdAt: p.createdAt || 0 }; }),
      records: raw.records.filter(function (r) { return r && r.id && r.type && r.factoryId && r.date; }).map(function (r) {
        var workItems = Array.isArray(r.workItems) ? r.workItems.filter(function (w) { return w && w.id && w.worker && w.processId; }).map(function (w) {
          return { id: w.id, worker: String(w.worker).trim(), processId: w.processId, processName: w.processName || '', qty: Number(w.qty) || 0, rate: Number(w.rate) || 0, amount: Number(w.amount) || 0, materialId: w.materialId || '', materialName: w.materialName || '', materialQty: Number(w.materialQty) || 0, materialUnit: w.materialUnit || '' };
        }) : [];
        return Object.assign({}, r, { amount: r.amount == null ? 0 : Number(r.amount) || 0, qty: r.qty == null ? 0 : Number(r.qty) || 0, price: Number(r.price) || 0, workItems: workItems });
      }),
      demo: !!raw.demo,
      seedVersion: raw.seedVersion || 0
    };
    if (!data.factories.length) throw new Error('no factory');
    var archived = Array.isArray(raw.archivedWages) ? raw.archivedWages.slice() : [];
    var legacyWages = data.records.filter(function (r) { return r.type === 'wage' && r.direct !== true; });
    if (legacyWages.length) {
      data.records = data.records.filter(function (r) { return r.type !== 'wage' || r.direct === true; });
      data.archivedWages = archived.concat(legacyWages);
    } else {
      data.archivedWages = archived;
    }
    return data;
  }

  function load() {
    window.__loadedExistingData = false;
    var status = null;
    try { if (window.pcSecure && window.pcSecure.status) status = window.pcSecure.status(); } catch (err) {}
    var stored = !!(status && (status.hasData || status.hasBackup));
    try {
      if (window.pcSecure && window.pcSecure.load) {
        if (localStorage.getItem(PENDING_KEY) === '1' && localStorage.getItem(KEY)) {
          var pending = normalize(JSON.parse(localStorage.getItem(KEY)));
          if (window.pcSecure.save(pending)) { localStorage.removeItem(KEY); localStorage.removeItem(PENDING_KEY); }
          window.__loadedExistingData = true;
          return pending;
        }
        var secured = window.pcSecure.load();
        if (secured) { window.__loadedExistingData = true; return normalize(secured); }
        if (stored) return null;
        var legacy = localStorage.getItem(KEY);
        if (legacy) {
          var migrated = JSON.parse(legacy);
          var normalized = migrated && migrated.demo && migrated.seedVersion !== 4 ? seed() : normalize(migrated);
          window.pcSecure.save(normalized);
          localStorage.removeItem(KEY);
          window.__loadedExistingData = true;
          return normalized;
        }
      }
    } catch (err) { if (stored) return null; }
    if (stored) return null;
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        window.__loadedExistingData = true;
        if (parsed && parsed.demo && parsed.seedVersion !== 4) return seed();
        return normalize(parsed);
      }
    } catch (err) {}
    return seed();
  }

  function showDataReadFailure() {
    var main = document.getElementById('main');
    if (!main) return;
    main.innerHTML = '<div class="panel" style="max-width:760px;margin:30px auto;padding:24px"><div class="panel-head"><div><h2>检测到本机已有账本数据</h2><p>但这次没有读取成功</p></div></div><div style="padding:0 18px 18px;color:var(--ink-2);font-size:13px;line-height:1.8"><p>为了保护原账本，这次没有加载演示数据，也没有改动数据文件。</p><p>请先关闭程序，把“文档\\厂记电脑数据”文件夹里的 data.enc 和 data.enc.bak 备份好，再重新启动。</p><p>如果仍然无法读取，请保留原文件，不要删除。</p></div></div>';
    try { toast('检测到本机已有账本数据，但没有读取成功；已停止加载，未覆盖原数据'); } catch (err) {}
  }
  function backupPayload() {
    return state.data;
  }

  function save() {
    state.data.rev = uid('rev');
    try {
      if (window.pcSecure && window.pcSecure.save) {
        var encrypted = window.pcSecure.save(state.data);
        if (!encrypted) throw new Error('encrypt failed');
        localStorage.removeItem(KEY);
        localStorage.removeItem(PENDING_KEY);
      } else {
        localStorage.setItem(KEY, JSON.stringify(state.data));
      }
    } catch (err) {
      try { localStorage.setItem(KEY, JSON.stringify(state.data)); localStorage.setItem(PENDING_KEY, '1'); } catch (e2) {}
      toast('加密保存失败，已临时存到本地');
    }
    if (window.pcDesktop && window.pcDesktop.backup) {
      window.pcDesktop.backup(backupPayload()).catch(function () {});
    }
  }

  function factoryName(id) {
    var f = state.data.factories.find(function (x) { return x.id === id; });
    return f ? f.name : '—';
  }
  function material(id) { return state.data.materials.find(function (x) { return x.id === id; }) || null; }
  function product(id) { return state.data.products.find(function (x) { return x.id === id; }) || null; }
  function processDef(id) { return (state.data.processes || []).find(function (x) { return x.id === id; }) || null; }
  function processRate(processId, productId) {
    var p = processDef(processId);
    if (!p) return 0;
    if (productId && p.rates && Number(p.rates[productId]) > 0) return Number(p.rates[productId]);
    return Number(p.price) || 0;
  }
  function workerOptions(selected) {
    var list = state.data.workers || [];
    if (!list.length) return '<option value="">先在基础资料添加员工</option>';
    return list.map(function (w) { return '<option value="' + esc(w.name) + '"' + (w.name === selected ? ' selected' : '') + '>' + esc(w.name) + '</option>'; }).join('');
  }

  function productPrice(id) { var p = product(id); return p ? Number(p.price) || 0 : 0; }
  function outValue(r) { return LedgerCore.outValue(r, productPrice); }

  function selectedRecords() {
    return state.data.records.filter(function (r) { return state.factoryId === 'all' || r.factoryId === state.factoryId; });
  }

  function calc(records) { return LedgerCore.calc(records, productPrice); }

  function monthRecords(records) { return LedgerCore.monthRecords(records, state.yearMonth); }

  function allOutstanding(records) { return LedgerCore.allOutstanding(records, productPrice); }

  function factoryStats(fid) {
    var all = state.data.records.filter(function (r) { return r.factoryId === fid; });
    var m = calc(monthRecords(all));
    var outstanding = allOutstanding(all);
    return { factoryId: fid, month: m, receivable: outstanding.receivable, received: outstanding.received, unpaid: outstanding.unpaid };
  }

  function clientUnpaid() {
    var map = {};
    selectedRecords().forEach(function (r) {
      var c = r.client || '未填客户';
      if (!map[c]) map[c] = { client: c, receivable: 0, received: 0 };
      if (r.type === 'out') map[c].receivable += outValue(r);
      if (r.type === 'receipt') map[c].received += Number(r.amount) || 0;
    });
    return Object.keys(map).map(function (k) { return map[k]; }).filter(function (x) { return Math.abs(x.receivable) > 0.005 || Math.abs(x.received) > 0.005; }).sort(function (a, b) { return (b.receivable - b.received) - (a.receivable - a.received); });
  }

  function stockData() { return LedgerCore.stockData(selectedRecords(), state.data); }

  function finishedStock(factoryId, productId) { return LedgerCore.finishedStock(state.data.records, factoryId, productId); }
  function materialStock(factoryId, materialId) { return LedgerCore.materialStock(state.data.records, factoryId, materialId, state.data); }

  function materialForProduct(productId) {
    var p = product(productId);
    if (!p) return null;
    var key = String(p.name || '').trim().toLowerCase();
    var matches = state.data.materials.filter(function (m) { return String(m.name || '').trim().toLowerCase() === key; });
    return matches.length === 1 ? matches[0] : null;
  }
  function materialHasUsage(id) {
    if (state.data.records.some(function (r) { return r.materialId === id; })) return true;
    try { var usedMap = LedgerCore.materialConsumption(state.data.records, state.data.products, state.data.materials); return (Number(usedMap[id]) || 0) > 0; } catch (err) { return false; }
  }

  function recordTitle(r) {
    if (r.type === 'materialIn') { var m = material(r.materialId); return '入库 · ' + (m ? m.name : '未知原料') + ' · ' + num(r.qty) + ' ' + (m ? m.unit : ''); }
    if (r.type === 'materialOut') { var mo = material(r.materialId); return '退料 · ' + (mo ? mo.name : '未知原料') + ' · ' + num(r.qty) + ' ' + (mo ? mo.unit : ''); }
    if (r.type === 'finishedIn') { var p = product(r.productId); return '成品 · ' + (p ? p.name : '未知成品') + ' · ' + num(r.qty) + ' ' + (p ? p.unit : ''); }
    if (r.type === 'out') { var po = product(r.productId); return '出库 · ' + (po ? po.name : '未知成品') + ' · ' + num(r.qty) + ' ' + (po ? po.unit : ''); }
    if (r.type === 'receipt') return '客户实收';
    if (r.type === 'expense') return '支出 · ' + (r.category || '其他');
    if (r.type === 'wage') return '直接填工资' + (r.worker ? ' · ' + r.worker : '');
    if (r.type === 'work') { var wp = product(r.productId); return '记工 · ' + (r.worker || '') + ' · ' + (r.processName || '工序') + ' · ' + num(r.qty) + ' ' + (wp ? wp.unit : ''); }
    return TYPE[r.type] ? TYPE[r.type].label : '记录';
  }
  function workWageTotal(r) {
    return (r.workItems || []).reduce(function (sum, w) { return sum + LedgerCore.workItemAmount(w); }, 0);
  }
  function stockAfterMap() {
    var map = {};
    var balances = {};
    var all = selectedRecords().map(function (r, i) { return { r: r, i: i }; }).sort(function (a, b) {
      if (a.r.date !== b.r.date) return a.r.date < b.r.date ? -1 : 1;
      var ca = a.r.createdAt || 0, cb = b.r.createdAt || 0;
      return ca === cb ? a.i - b.i : ca - cb;
    });
    all.forEach(function (item) {
      var r = item.r, q = Number(r.qty) || 0;
      if (r.type === 'materialIn' || r.type === 'materialOut') {
        var m = material(r.materialId); if (!m) return;
        var key = 'm:' + r.factoryId + ':' + r.materialId;
        balances[key] = (Number(balances[key]) || 0) + (r.type === 'materialIn' ? q : -q);
        map[r.id] = { kind: '原料', name: m.name, qty: balances[key], unit: m.unit, key: key };
      } else if (r.type === 'finishedIn' || r.type === 'out') {
        var p = product(r.productId); if (!p) return;
        if (r.type === 'finishedIn') {
          var hm = materialForProduct(r.productId);
          if (hm) {
            var hk = 'm:' + r.factoryId + ':' + hm.id;
            balances[hk] = (Number(balances[hk]) || 0) - q;
          }
        }
        var pk = 'p:' + r.factoryId + ':' + r.productId;
        balances[pk] = (Number(balances[pk]) || 0) + (r.type === 'finishedIn' ? q : -q);
        map[r.id] = { kind: '成品', name: p.name, qty: balances[pk], unit: p.unit, key: pk };
      }
    });
    Object.keys(map).forEach(function (id) { map[id].currentQty = balances[map[id].key]; });
    return map;
  }
  function recordSub(r) {
    var bits = [];
    bits.push(factoryName(r.factoryId));
    var after = window.__stockAfter && window.__stockAfter[r.id];
    if (after) {
      bits.push(after.kind + '库存：' + after.name + ' 剩 ' + num(after.qty) + ' ' + after.unit);
      if (after.currentQty !== undefined && Math.abs(after.currentQty - after.qty) > 1e-9) bits.push('现剩 ' + num(after.currentQty) + ' ' + after.unit);
    }
    if (r.type === 'finishedIn' && workWageTotal(r) > 0) bits.push('工序工资 ' + money(workWageTotal(r)));
    if (r.note) bits.push(r.note);
    return bits.join(' · ');
  }
  function recordAmount(r) {
    if (r.type === 'out' || r.type === 'receipt') return { text: '+' + money(r.type === 'out' ? outValue(r) : r.amount), cls: 'pos' };
    if (r.type === 'work') return { text: '−' + money(r.amount), cls: 'neg' };
    if (r.type === 'expense' || r.type === 'wage') return { text: '−' + money(r.amount), cls: 'neg' };
    return { text: '', cls: '' };
  }
  function recordCard(r, compact) {
    var meta = TYPE[r.type] || { label: '记录', icon: '记', cls: 'in' };
    var amt = recordAmount(r);
    return '<button class="record" data-record="' + esc(r.id) + '">' +
      '<span class="record-icon ' + meta.cls + '">' + esc(meta.icon) + '</span>' +
      '<span class="record-main"><b>' + esc(recordTitle(r)) + '</b><span>' + esc(recordSub(r)) + '</span></span>' +
      '<span class="record-amount"><strong class="' + amt.cls + '">' + esc(amt.text) + '</strong><span>' + esc(r.date) + '</span></span>' +
      '</button>';
  }

  function monthLabel() {
    var parts = state.yearMonth.split('-');
    return parts[0] + '年' + Number(parts[1]) + '月';
  }

  function header() {
    var row = isAdmin ? '<button class="factory-chip ' + (state.factoryId === 'all' ? 'active' : '') + '" data-factory="all">全部</button>' : '';
    allowedFactories().forEach(function (f) {
      row += '<button class="factory-chip ' + (state.factoryId === f.id ? 'active' : '') + '" data-factory="' + esc(f.id) + '">' + esc(f.name) + '</button>';
    });
    $('#factory-row').innerHTML = row;
    var picker = $('#month-picker');
    if (picker) picker.value = state.yearMonth;
    var monthTriggerLabel = document.getElementById('month-trigger-label');
    if (monthTriggerLabel) monthTriggerLabel.textContent = state.yearMonth.slice(0, 4) + '年' + Number(state.yearMonth.slice(5, 7)) + '月';
    var monthNextBtn = document.getElementById('month-next');
    if (monthNextBtn) monthNextBtn.disabled = state.yearMonth >= thisMonth;
    var openMonthPop = document.getElementById('month-popover');
    if (openMonthPop && openMonthPop.classList.contains('is-open')) renderMonthPopover();
    var label = $('#month-label');
    if (label) label.textContent = monthLabel();
    $('#today-label').textContent = now.toLocaleDateString('zh-CN', { month: 'long', day: 'numeric', weekday: 'short' }) + ' · ' + (state.factoryId === 'all' ? '四个厂合计' : factoryName(state.factoryId));
  }

  function renderNavStockSummary() {
    if (!state.data) return;
    var boxes = document.querySelectorAll('[data-stock-summary]');
    if (!boxes.length) return;
    var stock = stockData();
    var rows = '';
    state.data.materials.forEach(function (m) {
      var row = stock.materials[m.id] || { in: 0, out: 0, used: 0 };
      var q = (Number(row.in) || 0) - (Number(row.out) || 0) - (Number(row.used) || 0);
      if (q !== 0) rows += '<div class="nav-stock-row' + (q < 0 ? ' negative' : '') + '"><span>' + esc('原料 · ' + m.name) + '</span><b>' + esc(num(q)) + ' ' + esc(m.unit) + '</b></div>';
    });
    state.data.products.forEach(function (p) {
      var row = stock.products[p.id] || { in: 0, out: 0 };
      var q = (Number(row.in) || 0) - (Number(row.out) || 0);
      if (q !== 0) rows += '<div class="nav-stock-row' + (q < 0 ? ' negative' : '') + '"><span>' + esc('成品 · ' + p.name) + '</span><b>' + esc(num(q)) + ' ' + esc(p.unit) + '</b></div>';
    });
    var html = '<div class="nav-stock-head">仓库剩余</div>' + (rows || '<div class="nav-stock-row"><span>暂无库存</span><b></b></div>');
    boxes.forEach(function (box) { box.innerHTML = html; });
  }
  function nav() {
    renderNavStockSummary();
    var activeTab = state.tab === 'overview' ? 'stock' : state.tab;
    document.querySelectorAll('.bottom-nav [data-tab]').forEach(function (b) { b.classList.toggle('active', b.dataset.tab === activeTab); });
    var sub = '';
    if (state.tab === 'ledger') {
      var ledgerSubs = { all: 'ledger-all', materialIn: 'ledger-in', finishedIn: 'ledger-finish', out: 'ledger-out', receipt: 'ledger-receipt', expense: 'ledger-expense', work: 'ledger-work' };
      sub = ledgerSubs[state.filter] || 'ledger-all';
    } else if (state.tab === 'overview') {
      sub = { materialIn: 'stock-in', finishedIn: 'stock-finish', out: 'stock-out' }[state.overviewType] || '';
    } else if (state.tab === 'stock') {
      sub = state.subFocus === 'stock-log' ? 'stock-log' : 'stock-top';
    } else if (state.tab === 'home') {
      sub = state.subFocus && state.subFocus.indexOf('home-') === 0 ? state.subFocus : 'home-top';
    } else if (state.tab === 'workers') {
      sub = state.subFocus && state.subFocus.indexOf('workers-') === 0 ? state.subFocus : 'workers-top';
    } else if (state.tab === 'report') {
      sub = state.subFocus && state.subFocus.indexOf('report-') === 0 ? state.subFocus : 'report-top';
    }
    document.querySelectorAll('.nav-sub').forEach(function (b) { b.classList.toggle('active', b.dataset.navSub === sub); });
    document.querySelectorAll('.nav-folder').forEach(function (folder) {
      var open = folder.dataset.folder === state.openFolder;
      folder.classList.toggle('is-open', open);
      var toggle = folder.querySelector('.nav-toggle');
      if (toggle) toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
  }
  function scrollToPanelHeading(text) {
    setTimeout(function () {
      var heads = document.querySelectorAll('#main h2');
      for (var i = 0; i < heads.length; i++) {
        if (heads[i].textContent.indexOf(text) >= 0) {
          var panel = heads[i].closest('.panel') || heads[i];
          var top = panel.getBoundingClientRect().top + window.pageYOffset - 82;
          window.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
          return;
        }
      }
    }, 50);
  }
  function runNavSub(action) {
    var folder = action.split('-')[0];
    state.openFolder = folder;
    state.subFocus = action;
    var tops = { 'home-top': 'home', 'workers-top': 'workers', 'stock-top': 'stock', 'report-top': 'report' };
    if (tops[action]) { state.tab = tops[action]; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var headings = { 'home-trend': ['home', '流水走势'], 'home-expense': ['home', '支出动态'], 'workers-pay': ['workers', '工资发放'], 'workers-price': ['workers', '工序工价'], 'workers-daily': ['workers', '每天做了什么'], 'stock-log': ['stock', '库存流水'], 'report-output': ['report', '员工产出'], 'report-client': ['report', '客户累计'], 'report-wage': ['report', '工序工资明细'] };
    if (headings[action]) { state.tab = headings[action][0]; render(); scrollToPanelHeading(headings[action][1]); return; }
    var ledgerFilters = { 'ledger-all': 'all', 'ledger-in': 'materialIn', 'ledger-finish': 'finishedIn', 'ledger-out': 'out', 'ledger-receipt': 'receipt', 'ledger-expense': 'expense', 'ledger-work': 'work' };
    if (Object.prototype.hasOwnProperty.call(ledgerFilters, action)) { state.tab = 'ledger'; state.filter = ledgerFilters[action]; state.ledgerDate = ''; state.ledgerSearch = ''; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    var overviews = { 'stock-in': 'materialIn', 'stock-finish': 'finishedIn', 'stock-out': 'out' };
    if (overviews[action]) { state.tab = 'overview'; state.overviewType = overviews[action]; render(); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  }


  function renderTrendChart() {
    window.__trendData = null;
    var parts = String(state.yearMonth).split('-');
    var year = Number(parts[0]), month = Number(parts[1]);
    var days = new Date(year, month, 0).getDate();
    var records = monthRecords(selectedRecords());
    var names = ['出库应收', '客户实收', '其他支出', '工资'];
    var colors = ['#1f7a5c', '#2f73b7', '#d9773f', '#8b5fbf'];
    var values = names.map(function () { var a = []; for (var i = 0; i <= days; i++) a.push(0); return a; });
    records.forEach(function (r) {
      var d = Number(String(r.date || '').slice(8, 10));
      if (!(d >= 1 && d <= days)) return;
      if (r.type === 'out') values[0][d] += outValue(r);
      else if (r.type === 'receipt') values[1][d] += Number(r.amount) || 0;
      else if (r.type === 'expense') values[2][d] += Number(r.amount) || 0;
    });
    LedgerCore.wageEntries(records).forEach(function (w) {
      var d = Number(String(w.date || '').slice(8, 10));
      if (d >= 1 && d <= days) values[3][d] += Number(w.amount) || 0;
    });
    var stockByDay = {};
    var stockMats = {}, stockProds = {};
    function applyStockMovements(r) {
      var q = Number(r.qty) || 0;
      if (r.type === 'materialIn') stockMats[r.materialId] = (Number(stockMats[r.materialId]) || 0) + q;
      else if (r.type === 'materialOut') stockMats[r.materialId] = (Number(stockMats[r.materialId]) || 0) - q;
      else if (r.type === 'finishedIn') {
        stockProds[r.productId] = (Number(stockProds[r.productId]) || 0) + q;
        var hm = materialForProduct(r.productId);
        if (hm) stockMats[hm.id] = (Number(stockMats[hm.id]) || 0) - q;
      } else if (r.type === 'out') stockProds[r.productId] = (Number(stockProds[r.productId]) || 0) - q;
    }
    var firstDay = state.yearMonth + '-01';
    selectedRecords().forEach(function (r) { if (String(r.date || '') < firstDay) applyStockMovements(r); });
    var movementsByDay = {};
    records.forEach(function (r) { var d = Number(String(r.date || '').slice(8, 10)); if (d >= 1 && d <= days) { if (!movementsByDay[d]) movementsByDay[d] = []; movementsByDay[d].push(r); } });
    for (var sd = 1; sd <= days; sd++) {
      (movementsByDay[sd] || []).forEach(applyStockMovements);
      var snap = [];
      state.data.materials.forEach(function (m) { var q = Number(stockMats[m.id]) || 0; if (q !== 0) snap.push({ kind: '原料', name: m.name, qty: q, unit: m.unit }); });
      state.data.products.forEach(function (p) { var q = Number(stockProds[p.id]) || 0; if (q !== 0) snap.push({ kind: '成品', name: p.name, qty: q, unit: p.unit }); });
      stockByDay[sd] = snap;
    }
    var rawMax = 0;
    values.forEach(function (a) { a.forEach(function (v) { if (v > rawMax) rawMax = v; }); });
    if (!(rawMax > 0)) return '<div class="panel trend-panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' 流水走势</h2><p>每天金额 · 同一坐标对比</p></div></div><div class="empty" style="padding:26px">本月还没有可画图的金额流水</div></div>';
    var step = Math.pow(10, Math.floor(Math.log(rawMax / 4) / Math.LN10));
    var niceStep = step * Math.ceil((rawMax / 4) / step);
    var yMax = niceStep * 4;
    var W = 1000, H = 300, L = 74, R = 18, T = 16, B = 42;
    var pw = W - L - R, ph = H - T - B;
    function x(d) { return L + pw * (d - 1) / Math.max(1, days - 1); }
    function y(v) { return T + ph - ph * v / yMax; }
    function axisMoney(v) { if (v >= 10000) return (v / 10000).toLocaleString('zh-CN', { maximumFractionDigits: 1 }) + '万'; return Number(v).toLocaleString('zh-CN', { maximumFractionDigits: 0 }); }
    var svg = '<svg class="trend-svg" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="本月流水金额走势">';
    for (var g = 0; g <= 4; g++) {
      var gy = y(niceStep * g);
      svg += '<line x1="' + L + '" y1="' + gy + '" x2="' + (W - R) + '" y2="' + gy + '" stroke="#e3e9ee" stroke-width="1"/>';
      svg += '<text x="' + (L - 10) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="11" fill="#77858f">' + esc(axisMoney(niceStep * g)) + '</text>';
    }
    svg += '<line x1="' + L + '" y1="' + (T + ph) + '" x2="' + (W - R) + '" y2="' + (T + ph) + '" stroke="#b9c5ce" stroke-width="1.2"/>';
    var ticks = [1, 5, 10, 15, 20, 25, days].filter(function (v, i, a) { return v <= days && a.indexOf(v) === i; });
    ticks.forEach(function (d) {
      svg += '<line x1="' + x(d) + '" y1="' + (T + ph) + '" x2="' + x(d) + '" y2="' + (T + ph + 4) + '" stroke="#b9c5ce" stroke-width="1"/>';
      svg += '<text x="' + x(d) + '" y="' + (H - 14) + '" text-anchor="middle" font-size="11" fill="#77858f">' + d + '日</text>';
    });
    values.forEach(function (arr, si) {
      var pts = [];
      for (var d = 1; d <= days; d++) pts.push({ x: x(d), y: y(arr[d]) });
      var path = 'M ' + pts[0].x.toFixed(1) + ' ' + pts[0].y.toFixed(1);
      for (var i = 1; i < pts.length; i++) {
        var prev = pts[i - 1], cur = pts[i];
        var midX = ((prev.x + cur.x) / 2).toFixed(1);
        path += ' C ' + midX + ' ' + prev.y.toFixed(1) + ', ' + midX + ' ' + cur.y.toFixed(1) + ', ' + cur.x.toFixed(1) + ' ' + cur.y.toFixed(1);
      }
      svg += '<path d="' + path + '" fill="none" stroke="' + colors[si] + '" stroke-width="2.4" stroke-linejoin="round" stroke-linecap="round"/>';
      for (var d = 1; d <= days; d++) {
        if (arr[d] > 0) svg += '<circle cx="' + x(d).toFixed(1) + '" cy="' + y(arr[d]).toFixed(1) + '" r="3" fill="' + colors[si] + '"><title>' + esc(names[si] + ' · ' + (month < 10 ? '0' : '') + month + '-' + (d < 10 ? '0' : '') + d + ' · ' + money(arr[d])) + '</title></circle>';
      }
    });
    svg += '<line x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (T + ph) + '" stroke="#b9c5ce" stroke-width="1.2"/>';
    svg += '</svg>';
    var total = names.map(function (name, si) { return '<span class="trend-legend-item"><i style="background:' + colors[si] + '"></i>' + esc(name) + ' <b>' + esc(money(values[si].reduce(function (s, v) { return s + v; }, 0))) + '</b></span>'; }).join('');
    window.__trendData = { days: days, names: names, colors: colors, values: values, stockByDay: stockByDay, yMax: yMax, W: W, H: H, L: L, R: R, T: T, B: B, pw: pw, ph: ph, month: month, year: year };
    return '<div class="panel trend-panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' 流水走势</h2><p>每天金额 · 四种项目同轴对比（元）</p></div></div><div class="trend-legend">' + total + '</div><div class="trend-chart">' + svg + '</div></div>';
  }

  function renderExpenseStats() {
    var all = selectedRecords();
    var m = calc(monthRecords(all));
    var total = Number(m.expense) || 0;
    var colors = ['#3f6fdc', '#e96e4a', '#e8a31f', '#2c9d8b', '#8a6bcf', '#96a3b1'];
    var cats = [];
    if ((Number(m.wage) || 0) > 0) cats.push({ name: '工资', amount: Number(m.wage) || 0 });
    Object.keys(m.categories || {}).forEach(function (k) {
      var v = Number(m.categories[k]) || 0;
      if (v > 0) cats.push({ name: k, amount: v });
    });
    cats.sort(function (a, b) { return b.amount - a.amount; });
    cats.forEach(function (c, i) { c.color = colors[i % colors.length]; });
    var radius = 62;
    var circumference = 2 * Math.PI * radius;
    var offset = 0;
    var segments = '';
    cats.forEach(function (c) {
      var len = total > 0 ? c.amount / total * circumference : 0;
      var draw = Math.max(0, len - 2);
      segments += '<circle cx="90" cy="90" r="' + radius + '" fill="none" stroke="' + c.color + '" stroke-width="25" stroke-dasharray="' + draw.toFixed(2) + ' ' + (circumference - draw).toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) + '"><title>' + esc(c.name + ' ' + money(c.amount)) + '</title></circle>';
      offset += len;
    });
    var donut = '<svg class="expense-donut-svg" viewBox="0 0 180 180" role="img" aria-label="支出分类占比"><circle cx="90" cy="90" r="' + radius + '" fill="none" stroke="#edf1f3" stroke-width="25"/><g transform="rotate(-90 90 90)">' + segments + '</g></svg>' +
      '<div class="expense-donut-center"><b>' + esc(money(total)) + '</b><span>' + cats.length + ' 个分类</span></div>';
    var rows = cats.map(function (c) {
      var percent = total > 0 ? (c.amount / total * 100).toFixed(1) + '%' : '0%';
      return '<div class="expense-donut-row"><i style="background:' + c.color + '"></i><span>' + esc(c.name) + '</span><b>' + esc(money(c.amount)) + '</b><em>' + percent + '</em></div>';
    }).join('');
    return '<div class="panel expense-composition-panel"><div class="expense-composition-head"><h2>支出构成</h2><span>按分类</span></div><div class="expense-composition"><div class="expense-donut-wrap">' + donut + '</div><div class="expense-donut-legend">' + (rows || '<div class="expense-donut-empty">本月还没有支出</div>') + '</div></div></div>';
  }
  function bindTrendHover() {
    var wrap = document.querySelector('.trend-chart');
    var svg = wrap && wrap.querySelector('.trend-svg');
    var data = window.__trendData;
    if (!wrap || !svg || !data) return;
    var tip = document.createElement('div');
    tip.className = 'trend-tip';
    tip.style.display = 'none';
    wrap.appendChild(tip);
    var ns = 'http://www.w3.org/2000/svg';
    var guide = document.createElementNS(ns, 'line');
    guide.setAttribute('class', 'trend-guide');
    guide.style.display = 'none';
    svg.appendChild(guide);
    var dots = data.values.map(function (arr, si) {
      var c = document.createElementNS(ns, 'circle');
      c.setAttribute('r', '4.5');
      c.setAttribute('fill', data.colors[si]);
      c.setAttribute('stroke', '#fff');
      c.setAttribute('stroke-width', '1.5');
      c.style.display = 'none';
      svg.appendChild(c);
      return c;
    });
    function hide() { tip.style.display = 'none'; guide.style.display = 'none'; dots.forEach(function (d) { d.style.display = 'none'; }); }
    function move(event) {
      var rect = svg.getBoundingClientRect();
      if (!rect.width) return;
      var xSvg = (event.clientX - rect.left) / rect.width * data.W;
      var day = Math.round((xSvg - data.L) / data.pw * (data.days - 1) + 1);
      if (day < 1) day = 1;
      if (day > data.days) day = data.days;
      var gx = data.L + data.pw * (day - 1) / Math.max(1, data.days - 1);
      guide.setAttribute('x1', gx); guide.setAttribute('x2', gx);
      guide.setAttribute('y1', data.T); guide.setAttribute('y2', data.T + data.ph);
      guide.style.display = '';
      var rows = '';
      data.values.forEach(function (arr, si) {
        var val = Number(arr[day]) || 0;
        var gy = data.T + data.ph - data.ph * val / data.yMax;
        dots[si].setAttribute('cx', gx); dots[si].setAttribute('cy', gy);
        dots[si].style.display = '';
        rows += '<div class="trend-tip-row"><i style="background:' + data.colors[si] + '"></i><span>' + esc(data.names[si]) + '</span><b>' + esc(money(val)) + '</b></div>';
      });
      var snap = data.stockByDay[day] || [];
      rows += '<div class="trend-tip-stock-head">仓库剩余</div>';
      if (snap.length) {
        snap.forEach(function (item) { rows += '<div class="trend-tip-stock"><span>' + esc(item.kind + ' · ' + item.name) + '</span><b>' + esc(num(item.qty)) + ' ' + esc(item.unit) + '</b></div>'; });
      } else {
        rows += '<div class="trend-tip-stock"><span>暂无库存</span><b></b></div>';
      }
      tip.innerHTML = '<div class="trend-tip-date">' + esc(data.year + '-' + pad(data.month) + '-' + pad(day)) + '</div>' + rows;
      tip.style.display = '';
      var wrapRect = wrap.getBoundingClientRect();
      var pixelX = (rect.left - wrapRect.left) + gx / data.W * rect.width;
      var left = pixelX + 14;
      if (left + tip.offsetWidth > wrap.clientWidth - 8) left = pixelX - tip.offsetWidth - 14;
      if (left < 8) left = 8;
      tip.style.left = left + 'px';
      tip.style.top = '10px';
    }
    wrap.addEventListener('mousemove', move);
    wrap.addEventListener('mouseleave', hide);
  }
  function quickActionIcon(kind) {
    var svg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">';
    if (kind === 'in') return svg + '<path d="M12 3v11"/><path d="m8 10 4 4 4-4"/><path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/></svg>';
    if (kind === 'finish') return svg + '<path d="M6 10V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v4"/><rect x="4" y="10" width="16" height="6" rx="1.5"/><path d="M7 16v4M17 16v4"/></svg>';
    if (kind === 'out') return svg + '<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3"/><path d="M12 15V4"/><path d="m8 8 4-4 4 4"/></svg>';
    return svg + '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c.6-4 3.3-6 7-6s6.4 2 7 6"/></svg>';
  }
  function renderHome() {
    var all = selectedRecords();
    var m = calc(monthRecords(all));
    var outstanding = allOutstanding(all);
    var cash = m.received - m.expense;
    var loss = m.gross < 0;
    var html = '<section class="hero ' + (loss ? 'loss' : '') + '"><p class="hero-label">' + (state.factoryId === 'all' ? '四厂合计 · ' : factoryName(state.factoryId) + ' · ') + esc(monthLabel()) + (loss ? '亏了' : '赚了') + '</p>' +
      '<div class="hero-main"><strong class="profit-value">' + esc(money(m.gross)) + '</strong><span>按应收算</span></div>' +
      '<p class="hero-formula">应收 ' + esc(money(m.receivable)) + ' − 支出 ' + esc(money(m.expense)) + '（其中工资 ' + esc(money(m.wage)) + '）</p>' +
      '<div class="hero-sub"><div class="unpaid"><span>客户还欠</span><b>' + esc(money(outstanding.unpaid)) + '</b></div><div><span>现金结余</span><b class="' + (cash < 0 ? 'negative' : '') + '">' + esc(money(cash)) + '</b></div></div></section>';
    html += '<div class="quick-actions">' +
      '<button class="quick-in" data-home-type="materialIn"><span>' + quickActionIcon('in') + '</span><b>入库</b><small>客户来料</small></button>' +
      '<button class="quick-finish" data-home-type="finishedIn"><span>' + quickActionIcon('finish') + '</span><b>成品</b><small>加工完成</small></button>' +
      '<button class="quick-out" data-home-type="out"><span>' + quickActionIcon('out') + '</span><b>出库</b><small>交给客户</small></button>' +
      '<button class="quick-worker" data-tab="workers"><span>' + quickActionIcon('worker') + '</span><b>员工</b><small>工序 / 工资</small></button>' +
      '</div>';
    html += '<div class="section-head"><h2>四个厂赚了多少</h2><span>' + esc(monthLabel()) + ' / 未收</span></div><div class="factory-cards">';
    allowedFactories().forEach(function (f, factoryIndex) {
      var s = factoryStats(f.id);
      html += '<button class="factory-card f' + factoryIndex + ' ' + (state.factoryId === f.id ? 'active' : '') + '" data-factory="' + esc(f.id) + '"><span class="factory-card-head"><b>' + esc(f.name) + '</b><span class="' + (s.month.gross < 0 ? 'negative' : 'pos') + '">' + esc(money(s.month.gross)) + '</span></span>' +
        '<span class="factory-card-row">客户还欠 <strong class="red">' + esc(money(s.unpaid)) + '</strong></span>' +
        '<span class="factory-card-row">本期应收 <strong>' + esc(money(s.month.receivable)) + '</strong></span></button>';
    });
    html += '</div>';
    html += renderTrendChart();
    html += renderExpenseStats();
    var recent = monthRecords(all).sort(function (a, b) { return a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : (a.date < b.date ? 1 : -1); }).slice(0, 5);
    html += '<div class="section-head"><h2>最近流水</h2><span>只记加工账</span></div><div class="recent-list">' + (recent.length ? recent.map(recordCard).join('') : '<div class="empty">还没有流水<br>点右下角 + 开始记第一笔</div>') + '</div>';
    $('#main').innerHTML = html;
    bindTrendHover();
  }

  function renderLedger() {
    var types = [['all', '全部'], ['materialIn', '入库'], ['finishedIn', '成品'], ['out', '出库'], ['receipt', '实收'], ['expense', '支出'], ['work', '记工'], ['wage', '工资']];
    var ledgerDate = state.ledgerDate;
    var query = String(state.ledgerSearch || '').trim().toLowerCase();
    var filtered = monthRecords(selectedRecords()).filter(function (r) {
      if (ledgerDate && r.date !== ledgerDate) return false;
      if (state.filter !== 'all' && r.type !== state.filter) return false;
      if (!query) return true;
      var hay = [recordTitle(r), recordSub(r), r.worker || '', r.processName || '', r.note || '', r.category || '', (product(r.productId) || {}).name || ''].join(' ').toLowerCase();
      return hay.indexOf(query) >= 0;
    });
    filtered.sort(function (a, b) { return a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : (a.date < b.date ? 1 : -1); });
    var filterBar = '<div class="worker-filter ledger-filter"><span>查看</span><button class="worker-period ' + (ledgerDate ? '' : 'active') + '" data-ledger-date="">本月</button><input type="date" id="ledger-date" value="' + esc(ledgerDate) + '" max="' + today + '" aria-label="选日期"><span class="worker-filter-note">选日期后只看当天</span></div>';
    var searchBar = '<div class="ledger-search-row"><input type="search" id="ledger-search" class="ledger-search" placeholder="搜员工、工序、成品、备注、金额" value="' + esc(state.ledgerSearch) + '"></div>';
    var html = '<div class="page-title"><h1>流水</h1><span>共 ' + filtered.length + ' 笔</span></div>' + filterBar + searchBar + '<div class="filter-row">' +
      types.map(function (t) { return '<button class="filter ' + (state.filter === t[0] ? 'active' : '') + '" data-filter="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '</div><div class="record-list">' + (filtered.length ? filtered.map(recordCard).join('') : '<div class="empty">这个筛选下还没有记录</div>') + '</div>';
    $('#main').innerHTML = html;
  }

  function renderMoney() {
    var all = selectedRecords();
    var m = calc(monthRecords(all));
    var cats = Object.keys(m.categories).map(function (k) { return '<div class="stock-item"><div><b>' + esc(k) + '</b><span>' + esc(monthLabel()) + '其他支出</span></div><div class="stock-qty"><strong>' + esc(money(m.categories[k])) + '</strong></div></div>'; }).join('');
    var wages = monthRecords(all).filter(function (r) { return r.type === 'wage'; });
    var workers = {};
    wages.forEach(function (r) { var w = r.worker || '未填姓名'; workers[w] = (workers[w] || 0) + (Number(r.amount) || 0); });
    var workerHtml = Object.keys(workers).map(function (w) { return '<div class="stock-item"><div><b>' + esc(w) + '</b><span>工资合计</span></div><div class="stock-qty"><strong>' + esc(money(workers[w])) + '</strong></div></div>'; }).join('');
    var recent = all.filter(function (r) { return r.type === 'receipt' || r.type === 'expense' || r.type === 'wage'; }).filter(function (r) { return String(r.date).slice(0, 7) === state.yearMonth; }).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 12);
    var html = '<div class="page-title"><h1>收支</h1><span>' + (state.factoryId === 'all' ? '四厂合计' : factoryName(state.factoryId)) + ' · ' + esc(monthLabel()) + '</span></div>' +
      '<div class="mini-grid"><div class="mini"><span>应收加工费</span><b>' + esc(money(m.receivable)) + '</b></div><div class="mini"><span>实收</span><b>' + esc(money(m.received)) + '</b></div><div class="mini gold"><span>支出</span><b>' + esc(money(m.expense)) + '</b></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>支出结构</h2><p>工资和其他支出分开</p></div></div>' +
      '<div class="stock-item" style="margin:0 12px 8px"><div><b>工人工资</b><span>' + esc(monthLabel()) + '</span></div><div class="stock-qty"><strong>' + esc(money(m.wage)) + '</strong></div></div>' + (cats || '<div class="empty" style="padding:16px">本期还没有其他支出</div>') + '</div>' +
      '<div class="panel"><div class="panel-head"><div><h2>工人工资明细</h2><p>每个人每次记一笔</p></div></div>' + (workerHtml || '<div class="empty" style="padding:16px">本期还没有工资记录</div>') + '</div>' +
      '<div class="section-head"><h2>最近收支</h2><span>实收 · 支出 · 工资</span></div><div class="record-list">' + (recent.length ? recent.map(recordCard).join('') : '<div class="empty">还没有收支记录</div>') + '</div>';
    $('#main').innerHTML = html;
  }


  function renderOverview() {
    var type = ['materialIn', 'finishedIn', 'out'].indexOf(state.overviewType) >= 0 ? state.overviewType : 'materialIn';
    var meta = { materialIn: { title: '入库一览', add: '入库', sub: '客户来料' }, finishedIn: { title: '成品一览', add: '成品', sub: '加工完成入库' }, out: { title: '出库一览', add: '出库', sub: '交给客户' } }[type];
    var recs = monthRecords(selectedRecords()).filter(function (r) { return r.type === type; });
    recs.sort(function (a, b) { return a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : (a.date < b.date ? 1 : -1); });
    var head = '', rows = '', total = '';
    if (type === 'materialIn') {
      var materialSnapshots = {};
      var materialBalance = {};
      selectedRecords().slice().sort(function (a, b) { return a.date === b.date ? (a.createdAt || 0) - (b.createdAt || 0) : (a.date < b.date ? -1 : 1); }).forEach(function (r) {
        var q = Number(r.qty) || 0;
        if (r.type === 'materialIn') {
          var before = Number(materialBalance[r.materialId]) || 0;
          materialBalance[r.materialId] = before + q;
          materialSnapshots[r.id] = { before: before, qty: q, after: materialBalance[r.materialId] };
        } else if (r.type === 'materialOut') {
          materialBalance[r.materialId] = (Number(materialBalance[r.materialId]) || 0) - q;
        } else if (r.type === 'finishedIn') {
          var hm = materialForProduct(r.productId);
          if (hm) materialBalance[hm.id] = (Number(materialBalance[hm.id]) || 0) - q;
        }
      });
      head = '<th>日期</th><th>工厂</th><th>原料</th><th class="num">原先库存</th><th class="num">本次进来</th><th class="num">进来后剩余</th><th>客户</th><th>备注</th>';
      rows = recs.map(function (r) {
        var m = material(r.materialId);
        var snap = materialSnapshots[r.id] || { before: 0, qty: Number(r.qty) || 0, after: Number(r.qty) || 0 };
        var unit = m ? m.unit : '';
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(factoryName(r.factoryId)) + '</td><td>' + esc(m ? m.name : '未知原料') + '</td><td class="num">' + esc(num(snap.before)) + ' ' + esc(unit) + '</td><td class="num">+ ' + esc(num(snap.qty)) + ' ' + esc(unit) + '</td><td class="num"><b>' + esc(num(snap.after)) + ' ' + esc(unit) + '</b></td><td>' + esc(r.client || state.data.client || '客户') + '</td><td>' + esc(r.note || '—') + '</td></tr>';
      }).join('');
    } else if (type === 'finishedIn') {
      head = '<th>日期</th><th>工厂</th><th>成品</th><th class="num">数量</th><th>工序 / 工人</th><th>备注</th>';
      rows = recs.map(function (r) {
        var p = product(r.productId);
        var work = (r.workItems || []).map(function (w) { return (w.worker || '') + ' · ' + (w.processName || (processDef(w.processId) || {}).name || '工序') + ' ' + num(w.qty) + ' 件'; }).join('；');
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(factoryName(r.factoryId)) + '</td><td>' + esc(p ? p.name : '未知成品') + '</td><td class="num">' + esc(num(r.qty)) + ' ' + esc(p ? p.unit : '') + '</td><td>' + esc(work || '—') + '</td><td>' + esc(r.note || '—') + '</td></tr>';
      }).join('');
    } else {
      head = '<th>日期</th><th>工厂</th><th>成品</th><th class="num">本次出库</th><th class="num">单价</th><th class="num">应收金额</th><th>客户</th><th>备注</th>';
      var sum = 0;
      rows = recs.map(function (r) {
        var p = product(r.productId);
        var amount = outValue(r);
        sum += amount;
        return '<tr><td>' + esc(r.date) + '</td><td>' + esc(factoryName(r.factoryId)) + '</td><td>' + esc(p ? p.name : '未知成品') + '</td><td class="num">' + esc(num(r.qty)) + ' ' + esc(p ? p.unit : '') + '</td><td class="num">' + esc(money(r.price || productPrice(r.productId))) + '</td><td class="num">' + esc(money(amount)) + '</td><td>' + esc(r.client || state.data.client || '客户') + '</td><td>' + esc(r.note || '—') + '</td></tr>';
      }).join('');
      total = '<tr><td colspan="5"><b>合计</b></td><td class="num"><b>' + esc(money(sum)) + '</b></td><td colspan="2"></td></tr>';
    }
    var table = recs.length ? '<div class="table-wrap"><table><thead><tr>' + head + '</tr></thead><tbody>' + rows + total + '</tbody></table></div>' : '<div class="empty">' + esc(monthLabel()) + ' 还没有' + esc(meta.sub) + '记录</div>';
    var stockSummary = '';
    if (type === 'finishedIn' || type === 'out') {
      var stock = stockData();
      var stockRows = state.data.products.map(function (p) {
        var row = stock.products[p.id] || { in: 0, out: 0 };
        var remain = row.in - row.out;
        return '<tr><td>' + esc(p.name) + '</td><td class="num">' + esc(num(row.in)) + ' ' + esc(p.unit) + '</td><td class="num">' + esc(num(row.out)) + ' ' + esc(p.unit) + '</td><td class="num ' + (remain < 0 ? 'negative' : '') + '">' + esc(num(remain)) + ' ' + esc(p.unit) + '</td></tr>';
      }).join('');
      var summaryTitle = type === 'out' ? '已经出了多少、还剩余多少' : '成品销售与剩余';
      var firstHead = type === 'out' ? '累计入库' : '累计成品';
      var outHead = type === 'out' ? '已经出了' : '已销售 / 出库';
      stockSummary = '<div class="panel overview-stock-panel"><div class="panel-head"><div><h2>' + summaryTitle + '</h2><p>累计数量 · 不限月份</p></div></div><div class="table-wrap"><table><thead><tr><th>成品</th><th class="num">' + firstHead + '</th><th class="num">' + outHead + '</th><th class="num">还剩余</th></tr></thead><tbody>' + (stockRows || '<tr><td colspan="4" class="empty">还没有成品</td></tr>') + '</tbody></table></div></div>';
    }
    $('#main').innerHTML = '<div class="overview-actions"><button class="add-mini" data-tab="home">← 返回首页</button><button class="primary-btn" data-add-type="' + type + '">＋ 记' + esc(meta.add) + '</button></div>' +
      '<div class="page-title"><h1>' + esc(meta.title) + '</h1><span>' + esc(monthLabel()) + ' · ' + recs.length + ' 笔</span></div>' + stockSummary +
      '<div class="panel overview-panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' ' + esc(meta.title) + '</h2><p>' + esc(meta.sub) + '</p></div></div>' + table + '</div>';
  }

  function renderStock() {
    var all = selectedRecords();
    var s = stockData();
    var month = monthRecords(all);
    var materialInCount = 0, finishedInCount = 0, outCount = 0;
    month.forEach(function (r) {
      if (r.type === 'materialIn') materialInCount += 1;
      if (r.type === 'finishedIn') finishedInCount += 1;
      if (r.type === 'out') outCount += 1;
    });
    var materialHtml = state.data.materials.map(function (m) {
      var row = s.materials[m.id] || { in: 0, out: 0, used: 0 };
      var used = Number(row.used) || 0;
      var q = row.in - (Number(row.out) || 0) - used;
      var detail = '累计入库 ' + esc(num(row.in)) + ' ' + esc(m.unit) + (used ? ' · 成品扣减 ' + esc(num(used)) + ' ' + esc(m.unit) : '') + (Number(row.out) ? ' · 退料 ' + esc(num(row.out)) + ' ' + esc(m.unit) : '');
      return '<div class="stock-item"><div><b>' + esc(m.name) + '</b><span>' + detail + '</span></div><div class="stock-qty"><strong class="' + (q < 0 ? 'negative' : '') + '">剩余 ' + esc(num(q)) + ' ' + esc(m.unit) + '</strong></div></div>';
    }).join('');
    var productHtml = state.data.products.map(function (p) {
      var row = s.products[p.id] || { in: 0, out: 0 };
      var q = row.in - row.out;
      return '<div class="stock-item"><div><b>' + esc(p.name) + '</b><span>累计成品 ' + esc(num(row.in)) + ' · 出库 ' + esc(num(row.out)) + ' ' + esc(p.unit) + '</span></div><div class="stock-qty"><strong class="' + (q < 0 ? 'negative' : '') + '">剩余 ' + esc(num(q)) + ' ' + esc(p.unit) + '</strong></div></div>';
    }).join('');
    var moveMap = { materialIn: '入库', finishedIn: '成品', out: '出库' };
    var moves = all.filter(function (r) { return moveMap[r.type]; }).slice().sort(function (a, b) { return a.date === b.date ? (b.createdAt || 0) - (a.createdAt || 0) : (a.date < b.date ? 1 : -1); }).slice(0, 100);
    var moveRows = moves.map(function (r) {
      var isMaterial = r.type === 'materialIn' || r.type === 'materialOut';
      var item = isMaterial ? material(r.materialId) : product(r.productId);
      var unit = item ? item.unit : '';
      return '<tr><td>' + esc(r.date) + '</td><td>' + esc(moveMap[r.type]) + '</td><td>' + esc(factoryName(r.factoryId)) + '</td><td>' + esc(item ? item.name : (isMaterial ? '未知原料' : '未知成品')) + '</td><td class="num">' + esc(num(r.qty)) + ' ' + esc(unit) + '</td><td>' + esc(r.note || '—') + '</td></tr>';
    }).join('');
    var movePanel = '<div class="panel" style="margin-top:14px"><div class="panel-head"><div><h2>库存流水</h2><p>入库 · 成品 · 出库，最近 100 笔</p></div></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>类型</th><th>工厂</th><th>物品</th><th class="num">数量</th><th>备注</th></tr></thead><tbody>' + (moveRows || '<tr><td colspan="6" class="empty">还没有库存流水</td></tr>') + '</tbody></table></div></div>';
    var outMap = {};
    var outAll = {};
    all.forEach(function (r) {
      if (r.type !== 'out') return;
      outAll[r.productId] = (outAll[r.productId] || 0) + (Number(r.qty) || 0);
      if (String(r.date).slice(0, 7) === state.yearMonth) outMap[r.productId] = (outMap[r.productId] || 0) + (Number(r.qty) || 0);
    });
    var outHtml = state.data.products.map(function (p) {
      var q = outMap[p.id] || 0;
      var total = outAll[p.id] || 0;
      return '<div class="stock-item"><div><b>' + esc(p.name) + '</b><span>本期出库 ' + esc(num(q)) + ' · 累计出库 ' + esc(num(total)) + ' ' + esc(p.unit) + '</span></div><div class="stock-qty"><strong>' + esc(num(q)) + '</strong><span>' + esc(p.unit) + ' · 本期</span></div></div>';
    }).join('');
    $('#main').innerHTML = '<div class="page-title"><h1>库存</h1><span>' + (state.factoryId === 'all' ? '四厂合计' : factoryName(state.factoryId)) + ' · ' + esc(monthLabel()) + '</span></div>' +
      '<div class="mini-grid" style="margin-bottom:14px"><div class="mini"><span>入库 · 本期</span><b>' + esc(materialInCount) + ' 笔</b></div><div class="mini"><span>成品 · 本期</span><b>' + esc(finishedInCount) + ' 笔</b></div><div class="mini gold"><span>出库 · 本期</span><b>' + esc(outCount) + ' 笔</b></div></div>' +
      '<div class="stock-group"><h2>入库 <small>客户来料结存 · 成品按同名扣原料</small></h2>' + (materialHtml || '<div class="empty">还没有入库，点右下角 + 记一笔</div>') + '</div>' +
      '<div class="stock-group"><h2>成品 <small>加工完成，等出库</small></h2>' + (productHtml || '<div class="empty">还没有成品，点右下角 + 记一笔</div>') + '</div>' +
      '<div class="stock-group"><h2>出库 <small>本期交给客户</small></h2>' + (outHtml || '<div class="empty">还没有出库记录</div>') + '</div>' + movePanel;
  }

  function renderReport() {
    var reportFactories = state.factoryId === 'all' ? allowedFactories() : allowedFactories().filter(function (f) { return f.id === state.factoryId; });
    var reportRecords = state.factoryId === 'all' ? state.data.records : selectedRecords();
    var rows = reportFactories.map(function (f) { return factoryStats(f.id); });
    var total = { month: calc(monthRecords(reportRecords)), unpaid: allOutstanding(reportRecords).unpaid };
    var client = allOutstanding(reportRecords);
    var month = monthRecords(reportRecords);
    var workers = {};
    LedgerCore.wageEntries(month).forEach(function (w) {
      if (!workers[w.worker]) workers[w.worker] = { piece: 0, manual: 0 };
      if (w.manual) workers[w.worker].manual += w.amount;
      else workers[w.worker].piece += w.amount;
    });
    var workerRows = Object.keys(workers).map(function (w) {
      var x = workers[w];
      return '<tr><td>' + esc(w) + '</td><td class="num">' + esc(money(x.piece)) + '</td><td class="num">' + esc(money(x.manual)) + '</td><td class="num"><b>' + esc(money(x.piece + x.manual)) + '</b></td></tr>';
    }).join('');
    var workDetail = [];
    month.forEach(function (r) {
      if (r.type === 'work') {
        workDetail.push({ worker: r.worker, factoryId: r.factoryId, productId: r.productId, processName: r.processName || (processDef(r.processId) || {}).name || '工序', qty: r.qty, rate: r.rate, amount: LedgerCore.workItemAmount(r) });
        return;
      }
      if (r.type !== 'finishedIn') return;
      (r.workItems || []).forEach(function (w) {
        workDetail.push({ worker: w.worker, factoryId: r.factoryId, productId: r.productId, processName: w.processName || (processDef(w.processId) || {}).name || '工序', qty: w.qty, rate: w.rate, amount: LedgerCore.workItemAmount(w) });
      });
    });
    var workDetailRows = workDetail.map(function (w) {
      return '<tr><td>' + esc(w.worker) + '</td><td>' + esc(factoryName(w.factoryId)) + '</td><td>' + esc((product(w.productId) || {}).name || '未知成品') + '</td><td>' + esc(w.processName) + '</td><td class="num">' + esc(num(w.qty)) + '</td><td class="num">' + esc(rateMoney(w.rate)) + '</td><td class="num">' + esc(money(w.amount)) + '</td></tr>';
    }).join('');
    var workTotal = workDetail.reduce(function (sum, w) { return sum + w.amount; }, 0);
    var summaryMap = {};
    var processMap = {};
    workDetail.forEach(function (w) {
      var key = w.worker + '|' + w.productId + '|' + w.processName;
      if (!summaryMap[key]) summaryMap[key] = { worker: w.worker, productId: w.productId, productName: (product(w.productId) || {}).name || '未知成品', processName: w.processName, qty: 0, amount: 0 };
      summaryMap[key].qty += Number(w.qty) || 0;
      summaryMap[key].amount += Number(w.amount) || 0;
      if (!processMap[w.processName]) processMap[w.processName] = { processName: w.processName, qty: 0, amount: 0 };
      processMap[w.processName].qty += Number(w.qty) || 0;
      processMap[w.processName].amount += Number(w.amount) || 0;
    });
    var summaryList = Object.keys(summaryMap).map(function (k) { return summaryMap[k]; }).sort(function (a, b) { if (a.worker !== b.worker) return a.worker.localeCompare(b.worker, 'zh-CN'); if (a.productName !== b.productName) return a.productName.localeCompare(b.productName, 'zh-CN'); return a.processName.localeCompare(b.processName, 'zh-CN'); });
    var processList = Object.keys(processMap).map(function (k) { return processMap[k]; }).sort(function (a, b) { return b.qty - a.qty; });
    var summaryTotalQty = summaryList.reduce(function (s, x) { return s + x.qty; }, 0);
    var summaryRows = summaryList.map(function (x) { return '<tr><td>' + esc(x.worker) + '</td><td>' + esc(x.productName) + '</td><td>' + esc(x.processName) + '</td><td class="num">' + esc(num(x.qty)) + '</td><td class="num">' + esc(money(x.amount)) + '</td></tr>'; }).join('');
    var processRowsHtml = processList.map(function (x) { return '<tr><td>' + esc(x.processName) + '</td><td class="num">' + esc(num(x.qty)) + '</td><td class="num">' + esc(money(x.amount)) + '</td></tr>'; }).join('');
    var summaryPanels = '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' 员工产出汇总</h2><p>每个员工、每个成品、每道工序做了多少件</p></div></div><div class="table-wrap"><table><thead><tr><th>员工</th><th>成品</th><th>工序</th><th class="num">件数</th><th class="num">应发工资</th></tr></thead><tbody>' +
      (summaryRows ? summaryRows + '<tr><td colspan="3"><b>合计</b></td><td class="num"><b>' + esc(num(summaryTotalQty)) + '</b></td><td class="num"><b>' + esc(money(workTotal)) + '</b></td></tr>' : '<tr><td colspan="5" class="empty">本期还没有工序记录</td></tr>') +
      '</tbody></table></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' 工序合计</h2><p>每道工序一共多少件、多少工资</p></div></div><div class="table-wrap"><table><thead><tr><th>工序</th><th class="num">件数</th><th class="num">应发工资</th></tr></thead><tbody>' +
      (processRowsHtml || '<tr><td colspan="3" class="empty">本期还没有工序记录</td></tr>') + '</tbody></table></div></div>';
    var reportTitle = state.factoryId === 'all' ? '四厂汇总' : factoryName(state.factoryId) + '汇总';
    var html = '<div class="page-title"><h1>报表</h1><span>' + esc(monthLabel()) + ' · ' + (state.factoryId === 'all' ? '四厂分开算' : '单厂') + '</span></div>' +
      '<div class="report-actions"><button class="primary-btn" data-action="export-excel">导出 Excel</button><button class="secondary-btn" data-action="export-json">备份 JSON</button><button class="secondary-btn" data-action="save-pdf">保存 PDF</button><button class="secondary-btn" data-action="print">打印</button></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + esc(reportTitle) + '</h2><p>应收 · 实收 · 支出 · 工资 · 赚了</p></div></div><div class="table-wrap"><table><thead><tr><th>厂</th><th class="num">应收</th><th class="num">实收</th><th class="num">未收</th><th class="num">支出</th><th class="num">工资</th><th class="num">赚了</th></tr></thead><tbody>' +
      rows.map(function (s) { return '<tr><td>' + esc(factoryName(s.factoryId)) + '</td><td class="num">' + esc(money(s.month.receivable)) + '</td><td class="num">' + esc(money(s.month.received)) + '</td><td class="num ' + (s.unpaid > 0 ? 'negative' : '') + '">' + esc(money(s.unpaid)) + '</td><td class="num">' + esc(money(s.month.expense)) + '</td><td class="num">' + esc(money(s.month.wage)) + '</td><td class="num ' + (s.month.gross < 0 ? 'negative' : '') + '">' + esc(money(s.month.gross)) + '</td></tr>'; }).join('') +
      '<tr><td><b>合计</b></td><td class="num"><b>' + esc(money(total.month.receivable)) + '</b></td><td class="num"><b>' + esc(money(total.month.received)) + '</b></td><td class="num"><b>' + esc(money(total.unpaid)) + '</b></td><td class="num"><b>' + esc(money(total.month.expense)) + '</b></td><td class="num"><b>' + esc(money(total.month.wage)) + '</b></td><td class="num"><b>' + esc(money(total.month.gross)) + '</b></td></tr>' +
      '</tbody></table></div></div>' + summaryPanels +
      '<div class="panel"><div class="panel-head"><div><h2>客户累计</h2><p>' + esc(state.data.client || '客户') + (state.factoryId === 'all' ? ' · 四厂合计' : ' · ' + esc(factoryName(state.factoryId))) + '</p></div></div><div class="table-wrap"><table><thead><tr><th>客户</th><th class="num">累计应收</th><th class="num">累计实收</th><th class="num">未收</th></tr></thead><tbody>' +
      '<tr><td>' + esc(state.data.client || '客户') + '</td><td class="num">' + esc(money(client.receivable)) + '</td><td class="num">' + esc(money(client.received)) + '</td><td class="num ' + (client.unpaid > 0 ? 'negative' : '') + '">' + esc(money(client.unpaid)) + '</td></tr>' +
      '</tbody></table></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + '工资明细</h2><p>工序工资 + 直接填工资</p></div></div><div class="table-wrap"><table><thead><tr><th>工人</th><th class="num">工序工资</th><th class="num">直接填工资</th><th class="num">合计</th></tr></thead><tbody>' +
      (workerRows || '<tr><td colspan="4" class="empty">本期还没有工资</td></tr>') + '</tbody></table></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + '工序工资明细</h2><p>成品入库下面的工序 · 工人 · 数量 · 金额</p></div></div><div class="table-wrap"><table><thead><tr><th>工人</th><th>工厂</th><th>成品</th><th>工序</th><th class="num">数量</th><th class="num">单价</th><th class="num">金额</th></tr></thead><tbody>' +
      (workDetailRows || '<tr><td colspan="7" class="empty">本期还没有工序工资</td></tr>') +
      (workDetailRows ? '<tr><td colspan="6"><b>合计</b></td><td class="num"><b>' + esc(money(workTotal)) + '</b></td></tr>' : '') +
      '</tbody></table></div></div>';
    $('#main').innerHTML = html;
  }


  function workerFactoryId(w) {
    if (w && w.factoryId) return w.factoryId;
    var rec = state.data.records.find(function (r) {
      if ((r.type === 'work' || r.type === 'wage') && r.worker === w.name) return true;
      return (r.workItems || []).some(function (x) { return x.worker === w.name; });
    });
    return rec ? rec.factoryId : '';
  }

  function workerStats(name) {
    var work = [];
    var manual = [];
    var allWork = [];
    var allManual = [];
    state.data.records.forEach(function (r) {
      if (state.factoryId !== 'all' && r.factoryId !== state.factoryId) return;
      if (r.type === 'finishedIn') {
        (r.workItems || []).forEach(function (w) {
          if (w.worker !== name) return;
          var item = { recordId: r.id, itemId: w.id, date: r.date, factoryId: r.factoryId, productId: r.productId, processId: w.processId, processName: w.processName || (processDef(w.processId) || {}).name || '工序', qty: w.qty, rate: w.rate, amount: LedgerCore.workItemAmount(w), materialName: w.materialName, materialQty: w.materialQty, materialUnit: w.materialUnit };
          allWork.push(item);
          if (String(r.date || '').slice(0, 7) === state.yearMonth) work.push(item);
        });
      }
      if (r.type === 'work' && r.worker === name) {
        var wi = { recordId: r.id, itemId: '', date: r.date, factoryId: r.factoryId, productId: r.productId, processId: r.processId, processName: r.processName || (processDef(r.processId) || {}).name || '工序', qty: r.qty, rate: r.rate, amount: LedgerCore.workItemAmount(r), materialName: r.materialName, materialQty: r.materialQty, materialUnit: r.materialUnit };
        allWork.push(wi);
        if (String(r.date || '').slice(0, 7) === state.yearMonth) work.push(wi);
      }
      if (r.type === 'wage' && r.worker === name) {
        var m = { recordId: r.id, date: r.date, factoryId: r.factoryId, amount: Number(r.amount) || 0, note: r.note || '' };
        allManual.push(m);
        if (String(r.date || '').slice(0, 7) === state.yearMonth) manual.push(m);
      }
    });
    var monthWork = work.reduce(function (s, x) { return s + x.amount; }, 0);
    var monthManual = manual.reduce(function (s, x) { return s + x.amount; }, 0);
    var allWorkTotal = allWork.reduce(function (s, x) { return s + x.amount; }, 0);
    var allTotal = allWorkTotal + allManual.reduce(function (s, x) { return s + x.amount; }, 0);
    return { work: work, manual: manual, allWork: allWork, allManual: allManual, monthWork: monthWork, monthManual: monthManual, monthTotal: monthWork + monthManual, allWorkTotal: allWorkTotal, allTotal: allTotal, count: work.length };
  }

  function renderWorkers() {
    var allWorkers = state.data.workers || [];
    var workers = allWorkers.filter(function (w) { return state.factoryId === 'all' || workerFactoryId(w) === state.factoryId; });
    if (!workers.length) {
      var emptyTitle = allWorkers.length ? factoryName(state.factoryId) + '还没有员工' : '还没有员工';
      var emptyHint = allWorkers.length ? '当前只显示本厂员工' : '先添加员工，再添加工序工价，最后记工';
      $('#main').innerHTML = '<div class="page-title"><h1>员工</h1><span>' + esc(monthLabel()) + '</span></div><div class="panel"><div class="empty" style="padding:34px 18px"><div style="font-size:15px;color:var(--ink-2);font-weight:600;margin-bottom:5px">' + esc(emptyTitle) + '</div><div style="font-size:12px">' + esc(emptyHint) + '</div></div><button class="add-mini" data-action="quick-add-worker">＋ 添加员工</button></div>';
      return;
    }
    var selectedName = state.workerName && workers.some(function (w) { return w.name === state.workerName; }) ? state.workerName : workers[0].name;
    state.workerName = selectedName;
    var selected = workerStats(selectedName);
    var day = state.workerDate;
    var weekDays = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    function weekday(date) { var d = new Date(String(date) + 'T00:00:00'); return isNaN(d.getTime()) ? '' : weekDays[d.getDay()]; }
    function dateLabel(date) { var d = new Date(String(date) + 'T00:00:00'); return isNaN(d.getTime()) ? String(date) : (d.getMonth() + 1) + '月' + d.getDate() + '日'; }
    var viewWork = day ? selected.allWork.filter(function (x) { return x.date === day; }) : selected.work;
    var viewWorkTotal = viewWork.reduce(function (s, x) { return s + x.amount; }, 0);
    var viewManual = day ? selected.allManual.filter(function (x) { return x.date === day; }) : selected.manual;
    var viewManualTotal = viewManual.reduce(function (s, x) { return s + x.amount; }, 0);
    var viewTotal = viewWorkTotal + viewManualTotal;
    var periodWord = day ? '当天' : '本月';
    var periodLabel = day ? dateLabel(day) + ' ' + weekday(day) : monthLabel();
    var list = workers.map(function (w) {
      var s = workerStats(w.name);
      return '<button class="worker-list-item ' + (w.name === selectedName ? 'active' : '') + '" data-worker-name="' + esc(w.name) + '"><span class="worker-avatar">' + esc(w.name.slice(0, 1)) + '</span><span class="worker-list-main"><b>' + esc(w.name) + '</b><small>' + esc(s.count) + ' 条工序 · 本月' + (workerFactoryId(w) ? '' : ' · 未分厂') + '</small></span><strong>' + esc(money(s.monthTotal)) + '</strong></button>';
    }).join('');
    var dayMap = {};
    function dayGroup(date) {
      if (!dayMap[date]) dayMap[date] = { date: date, work: [], manual: [], total: 0 };
      return dayMap[date];
    }
    viewWork.forEach(function (x) { var g = dayGroup(x.date); g.work.push(x); g.total += x.amount; });
    viewManual.forEach(function (x) { var g = dayGroup(x.date); g.manual.push(x); g.total += x.amount; });
    var days = Object.keys(dayMap).sort().reverse();
    var dayHtml = days.map(function (date) {
      var g = dayMap[date];
      var rows = g.work.map(function (x) {
        var p = product(x.productId);
        return '<div class="day-item"><div class="day-item-main"><b>' + esc(x.processName) + '</b><span>' + esc(p ? p.name : '未知成品') + ' · ' + esc(num(x.qty)) + ' ' + (p ? esc(p.unit) : '') + ' × ' + esc(rateMoney(x.rate)) + '</span></div><div class="day-item-side"><strong>' + esc(money(x.amount)) + '</strong><button class="add-mini day-edit" data-edit-work="' + esc(x.recordId) + '" data-work-item="' + esc(x.itemId || '') + '">改</button><button class="add-mini day-edit danger-text" data-delete-worker-work="' + esc(x.recordId) + '" data-work-item="' + esc(x.itemId || '') + '">删</button></div></div>';
      }).join('');
      rows += g.manual.map(function (x) {
        return '<div class="day-item"><div class="day-item-main"><b>直接填工资</b><span>' + esc(x.note || '不按工序，直接填金额') + '</span></div><div class="day-item-side"><strong>' + esc(money(x.amount)) + '</strong><button class="add-mini day-edit" data-record="' + esc(x.recordId) + '">看</button></div></div>';
      }).join('');
      return '<div class="day-card"><div class="day-head"><div class="day-date"><b>' + esc(dateLabel(date)) + '</b><span>' + esc(weekday(date)) + '</span></div><strong>' + esc(money(g.total)) + '</strong></div><div class="day-items">' + rows + '</div></div>';
    }).join('');
    var dailyPanel = '<div class="panel worker-daily"><div class="panel-head"><div><h2>' + (day ? '这天做了什么' : '每天做了什么') + '</h2><p>工序记工 + 直接填工资 · 应发到分 · 实发整数</p></div></div><div class="day-list">' + (dayHtml || '<div class="empty">这段时间还没有记工</div>') + '</div></div>';
    var processes = state.data.processes || [];
    var priceList = processes.length ? '<div class="price-list">' + processes.map(function (p) { return '<div class="price-item"><b>' + esc(p.name) + '</b><span>' + esc(rateMoney(p.price)) + ' / 件' + (p.rates && Object.keys(p.rates).length ? ' · 成品另价' : '') + '</span></div>'; }).join('') + '</div>' : '<div class="price-empty">还没有工序工价</div>';
    var pricePanel = '<div class="panel price-panel"><div class="panel-head"><div><h2>工序工价</h2><p>每件多少钱</p></div><button class="add-mini" data-action="quick-add-process">＋ 添加工序工价</button></div>' + priceList + '</div>';
    var payInfo = getWagePayInfo(selectedName);
    var payRows = payInfo.list.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).map(function (p) {
      return '<div class="pay-item"><span class="pay-date">' + esc(p.date) + '</span><span class="pay-note">' + esc(p.note || '工资发放') + '</span><strong>' + esc(payoutMoney(p.amount)) + '</strong><button class="add-mini danger-text" data-delete-wage-pay="' + esc(p.id) + '">删</button></div>';
    }).join('');
    var payPanel = '<div class="panel pay-panel"><div class="panel-head"><div><h2>工资发放</h2><p>本月应发 ' + esc(money(payInfo.stats.monthTotal)) + ' · 实发整数 ' + esc(payoutMoney(payInfo.payable)) + '</p></div><div class="pay-actions"><button class="add-mini" data-pay-wage-for="' + esc(selectedName) + '">＋ 记发放</button><button class="add-mini" data-print-wage-slip="' + esc(selectedName) + '">打印工资条</button><button class="add-mini" data-export-wage-slip="' + esc(selectedName) + '">导出工资条</button></div></div><div class="pay-summary"><div><span>已发</span><b>' + esc(payoutMoney(payInfo.paid)) + '</b></div><div><span>未发</span><b>' + esc(payoutMoney(payInfo.remaining)) + '</b></div></div>' + (payRows ? '<div class="pay-list">' + payRows + '</div>' : '') + '</div>';
    var filterBar = '<div class="worker-filter"><span>查看</span><button class="worker-period ' + (day ? '' : 'active') + '" data-worker-date="">本月</button><input type="date" id="worker-date" value="' + esc(day) + '" max="' + today + '" aria-label="选日期"><span class="worker-filter-note">选日期后只看当天</span></div>';
    $('#main').innerHTML = '<div class="page-title"><h1>员工</h1><span>' + esc(day || monthLabel()) + ' · ' + workers.length + ' 人</span></div>' + filterBar +
      '<div class="worker-layout"><aside class="panel worker-side"><div class="panel-head"><div><h2>员工</h2><p>按人记账</p></div><button class="add-mini" data-action="open-master">管理</button></div><div class="worker-list">' + list + '</div><div class="worker-side-foot"><button class="add-mini" data-action="quick-add-worker">＋ 添加员工</button></div></aside>' +
      '<section class="worker-detail"><div class="worker-detail-head"><div><h2>' + esc(selectedName) + '</h2><p>' + esc(periodLabel) + '</p></div><div class="worker-head-actions"><button class="add-mini" data-add-work-for="' + esc(selectedName) + '">＋ 记工</button><button class="add-mini" data-direct-wage-for="' + esc(selectedName) + '">＋ 直接填工资</button><button class="add-mini" data-action="batch-work">批量记工</button><button class="add-mini" data-copy-last-work="' + esc(selectedName) + '">复制上一条</button><span class="worker-total-wrap"><span class="worker-total">' + esc(money(viewTotal)) + '</span><small class="worker-payout">' + esc(periodWord) + '实发 ' + esc(payoutMoney(viewTotal)) + '</small></span></div></div>' +
      '<div class="mini-grid worker-summary" style="margin-bottom:14px"><div class="mini"><span>' + periodWord + '工序工资</span><b>' + esc(money(viewWorkTotal)) + '</b></div><div class="mini"><span>' + periodWord + '直接填工资</span><b>' + esc(money(viewManualTotal)) + '</b></div><div class="mini gold"><span>' + periodWord + '工资合计</span><b>' + esc(money(viewTotal)) + '</b></div><div class="mini"><span>累计工资</span><b>' + esc(money(selected.allTotal)) + '</b></div></div>' +
      payPanel + pricePanel + dailyPanel + '</section></div>';
  }
  function render() {
    if (!state.data) return;
    window.__factories = state.data.factories;
    window.__stockAfter = stockAfterMap();
    header(); nav();
    if (state.tab === 'home') renderHome();
    else if (state.tab === 'overview') renderOverview();
    else if (state.tab === 'workers') renderWorkers();
    else if (state.tab === 'ledger') renderLedger();
    else if (state.tab === 'money') renderMoney();
    else if (state.tab === 'stock') renderStock();
    else renderReport();
  }

  function toast(msg) { var el = $('#toast'); el.textContent = msg; el.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { el.classList.remove('show'); }, 2400); }
  function auditAction(action, detail) { try { if (window.pcAuth && window.pcAuth.audit) window.pcAuth.audit({ action: action, detail: detail || '' }); } catch (err) {} }
  function closeSheet() { state.masterOpen = false; $('#sheet').classList.remove('sheet-wide'); $('#sheet').hidden = true; $('#sheet-backdrop').hidden = true; $('#sheet-external-close').hidden = true; $('#sheet').innerHTML = ''; }
  function openSheet(html) { $('#sheet').innerHTML = html; $('#sheet').hidden = false; $('#sheet-backdrop').hidden = false; $('#sheet-external-close').hidden = false; }

  function factoryOptions(selected) {
    return allowedFactories().map(function (f) { return '<option value="' + esc(f.id) + '"' + (selected === f.id ? ' selected' : '') + '>' + esc(f.name) + '</option>'; }).join('');
  }
  function productOptions() {
    return state.data.products.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.name) + ' · ' + esc(p.unit) + ' · 工价 ' + esc(money(p.price)) + '</option>'; }).join('');
  }
  function materialOptions() {
    var list = state.data.materials.filter(function (m) { return !m.archived; });
    if (!list.length) return '<option value="">暂无原料，请先新增</option>';
    return list.map(function (m) { return '<option value="' + esc(m.id) + '">' + esc(m.name) + ' · ' + esc(m.unit) + '</option>'; }).join('');
  }

  function field(label, html) { return '<div class="field"><label>' + label + '</label>' + html + '</div>'; }

  function openForm(type, preset) {
    if (!canEdit) { toast('当前账号只能查看'); return; }
    preset = preset || {};
    var defaultFactory = preset.factoryId || (state.factoryId === 'all' ? allowedFactories()[0].id : state.factoryId);
    var formDate = preset.date || (state.yearMonth === thisMonth ? today : state.yearMonth + '-01');
    var body = '';
    var title = type === 'wage' ? '直接填工资' : TYPE[type].label;
    if (type === 'materialIn' || type === 'materialOut') {
      body = field('工厂', '<select name="factoryId">' + factoryOptions(defaultFactory) + '</select>') +
        field('日期', '<input type="date" name="date" value="' + formDate + '" max="' + today + '">') +
        field('原料', '<div class="field-inline"><select name="materialId">' + materialOptions() + '</select><button type="button" class="inline-add" data-add-item="material">＋ 新增名称</button><button type="button" class="inline-add inline-remove" data-remove-material title="删除当前选中的原料">删除</button></div>') +
        field('数量', '<input type="number" name="qty" inputmode="decimal" min="0.01" step="0.01" placeholder="0">') +
        field('备注', '<textarea name="note" placeholder="可不填"></textarea>');
    } else if (type === 'finishedIn' || type === 'out') {
      body = field('工厂', '<select name="factoryId">' + factoryOptions(defaultFactory) + '</select>') +
        field('日期', '<input type="date" name="date" value="' + formDate + '" max="' + today + '">') +
        field('成品', '<div class="field-inline"><select name="productId">' + productOptions() + '</select><button type="button" class="inline-add" data-add-item="product">＋ 新增名称</button></div>') +
        field('数量', '<input type="number" name="qty" inputmode="decimal" min="0.01" step="0.01" placeholder="0">') +
        (type === 'out' ? '<p class="form-hint" id="amount-hint">按固定工价计算应收</p>' : '') +
        field('备注', '<textarea name="note" placeholder="可不填"></textarea>');
    } else if (type === 'receipt') {
      body = field('工厂', '<select name="factoryId">' + factoryOptions(defaultFactory) + '</select>') +
        field('日期', '<input type="date" name="date" value="' + formDate + '" max="' + today + '">') +
        field('实收金额', '<input type="number" name="amount" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00">') +
        field('备注', '<textarea name="note" placeholder="可不填"></textarea>');
    } else if (type === 'expense') {
      body = field('工厂', '<select name="factoryId">' + factoryOptions(defaultFactory) + '</select>') +
        field('日期', '<input type="date" name="date" value="' + formDate + '" max="' + today + '">') +
        field('支出类别', '<select name="category">' + CATEGORIES.map(function (c) { return '<option>' + c + '</option>'; }).join('') + '</select>') +
        field('金额', '<input type="number" name="amount" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00">') +
        field('备注', '<textarea name="note" placeholder="可不填"></textarea>');
    } else if (type === 'wage') {
      body = field('工厂', '<select name="factoryId">' + factoryOptions(defaultFactory) + '</select>') +
        field('日期', '<input type="date" name="date" value="' + formDate + '" max="' + today + '">') +
        '<p class="form-hint">不按工序记件时，可以直接填这个员工的工资。会算进本月应发、工资支出，也可以在工资发放里记发放。</p>' +
        field('员工', '<select name="worker">' + workerOptions(preset.worker || '') + '</select>') +
        field('直接填工资金额', '<input type="number" name="amount" inputmode="decimal" min="0.01" step="0.01" placeholder="0.00">') +
        field('备注', '<textarea name="note" placeholder="可不填"></textarea>');
    }
    openSheet('<div class="sheet-head"><h2>' + esc(title) + '</h2></div>' +
      '<form id="record-form" data-type="' + esc(type) + '">' + body + '<div class="form-error" id="form-error"></div><button class="primary-btn" type="submit">保存</button></form>');
    var form = $('#record-form');
    form.addEventListener('submit', function (e) { e.preventDefault(); submitForm(type, form); });
    if (type === 'out') {
      form.querySelector('[name="productId"]').addEventListener('change', updateOutHint);
      form.querySelector('[name="qty"]').addEventListener('input', updateOutHint);
      updateOutHint();
    }
  }
  function openDirectWage(workerName) {
    var w = (state.data.workers || []).find(function (x) { return x.name === workerName; });
    if (!w) { toast('先添加员工'); return; }
    openForm('wage', { worker: w.name, factoryId: workerFactoryId(w), date: state.workerDate || undefined });
  }
  function updateOutHint() {
    var form = $('#record-form'); if (!form) return;
    var p = product(form.querySelector('[name="productId"]').value);
    var q = Number(form.querySelector('[name="qty"]').value) || 0;
    var hint = $('#amount-hint'); if (hint) hint.textContent = p ? ('工价 ' + money(p.price) + ' × ' + num(q) + ' = 应收 ' + money(p.price * q)) : '按固定工价计算应收';
  }

  function submitForm(type, form) {
    if (!canEdit) { toast('当前账号只能查看'); return; }
    var fd = new FormData(form);
    var factoryId = lockedFactoryId || fd.get('factoryId');
    var date = fd.get('date') || today;
    var err = '';
    var rec = { id: uid('r'), factoryId: factoryId, type: type, date: date, note: String(fd.get('note') || '').trim(), createdAt: Date.now(), client: state.data.client || '客户' };
    if (!factoryId) err = '请选择工厂';
    if (!date || date > today) err = '日期不能晚于今天';
    if (type === 'materialIn' || type === 'materialOut') {
      rec.materialId = fd.get('materialId'); rec.qty = Number(fd.get('qty'));
      if (!rec.materialId) err = '请选择原料';
      if (!(rec.qty > 0)) err = '数量要大于 0';
    } else if (type === 'finishedIn' || type === 'out') {
      rec.productId = fd.get('productId'); rec.qty = Number(fd.get('qty'));
      var p = product(rec.productId);
      if (!p) err = '请选择成品';
      if (!(rec.qty > 0)) err = '数量要大于 0';
      rec.price = p ? p.price : 0;
      rec.amount = rec.price * rec.qty;
    } else if (type === 'receipt') {
      rec.amount = Number(fd.get('amount'));
      if (!(rec.amount > 0)) err = '实收金额要大于 0';
    } else if (type === 'expense') {
      rec.category = fd.get('category') || '其他'; rec.amount = Number(fd.get('amount'));
      if (!(rec.amount > 0)) err = '金额要大于 0';
    } else if (type === 'wage') {
      rec.worker = String(fd.get('worker') || '').trim();
      rec.amount = Number(fd.get('amount'));
      rec.direct = true;
      if (!rec.worker) err = '请选择员工';
      if (!(rec.amount > 0)) err = '工资金额要大于 0';
    }
    if (err) { $('#form-error').textContent = err; return; }

    if (type === 'wage') {
      var dupWage = state.data.records.find(function (x) {
        return x.type === 'wage' && x.factoryId === factoryId && x.date === rec.date && String(x.worker || '').trim() === rec.worker;
      });
      if (dupWage && !confirm('同厂、同一天、同一员工已经有一笔直接填工资 ' + money(dupWage.amount) + '，还要再记一笔吗？')) return;
      var wageMonth = String(rec.date || '').slice(0, 7);
      var pieceTotal = 0;
      state.data.records.forEach(function (x) {
        if (x.type !== 'finishedIn' || x.factoryId !== factoryId || String(x.date || '').slice(0, 7) !== wageMonth) return;
        (x.workItems || []).forEach(function (w) {
          if (String(w.worker || '').trim() === rec.worker) pieceTotal += LedgerCore.workItemAmount(w);
        });
      });
      if (pieceTotal > 0 && !confirm('该员工本月已有工序工资 ' + money(pieceTotal) + '。再记直接填工资会叠加，确定还要记吗？')) return;
    }

    if (type === 'out') {
      var available = finishedStock(factoryId, rec.productId);
      if (rec.qty > available && !confirm('这个成品当前待出 ' + num(available) + '，本笔出库 ' + num(rec.qty) + '，库存会变成负数。继续吗？')) return;
    }
    if (type === 'materialOut') {
      var stock = materialStock(factoryId, rec.materialId);
      if (rec.qty > stock && !confirm('这个原料当前结存 ' + num(stock) + '，本笔退料 ' + num(rec.qty) + '，库存会变成负数。继续吗？')) return;
    }


    state.data.records.push(rec);
    state.data.demo = false;
    save();
    auditAction('新增记录', factoryName(factoryId) + ' · ' + recordTitle(rec));
    closeSheet(); render(); toast('已保存');
  }

  function openRecord(id) {
    var r = state.data.records.find(function (x) { return x.id === id; });
    if (!r) return;
    var details = '<div class="settings-section"><h3>' + esc(factoryName(r.factoryId)) + ' · ' + esc(r.date) + '</h3><div class="item-row"><span>' + esc(recordTitle(r)) + '</span><b>' + esc(recordAmount(r).text) + '</b></div>' +
      (r.note ? '<div class="item-row"><span>备注</span><b>' + esc(r.note) + '</b></div>' : '') + '</div>';
    if (r.type === 'finishedIn') {
      var workItems = r.workItems || [];
      var workRows = workItems.map(function (w) {
        return '<div class="item-row"><span>' + esc(w.worker) + ' · ' + esc(w.processName || (processDef(w.processId) || {}).name || '工序') + '</span><b>' + esc(num(w.qty)) + ' × ' + esc(rateMoney(w.rate)) + ' = ' + esc(money(w.amount)) + '</b><button class="add-mini" data-delete-work="' + esc(w.id) + '" data-work-record="' + esc(r.id) + '">删</button></div>';
      }).join('');
      details += '<div class="settings-section"><h3>工序 / 工人</h3><div class="items-list">' + (workRows || '<div class="empty">还没有记工</div>') + '</div><button class="add-mini" data-add-work="' + esc(r.id) + '">＋ 添加工序</button></div>';
    }
    openSheet('<div class="sheet-head"><h2>流水详情</h2></div>' + details +
      (canEdit ? '<div class="action-list"><button class="danger" data-delete-record="' + esc(r.id) + '"><span>删</span>删除这笔记录</button></div>' : ''));
  }

  function openSettings() {
    if (!isAdmin) { toast('只有管理员可以修改设置'); return; }
    state.masterOpen = false;
    openSheet('<div class="sheet-head"><h2>设置</h2></div>' +
      '<div class="settings-section"><h3>客户</h3><div class="item-row"><span>' + esc(state.data.client || '客户') + '</span><button class="add-mini" data-action="edit-client">修改</button></div></div>' +
      '<div class="settings-section"><h3>四个厂名称</h3><div class="items-list">' + state.data.factories.map(function (f) { return '<div class="item-row"><span>' + esc(f.name) + '</span><button class="add-mini" data-edit-factory="' + esc(f.id) + '">修改</button></div>'; }).join('') + '</div></div>' +
      '<div class="settings-section"><h3>基础资料</h3><div class="item-row"><span>原料 · 员工 · 工序 · 工价</span><button class="add-mini" data-action="open-master">打开</button></div></div>' +
      '<div class="settings-section"><h3>电脑备份</h3><div class="action-list"><button data-action="backup-now"><span>本</span>立即备份到电脑</button><button data-action="open-backup"><span>夹</span>打开备份文件夹</button><button data-action="restore-backup"><span>恢</span>从加密备份恢复</button></div><p class="form-hint">账本和备份在 文档\厂记电脑数据，不在程序目录；删除程序也不会删账。每次保存自动加密备份，保留最近 30 份。</p></div>' +
      '<div class="settings-section"><h3>同步与日志</h3><div class="action-list"><button data-action="choose-watch"><span>夹</span>选择同步文件夹</button><button data-action="open-audit"><span>志</span>打开操作日志</button><button data-action="verify-audit"><span>验</span>校验操作日志</button></div><p class="form-hint">同步文件夹只识别其中的 JSON 备份，导入前会确认。</p></div>' +
      '<div class="settings-section"><h3>数据</h3><div class="action-list"><button data-action="export-excel"><span>表</span>导出表格（Excel）</button><button data-action="export-json"><span>备</span>导出 JSON 备份</button><button data-action="import-json"><span>导</span>导入 JSON 备份</button><button class="danger" data-action="clear-data"><span>清</span>清空全部流水</button></div></div>' +
      '<div class="settings-section"><h3>登录</h3><div class="item-row"><span>当前账号：' + esc(window.__authUser || '') + '</span><span class="catalog-actions"><button class="add-mini" data-action="change-password">修改密码</button><button class="add-mini" data-action="logout">退出登录</button></span></div></div>' +
      '<p class="form-hint">四个厂分开核算；一个成品一个固定工价。更新只替换程序，不覆盖本机账本；启动时自动读取本机已有数据。示例数据可以清空后再录自己的。</p>');
  }

  function refreshCatalog() {
    if (state.masterOpen) openMaster(state.masterTab);
    else openSettings();
    render();
  }

  function masterRow(name, detail, kind, id) {
    return '<div class="item-row"><span><b>' + esc(name) + '</b>' + (detail ? ' <small>' + esc(detail) + '</small>' : '') + '</span><span class="catalog-actions"><button class="add-mini" data-edit-' + kind + '="' + esc(id) + '">改</button><button class="add-mini danger-text" data-delete-master="' + kind + '" data-master-id="' + esc(id) + '">删</button></span></div>';
  }

  function openMaster(tab) {
    state.masterOpen = true;
    state.masterTab = tab || 'workers';
    var tabs = [['materials', '原料'], ['workers', '员工'], ['processes', '工序'], ['products', '工价']].map(function (t) {
      return '<button class="master-tab ' + (state.masterTab === t[0] ? 'active' : '') + '" data-master-tab="' + t[0] + '">' + t[1] + '</button>';
    }).join('');
    var rows = '';
    var add = '';
    if (state.masterTab === 'materials') {
      rows = (state.data.materials || []).map(function (m) {
        var used = materialHasUsage(m.id);
        var stateNote = m.archived ? '已隐藏，历史保留' : (used ? '已有流水' : '可选');
        return '<div class="item-row"><span><b>' + esc(m.name) + '</b> <small>' + esc(m.unit + ' · ' + stateNote) + '</small></span><span class="catalog-actions"><button class="add-mini" data-edit-material="' + esc(m.id) + '">改</button>' + (m.archived ? '<button class="add-mini" data-restore-material="' + esc(m.id) + '">恢复</button>' : '<button class="add-mini danger-text" data-delete-material="' + esc(m.id) + '">删</button>') + '</span></div>';
      }).join('');
      add = '<button class="add-mini" data-master-add="materials">＋ 添加原料</button>';
    } else if (state.masterTab === 'processes') {
      rows = (state.data.processes || []).map(function (p) { return masterRow(p.name, rateMoney(p.price) + ' / 件', 'process', p.id); }).join('');
      add = '<button class="add-mini" data-master-add="processes">＋ 添加工序</button>';
    } else if (state.masterTab === 'products') {
      rows = state.data.products.map(function (p) { return masterRow(p.name, p.unit + ' · ' + money(p.price), 'product', p.id); }).join('');
      add = '<button class="add-mini" data-master-add="products">＋ 添加工价</button>';
    } else {
      rows = (state.data.workers || []).map(function (w) {
        var monthWage = LedgerCore.wageEntries(monthRecords(state.data.records)).filter(function (x) { return x.worker === w.name; }).reduce(function (sum, x) { return sum + x.amount; }, 0);
        return '<div class="item-row"><span><b>' + esc(w.name) + '</b><small>本月工资 ' + esc(money(monthWage)) + '</small></span><span class="catalog-actions"><button class="add-mini" data-view-worker="' + esc(w.name) + '">看</button><button class="add-mini" data-edit-worker="' + esc(w.id) + '">改</button><button class="add-mini danger-text" data-delete-master="worker" data-master-id="' + esc(w.id) + '">删</button></span></div>';
      }).join('');
      add = '<button class="add-mini" data-master-add="workers">＋ 添加员工</button>';
    }
    openSheet('<div class="sheet-head"><h2>基础资料</h2></div><div class="master-tabs">' + tabs + '</div><div class="master-body">' + (rows || '<div class="empty">这里还没有资料</div>') + '</div>' + add);
    $('#sheet').classList.remove('sheet-wide');
  }


  function openWorker(workerName) {
    state.masterOpen = true;
    state.masterTab = 'workers';
    var work = [];
    var manual = [];
    state.data.records.forEach(function (r) {
      if (r.type === 'finishedIn') {
        (r.workItems || []).forEach(function (w) {
          if (w.worker === workerName) work.push({ date: r.date, productId: r.productId, processName: w.processName || (processDef(w.processId) || {}).name || '工序', qty: w.qty, rate: w.rate, amount: LedgerCore.workItemAmount(w), materialName: w.materialName, materialQty: w.materialQty, materialUnit: w.materialUnit });
        });
      }
      if (r.type === 'work' && r.worker === workerName) {
        work.push({ date: r.date, productId: r.productId, processName: r.processName || (processDef(r.processId) || {}).name || '工序', qty: r.qty, rate: r.rate, amount: LedgerCore.workItemAmount(r), materialName: r.materialName, materialQty: r.materialQty, materialUnit: r.materialUnit });
      }
      if (r.type === 'wage' && r.worker === workerName) {
        manual.push({ date: r.date, amount: Number(r.amount) || 0, note: r.note || '' });
      }
    });
    var month = state.yearMonth;
    var monthWork = work.filter(function (x) { return String(x.date || '').slice(0, 7) === month; });
    var monthManual = manual.filter(function (x) { return String(x.date || '').slice(0, 7) === month; });
    var totalWork = monthWork.reduce(function (sum, x) { return sum + x.amount; }, 0);
    var totalManual = monthManual.reduce(function (sum, x) { return sum + x.amount; }, 0);
    var workRows = monthWork.map(function (x) {
      var p = product(x.productId);
      return '<tr><td>' + esc(x.date) + '</td><td>' + esc(p ? p.name : '未知成品') + '</td><td>' + esc(x.processName) + '</td><td class="num">' + esc(num(x.qty)) + '</td><td class="num">' + esc(rateMoney(x.rate)) + '</td><td class="num">' + esc(money(x.amount)) + '</td></tr>';
    }).join('');
    var manualRows = monthManual.map(function (x) {
      return '<tr><td>' + esc(x.date) + '</td><td>直接填工资</td><td class="num">' + esc(money(x.amount)) + '</td><td>' + esc(x.note || '') + '</td></tr>';
    }).join('');
    openSheet('<div class="sheet-head"><h2>员工 · ' + esc(workerName) + '</h2><button class="add-mini" data-master-tab="workers">返回员工</button></div>' +
      '<div class="mini-grid" style="margin-bottom:14px"><div class="mini"><span>本月工序工资</span><b>' + esc(money(totalWork)) + '</b></div><div class="mini"><span>本月直接填工资</span><b>' + esc(money(totalManual)) + '</b></div><div class="mini gold"><span>本月合计</span><b>' + esc(money(totalWork + totalManual)) + '</b></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>' + esc(monthLabel()) + ' 做了什么</h2><p>成品 · 工序 · 数量 · 单价 · 工资</p></div></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>成品</th><th>工序</th><th class="num">数量</th><th class="num">单价</th><th class="num">工资</th></tr></thead><tbody>' +
      (workRows || '<tr><td colspan="6" class="empty">本月还没有工序记录</td></tr>') + '</tbody></table></div></div>' +
      '<div class="panel"><div class="panel-head"><div><h2>直接填工资</h2><p>不按工序，直接填金额</p></div></div><div class="table-wrap"><table><thead><tr><th>日期</th><th>类型</th><th class="num">金额</th><th>备注</th></tr></thead><tbody>' +
      (manualRows || '<tr><td colspan="4" class="empty">本月还没有直接填工资</td></tr>') + '</tbody></table></div></div>');
    $('#sheet').classList.add('sheet-wide');
  }
  function removeMaterialSafely(id) {
    var m = state.data.materials.find(function (x) { return x.id === id; });
    if (!m) return null;
    var used = materialHasUsage(id);
    if (used) {
      if (!confirm('「' + m.name + '」已经有流水，不能彻底删除。\n\n要把它隐藏吗？隐藏后新增入库不再出现，历史流水和库存仍保留，以后可以恢复。')) return null;
      m.archived = true;
      state.data.demo = false;
      save();
      auditAction('隐藏原料', m.name);
      return { hidden: true, material: m };
    }
    if (!confirm('删除原料「' + m.name + '」？')) return null;
    state.data.materials = state.data.materials.filter(function (x) { return x.id !== id; });
    state.data.demo = false;
    save();
    auditAction('删除原料', m.name);
    return { hidden: false, material: m };
  }
  function restoreMaterial(id) {
    var m = state.data.materials.find(function (x) { return x.id === id; });
    if (!m) return;
    delete m.archived;
    state.data.demo = false;
    save();
    auditAction('恢复原料', m.name);
    refreshCatalog();
    toast('已恢复原料：' + m.name);
  }
  function removeMaterialFromForm(button) {
    var form = button.closest('form');
    var select = form && form.querySelector('[name="materialId"]');
    if (!select || !select.value) { toast('请先选择要删除的原料'); return; }
    var result = removeMaterialSafely(select.value);
    if (!result) return;
    select.innerHTML = materialOptions();
    var next = state.data.materials.find(function (x) { return !x.archived; });
    select.value = next ? next.id : '';
    render();
    toast(result.hidden ? '已隐藏原料：' + result.material.name : '已删除原料：' + result.material.name);
  }
  function deleteMaster(kind, id) {
    if (kind === 'material') {
      var result = removeMaterialSafely(id);
      if (!result) return;
      refreshCatalog();
      toast(result.hidden ? '已隐藏原料：' + result.material.name : '已删除原料：' + result.material.name);
      return;
    } else if (kind === 'product') {
      if (state.data.records.some(function (r) { return r.productId === id; })) { toast('这个成品已经有流水，不能删除'); return; }
      if (!confirm('删除这个成品和工价？')) return;
      state.data.products = state.data.products.filter(function (p) { return p.id !== id; });
    } else if (kind === 'process') {
      if (state.data.records.some(function (r) { return (r.workItems || []).some(function (w) { return w.processId === id; }); })) { toast('这个工序已经记过工，不能删除'); return; }
      if (!confirm('删除这个工序？')) return;
      state.data.processes = (state.data.processes || []).filter(function (p) { return p.id !== id; });
    } else if (kind === 'worker') {
      var w = (state.data.workers || []).find(function (x) { return x.id === id; });
      if (!w) return;
      var used = state.data.records.some(function (r) {
        return (r.type === 'wage' && r.worker === w.name) || (r.type === 'work' && r.worker === w.name) || (r.workItems || []).some(function (x) { return x.worker === w.name; });
      });
      if (used) { toast('这个员工已经有工资记录，不能删除'); return; }
      if (!confirm('删除这个员工？')) return;
      state.data.workers = (state.data.workers || []).filter(function (x) { return x.id !== id; });
    }
    save(); refreshCatalog(); toast('已删除');
  }

  function openEditor(opts) {
    var layer = document.createElement('div');
    layer.className = 'prompt-layer';
    layer.innerHTML = '<div class="prompt-backdrop"></div><div class="prompt-card" role="dialog" aria-modal="true"><div class="prompt-head"><h2>' + esc(opts.title) + '</h2><button type="button" class="prompt-close" aria-label="关闭">×</button></div>' +
      '<form id="prompt-form">' + opts.fields.map(function (f) {
        var control;
        if (f.type === 'select') {
          control = '<select name="' + esc(f.name) + '">' + (f.options || []).map(function (o) { return '<option value="' + esc(o.value) + '"' + (String(o.value) === String(f.value) ? ' selected' : '') + '>' + esc(o.label) + '</option>'; }).join('') + '</select>';
        } else {
          control = '<input name="' + esc(f.name) + '" type="' + esc(f.type || 'text') + '" value="' + esc(f.value == null ? '' : f.value) + '"' + (f.min != null ? ' min="' + esc(f.min) + '"' : '') + (f.step != null ? ' step="' + esc(f.step) + '"' : '') + (f.maxlength ? ' maxlength="' + esc(f.maxlength) + '"' : '') + '>';
        }
        return '<div class="field"><label>' + esc(f.label) + '</label>' + control + '</div>';
      }).join('') + '<div class="prompt-error" id="prompt-error"></div><div class="prompt-actions"><button type="button" class="secondary-btn" data-cancel>取消</button><button type="submit" class="primary-btn">保存</button></div></form></div>';
    document.body.appendChild(layer);
    var form = layer.querySelector('#prompt-form');
    var error = layer.querySelector('#prompt-error');
    function close() { layer.remove(); }
    function setError(msg) { error.textContent = msg; }
    layer.querySelector('.prompt-close').addEventListener('click', close);
    layer.querySelector('[data-cancel]').addEventListener('click', close);
    layer.querySelector('.prompt-backdrop').addEventListener('click', close);
    form.addEventListener('submit', function (event) {
      event.preventDefault();
      var values = {};
      Array.prototype.forEach.call(form.querySelectorAll('input, select'), function (input) { values[input.name] = input.value; });
      var ok = opts.onSubmit(values, setError, close);
      if (ok && typeof ok.then === 'function') {
        ok.then(function (result) { if (result !== false) close(); }, function (err) { setError(String(err && err.message || err)); });
      } else if (ok !== false) close();
    });
    var first = form.querySelector('input, select');
    if (first) { first.focus(); if (first.select) first.select(); }
  }


  function openChoice(title, message, choices) {
    var layer = document.createElement('div');
    layer.className = 'prompt-layer';
    layer.innerHTML = '<div class="prompt-backdrop"></div><div class="prompt-card prompt-choice" role="dialog" aria-modal="true"><div class="prompt-head"><h2>' + esc(title) + '</h2></div><p class="choice-message">' + esc(message) + '</p><div class="choice-actions">' + choices.map(function (c, i) { return '<button type="button" class="choice-btn ' + (c.cls || '') + '" data-choice="' + i + '"><b>' + esc(c.label) + '</b>' + (c.hint ? '<small>' + esc(c.hint) + '</small>' : '') + '</button>'; }).join('') + '</div></div>';
    document.body.appendChild(layer);
    layer.querySelector('.prompt-backdrop').addEventListener('click', function () { layer.remove(); });
    Array.prototype.forEach.call(layer.querySelectorAll('[data-choice]'), function (btn) {
      btn.addEventListener('click', function () {
        var c = choices[Number(btn.dataset.choice)];
        layer.remove();
        if (c && c.onPick) c.onPick();
      });
    });
  }

  function editProduct(productId) {
    var p = state.data.products.find(function (x) { return x.id === productId; });
    if (!p) return;
    openEditor({
      title: '修改成品和工价',
      fields: [
        { name: 'name', label: '成品名称', value: p.name },
        { name: 'unit', label: '单位', value: p.unit },
        { name: 'price', label: '固定工价（元）', value: p.price, type: 'number', min: '0.01', step: '0.01' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var unit = String(v.unit || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入成品名称'); return false; }
        if (!unit) { setError('请输入单位'); return false; }
        if (!(price > 0)) { setError('工价要大于 0'); return false; }
        var dup = state.data.products.some(function (x) { return x.id !== p.id && String(x.name || '').trim() === name; });
        if (dup && !confirm('已有同名成品「' + name + '」，还要继续吗？')) return false;
        p.name = name; p.unit = unit; p.price = price;
        save(); close(); refreshCatalog(); toast('成品和工价已更新');
        return true;
      }
    });
  }

  function editFactoryName(factoryId) {
    var f = state.data.factories.find(function (x) { return x.id === factoryId; });
    if (!f) return;
    openEditor({
      title: '修改工厂名称',
      fields: [{ name: 'name', label: '工厂名称', value: f.name }],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        if (!name) { setError('请输入工厂名称'); return false; }
        f.name = name;
        save(); close(); openSettings(); render(); toast('工厂名称已修改');
        return true;
      }
    });
  }

  function editClient() {
    openEditor({
      title: '修改客户名称',
      fields: [{ name: 'name', label: '客户名称', value: state.data.client || '客户' }],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        if (!name) { setError('请输入客户名称'); return false; }
        state.data.client = name;
        state.data.demo = false;
        save(); close(); openSettings(); render(); toast('客户名称已更新');
        return true;
      }
    });
  }

  function nameExists(kind, name) {
    var list = kind === 'material' ? state.data.materials : state.data.products;
    return list.some(function (x) { return String(x.name || '').trim() === String(name || '').trim(); });
  }

  function addItemFromForm(kind, button) {
    var form = button.closest('form');
    if (!form) return;
    if (kind === 'material') {
      openEditor({
        title: '新增原料',
        fields: [
          { name: 'name', label: '原料名称', value: '' },
          { name: 'unit', label: '单位', value: '件' }
        ],
        onSubmit: function (v, setError, close) {
          var name = String(v.name || '').trim();
          var unit = String(v.unit || '').trim();
          if (!name) { setError('请输入原料名称'); return false; }
          if (!unit) { setError('请输入单位'); return false; }
          if (nameExists('material', name) && !confirm('已有同名原料「' + name + '」，还要继续新增吗？')) return false;
          var m = { id: uid('m'), name: name, unit: unit };
          state.data.materials.push(m);
          state.data.demo = false;
          save();
          var sel = form.querySelector('[name="materialId"]');
          if (sel) { sel.innerHTML = materialOptions(); sel.value = m.id; }
          close(); toast('已新增原料：' + m.name);
          return true;
        }
      });
      return;
    }
    openEditor({
      title: '新增成品',
      fields: [
        { name: 'name', label: '成品名称', value: '' },
        { name: 'unit', label: '单位', value: '件' },
        { name: 'price', label: '固定工价（元）', value: '', type: 'number', min: '0.01', step: '0.01' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var unit = String(v.unit || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入成品名称'); return false; }
        if (!unit) { setError('请输入单位'); return false; }
        if (!(price > 0)) { setError('工价要大于 0'); return false; }
        if (nameExists('product', name) && !confirm('已有同名成品「' + name + '」，还要继续新增吗？')) return false;
        var p = { id: uid('p'), name: name, unit: unit, price: price };
        state.data.products.push(p);
        state.data.demo = false;
        save();
        var psel = form.querySelector('[name="productId"]');
        if (psel) { psel.innerHTML = productOptions(); psel.value = p.id; }
        updateOutHint();
        close(); toast('已新增成品：' + p.name);
        return true;
      }
    });
  }




  function deleteWorkerWork(recordId, itemId) {
    var rec = state.data.records.find(function (r) { return r.id === recordId; });
    if (!rec) return;
    var target = itemId ? (rec.workItems || []).find(function (w) { return w.id === itemId; }) : rec;
    if (!target) return;
    if (!itemId && rec.type !== 'work') return;
    var label = (target.processName || '记工') + ' · ' + num(target.qty) + ' 件';
    if (!confirm('确定删除这条记工？\n' + label + '\n删除后工资和支出会重新计算。')) return;
    if (itemId) rec.workItems = (rec.workItems || []).filter(function (w) { return w.id !== itemId; });
    else state.data.records = state.data.records.filter(function (r) { return r.id !== recordId; });
    state.data.demo = false;
    save(); auditAction('删除记工', label); renderWorkers(); toast('已删除，可以重新记工');
  }
  function editWorkerWork(recordId, itemId) {
    var rec = state.data.records.find(function (r) { return r.id === recordId; });
    if (!rec) return;
    var target = itemId ? (rec.workItems || []).find(function (w) { return w.id === itemId; }) : rec;
    if (!target) return;
    if (!itemId && rec.type !== 'work') return;
    var processes = state.data.processes || [];
    if (!processes.length) { toast('先添加工序工价'); return; }
    var currentProcessId = target.processId || (processes.find(function (p) { return p.name === target.processName; }) || processes[0]).id;
    var workerName = target.worker || rec.worker || '';
    var editFields = [];
    if (!itemId && rec.type === 'work') {
      editFields.push({ name: 'date', label: '日期', type: 'date', value: rec.date });
      editFields.push({ name: 'factoryId', label: '工厂', type: 'select', value: rec.factoryId, options: allowedFactories().map(function (f) { return { value: f.id, label: f.name }; }) });
      editFields.push({ name: 'productId', label: '成品', type: 'select', value: rec.productId, options: state.data.products.map(function (p) { return { value: p.id, label: p.name + ' · ' + p.unit }; }) });
    }
    editFields.push({ name: 'processId', label: '工序', type: 'select', value: currentProcessId, options: processes.map(function (p) { return { value: p.id, label: p.name + ' · ' + rateMoney(p.price) + ' / 件' }; }) });
    editFields.push({ name: 'qty', label: '数量', type: 'number', min: '0.01', step: '0.01', value: target.qty });
    editFields.push({ name: 'rate', label: '每件工价（元）', type: 'number', min: '0.001', step: '0.001', value: target.rate });
    openEditor({
      title: '修改记工 · ' + workerName,
      fields: editFields,
      onSubmit: function (v, setError, close) {
        var p = processDef(v.processId);
        var qty = Number(v.qty);
        var rate = Number(v.rate);
        if (!p) { setError('请选择工序'); return false; }
        if (!(qty > 0)) { setError('数量要大于 0'); return false; }
        if (!(rate > 0)) { setError('工价要大于 0'); return false; }
        if (!itemId && rec.type === 'work') {
          var newDate = String(v.date || '');
          var newFactory = String(v.factoryId || '');
          var newProduct = String(v.productId || '');
          if (!newDate || newDate > today) { setError('日期不能晚于今天'); return false; }
          if (!newFactory || !newProduct) { setError('请选择工厂和成品'); return false; }
          if ((newDate !== rec.date || p.id !== rec.processId) && hasDuplicateWork(workerName, newDate, p.id, rec.id)) { setError('这一天已经记过这道工序，不能重复'); return false; }
          rec.date = newDate;
          rec.factoryId = newFactory;
          rec.productId = newProduct;
        }
        target.processId = p.id;
        target.processName = p.name;
        target.qty = qty;
        target.rate = rate;
        target.amount = roundCents(qty * rate);
        state.data.demo = false;
        save(); close(); renderWorkers(); toast('已修改：' + p.name + ' · ' + num(qty) + ' × ' + rateMoney(rate));
        return true;
      }
    });
  }
  function hasDuplicateWork(worker, date, processId, excludeRecordId) {
    return state.data.records.some(function (r) {
      if (r.id === excludeRecordId) return false;
      if (r.type === 'work' && r.worker === worker && r.date === date && r.processId === processId) return true;
      if (r.type === 'finishedIn' && r.date === date) return (r.workItems || []).some(function (w) { return w.worker === worker && w.processId === processId; });
      return false;
    });
  }


  function getWagePayInfo(workerName) {
    var stats = workerStats(workerName);
    var list = (state.data.wagePays || []).filter(function (p) { return p.worker === workerName && p.month === state.yearMonth; });
    var paid = list.reduce(function (sum, p) { return sum + (Number(p.amount) || 0); }, 0);
    var payable = Math.round(Number(stats.monthTotal) || 0);
    return { stats: stats, list: list, paid: paid, payable: payable, remaining: Math.max(0, payable - paid) };
  }

  function payWage(workerName) {
    var info = getWagePayInfo(workerName);
    if (info.remaining <= 0) { toast(info.payable > 0 ? '本月工资已经结清' : '本月还没有工资'); return; }
    openEditor({
      title: '记工资发放 · ' + workerName,
      fields: [
        { name: 'date', label: '发放日期', type: 'date', value: today },
        { name: 'amount', label: '发放金额（整数元）', type: 'number', min: '1', step: '1', value: info.remaining },
        { name: 'note', label: '备注', value: '' }
      ],
      onSubmit: function (v, setError, close) {
        var date = String(v.date || '');
        var amount = Number(v.amount);
        if (!date || date > today) { setError('发放日期不能晚于今天'); return false; }
        if (!(amount > 0) || Math.round(amount) !== amount) { setError('请填写整数金额'); return false; }
        if (amount > info.remaining) { setError('这次最多发 ' + payoutMoney(info.remaining) + '，未发工资只有这么多'); return false; }
        state.data.wagePays = state.data.wagePays || [];
        state.data.wagePays.push({ id: uid('pay'), worker: workerName, month: state.yearMonth, amount: amount, date: date, note: String(v.note || '').trim(), factoryId: workerFactoryId((state.data.workers || []).find(function (w) { return w.name === workerName; })), createdAt: Date.now() });
        state.data.demo = false;
        save(); close(); renderWorkers(); toast('已记发放：' + workerName + ' · ' + payoutMoney(amount));
        return true;
      }
    });
  }

  function deleteWagePay(payId) {
    var pay = (state.data.wagePays || []).find(function (p) { return p.id === payId; });
    if (!pay) return;
    if (!confirm('确定删除这笔工资发放记录？\\n' + pay.worker + ' · ' + money(pay.amount))) return;
    state.data.wagePays = (state.data.wagePays || []).filter(function (p) { return p.id !== payId; });
    state.data.demo = false;
    save(); renderWorkers(); toast('已删除发放记录');
  }


  function wageSlipContext(workerName) {
    var info = getWagePayInfo(workerName);
    var w = (state.data.workers || []).find(function (x) { return x.name === workerName; });
    var factory = factoryName(workerFactoryId(w) || state.factoryId);
    var rows = info.stats.work.slice().sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? -1 : 1); }).map(function (x) {
      var p = product(x.productId);
      return [x.date, factoryName(x.factoryId), p ? p.name : '未知成品', x.processName, Number(x.qty) || 0, Number(x.rate) || 0, Number(x.amount) || 0];
    });
    (info.stats.manual || []).forEach(function (x) {
      rows.push([x.date, factoryName(x.factoryId || workerFactoryId(w) || state.factoryId), '—', '直接填工资', '', '', Number(x.amount) || 0]);
    });
    rows.sort(function (a, b) { return a[0] === b[0] ? 0 : (a[0] < b[0] ? -1 : 1); });
    return { info: info, worker: workerName, factory: factory, rows: rows };
  }

  function printWageSlip(workerName) {
    var c = wageSlipContext(workerName);
    var dateLabel = state.yearMonth.slice(0, 4) + '年' + state.yearMonth.slice(5, 7) + '月';
    var rows = c.rows.map(function (x) { return '<tr><td>' + esc(x[0]) + '</td><td>' + esc(x[1]) + '</td><td>' + esc(x[2]) + '</td><td>' + esc(x[3]) + '</td><td class="num">' + esc(num(x[4])) + '</td><td class="num">' + esc(rateMoney(x[5])) + '</td><td class="num">' + esc(money(x[6])) + '</td></tr>'; }).join('');
    var html = '<!doctype html><html><head><meta charset="utf-8"><title>工资条 · ' + esc(workerName) + '</title><style>body{font-family:"Microsoft YaHei",Arial,sans-serif;color:#1a2a35;padding:24px;}h1{font-size:22px;margin:0 0 4px;}p{margin:4px 0;color:#5d6b74;font-size:13px;}table{width:100%;border-collapse:collapse;margin:16px 0;font-size:13px;}th,td{border:1px solid #cfd8df;padding:7px 8px;text-align:left;}th{background:#f0f4f7;}.num{text-align:right;white-space:nowrap;}.sum{margin-top:10px;font-size:14px;line-height:1.9;}.sum b{font-size:16px;}@media print{body{padding:10mm;}}</style></head><body><h1>员工工资条</h1><p>' + esc(c.worker) + ' · ' + esc(c.factory) + ' · ' + esc(dateLabel) + '</p><table><thead><tr><th>日期</th><th>工厂</th><th>成品</th><th>工序</th><th class="num">数量</th><th class="num">单价</th><th class="num">应发工资</th></tr></thead><tbody>' + (rows || '<tr><td colspan="7">本月还没有记工</td></tr>') + '</tbody></table><div class="sum">工序工资：' + esc(money(c.info.stats.monthWork)) + '　直接填工资：' + esc(money(c.info.stats.monthManual)) + '<br>应发工资合计：<b>' + esc(money(c.info.stats.monthTotal)) + '</b><br>实发整数：<b>' + esc(payoutMoney(c.info.payable)) + '</b><br>已发：' + esc(payoutMoney(c.info.paid)) + '　未发：' + esc(payoutMoney(c.info.remaining)) + '</div><p>打印日期：' + esc(today) + '</p></body></html>';
    var frame = document.createElement('iframe');
    frame.style.position = 'fixed'; frame.style.left = '-9999px'; frame.style.top = '0'; frame.style.width = '900px'; frame.style.height = '700px';
    document.body.appendChild(frame);
    var doc = frame.contentWindow.document;
    doc.open(); doc.write(html); doc.close();
    setTimeout(function () {
      try {
        frame.contentWindow.addEventListener('afterprint', function () { frame.remove(); });
        frame.contentWindow.focus(); frame.contentWindow.print();
      } catch (err) { frame.remove(); }
    }, 250);
  }

  function exportWageSlip(workerName) {
    if (!window.XLSXLite) { toast('Excel 组件未加载'); return; }
    var c = wageSlipContext(workerName);
    var dateLabel = state.yearMonth.slice(0, 4) + '年' + state.yearMonth.slice(5, 7) + '月';
    var rows = [['员工工资条'], [c.worker, c.factory, dateLabel], [], ['日期', '工厂', '成品', '工序', '数量', '单价', '应发工资']].concat(c.rows.map(function (x) { return [x[0], x[1], x[2], x[3], x[4], x[5], x[6]]; })).concat([
      [], ['工序工资合计', c.info.stats.monthWork], ['直接填工资合计', c.info.stats.monthManual], ['应发工资合计', c.info.stats.monthTotal], ['实发整数', c.info.payable], ['已发', c.info.paid], ['未发', c.info.remaining]
    ]);
    try {
      var bytes = XLSXLite.buildXlsx({ sheets: [{ name: '工资条', cols: [13, 10, 18, 16, 10, 11, 14], rows: rows }] });
      downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), '工资条-' + workerName + '-' + state.yearMonth + '.xlsx');
      toast('工资条已导出');
    } catch (err) { toast('导出工资条失败'); }
  }


  function copyLastWork(workerName) {
    var info = workerStats(workerName);
    if (!info.allWork.length) { toast('这个员工还没有可复制的记工'); return; }
    var last = info.allWork.slice().sort(function (a, b) { return a.date === b.date ? 0 : (a.date < b.date ? 1 : -1); })[0];
    addWorkFor(workerName, { productId: last.productId, processId: (processDef(last.processId) || processDefByName(last.processName) || {}).id || '', qty: last.qty });
  }
  function processDefByName(name) { return (state.data.processes || []).find(function (p) { return p.name === name; }); }

  function batchWork() {
    var processes = state.data.processes || [];
    var products = state.data.products || [];
    if (!processes.length) { toast('先添加工序工价'); return; }
    if (!products.length) { toast('先在基础资料 → 工价 添加成品'); return; }
    var defaultFactory = state.factoryId === 'all' ? allowedFactories()[0].id : state.factoryId;
    openEditor({
      title: '批量记工',
      fields: [
        { name: 'date', label: '日期', type: 'date', value: state.workerDate || today },
        { name: 'factoryId', label: '工厂', type: 'select', value: defaultFactory, options: allowedFactories().map(function (f) { return { value: f.id, label: f.name }; }) },
        { name: 'productId', label: '成品', type: 'select', value: products[0].id, options: products.map(function (p) { return { value: p.id, label: p.name + ' · ' + p.unit }; }) },
        { name: 'processId', label: '工序', type: 'select', value: processes[0].id, options: processes.map(function (p) { return { value: p.id, label: p.name + ' · ' + rateMoney(p.price) + ' / 件' }; }) },
        { name: 'qty', label: '每个人做了多少件', type: 'number', min: '0.01', step: '0.01', value: '' },
        { name: 'workersText', label: '员工姓名（多人用逗号或顿号隔开）', value: '' }
      ],
      onSubmit: function (v, setError, close) {
        var date = String(v.date || '');
        var factoryId = String(v.factoryId || '');
        var productId = String(v.productId || '');
        var process = processDef(v.processId);
        var qty = Number(v.qty);
        if (!date || date > today) { setError('日期不能晚于今天'); return false; }
        if (!factoryId) { setError('请选择工厂'); return false; }
        if (!productId) { setError('请选择成品'); return false; }
        if (!process) { setError('请选择工序'); return false; }
        if (!(qty > 0)) { setError('数量要大于 0'); return false; }
        var names = String(v.workersText || '').split(/[,，、\s]+/).map(function (x) { return x.trim(); }).filter(Boolean);
        names = names.filter(function (x, i) { return names.indexOf(x) === i; });
        if (!names.length) { setError('请填写至少一个员工姓名'); return false; }
        var factoryWorkers = (state.data.workers || []).filter(function (w) { return workerFactoryId(w) === factoryId; }).map(function (w) { return w.name; });
        var unknown = names.filter(function (n) { return factoryWorkers.indexOf(n) < 0; });
        if (unknown.length) { setError('这个厂找不到员工：' + unknown.join('、')); return false; }
        var repeated = names.filter(function (n) { return hasDuplicateWork(n, date, process.id); });
        if (repeated.length) { setError('这一天已经记过：' + repeated.join('、') + '。请直接修改原来的数量'); return false; }
        var rate = processRate(process.id, productId);
        names.forEach(function (n) {
          state.data.records.push({ id: uid('r'), type: 'work', factoryId: factoryId, date: date, productId: productId, worker: n, processId: process.id, processName: process.name, qty: qty, rate: rate, amount: roundCents(qty * rate), note: '', createdAt: Date.now(), client: state.data.client || '客户' });
        });
        state.data.demo = false;
        state.workerDate = date;
        save(); close(); renderWorkers(); toast('已给 ' + names.length + ' 个员工记工：' + process.name);
        return true;
      }
    });
  }

  function addWorkFor(workerName, prefill) {
    var processes = state.data.processes || [];
    var products = state.data.products || [];
    if (!processes.length) { toast('先添加工序工价'); return; }
    if (!products.length) { toast('先在基础资料 → 工价 添加成品'); return; }
    var workerObj = (state.data.workers || []).find(function (w) { return w.name === workerName; });
    var workerFactory = workerFactoryId(workerObj);
    var defaultFactory = workerFactory || (state.factoryId === 'all' ? allowedFactories()[0].id : state.factoryId);
    var factoryList = allowedFactories().filter(function (f) { return !workerFactory || f.id === workerFactory; });
    var defaultDate = state.workerDate || today;
    openEditor({
      title: '记工 · ' + workerName,
      fields: [
        { name: 'date', label: '日期', type: 'date', value: defaultDate },
        { name: 'factoryId', label: '工厂', type: 'select', value: defaultFactory, options: factoryList.map(function (f) { return { value: f.id, label: f.name }; }) },
        { name: 'productId', label: '成品', type: 'select', value: (prefill && prefill.productId) || products[0].id, options: products.map(function (p) { return { value: p.id, label: p.name + ' · ' + p.unit }; }) },
        { name: 'processId', label: '工序', type: 'select', value: (prefill && prefill.processId) || processes[0].id, options: processes.map(function (p) { return { value: p.id, label: p.name + ' · ' + rateMoney(p.price) + ' / 件' }; }) },
        { name: 'qty', label: '数量', value: (prefill && prefill.qty) || '', type: 'number', min: '0.01', step: '0.01' }
      ],
      onSubmit: function (v, setError, close) {
        var date = String(v.date || '');
        var factoryId = v.factoryId;
        var productId = v.productId;
        var process = processDef(v.processId);
        var qty = Number(v.qty);
        if (!date || date > today) { setError('日期不能晚于今天'); return false; }
        if (!factoryId) { setError('请选择工厂'); return false; }
        if (!productId) { setError('请选择成品'); return false; }
        if (!process) { setError('请选择工序'); return false; }
        if (!(qty > 0)) { setError('数量要大于 0'); return false; }
        if (hasDuplicateWork(workerName, date, process.id)) { setError('这一天这个员工已经记过这道工序，请直接修改原来的数量或工价'); return false; }
        state.data.records.push({
          id: uid('r'), type: 'work', factoryId: factoryId, date: date, productId: productId,
          worker: workerName, processId: process.id, processName: process.name,
          qty: qty, rate: processRate(process.id, productId), amount: roundCents(qty * processRate(process.id, productId)),
          note: '', createdAt: Date.now(), client: state.data.client || '客户'
        });
        state.data.demo = false;
        state.workerDate = date;
        save();
        auditAction('记工', workerName + ' · ' + process.name + ' · ' + num(qty));
        close(); renderWorkers(); toast('已记工：' + workerName + ' · ' + process.name);
        return true;
      }
    });
  }
  function addWorkItem(recordId) {
    var record = state.data.records.find(function (r) { return r.id === recordId; });
    if (!record || record.type !== 'finishedIn') return;
    var processes = state.data.processes || [];
    if (!processes.length) { toast('先在基础资料 → 工序 添加工序'); return; }
    if (!(state.data.workers || []).length) { toast('先在基础资料 → 员工 添加员工'); return; }
    openEditor({
      title: '添加工序 / 工人',
      fields: [
        { name: 'processId', label: '工序', type: 'select', value: processes[0].id, options: processes.map(function (p) { return { value: p.id, label: p.name + ' · ' + rateMoney(p.price) + ' / 件' }; }) },
        { name: 'worker', label: '员工', type: 'select', value: (state.data.workers || [])[0] ? state.data.workers[0].name : '', options: (state.data.workers || []).map(function (w) { return { value: w.name, label: w.name }; }) },
        { name: 'qty', label: '完成数量', value: '', type: 'number', min: '0.01', step: '0.01' }
      ],
      onSubmit: function (v, setError, close) {
        var p = processDef(v.processId);
        var worker = String(v.worker || '').trim();
        var qty = Number(v.qty);
        if (!p) { setError('请选择工序'); return false; }
        if (!worker) { setError('请填写工人姓名'); return false; }
        if (!(qty > 0)) { setError('数量要大于 0'); return false; }
        if (hasDuplicateWork(worker, record.date, p.id)) { setError('这一天这个员工已经记过这道工序，请直接修改原来的数量或工价'); return false; }
        var workMonth = String(record.date || '').slice(0, 7);
        var manualTotal = state.data.records.filter(function (x) {
          return x.type === 'wage' && x.factoryId === record.factoryId && String(x.date || '').slice(0, 7) === workMonth && String(x.worker || '').trim() === worker;
        }).reduce(function (sum, x) { return sum + (Number(x.amount) || 0); }, 0);
        if (manualTotal > 0 && !confirm('该员工本月已有直接填工资 ' + money(manualTotal) + '。再记工序工资会叠加，确定不是重复吗？')) return false;
        record.workItems = record.workItems || [];
        record.workItems.push({ id: uid('w'), worker: worker, processId: p.id, processName: p.name, qty: qty, rate: processRate(p.id, record.productId), amount: roundCents(qty * processRate(p.id, record.productId)) });
        state.data.demo = false;
        save(); close(); openRecord(recordId); toast('已记工：' + worker + ' · ' + p.name);
        return true;
      }
    });
  }

  function addProcess() {
    openEditor({
      title: '添加工序',
      fields: [
        { name: 'name', label: '工序名称', value: '' },
        { name: 'price', label: '每件工价（元）', value: '', type: 'number', min: '0.001', step: '0.001' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入工序名称'); return false; }
        if (!(price > 0)) { setError('工价要大于 0'); return false; }
        if ((state.data.processes || []).some(function (p) { return p.name === name; }) && !confirm('已有同名工序，还要继续添加吗？')) return false;
        state.data.processes = state.data.processes || [];
        state.data.processes.push({ id: uid('pr'), name: name, price: price });
        state.data.demo = false; save(); close(); refreshCatalog(); toast('已添加工序');
        return true;
      }
    });
  }

  function editProcess(processId) {
    var p = processDef(processId);
    if (!p) return;
    openEditor({
      title: '修改工序工价',
      fields: [
        { name: 'name', label: '工序名称', value: p.name },
        { name: 'price', label: '默认每件工价（元）', value: p.price, type: 'number', min: '0.001', step: '0.001' }
      ].concat((state.data.products || []).map(function (pr) { return { name: 'p_' + pr.id, label: pr.name + ' 单独工价（留空用默认）', value: (p.rates && p.rates[pr.id] != null) ? p.rates[pr.id] : '', type: 'number', min: '0.001', step: '0.001' }; })),
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入工序名称'); return false; }
        if (!(price > 0)) { setError('默认工价要大于 0'); return false; }
        var newRates = {};
        var rateError = '';
        (state.data.products || []).forEach(function (pr) {
          var raw = v['p_' + pr.id];
          if (raw === '' || raw == null) return;
          var val = Number(raw);
          if (!(val > 0)) { rateError = pr.name + ' 的单独工价要大于 0'; return; }
          newRates[pr.id] = val;
        });
        if (rateError) { setError(rateError); return false; }
        var oldName = p.name;
        var oldPrice = p.price;
        var historyCount = 0;
        state.data.records.forEach(function (r) {
          if (r.type === 'work' && r.processId === p.id) historyCount++;
          (r.workItems || []).forEach(function (w) { if (w.processId === p.id) historyCount++; });
        });
        var apply = function (mode) {
          if (mode === 'cancel') return;
          var recalc = mode === 'history';
          p.name = name; p.price = price; p.rates = newRates;
          if (recalc) {
            state.data.records.forEach(function (r) {
              if (r.type === 'work' && r.processId === p.id) { r.processName = name; r.rate = processRate(p.id, r.productId); r.amount = roundCents((Number(r.qty) || 0) * r.rate); }
              (r.workItems || []).forEach(function (w) { if (w.processId === p.id) { w.processName = name; w.rate = processRate(p.id, r.productId); w.amount = roundCents((Number(w.qty) || 0) * w.rate); } });
            });
          }
          save(); refreshCatalog(); toast(recalc ? '工序工价和历史记录已重算' : '工序工价已更新，旧记录不变');
        };
        if (historyCount) {
          openChoice('工序工价已修改', '「' + oldName + '」从 ' + rateMoney(oldPrice) + ' 改成 ' + rateMoney(price) + '。以前 ' + historyCount + ' 条记工记录怎么处理？', [
            { label: '只改以后', hint: '以前的记录保持原工价、原工资不变', onPick: function () { apply('future'); } },
            { label: '连历史一起重算', hint: '以前的记录也按新工价重算，工资和支出会变', cls: 'is-primary', onPick: function () { apply('history'); } },
            { label: '取消修改', hint: '工序工价保持不变', cls: 'is-cancel', onPick: function () { apply('cancel'); } }
          ]);
        } else {
          apply('future');
        }
        return true;
      }
    });
  }


  function addProduct() {
    openEditor({
      title: '新添成品和工价',
      fields: [
        { name: 'name', label: '成品名称', value: '' },
        { name: 'unit', label: '单位', value: '件' },
        { name: 'price', label: '固定工价（元）', value: '', type: 'number', min: '0.01', step: '0.01' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var unit = String(v.unit || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入成品名称'); return false; }
        if (!unit) { setError('请输入单位'); return false; }
        if (!(price > 0)) { setError('工价要大于 0'); return false; }
        if (nameExists('product', name) && !confirm('已有同名成品「' + name + '」，还要继续新增吗？')) return false;
        state.data.products.push({ id: uid('p'), name: name, unit: unit, price: price });
        state.data.demo = false; save(); close(); refreshCatalog(); toast('已添加工价');
        return true;
      }
    });
  }
  function addMaterial() {
    openEditor({
      title: '新增原料',
      fields: [
        { name: 'name', label: '原料名称', value: '' },
        { name: 'unit', label: '单位', value: '件' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var unit = String(v.unit || '').trim();
        if (!name) { setError('请输入原料名称'); return false; }
        if (!unit) { setError('请输入单位'); return false; }
        if (nameExists('material', name) && !confirm('已有同名原料「' + name + '」，还要继续新增吗？')) return false;
        state.data.materials.push({ id: uid('m'), name: name, unit: unit });
        state.data.demo = false; save(); close(); refreshCatalog(); toast('已添加原料');
        return true;
      }
    });
  }


  function editMaterial(materialId) {
    var m = state.data.materials.find(function (x) { return x.id === materialId; });
    if (!m) return;
    openEditor({
      title: '修改原料',
      fields: [{ name: 'name', label: '原料名称', value: m.name }, { name: 'unit', label: '单位', value: m.unit }],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var unit = String(v.unit || '').trim();
        if (!name) { setError('请输入原料名称'); return false; }
        if (!unit) { setError('请输入单位'); return false; }
        m.name = name; m.unit = unit;
        save(); close(); refreshCatalog(); toast('原料已修改');
        return true;
      }
    });
  }

  function addProcessQuick() {
    openEditor({
      title: '添加工序工价',
      fields: [
        { name: 'name', label: '工序名称', value: '' },
        { name: 'price', label: '每件工价（元）', value: '', type: 'number', min: '0.001', step: '0.001' }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var price = Number(v.price);
        if (!name) { setError('请输入工序名称'); return false; }
        if (!(price > 0)) { setError('工价要大于 0'); return false; }
        if ((state.data.processes || []).some(function (p) { return p.name === name; }) && !confirm('已有同名工序，还要继续添加吗？')) return false;
        state.data.processes = state.data.processes || [];
        state.data.processes.push({ id: uid('pr'), name: name, price: price });
        state.data.demo = false;
        save(); close(); renderWorkers(); toast('已添加工序工价：' + name + ' ' + rateMoney(price) + ' / 件');
        return true;
      }
    });
  }

  function addWorkerQuick() {
    var defaultFactory = state.factoryId === 'all' ? allowedFactories()[0].id : state.factoryId;
    var factoryOpts = allowedFactories().map(function (f) { return { value: f.id, label: f.name }; });
    openEditor({
      title: '添加员工',
      fields: [
        { name: 'name', label: '员工姓名', value: '' },
        { name: 'factoryId', label: '属于哪个厂', type: 'select', value: defaultFactory, options: factoryOpts }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var factoryId = String(v.factoryId || '');
        if (!name) { setError('请输入员工姓名'); return false; }
        if (!factoryId) { setError('请选择工厂'); return false; }
        if ((state.data.workers || []).some(function (w) { return w.name === name; })) { setError('员工已存在'); return false; }
        state.data.workers = state.data.workers || [];
        state.data.workers.push({ id: uid('emp'), name: name, factoryId: factoryId });
        state.workerName = name;
        state.workerDate = '';
        if (state.factoryId !== 'all' && state.factoryId !== factoryId) state.factoryId = factoryId;
        save(); close(); renderWorkers(); toast('已添加员工：' + name);
        return true;
      }
    });
  }

  function addWorker() {
    var defaultFactory = state.factoryId === 'all' ? allowedFactories()[0].id : state.factoryId;
    openEditor({
      title: '添加员工',
      fields: [
        { name: 'name', label: '员工姓名', value: '' },
        { name: 'factoryId', label: '属于哪个厂', type: 'select', value: defaultFactory, options: allowedFactories().map(function (f) { return { value: f.id, label: f.name }; }) }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var factoryId = String(v.factoryId || '');
        if (!name) { setError('请输入员工姓名'); return false; }
        if (!factoryId) { setError('请选择工厂'); return false; }
        if ((state.data.workers || []).some(function (w) { return w.name === name; })) { setError('员工已存在'); return false; }
        state.data.workers = state.data.workers || [];
        state.data.workers.push({ id: uid('emp'), name: name, factoryId: factoryId });
        save(); close(); refreshCatalog(); toast('已添加员工');
        return true;
      }
    });
  }

  function editWorker(workerId) {
    var w = (state.data.workers || []).find(function (x) { return x.id === workerId; });
    if (!w) return;
    var currentFactory = workerFactoryId(w) || allowedFactories()[0].id;
    var hasWork = state.data.records.some(function (r) {
      if ((r.type === 'work' || r.type === 'wage') && r.worker === w.name) return true;
      return (r.workItems || []).some(function (item) { return item.worker === w.name; });
    });
    openEditor({
      title: '修改员工',
      fields: [
        { name: 'name', label: '员工姓名', value: w.name },
        { name: 'factoryId', label: '属于哪个厂', type: 'select', value: currentFactory, options: allowedFactories().map(function (f) { return { value: f.id, label: f.name }; }) }
      ],
      onSubmit: function (v, setError, close) {
        var name = String(v.name || '').trim();
        var factoryId = String(v.factoryId || '');
        if (!name) { setError('请输入员工姓名'); return false; }
        if (!factoryId) { setError('请选择工厂'); return false; }
        if (name !== w.name && (state.data.workers || []).some(function (x) { return x.id !== w.id && x.name === name; })) { setError('员工已存在'); return false; }
        var oldName = w.name;
        var finish = function (moveHistory) {
          w.name = name;
          w.factoryId = factoryId;
          state.data.records.forEach(function (r) {
            if ((r.type === 'wage' || r.type === 'work') && r.worker === oldName) { r.worker = name; if (moveHistory) r.factoryId = factoryId; }
            var items = r.workItems || [];
            var onlyThisWorker = items.length > 0 && items.every(function (item) { return item.worker === oldName; });
            items.forEach(function (item) { if (item.worker === oldName) item.worker = name; });
            if (moveHistory && onlyThisWorker) r.factoryId = factoryId;
          });
          (state.data.wagePays || []).forEach(function (p) { if (p.worker === oldName) { p.worker = name; if (moveHistory) p.factoryId = factoryId; } });
          if (state.factoryId !== 'all' && state.factoryId !== factoryId) state.factoryId = factoryId;
          save(); refreshCatalog(); toast(moveHistory ? '员工和可转的旧记录已转到' + factoryName(factoryId) : '员工信息已修改');
        };
        if (factoryId !== currentFactory && hasWork) {
          openChoice('员工转厂', '把「' + oldName + '」从 ' + factoryName(currentFactory) + ' 转到 ' + factoryName(factoryId) + '。以前的记录怎么处理？', [
            { label: '只转员工', hint: '旧记录留在原厂，以后记工算新厂', onPick: function () { finish(false); } },
            { label: '连历史一起转', hint: '这个员工的旧记工和发放记录改到新厂', cls: 'is-primary', onPick: function () { finish(true); } },
            { label: '取消转厂', hint: '不改员工和记录', cls: 'is-cancel', onPick: function () {} }
          ]);
        } else {
          finish(false);
        }
        return true;
      }
    });
  }
  function downloadBlob(blob, name) {
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function exportJson() {
    downloadBlob(new Blob([JSON.stringify(backupPayload(), null, 2)], { type: 'application/json' }), '代加工账本-备份-' + today + '.json');
    toast('JSON 备份已导出');
  }
  function importJson() {
    var input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
    input.addEventListener('change', function () {
      var file = input.files && input.files[0]; if (!file) return;
      file.text().then(function (text) {
        try {
          var data = normalize(JSON.parse(text));
          if (!confirm('导入会覆盖当前全部数据，继续？')) return;
          data.rev = uid('rev'); state.data = data; save(); auditAction('导入 JSON 备份', file.name); render(); closeSheet(); toast('导入成功');
        } catch (err) { toast('文件不是有效的代加工备份'); }
      }).catch(function () { toast('读取文件失败'); });
    });
    input.click();
  }
  async function backupNow() {
    if (!window.pcDesktop || !window.pcDesktop.backup) { toast('电脑版才有的本地备份'); return; }
    try {
      var result = await window.pcDesktop.backup(backupPayload());
      if (result && result.ok) toast('已备份：' + result.file);
      else toast('备份失败：' + (result && result.message ? result.message : '未知错误'));
    } catch (err) { toast('备份失败'); }
  }
  async function openBackup() {
    if (!window.pcDesktop || !window.pcDesktop.openBackup) { toast('电脑版才有备份文件夹'); return; }
    await window.pcDesktop.openBackup();
  }
  async function verifyAuditLog() {
    if (!window.pcAuth || !window.pcAuth.verifyAudit) { toast('电脑版才有审计日志'); return; }
    var result = await window.pcAuth.verifyAudit();
    if (result && result.ok) toast('日志链完整：' + result.count + ' 条');
    else toast('日志可能被改过：第 ' + ((result && result.brokenAt) || 0) + ' 条');
  }
  async function savePdf() {
    if (!window.pcDesktop || !window.pcDesktop.savePdf) { toast('只有电脑版可以直接保存 PDF'); return; }
    try {
      var result = await window.pcDesktop.savePdf();
      if (result && result.ok) toast('PDF 已保存：' + result.file);
      else toast('PDF 保存失败：' + (result && result.message ? result.message : '未知错误'));
    } catch (err) { toast('PDF 保存失败'); }
  }
  async function checkUpdate() {
    if (!window.pcDesktop || !window.pcDesktop.checkUpdate) { toast('只有电脑版可以检查更新'); return; }
    var result = await window.pcDesktop.checkUpdate();
    if (result && result.upToDate) toast('已经是最新版本');
    else if (result && result.updating) toast('正在更新，程序会自动重启');
    else if (result && result.message) toast(result.message);
  }
  async function chooseWatchFolder() {
    if (!window.pcDesktop || !window.pcDesktop.chooseWatch) { toast('电脑版才有同步文件夹'); return; }
    var result = await window.pcDesktop.chooseWatch();
    if (result && result.ok) { toast('同步文件夹：' + result.dir); auditAction('修改同步文件夹', result.dir); }
  }
  async function restoreEncryptedBackup() {
    if (!window.pcDesktop || !window.pcDesktop.restoreBackup) { toast('电脑版才有加密备份恢复'); return; }
    if (!confirm('恢复会用备份覆盖当前账本，当前账本会先自动备份。继续？')) return;
    var result = await window.pcDesktop.restoreBackup();
    if (!result || !result.ok) { if (result && !result.cancelled) toast('恢复失败：' + (result.message || '')); return; }
    if (!confirm('确定导入这份备份：' + result.file + '？')) return;
    try {
      if (window.pcDesktop.backup) await window.pcDesktop.backup(state.data);
      state.data = normalize(result.data);
      save();
      auditAction('恢复加密备份', result.file);
      closeSheet(); render(); toast('已恢复');
    } catch (err) { toast('备份格式不正确'); }
  }

  function clearData() {
    if (!confirm('确定清空全部流水？成品、原料和工价会保留。')) return;
    state.data.records = []; state.data.wagePays = []; state.data.demo = false; save(); auditAction('清空流水', ''); closeSheet(); render(); toast('已清空流水');
  }
  function exportExcel() {
    if (!window.XLSXLite) { toast('Excel 组件未加载'); return; }
    var exportRecords = state.factoryId === 'all' ? state.data.records : selectedRecords();
    var exportFactories = state.factoryId === 'all' ? allowedFactories() : allowedFactories().filter(function (f) { return f.id === state.factoryId; });
    var rows = exportFactories.map(function (f) { var s = factoryStats(f.id); return [f.name, s.month.receivable, s.month.received, s.unpaid, s.month.expense, s.month.wage, s.month.gross]; });
    var total = calc(monthRecords(exportRecords));
    rows.push(['合计', total.receivable, total.received, allOutstanding(exportRecords).unpaid, total.expense, total.wage, total.gross]);
    var ledgerRows = [['日期', '工厂', '类型', '货品 / 原料', '数量', '金额', '备注']];
    exportRecords.slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (r) {
      var p = product(r.productId) || material(r.materialId);
      var name = r.type === 'work' ? ((r.processName || '工序') + ' - ' + r.worker) : (p ? p.name : (r.worker ? ('工资-' + r.worker) : (r.category || '')));
      var amt = r.type === 'out' ? outValue(r) : ((r.type === 'receipt' || r.type === 'expense' || r.type === 'wage' || r.type === 'work') ? (r.amount || 0) : '');
      ledgerRows.push([r.date, factoryName(r.factoryId), TYPE[r.type].label, name, r.qty || '', amt, r.note || '']);
    });
    var wageRows = [['工人', '工厂', '日期', '工序', '数量', '单价', '金额']];
    LedgerCore.wageEntries(exportRecords).sort(function (a, b) { return a.date < b.date ? 1 : -1; }).forEach(function (w) {
      wageRows.push([w.worker, factoryName(w.factoryId), w.date, w.processName || '直接填工资', w.qty || '', w.rate || '', w.amount || 0]);
    });
    var client = allOutstanding(exportRecords);
    var clientRows = [['客户', '累计应收', '累计实收', '未收'], [state.data.client || '客户', client.receivable, client.received, client.unpaid]];
    try {
      var bytes = XLSXLite.buildXlsx({ sheets: [
        { name: '四厂汇总', cols: [18, 14, 14, 14, 14, 14, 14], rows: [['厂', '应收', '实收', '未收', '支出', '工资', '赚了']].concat(rows) },
        { name: '流水', cols: [12, 10, 12, 20, 10, 14, 24], rows: ledgerRows },
        { name: '工资明细', cols: [16, 10, 12, 16, 9, 10, 14], rows: wageRows },
        { name: '客户累计', cols: [22, 14, 14, 14], rows: clientRows }
      ] });
      downloadBlob(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), '代加工报表-' + today + '.xlsx');
      toast('Excel 已生成');
    } catch (err) { console.error(err); toast('导出 Excel 失败'); }
  }

  function handleAction(action) {
    if (action === 'add') { if (!canEdit) { toast('当前账号只能查看'); return; } openAddSheet(); }
    else if (action === 'settings') openSettings();
    else if (action === 'close-sheet') closeSheet();
    else if (action === 'add-product') addProduct();
    else if (action === 'edit-client') editClient();
    else if (action === 'add-material') addMaterial();
    else if (action === 'export-json') exportJson();
    else if (action === 'import-json') importJson();
    else if (action === 'clear-data') clearData();
    else if (action === 'logout') authLogout();
    else if (action === 'change-password') openChangePassword();
    else if (action === 'export-excel') exportExcel();
    else if (action === 'add-process') addProcess();
    else if (action === 'batch-work') batchWork();
    else if (action === 'quick-add-process') addProcessQuick();
    else if (action === 'quick-add-worker') addWorkerQuick();
    else if (action === 'open-master') openMaster('workers');
    else if (action === 'check-update') checkUpdate();
    else if (action === 'save-pdf') savePdf();
    else if (action === 'print') window.print();
    else if (action === 'backup-now') backupNow();
    else if (action === 'open-backup') openBackup();
    else if (action === 'open-audit') { if (window.pcAuth && window.pcAuth.openAudit) window.pcAuth.openAudit(); }
    else if (action === 'verify-audit') verifyAuditLog();
    else if (action === 'choose-watch') chooseWatchFolder();
    else if (action === 'restore-backup') restoreEncryptedBackup();
  }
  function openAddSheet() {
    if (!canEdit) { toast('当前账号只能查看'); return; }
    var items = [
      ['materialIn', '入库', '客户来料进厂'], ['finishedIn', '成品', '加工完成入库'], ['out', '出库', '成品交给客户，产生应收'],
      ['receipt', '客户实收', '收到加工费'], ['expense', '支出', '水电、辅料、运费'], ['wage', '直接填工资', '不按工序，直接填金额']
    ];
    openSheet('<div class="sheet-head"><h2>记一笔</h2></div><div class="action-list">' +
      items.map(function (x) { return '<button data-add-type="' + x[0] + '"><span>' + esc(TYPE[x[0]].icon) + '</span><div><b>' + esc(x[1]) + '</b><div class="form-hint" style="margin:2px 0 0">' + esc(x[2]) + '</div></div></button>'; }).join('') + '</div>');
  }

  var monthViewYear = Number(thisMonth.slice(0, 4));
  function shiftMonthString(ym, delta) {
    var y = Number(ym.slice(0, 4)), m = Number(ym.slice(5, 7)) + delta;
    while (m < 1) { m += 12; y -= 1; }
    while (m > 12) { m -= 12; y += 1; }
    return y + '-' + pad(m);
  }
  function closeMonthPopover() {
    var pop = document.getElementById('month-popover');
    var trigger = document.getElementById('month-trigger');
    if (pop) pop.classList.remove('is-open');
    if (trigger) trigger.setAttribute('aria-expanded', 'false');
  }
  function renderMonthPopover() {
    var pop = document.getElementById('month-popover');
    if (!pop) return;
    var currentYear = Number(thisMonth.slice(0, 4));
    var year = monthViewYear || Number(state.yearMonth.slice(0, 4));
    var yearLabel = document.getElementById('month-pop-year');
    var grid = document.getElementById('month-pop-grid');
    if (yearLabel) yearLabel.textContent = year + '年';
    if (grid) {
      var html = '';
      for (var m = 1; m <= 12; m++) {
        var ym = year + '-' + pad(m);
        var disabled = ym > thisMonth;
        var selected = ym === state.yearMonth;
        html += '<button type="button" class="month-pick' + (selected ? ' selected' : '') + (ym === thisMonth ? ' is-this-month' : '') + '" data-month-pick="' + ym + '"' + (disabled ? ' disabled' : '') + ' aria-pressed="' + (selected ? 'true' : 'false') + '">' + m + '月</button>';
      }
      grid.innerHTML = html;
    }
    var nextYear = pop.querySelector('[data-month-year="1"]');
    if (nextYear) nextYear.disabled = year >= currentYear;
    var prevYear = pop.querySelector('[data-month-year="-1"]');
    if (prevYear) prevYear.disabled = year <= 2000;
  }
  function selectMonth(ym) {
    if (!ym) return;
    var picker = document.getElementById('month-picker');
    if (!picker) return;
    picker.value = ym;
    picker.dispatchEvent(new Event('change', { bubbles: true }));
    closeMonthPopover();
    var trigger = document.getElementById('month-trigger');
    if (trigger && document.activeElement !== trigger) trigger.focus();
  }
  var monthPicker = document.getElementById('month-picker');
  if (monthPicker) {
    monthPicker.max = thisMonth;
    monthPicker.addEventListener('change', function () {
      if (!monthPicker.value) { monthPicker.value = state.yearMonth; return; }
      state.yearMonth = monthPicker.value;
      state.workerDate = '';
      state.ledgerDate = '';
      render();
    });
  }
  var monthTrigger = document.getElementById('month-trigger');
  var monthPopover = document.getElementById('month-popover');
  if (monthPicker && monthTrigger && monthPopover) {
    monthTrigger.addEventListener('click', function (event) {
      event.stopPropagation();
      var open = !monthPopover.classList.contains('is-open');
      if (open) { monthViewYear = Number(state.yearMonth.slice(0, 4)); renderMonthPopover(); }
      monthPopover.classList.toggle('is-open', open);
      monthTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    var prevMonthBtn = document.getElementById('month-prev');
    var nextMonthBtn = document.getElementById('month-next');
    if (prevMonthBtn) prevMonthBtn.addEventListener('click', function () { selectMonth(shiftMonthString(state.yearMonth, -1)); });
    if (nextMonthBtn) nextMonthBtn.addEventListener('click', function () { if (state.yearMonth < thisMonth) selectMonth(shiftMonthString(state.yearMonth, 1)); });
    var thisMonthBtn = document.getElementById('month-this-month');
    if (thisMonthBtn) thisMonthBtn.addEventListener('click', function () { selectMonth(thisMonth); });
    monthPopover.addEventListener('click', function (event) {
      var yearBtn = event.target.closest('[data-month-year]');
      if (yearBtn) {
        var nextYear = (monthViewYear || Number(state.yearMonth.slice(0, 4))) + (Number(yearBtn.dataset.monthYear) || 0);
        var currentYear = Number(thisMonth.slice(0, 4));
        if (nextYear >= 2000 && nextYear <= currentYear) { monthViewYear = nextYear; renderMonthPopover(); }
        return;
      }
      var pick = event.target.closest('[data-month-pick]');
      if (pick && !pick.disabled) selectMonth(pick.dataset.monthPick);
    });
    document.addEventListener('click', function (event) {
      if (monthPopover.classList.contains('is-open') && !event.target.closest('#month-controls')) closeMonthPopover();
    });
    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && monthPopover.classList.contains('is-open')) { closeMonthPopover(); monthTrigger.focus(); }
    });
  }

  document.addEventListener('change', function (event) {
    if (event.target && event.target.id === 'worker-date') {
      state.workerDate = event.target.value || '';
      if (state.tab === 'workers') renderWorkers();
    }
    if (event.target && event.target.id === 'ledger-date') {
      state.ledgerDate = event.target.value || '';
      if (state.ledgerDate) state.yearMonth = state.ledgerDate.slice(0, 7);
      if (state.tab === 'ledger') render();
    }
  });

  document.addEventListener('input', function (event) {
    if (event.target && event.target.id === 'ledger-search') {
      state.ledgerSearch = event.target.value;
      if (state.tab === 'ledger') {
        renderLedger();
        var el = document.getElementById('ledger-search');
        if (el) { el.focus(); var len = el.value.length; el.setSelectionRange(len, len); }
      }
    }
  });

  document.addEventListener('click', function (event) {
    var navToggle = event.target.closest('[data-nav-toggle]'); if (navToggle) { var tf = navToggle.dataset.navToggle; state.openFolder = state.openFolder === tf ? '' : tf; nav(); return; }
    var navSub = event.target.closest('[data-nav-sub]'); if (navSub) { runNavSub(navSub.dataset.navSub); return; }
    var homeType = event.target.closest('[data-home-type]'); if (homeType) { state.overviewType = homeType.dataset.homeType; state.tab = 'overview'; state.openFolder = 'stock'; state.subFocus = ''; render(); return; }
    var tab = event.target.closest('[data-tab]'); if (tab) { state.tab = tab.dataset.tab; state.subFocus = ''; state.openFolder = state.tab === 'overview' ? 'stock' : state.tab; render(); return; }
    var workerBtn = event.target.closest('[data-worker-name]'); if (workerBtn) { state.workerName = workerBtn.dataset.workerName; renderWorkers(); return; }
    var workerDateBtn = event.target.closest('[data-worker-date]'); if (workerDateBtn) { state.workerDate = workerDateBtn.dataset.workerDate || ''; renderWorkers(); return; }
    var ledgerDateBtn = event.target.closest('[data-ledger-date]'); if (ledgerDateBtn) { state.ledgerDate = ledgerDateBtn.dataset.ledgerDate || ''; if (state.tab === 'ledger') render(); return; }
    var factory = event.target.closest('[data-factory]'); if (factory) { state.factoryId = factory.dataset.factory; state.subFocus = ''; render(); return; }
    var filter = event.target.closest('[data-filter]'); if (filter) { state.filter = filter.dataset.filter; state.subFocus = ''; render(); return; }
    var add = event.target.closest('[data-add-type]'); if (add) { openForm(add.dataset.addType); return; }
    var addItem = event.target.closest('[data-add-item]'); if (addItem) { addItemFromForm(addItem.dataset.addItem, addItem); return; }
    var masterTab = event.target.closest('[data-master-tab]'); if (masterTab) { openMaster(masterTab.dataset.masterTab); return; }
    var masterAdd = event.target.closest('[data-master-add]'); if (masterAdd) { if (masterAdd.dataset.masterAdd === 'materials') addMaterial(); else if (masterAdd.dataset.masterAdd === 'processes') addProcess(); else if (masterAdd.dataset.masterAdd === 'products') addProduct(); else if (masterAdd.dataset.masterAdd === 'workers') addWorker(); return; }
    var deleteMasterBtn = event.target.closest('[data-delete-master]'); if (deleteMasterBtn) { deleteMaster(deleteMasterBtn.dataset.deleteMaster, deleteMasterBtn.dataset.masterId); return; }
    var removeMaterialBtn = event.target.closest('[data-remove-material]'); if (removeMaterialBtn) { removeMaterialFromForm(removeMaterialBtn); return; }
    var deleteMaterialBtn = event.target.closest('[data-delete-material]'); if (deleteMaterialBtn) { deleteMaster('material', deleteMaterialBtn.dataset.deleteMaterial); return; }
    var restoreMaterialBtn = event.target.closest('[data-restore-material]'); if (restoreMaterialBtn) { restoreMaterial(restoreMaterialBtn.dataset.restoreMaterial); return; }
    var viewWorkerBtn = event.target.closest('[data-view-worker]'); if (viewWorkerBtn) { openWorker(viewWorkerBtn.dataset.viewWorker); return; }
    var addWorkForBtn = event.target.closest('[data-add-work-for]'); if (addWorkForBtn) { addWorkFor(addWorkForBtn.dataset.addWorkFor); return; }
    var directWageBtn = event.target.closest('[data-direct-wage-for]'); if (directWageBtn) { openDirectWage(directWageBtn.dataset.directWageFor); return; }
    var copyLastBtn = event.target.closest('[data-copy-last-work]'); if (copyLastBtn) { copyLastWork(copyLastBtn.dataset.copyLastWork); return; }
    var payWageBtn = event.target.closest('[data-pay-wage-for]'); if (payWageBtn) { payWage(payWageBtn.dataset.payWageFor); return; }
    var deletePayBtn = event.target.closest('[data-delete-wage-pay]'); if (deletePayBtn) { deleteWagePay(deletePayBtn.dataset.deleteWagePay); return; }
    var printSlipBtn = event.target.closest('[data-print-wage-slip]'); if (printSlipBtn) { printWageSlip(printSlipBtn.dataset.printWageSlip); return; }
    var exportSlipBtn = event.target.closest('[data-export-wage-slip]'); if (exportSlipBtn) { exportWageSlip(exportSlipBtn.dataset.exportWageSlip); return; }
    var editWorkBtn = event.target.closest('[data-edit-work]'); if (editWorkBtn) { editWorkerWork(editWorkBtn.dataset.editWork, editWorkBtn.dataset.workItem || ''); return; }
    var delWorkerWorkBtn = event.target.closest('[data-delete-worker-work]'); if (delWorkerWorkBtn) { deleteWorkerWork(delWorkerWorkBtn.dataset.deleteWorkerWork, delWorkerWorkBtn.dataset.workItem || ''); return; }
    var editMaterialBtn = event.target.closest('[data-edit-material]'); if (editMaterialBtn) { editMaterial(editMaterialBtn.dataset.editMaterial); return; }
    var editWorkerBtn = event.target.closest('[data-edit-worker]'); if (editWorkerBtn) { editWorker(editWorkerBtn.dataset.editWorker); return; }
    var editFactoryBtn = event.target.closest('[data-edit-factory]'); if (editFactoryBtn) { editFactoryName(editFactoryBtn.dataset.editFactory); return; }
    var editProductBtn = event.target.closest('[data-edit-product]'); if (editProductBtn) { editProduct(editProductBtn.dataset.editProduct); return; }
    var editProcessBtn = event.target.closest('[data-edit-process]'); if (editProcessBtn) { editProcess(editProcessBtn.dataset.editProcess); return; }
    var addWork = event.target.closest('[data-add-work]'); if (addWork) { addWorkItem(addWork.dataset.addWork); return; }
    var record = event.target.closest('[data-record]'); if (record) { openRecord(record.dataset.record); return; }
    var delWork = event.target.closest('[data-delete-work]');
    if (delWork) {
      if (!confirm('删除这条工序记录？')) return;
      var recId = delWork.dataset.workRecord;
      var rec = state.data.records.find(function (x) { return x.id === recId; });
      if (!rec) return;
      rec.workItems = (rec.workItems || []).filter(function (w) { return w.id !== delWork.dataset.deleteWork; });
      save(); auditAction('删除工序记录', delWork.dataset.deleteWork); openRecord(recId); render(); toast('已删除工序记录');
      return;
    }
    var del = event.target.closest('[data-delete-record]');
    if (del) {
      if (!canEdit) { toast('当前账号只能查看'); return; }
      if (!confirm('确定删除这笔记录？')) return;
      state.data.records = state.data.records.filter(function (r) { return r.id !== del.dataset.deleteRecord; });
      state.data.demo = false; save(); auditAction('删除记录', del.dataset.deleteRecord); closeSheet(); render(); toast('已删除'); return;
    }
    var action = event.target.closest('[data-action]'); if (action) { handleAction(action.dataset.action); }
  });

  document.addEventListener('keydown', function (event) {
    var tag = (event.target && event.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
    if (!event.ctrlKey && !event.metaKey) return;
    var key = String(event.key || '').toLowerCase();
    if (key === 'n') { event.preventDefault(); openAddSheet(); }
    else if (key === 'p') { event.preventDefault(); window.print(); }
    else if (key === '1') { event.preventDefault(); state.tab = 'home'; render(); }
    else if (key === '2') { event.preventDefault(); state.tab = 'ledger'; render(); }
    else if (key === '3') { event.preventDefault(); state.tab = 'stock'; render(); }
    else if (key === '4') { event.preventDefault(); state.tab = 'report'; render(); }
    else if (key === '5') { event.preventDefault(); state.tab = 'workers'; render(); }
  });

  if (window.pcDesktop && window.pcDesktop.onIncoming) {
    window.pcDesktop.onIncoming(function (payload) {
      if (!isAdmin || !payload || !payload.data) return;
      if (!confirm('在同步文件夹发现新备份：' + (payload.file || '') + '\n\n要导入并覆盖当前账本吗？')) return;
      try {
        if (window.pcDesktop.backup) window.pcDesktop.backup(state.data);
        state.data = normalize(payload.data);
        save();
        auditAction('导入同步备份', payload.archive || payload.file || '');
        render();
        toast('已导入并留档');
      } catch (err) { toast('备份文件无效'); }
    });
  }


  var AUTH_USERS_KEY = 'factory-contract-auth-users-v1';
  var authSetupMode = false;
  var appStarted = false;

  function authValidUsers(list) {
    return (Array.isArray(list) ? list : []).filter(function (u) {
      return u && typeof u.username === 'string' && u.username.trim() && typeof u.salt === 'string' && typeof u.passwordHash === 'string';
    });
  }
  function authLoadUsers() {
    try { if (window.pcAuth && window.pcAuth.loadUsers) return authValidUsers(window.pcAuth.loadUsers()); } catch (err) {}
    try { return authValidUsers(JSON.parse(localStorage.getItem(AUTH_USERS_KEY) || '[]')); } catch (err) { return []; }
  }
  function authSaveUsers(users) {
    var saved = false;
    try { if (window.pcAuth && window.pcAuth.saveUsers) saved = window.pcAuth.saveUsers(users) !== false; } catch (err) {}
    if (!saved) { try { localStorage.setItem(AUTH_USERS_KEY, JSON.stringify(users)); saved = true; } catch (err) {} }
    return saved;
  }
  function authSaltHex() {
    var bytes = new Uint8Array(16); crypto.getRandomValues(bytes);
    return Array.prototype.map.call(bytes, function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
  }
  function authHashHex(text) {
    return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)).then(function (buf) {
      return Array.prototype.map.call(new Uint8Array(buf), function (b) { return ('0' + b.toString(16)).slice(-2); }).join('');
    });
  }
  function authSetError(message) { var el = document.getElementById('auth-error'); if (el) el.textContent = message || ''; }

  function authLogout() { closeSheet(); showAuthGate(); }

  function fitAuthWindow() {
    try {
      if (window.pcAuth && window.pcAuth.setWindowMode) window.pcAuth.setWindowMode('login', 430, 541);
    } catch (err) {}
  }

  function showAuthGate() {
    var users = authLoadUsers();
    authSetupMode = users.length === 0;
    document.body.classList.add('auth-pending');
    var layer = document.getElementById('auth-layer');
    layer.hidden = false;
    document.getElementById('auth-title').textContent = authSetupMode ? '设置登录账号' : '登录厂记';
    document.getElementById('auth-sub').textContent = authSetupMode ? '第一次使用，先给这台电脑设个登录账号。' : '输入用户名和密码，继续今天的账。';
    document.getElementById('auth-confirm-field').hidden = !authSetupMode;
    var authSubmitLabel = document.getElementById('auth-submit-label');
    if (authSubmitLabel) authSubmitLabel.textContent = authSetupMode ? '保存并进入账本' : '进入账本';
    document.getElementById('auth-hint').textContent = authSetupMode ? '账号和密码只保存在这台电脑上。' : '密码输错可以继续重试，不限次数。';
    authSetError('');
    var form = document.getElementById('auth-form');
    form.reset();
    form.onsubmit = function (event) { event.preventDefault(); authSubmit(); };
    form.oninput = function () { authSetError(''); };
    fitAuthWindow();
    setTimeout(function () { var u = document.getElementById('auth-username'); if (u) u.focus(); }, 50);
  }

  async function authSubmit() {
    var username = String(document.getElementById('auth-username').value || '').trim();
    var password = document.getElementById('auth-password').value;
    var users = authLoadUsers();
    if (authSetupMode) {
      var confirmPw = document.getElementById('auth-confirm').value;
      if (!username) { authSetError('请输入用户名'); return; }
      if (!password) { authSetError('请输入密码'); return; }
      if (password !== confirmPw) { authSetError('两次输入的密码不一致'); return; }
      if (users.some(function (u) { return u.username === username; })) { authSetError('这个用户名已经存在'); return; }
      try {
        var salt = authSaltHex();
        var hash = await authHashHex(salt + '|' + password);
        users.push({ username: username, salt: salt, passwordHash: hash, createdAt: new Date().toISOString() });
        if (!authSaveUsers(users)) { authSetError('保存登录账号失败，请重试'); return; }
      } catch (err) { authSetError('设置登录账号失败：' + (err && err.message || err)); return; }
      authEnter(username);
      return;
    }
    if (!username) { authSetError('请输入用户名'); return; }
    if (!password) { authSetError('请输入密码'); return; }
    var user = users.find(function (u) { return u.username === username; });
    if (!user) { authSetError('用户名或密码错误，请重试。'); document.getElementById('auth-password').value = ''; document.getElementById('auth-password').focus(); return; }
    try {
      var attempt = await authHashHex(user.salt + '|' + password);
      if (attempt !== user.passwordHash) { authSetError('密码错误，请重试（不限次数）。'); document.getElementById('auth-password').value = ''; document.getElementById('auth-password').focus(); return; }
    } catch (err) { authSetError('登录失败：' + (err && err.message || err)); return; }
    authEnter(user.username);
  }

  function authEnter(username) {
    window.__authUser = username;
    document.getElementById('auth-password').value = '';
    document.getElementById('auth-confirm').value = '';
    document.getElementById('auth-layer').hidden = true;
    document.body.classList.remove('auth-pending');
    try { if (window.pcAuth && window.pcAuth.setWindowMode) window.pcAuth.setWindowMode('app'); } catch (err) {}
    startApp();
  }

  function openChangePassword() {
    var username = window.__authUser || '';
    if (!username) { toast('请先登录'); return; }
    openEditor({
      title: '修改登录密码 · ' + username,
      fields: [
        { name: 'current', label: '当前密码', type: 'password', value: '' },
        { name: 'next', label: '新密码', type: 'password', value: '' },
        { name: 'confirm', label: '确认新密码', type: 'password', value: '' }
      ],
      onSubmit: async function (v, setError, close) {
        var users = authLoadUsers();
        var user = users.find(function (u) { return u.username === username; });
        if (!user) { setError('当前登录账号不存在，请重新登录'); return false; }
        var current = String(v.current || '');
        var next = String(v.next || '');
        var again = String(v.confirm || '');
        if (!current) { setError('请输入当前密码'); return false; }
        if (!next) { setError('请输入新密码'); return false; }
        if (next !== again) { setError('两次输入的新密码不一致'); return false; }
        try {
          var attempt = await authHashHex(user.salt + '|' + current);
          if (attempt !== user.passwordHash) { setError('当前密码错误，请重试'); return false; }
          var salt = authSaltHex();
          user.salt = salt;
          user.passwordHash = await authHashHex(salt + '|' + next);
          user.passwordUpdatedAt = new Date().toISOString();
          if (!authSaveUsers(users)) { setError('保存新密码失败，请重试'); return false; }
        } catch (err) { setError('修改密码失败：' + (err && err.message || err)); return false; }
        toast('登录密码已修改，下次打开请用新密码');
        return true;
      }
    });
  }

  function startApp() {
    if (appStarted) return;
    appStarted = true;
    setupUpdateProgress();
    state.data = load();
    if (!state.data) { showDataReadFailure(); return; }
    if (state.data.demo && !window.__loadedExistingData) save();
    render();
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  function setupUpdateProgress() {
    if (!window.pcDesktop || !window.pcDesktop.onUpdateProgress) return;
    window.pcDesktop.onUpdateProgress(function (data) {
      data = data || {};
      var layer = document.getElementById('update-progress-layer');
      if (!layer) {
        layer = document.createElement('div');
        layer.id = 'update-progress-layer';
        layer.className = 'update-progress-layer';
        layer.innerHTML = '<div class="update-progress-card"><button type="button" class="update-progress-close" aria-label="关闭">×</button><h2 id="update-progress-title">正在更新</h2><div class="update-progress-track"><i id="update-progress-bar"></i></div><p id="update-progress-text"></p></div>';
        document.body.appendChild(layer);
        layer.querySelector('.update-progress-close').addEventListener('click', function () { layer.remove(); });
      }
      var title = layer.querySelector('#update-progress-title');
      var bar = layer.querySelector('#update-progress-bar');
      var text = layer.querySelector('#update-progress-text');
      if (data.phase === 'error') {
        layer.classList.add('is-error');
        title.textContent = '更新失败';
        bar.style.width = '100%';
        text.textContent = data.message || '请稍后再试';
        return;
      }
      layer.classList.remove('is-error');
      if (data.phase === 'downloading') {
        var p = Math.max(0, Math.min(99, Number(data.percent) || 0));
        title.textContent = '正在下载新版本';
        bar.style.width = p + '%';
        text.textContent = data.total ? ('已下载 ' + p + '% · ' + Math.round((Number(data.received) || 0) / 1024) + ' KB / ' + Math.round(data.total / 1024) + ' KB') : ('已下载 ' + Math.round((Number(data.received) || 0) / 1024) + ' KB');
      } else if (data.phase === 'verifying') {
        title.textContent = '正在校验更新包';
        bar.style.width = '100%';
        text.textContent = '校验文件完整性';
      } else if (data.phase === 'applying') {
        title.textContent = '正在更新程序';
        bar.style.width = '100%';
        text.textContent = '马上会自动重新打开';
      } else if (data.phase === 'restarting') {
        title.textContent = '更新完成';
        bar.style.width = '100%';
        text.textContent = '正在重新打开…';
      }
    });
  }

  document.body.classList.add('auth-pending');
  showAuthGate();
})();
