/* 厂记 · 车间记工 —— 纯数据逻辑（页面与测试共用） */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WorkCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var VERSION = 1;
  var WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  function pad(n) { return String(n).padStart(2, '0'); }
  function uid(prefix) { return (prefix || 'x') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function dateKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function parseDate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    var d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    if (d.getFullYear() !== Number(m[1]) || d.getMonth() !== Number(m[2]) - 1 || d.getDate() !== Number(m[3])) return null;
    return d;
  }
  function isDateKey(s) { return !!parseDate(s); }
  function addDays(s, n) {
    var d = parseDate(s);
    if (!d) return '';
    d.setDate(d.getDate() + n);
    return dateKey(d);
  }
  function monthKey(s) { return String(s || '').slice(0, 7); }
  function monthOfDate(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1); }
  function monthLabel(m) { return String(m).slice(0, 4) + '年' + Number(String(m).slice(5, 7)) + '月'; }
  function dateLabel(s) { var d = parseDate(s); return d ? (d.getMonth() + 1) + '月' + d.getDate() + '日' : String(s || ''); }
  function shortDate(s) { var d = parseDate(s); return d ? pad(d.getMonth() + 1) + '-' + pad(d.getDate()) : String(s || ''); }
  function weekday(s) { var d = parseDate(s); return d ? WEEKDAYS[d.getDay()] : ''; }
  function fullDateLabel(s) { var d = parseDate(s); return d ? d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEKDAYS[d.getDay()] : String(s || ''); }
  function shiftMonth(m, delta) {
    var y = Number(String(m).slice(0, 4));
    var mm = Number(String(m).slice(5, 7)) + delta;
    while (mm < 1) { mm += 12; y -= 1; }
    while (mm > 12) { mm -= 12; y += 1; }
    return y + '-' + pad(mm);
  }
  function roundMoney(n) { return Math.round(((Number(n) || 0) * 100) + 1e-7) / 100; }
  function yuan(n) { return '¥' + roundMoney(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function intNum(n) { return Math.round(Number(n) || 0).toLocaleString('zh-CN'); }

  function makeSeed(now) {
    now = now || new Date();
    var today = dateKey(now);
    var ym = monthOfDate(now);
    var day = now.getDate();
    var workers = [
      { id: 'w1', name: '张三', team: '木工组', active: true },
      { id: 'w2', name: '李四', team: '焊接组', active: true },
      { id: 'w3', name: '王五', team: '编绳组', active: true },
      { id: 'w4', name: '赵六', team: '包装组', active: true },
      { id: 'w5', name: '陈师傅', team: '喷涂组', active: true },
      { id: 'w6', name: '周姐', team: '组装组', active: true }
    ];
    var processes = [
      { id: 'p1', name: '下料', rate: 0.8, active: true },
      { id: 'p2', name: '钻孔', rate: 0.5, active: true },
      { id: 'p3', name: '焊接', rate: 2.5, active: true },
      { id: 'p4', name: '打磨', rate: 1.2, active: true },
      { id: 'p5', name: '喷涂', rate: 1.8, active: true },
      { id: 'p6', name: '编绳', rate: 1.5, active: true },
      { id: 'p7', name: '组装', rate: 2, active: true },
      { id: 'p8', name: '包装', rate: 0.6, active: true }
    ];
    var plan = [
      [1, 'w1', 'p1', 160], [1, 'w2', 'p2', 150], [1, 'w3', 'p6', 36], [1, 'w4', 'p8', 48],
      [2, 'w1', 'p1', 180], [2, 'w2', 'p3', 80], [2, 'w3', 'p6', 42], [2, 'w5', 'p5', 70],
      [3, 'w4', 'p7', 40], [3, 'w6', 'p8', 60], [3, 'w2', 'p2', 160], [3, 'w1', 'p4', 90],
      [4, 'w3', 'p6', 48], [4, 'w5', 'p5', 86], [4, 'w4', 'p8', 72], [4, 'w1', 'p1', 200],
      [5, 'w2', 'p3', 92], [5, 'w6', 'p7', 52], [5, 'w1', 'p4', 110], [5, 'w5', 'p5', 60],
      [8, 'w1', 'p1', 210], [8, 'w2', 'p2', 180], [8, 'w3', 'p6', 54], [8, 'w4', 'p8', 80], [8, 'w6', 'p7', 58],
      [9, 'w2', 'p3', 100], [9, 'w5', 'p5', 96], [9, 'w1', 'p4', 120], [9, 'w3', 'p6', 45],
      [10, 'w4', 'p7', 64], [10, 'w6', 'p8', 92], [10, 'w1', 'p1', 220], [10, 'w2', 'p2', 200],
      [11, 'w2', 'p3', 105], [11, 'w1', 'p4', 130], [11, 'w5', 'p5', 90], [11, 'w3', 'p6', 50],
      [12, 'w4', 'p7', 70], [12, 'w6', 'p8', 96], [12, 'w1', 'p1', 225], [12, 'w2', 'p2', 210],
      [15, 'w2', 'p3', 110], [15, 'w1', 'p4', 135], [15, 'w5', 'p5', 100], [15, 'w3', 'p6', 56],
      [16, 'w4', 'p7', 74], [16, 'w6', 'p8', 100], [16, 'w1', 'p1', 230], [16, 'w2', 'p2', 220],
      [17, 'w2', 'p3', 112], [17, 'w1', 'p4', 140], [17, 'w5', 'p5', 102], [17, 'w3', 'p6', 58],
      [18, 'w4', 'p7', 76], [18, 'w6', 'p8', 104], [18, 'w1', 'p1', 235], [18, 'w2', 'p2', 225],
      [19, 'w2', 'p3', 118], [19, 'w1', 'p4', 145], [19, 'w5', 'p5', 105], [19, 'w3', 'p6', 60],
      [22, 'w4', 'p7', 80], [22, 'w6', 'p8', 110], [22, 'w1', 'p1', 240], [22, 'w2', 'p2', 230],
      [23, 'w2', 'p3', 120], [23, 'w1', 'p4', 150], [23, 'w5', 'p5', 108], [23, 'w3', 'p6', 62],
      [24, 'w4', 'p7', 82], [24, 'w6', 'p8', 112], [24, 'w1', 'p1', 245], [24, 'w2', 'p2', 235],
      [25, 'w2', 'p3', 124], [25, 'w1', 'p4', 155], [25, 'w5', 'p5', 110], [25, 'w3', 'p6', 64],
      [26, 'w4', 'p7', 84], [26, 'w6', 'p8', 116], [26, 'w1', 'p1', 250], [26, 'w2', 'p2', 240],
      [27, 'w2', 'p3', 126], [27, 'w1', 'p4', 158], [27, 'w5', 'p5', 112], [27, 'w3', 'p6', 66],
      [28, 'w4', 'p7', 86], [28, 'w6', 'p8', 118], [28, 'w1', 'p1', 252], [28, 'w2', 'p2', 245]
    ];
    var workersById = {};
    var processesById = {};
    workers.forEach(function (w) { workersById[w.id] = w; });
    processes.forEach(function (p) { processesById[p.id] = p; });
    var records = [];
    var seq = 1;
    function add(workerId, processId, date, qty) {
      var w = workersById[workerId];
      var p = processesById[processId];
      if (!w || !p || !(qty > 0)) return;
      records.push({
        id: 'seed' + pad(seq++), workerId: w.id, workerName: w.name, processId: p.id, processName: p.name,
        date: date, qty: qty, rate: p.rate, amount: roundMoney(qty * p.rate),
        createdAt: seq, note: ''
      });
    }
    plan.forEach(function (row) {
      if (row[0] <= day - 1) add(row[1], row[2], ym + '-' + pad(row[0]), row[3]);
    });
    // 今天保留一组完整、好核对的示例记工
    add('w1', 'p1', today, 80);
    add('w2', 'p3', today, 24);
    add('w3', 'p6', today, 18);
    add('w4', 'p8', today, 36);
    add('w5', 'p5', today, 20);
    add('w6', 'p7', today, 16);
    return {
      version: VERSION, workshop: '户外座椅厂', adminName: '车间管理员',
      workers: workers, processes: processes, records: records, demo: true, rev: 'seed-' + Date.now()
    };
  }

  function normalize(raw) {
    if (!raw || typeof raw !== 'object') throw new Error('数据格式不对');
    var rawWorkers = Array.isArray(raw.workers) ? raw.workers : [];
    var rawProcesses = Array.isArray(raw.processes) ? raw.processes : [];
    var rawRecords = Array.isArray(raw.records) ? raw.records : [];
    var seenW = {};
    var workers = [];
    rawWorkers.forEach(function (w) {
      if (!w || !w.id || !String(w.name || '').trim() || seenW[w.id]) return;
      seenW[w.id] = true;
      workers.push({ id: String(w.id), name: String(w.name).trim(), team: String(w.team || '').trim(), active: w.active !== false });
    });
    var seenP = {};
    var processes = [];
    rawProcesses.forEach(function (p) {
      if (!p || !p.id || !String(p.name || '').trim() || seenP[p.id]) return;
      var rate = Number(p.rate);
      if (!(rate > 0)) return;
      seenP[p.id] = true;
      processes.push({ id: String(p.id), name: String(p.name).trim(), rate: Math.round(rate * 1000) / 1000, active: p.active !== false });
    });
    var seenR = {};
    var records = [];
    rawRecords.forEach(function (r) {
      if (!r || !r.id || seenR[r.id]) return;
      if (!r.workerId || !r.processId || !isDateKey(r.date)) return;
      var qty = Number(r.qty);
      var rate = Number(r.rate);
      if (!(qty > 0) || !Number.isFinite(qty) || !(rate > 0) || !Number.isFinite(rate)) return;
      seenR[r.id] = true;
      records.push({
        id: String(r.id), workerId: String(r.workerId), workerName: String(r.workerName || ''),
        processId: String(r.processId), processName: String(r.processName || ''),
        date: String(r.date), qty: Math.round(qty), rate: Math.round(rate * 1000) / 1000,
        amount: roundMoney(Math.round(qty) * rate),
        createdAt: Number(r.createdAt) || 0, note: String(r.note || ''),
        source: r.source === 'employee' ? 'employee' : 'admin'
      });
    });
    records.sort(function (a, b) { return a.createdAt - b.createdAt; });
    return {
      version: VERSION,
      workshop: String(raw.workshop || '').trim().slice(0, 40) || '我的车间',
      adminName: String(raw.adminName || '').trim().slice(0, 30) || '车间管理员',
      workers: workers, processes: processes, records: records, demo: !!raw.demo,
      rev: String(raw.rev || uid('rev')), updatedAt: Number(raw.updatedAt) || 0
    };
  }

  function exportable(data) {
    return {
      app: 'changji-workshop', version: VERSION, exportedAt: new Date().toISOString(),
      workshop: data.workshop, workers: data.workers, processes: data.processes, records: data.records, demo: data.demo
    };
  }

  function workerMap(data) {
    var map = {};
    (data.workers || []).forEach(function (w) { map[w.id] = w; });
    return map;
  }
  function processMap(data) {
    var map = {};
    (data.processes || []).forEach(function (p) { map[p.id] = p; });
    return map;
  }
  function workerName(data, id, fallback) {
    var map = workerMap(data);
    return map[id] ? map[id].name : (fallback || '已删除员工');
  }
  function processName(data, id, fallback) {
    var map = processMap(data);
    return map[id] ? map[id].name : (fallback || '已删除工序');
  }

  function recordsOn(data, date) {
    return (data.records || []).filter(function (r) { return r.date === date; });
  }
  function recordsInMonth(data, month) {
    return (data.records || []).filter(function (r) { return monthKey(r.date) === month; });
  }
  function sum(list) {
    return list.reduce(function (acc, r) { return { qty: acc.qty + (Number(r.qty) || 0), amount: roundMoney(acc.amount + (Number(r.amount) || 0)), entries: acc.entries + 1 }; }, { qty: 0, amount: 0, entries: 0 });
  }
  function dayStats(data, date) {
    var list = recordsOn(data, date);
    var s = sum(list);
    var ids = {};
    list.forEach(function (r) { ids[r.workerId] = true; });
    s.workers = Object.keys(ids).length;
    return s;
  }
  function monthStats(data, month) {
    var list = recordsInMonth(data, month);
    var s = sum(list);
    var ids = {};
    list.forEach(function (r) { ids[r.workerId] = true; });
    s.workers = Object.keys(ids).length;
    return s;
  }

  function summarizeWorkers(data, month) {
    var wm = workerMap(data);
    var groups = {};
    recordsInMonth(data, month).forEach(function (r) {
      if (!groups[r.workerId]) groups[r.workerId] = { workerId: r.workerId, name: workerName(data, r.workerId, r.workerName), team: wm[r.workerId] ? wm[r.workerId].team : '', active: wm[r.workerId] ? wm[r.workerId].active !== false : false, qty: 0, amount: 0, entries: 0, lastDate: '' };
      var g = groups[r.workerId];
      g.qty += r.qty;
      g.amount = roundMoney(g.amount + r.amount);
      g.entries += 1;
      if (r.date > g.lastDate) g.lastDate = r.date;
    });
    return Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.amount - a.amount || b.qty - a.qty || a.name.localeCompare(b.name, 'zh-CN'); });
  }

  function summarizeProcesses(data, month) {
    var pm = processMap(data);
    var groups = {};
    recordsInMonth(data, month).forEach(function (r) {
      if (!groups[r.processId]) groups[r.processId] = { processId: r.processId, name: processName(data, r.processId, r.processName), rate: pm[r.processId] ? pm[r.processId].rate : r.rate, active: pm[r.processId] ? pm[r.processId].active !== false : false, qty: 0, amount: 0, entries: 0 };
      var g = groups[r.processId];
      g.qty += r.qty;
      g.amount = roundMoney(g.amount + r.amount);
      g.entries += 1;
    });
    return Object.keys(groups).map(function (k) { return groups[k]; }).sort(function (a, b) { return b.amount - a.amount || b.qty - a.qty; });
  }

  function workerDetail(data, workerId, month) {
    var wm = workerMap(data);
    var pm = processMap(data);
    var list = recordsInMonth(data, month).filter(function (r) { return r.workerId === workerId; }).sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? 1 : -1;
      return b.createdAt - a.createdAt;
    });
    var s = sum(list);
    var groups = {};
    list.forEach(function (r) {
      var key = r.processId;
      if (!groups[key]) groups[key] = { processId: r.processId, name: processName(data, r.processId, r.processName), qty: 0, amount: 0, entries: 0, rates: {}, lastDate: '' };
      var g = groups[key];
      g.qty += r.qty;
      g.amount = roundMoney(g.amount + r.amount);
      g.entries += 1;
      g.rates[String(r.rate)] = (g.rates[String(r.rate)] || 0) + r.qty;
      if (r.date > g.lastDate) g.lastDate = r.date;
    });
    var breakdown = Object.keys(groups).map(function (k) {
      var g = groups[k];
      var rateKeys = Object.keys(g.rates);
      g.rate = rateKeys.length === 1 ? Number(rateKeys[0]) : null;
      g.currentRate = pm[g.processId] ? pm[g.processId].rate : null;
      delete g.rates;
      return g;
    }).sort(function (a, b) { return b.amount - a.amount || b.qty - a.qty; });
    var w = wm[workerId];
    return {
      workerId: workerId, name: w ? w.name : (list[0] ? list[0].workerName : '员工'), team: w ? w.team : '', active: w ? w.active !== false : false,
      qty: s.qty, amount: s.amount, entries: s.entries, records: list, breakdown: breakdown
    };
  }

  function validateQty(value) {
    var s = String(value == null ? '' : value).trim();
    if (!/^\d+$/.test(s)) return { ok: false, message: '数量要填正整数' };
    var n = Number(s);
    if (!(n > 0)) return { ok: false, message: '数量要大于 0' };
    if (n > 99999) return { ok: false, message: '单笔数量不能超过 99999' };
    return { ok: true, value: n };
  }

  function validateNewRecord(data, input) {
    var date = String(input.date || '');
    if (!isDateKey(date)) return { ok: false, message: '请选择日期' };
    if (date > dateKey(new Date())) return { ok: false, message: '日期不能晚于今天' };
    var w = (data.workers || []).filter(function (x) { return x.id === input.workerId && x.active !== false; })[0];
    if (!w) return { ok: false, message: '请选择员工' };
    var p = (data.processes || []).filter(function (x) { return x.id === input.processId && x.active !== false; })[0];
    if (!p) return { ok: false, message: '请选择工序' };
    var q = validateQty(input.qty);
    if (!q.ok) return q;
    return { ok: true, value: { workerId: w.id, workerName: w.name, processId: p.id, processName: p.name, date: date, qty: q.value, rate: p.rate, amount: roundMoney(q.value * p.rate) } };
  }

  function makeRecord(data, input, createdAt) {
    var v = validateNewRecord(data, input);
    if (!v.ok) return v;
    return { ok: true, record: Object.assign({ id: uid('r'), createdAt: createdAt || Date.now(), note: '', source: input.source === 'employee' ? 'employee' : 'admin' }, v.value) };
  }

  // 把已记的工按“员工 + 工序 + 工价”合并，用于工序明细
  function payrollLines(data, month) {
    var groups = {};
    recordsInMonth(data, month).forEach(function (r) {
      var key = r.workerId + '|' + r.processId + '|' + r.rate;
      if (!groups[key]) groups[key] = { workerId: r.workerId, workerName: workerName(data, r.workerId, r.workerName), team: '', processId: r.processId, processName: processName(data, r.processId, r.processName), qty: 0, rate: r.rate, amount: 0, entries: 0 };
      var g = groups[key];
      g.qty += r.qty;
      g.amount = roundMoney(g.amount + r.amount);
      g.entries += 1;
    });
    var wm = workerMap(data);
    return Object.keys(groups).map(function (k) {
      var g = groups[k];
      g.team = wm[g.workerId] ? wm[g.workerId].team : '';
      return g;
    }).sort(function (a, b) {
      return a.workerName.localeCompare(b.workerName, 'zh-CN') || b.amount - a.amount;
    });
  }

  // Excel 用的行（带版本自带样式名）
  function monthSheets(data, month) {
    var title = (data.workshop || '车间') + ' · ' + monthLabel(month);
    var titleCell = function (text) { return [{ v: text, s: 'title' }]; };
    var header = function (cols) { return cols.map(function (c) { return { v: c, s: 'header' }; }); };
    var rows = summarizeWorkers(data, month);
    var totals = monthStats(data, month);
    var sheet1 = [titleCell(title + ' 工资汇总')];
    sheet1.push(header(['员工', '班组', '记工笔数', '完成件数', '应发工资（元）']));
    rows.forEach(function (r) {
      sheet1.push([{ v: r.name, s: 'text' }, { v: r.team || '—', s: 'text' }, { v: r.entries, s: 'integer' }, { v: r.qty, s: 'qty' }, { v: r.amount, s: 'money' }]);
    });
    sheet1.push([{ v: '合计', s: 'bold' }, { v: rows.length + ' 人', s: 'bold' }, { v: totals.entries, s: 'bold' }, { v: totals.qty, s: 'bold' }, { v: totals.amount, s: 'money' }]);

    var lines = payrollLines(data, month);
    var sheet2 = [titleCell(title + ' 工序明细')];
    sheet2.push(header(['员工', '班组', '工序', '完成数量', '单价（元/件）', '工资（元）']));
    lines.forEach(function (r) {
      sheet2.push([{ v: r.workerName, s: 'text' }, { v: r.team || '—', s: 'text' }, { v: r.processName, s: 'text' }, { v: r.qty, s: 'qty' }, { v: r.rate, s: 'money' }, { v: r.amount, s: 'money' }]);
    });

    var recs = recordsInMonth(data, month).slice().sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.createdAt - b.createdAt; });
    var sheet3 = [titleCell(title + ' 记工明细')];
    sheet3.push(header(['日期', '星期', '员工', '班组', '工序', '数量', '单价（元/件）', '工资（元）']));
    var wm = workerMap(data);
    recs.forEach(function (r) {
      sheet3.push([{ v: r.date, s: 'center' }, { v: weekday(r.date), s: 'center' }, { v: workerName(data, r.workerId, r.workerName), s: 'text' }, { v: wm[r.workerId] ? wm[r.workerId].team : '', s: 'text' }, { v: processName(data, r.processId, r.processName), s: 'text' }, { v: r.qty, s: 'qty' }, { v: r.rate, s: 'money' }, { v: r.amount, s: 'money' }]);
    });
    sheet3.push([{ v: '合计', s: 'bold' }, '', '', '', '', { v: totals.qty, s: 'bold' }, '', { v: totals.amount, s: 'money' }]);

    return [
      { name: '工资汇总', cols: [16, 14, 12, 12, 16], rows: sheet1, freezeRows: 2, headerRow: 2, autoFilter: true },
      { name: '工序明细', cols: [16, 14, 16, 12, 15, 14], rows: sheet2, freezeRows: 2, headerRow: 2, autoFilter: true },
      { name: '记工明细', cols: [12, 8, 14, 12, 14, 10, 15, 14], rows: sheet3, freezeRows: 2, headerRow: 2, autoFilter: true }
    ];
  }

  return {
    VERSION: VERSION, pad: pad, uid: uid, dateKey: dateKey, parseDate: parseDate, isDateKey: isDateKey, addDays: addDays,
    monthKey: monthKey, monthOfDate: monthOfDate, monthLabel: monthLabel, dateLabel: dateLabel, shortDate: shortDate, weekday: weekday,
    fullDateLabel: fullDateLabel, shiftMonth: shiftMonth, roundMoney: roundMoney, yuan: yuan, intNum: intNum,
    makeSeed: makeSeed, normalize: normalize, exportable: exportable, workerMap: workerMap, processMap: processMap,
    workerName: workerName, processName: processName, recordsOn: recordsOn, recordsInMonth: recordsInMonth, sum: sum,
    dayStats: dayStats, monthStats: monthStats, summarizeWorkers: summarizeWorkers, summarizeProcesses: summarizeProcesses,
    workerDetail: workerDetail, validateQty: validateQty, validateNewRecord: validateNewRecord, makeRecord: makeRecord,
    payrollLines: payrollLines, monthSheets: monthSheets
  };
});
