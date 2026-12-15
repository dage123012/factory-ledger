(function () {
  'use strict';
  var $ = function (s) { return document.querySelector(s); };
  var pad = function (n) { return String(n).padStart(2, '0'); };
  var now = new Date();
  var month = now.getFullYear() + '-' + pad(now.getMonth() + 1);
  var today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); };
  var money = function (n) { return '¥' + (Number(n) || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var state = { data: null, factoryId: 'all' };

  function demo() {
    var d = function (n) { var x = new Date(now); x.setDate(x.getDate() - n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };
    return {
      factories: [{ id: 'f1', name: '一厂' }, { id: 'f2', name: '二厂' }, { id: 'f3', name: '三厂' }, { id: 'f4', name: '四厂' }],
      products: [{ id: 'p1', name: '户外单椅', price: 80 }, { id: 'p2', name: '双人秋千', price: 150 }, { id: 'p3', name: '户外长凳', price: 120 }, { id: 'p4', name: '折叠桌', price: 90 }],
      records: [
        { id: 'a1', factoryId: 'f1', type: 'out', date: d(3), productId: 'p1', qty: 10, price: 80, amount: 800, client: '森屿家居' },
        { id: 'a2', factoryId: 'f1', type: 'receipt', date: d(2), amount: 800, client: '森屿家居' },
        { id: 'a3', factoryId: 'f1', type: 'expense', date: d(2), amount: 200, category: '辅料' },
        { id: 'a4', factoryId: 'f1', type: 'wage', date: month + '-01', month: month, amount: 300 },
        { id: 'a5', factoryId: 'f2', type: 'out', date: d(4), productId: 'p2', qty: 4, price: 150, amount: 600, client: '云栖民宿' },
        { id: 'a6', factoryId: 'f2', type: 'receipt', date: d(2), amount: 300, client: '云栖民宿' },
        { id: 'a7', factoryId: 'f2', type: 'expense', date: d(3), amount: 100, category: '运费' },
        { id: 'a8', factoryId: 'f2', type: 'wage', date: month + '-01', month: month, amount: 350 },
        { id: 'a9', factoryId: 'f3', type: 'out', date: d(2), productId: 'p3', qty: 8, price: 120, amount: 960, client: '山隐营地' },
        { id: 'a10', factoryId: 'f3', type: 'receipt', date: d(1), amount: 960, client: '山隐营地' },
        { id: 'a11', factoryId: 'f3', type: 'wage', date: month + '-01', month: month, amount: 300 },
        { id: 'a12', factoryId: 'f4', type: 'out', date: d(1), productId: 'p4', qty: 6, price: 90, amount: 540, client: '木白家居' },
        { id: 'a13', factoryId: 'f4', type: 'wage', date: month + '-01', month: month, amount: 250 }
      ]
    };
  }

  function calc(data, fid) {
    var recs = data.records.filter(function (r) { return fid === 'all' || r.factoryId === fid; });
    var cur = recs.filter(function (r) { return String(r.date || '').slice(0, 7) === month; });
    var m = { receivable: 0, received: 0, expense: 0, wage: 0, gross: 0 };
    var all = { receivable: 0, received: 0 };
    recs.forEach(function (r) {
      if (r.type === 'out') { all.receivable += Number(r.amount) || 0; }
      if (r.type === 'receipt') { all.received += Number(r.amount) || 0; }
    });
    cur.forEach(function (r) {
      if (r.type === 'out') m.receivable += Number(r.amount) || 0;
      if (r.type === 'receipt') m.received += Number(r.amount) || 0;
      if (r.type === 'expense') m.expense += Number(r.amount) || 0;
      if (r.type === 'wage') { m.expense += Number(r.amount) || 0; m.wage += Number(r.amount) || 0; }
    });
    m.gross = m.receivable - m.expense;
    m.unpaid = all.receivable - all.received;
    return m;
  }

  function render() {
    var data = state.data;
    if (!data) {
      $('#source-status').textContent = '等待手机备份';
      $('#kpis').innerHTML = '<div class="empty" style="grid-column:1/-1">还没有数据。把手机导出的 JSON 保存到 文档\\厂记同步。</div>';
      $('#factory-body').innerHTML = ''; $('#client-body').innerHTML = '';
      return;
    }
    var current = calc(data, state.factoryId);
    var fRow = '<button class="factory-chip ' + (state.factoryId === 'all' ? 'active' : '') + '" data-factory="all">全部</button>' + data.factories.map(function (f) { return '<button class="factory-chip ' + (state.factoryId === f.id ? 'active' : '') + '" data-factory="' + esc(f.id) + '">' + esc(f.name) + '</button>'; }).join('');
    $('#factory-row').innerHTML = fRow;
    $('#kpis').innerHTML = [
      ['本月应收', current.receivable, 'green'], ['本月实收', current.received, ''], ['累计未收', current.unpaid, 'red'],
      ['本月支出', current.expense, 'gold'], ['其中工资', current.wage, ''], ['估算毛利', current.gross, current.gross < 0 ? 'red' : 'green']
    ].map(function (x) { return '<div class="kpi ' + x[2] + '"><span>' + x[0] + '</span><strong>' + esc(money(x[1])) + '</strong></div>'; }).join('');

    var rows = data.factories.map(function (f) {
      var s = calc(data, f.id);
      return '<tr><td>' + esc(f.name) + '</td><td class="num">' + esc(money(s.receivable)) + '</td><td class="num">' + esc(money(s.received)) + '</td><td class="num ' + (s.unpaid > 0 ? 'neg' : '') + '">' + esc(money(s.unpaid)) + '</td><td class="num">' + esc(money(s.expense)) + '</td><td class="num">' + esc(money(s.wage)) + '</td><td class="num ' + (s.gross < 0 ? 'neg' : 'pos') + '">' + esc(money(s.gross)) + '</td></tr>';
    }).join('');
    var t = calc(data, 'all');
    rows += '<tr><td><b>合计</b></td><td class="num"><b>' + esc(money(t.receivable)) + '</b></td><td class="num"><b>' + esc(money(t.received)) + '</b></td><td class="num"><b>' + esc(money(t.unpaid)) + '</b></td><td class="num"><b>' + esc(money(t.expense)) + '</b></td><td class="num"><b>' + esc(money(t.wage)) + '</b></td><td class="num"><b>' + esc(money(t.gross)) + '</b></td></tr>';
    $('#factory-body').innerHTML = rows;

    var map = {};
    data.records.filter(function (r) { return state.factoryId === 'all' || r.factoryId === state.factoryId; }).forEach(function (r) {
      var c = r.client || '未填客户';
      if (!map[c]) map[c] = { receivable: 0, received: 0 };
      if (r.type === 'out') map[c].receivable += Number(r.amount) || 0;
      if (r.type === 'receipt') map[c].received += Number(r.amount) || 0;
    });
    var clients = Object.keys(map).map(function (k) { return { name: k, receivable: map[k].receivable, received: map[k].received }; }).filter(function (c) { return Math.abs(c.receivable) > 0.005 || Math.abs(c.received) > 0.005; }).sort(function (a, b) { return (b.receivable - b.received) - (a.receivable - a.received); });
    $('#client-body').innerHTML = clients.length ? clients.map(function (c) { return '<tr><td>' + esc(c.name) + '</td><td class="num">' + esc(money(c.receivable)) + '</td><td class="num">' + esc(money(c.received)) + '</td><td class="num ' + (c.receivable - c.received > 0 ? 'neg' : '') + '">' + esc(money(c.receivable - c.received)) + '</td></tr>'; }).join('') : '<tr><td colspan="4" class="empty">还没有客户未收</td></tr>';
  }

  async function load() {
    if (window.pcViewer) {
      try {
        var snap = await window.pcViewer.getSnapshot();
        state.data = snap && snap.data ? snap.data : null;
        if (!state.data) { $('#source-status').textContent = '等待手机备份'; render(); return; }
        $('#source-status').textContent = '手机备份已载入';
      } catch (err) { state.data = null; }
    } else {
      state.data = demo();
      $('#source-status').textContent = '演示数据';
    }
    render();
  }

  document.addEventListener('click', function (event) {
    var f = event.target.closest('[data-factory]');
    if (f) { state.factoryId = f.dataset.factory; render(); return; }
    var action = event.target.closest('[data-action]');
    if (action && action.dataset.action === 'open-watch' && window.pcDesktop) window.pcDesktop.openFolder('watch');
  });

  $('#today-label').textContent = now.toLocaleDateString('zh-CN', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' });
  load();
})();
