(function () {
  'use strict';

  var STORAGE_KEY = 'factory-ledger-v6';
  var UNITS = ['个', '件', '张', '盒', '米', '桶', '吨', '根', '箱', '套', '卷', '袋', '瓶', '组', '台', '公斤'];
  var TABS = [
    { id: 'home', label: '总览', icon: 'home' },
    { id: 'purchases', label: '进货', icon: 'in' },
    { id: 'sales', label: '出货', icon: 'out' },
    { id: 'stock', label: '库存', icon: 'box' },
    { id: 'reports', label: '报表', icon: 'chart' }
  ];
  var MODE_META = {
    purchase: { type: 'in', kind: 'material', title: '材料采购', priceLabel: '采购单价', partyLabel: '供应商', partyPlaceholder: '如：华丰丝棉', amountLabel: '采购金额' },
    produce: { type: 'in', kind: 'finished', title: '成品入库', priceLabel: '单位成本', partyLabel: '生产批次', partyPlaceholder: '如：本厂车间 / 12 月批次', amountLabel: '入库成本' },
    issue: { type: 'out', kind: 'material', title: '原料领用', priceLabel: '领用单价', partyLabel: '领用车间', partyPlaceholder: '如：生产车间', amountLabel: '领用成本' },
    sale: { type: 'out', kind: 'finished', title: '销售出货', priceLabel: '销售单价', partyLabel: '客户', partyPlaceholder: '如：山野营地', amountLabel: '销售金额' }
  };

  var STATE_TABS = {
    home: 'home',
    purchases: 'purchases',
    sales: 'sales',
    stock: 'stock',
    reports: 'reports',
    addout: 'sales',
    export: 'reports'
  };

  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9.5V21h13V9.5"/><path d="M9.5 21v-6h5v6"/>',
    in: '<path d="M12 3v11"/><path d="m7.5 9.5 4.5 4.5 4.5-4.5"/><path d="M4 15v4.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V15"/>',
    out: '<path d="M12 14V3"/><path d="m7.5 7.5 4.5-4.5 4.5 4.5"/><path d="M4 15v4.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V15"/>',
    box: '<path d="m12 2.8 8.5 4.7v9L12 21.2l-8.5-4.7v-9L12 2.8Z"/><path d="M3.7 7.6 12 12.2l8.3-4.6M12 12.2v9"/>',
    chart: '<path d="M4 20V10"/><path d="M10 20V4"/><path d="M16 20v-7"/><path d="M22 20H2"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    download: '<path d="M12 3v12"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4 19h16"/>',
    sheet: '<path d="M7 3h7l4 4v14H7z"/><path d="M14 3v5h5"/><path d="M10 13h5M10 17h5"/>',
    chevronLeft: '<path d="m15 5-7 7 7 7"/>',
    chevronRight: '<path d="m9 5 7 7-7 7"/>',
    chevronDown: '<path d="m6 9 6 6 6-6"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
    close: '<path d="m6 6 12 12M18 6 6 18"/>',
    trash: '<path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v5M14 11v5"/>',
    check: '<path d="m5 12 4.5 4.5L19 7"/>',
    alert: '<path d="M12 3 2.8 20h18.4L12 3Z"/><path d="M12 9v5"/><circle cx="12" cy="17.3" r=".9" fill="currentColor" stroke="none"/>',
    building: '<path d="M3 21V8l6 3V8l6 3V4h6v17H3Z"/><path d="M7 21v-3h3v3M16 8h1M16 12h1M16 16h1"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.7"/><path d="M20 4v7h-7"/>',
    wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18"/><circle cx="17" cy="15" r="1" fill="currentColor" stroke="none"/>'
  };

  var state = {
    data: null,
    tab: 'home',
    uiState: 'home',
    month: currentMonth(),
    stockQuery: '',
    exportScope: 'all'
  };

  var sheetSeq = 0;
  var formContext = null;
  var formBusy = false;
  var confirmCallback = null;
  var toastTimer = null;
  var corruptBackup = null;
  var usedSeed = false;
  var pendingImport = null;

  var app = document.getElementById('app');
  var sheetRoot = document.getElementById('sheet-root');
  var toastEl = document.getElementById('toast');

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function isoDate(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseISO(value) {
    var parts = String(value || '').split('-').map(Number);
    return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
  }

  function addDaysISO(offset, base) {
    var d = base ? parseISO(base) : new Date();
    d.setDate(d.getDate() + offset);
    return isoDate(d);
  }

  function todayISO() {
    return isoDate(new Date());
  }

  function currentMonth() {
    return todayISO().slice(0, 7);
  }

  function monthLabel(key) {
    var parts = String(key || currentMonth()).split('-');
    return parts[0] + ' 年 ' + Number(parts[1] || 1) + ' 月';
  }

  function monthShort(key) {
    return Number(String(key || currentMonth()).slice(5, 7)) + ' 月';
  }

  function weekdayCN(value) {
    var names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    return names[parseISO(value).getDay()];
  }

  function dateLabel(value) {
    var d = parseISO(value);
    return (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · ' + weekdayCN(value);
  }

  function nowStamp() {
    var d = new Date();
    return isoDate(d) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
  }

  var nf2 = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  var nfQty = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 3 });

  function round2(n) {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
  }

  function round3(n) {
    return Math.round((Number(n) + Number.EPSILON) * 1000) / 1000;
  }

  function money(n) {
    var v = round2(Number(n) || 0);
    return (v < 0 ? '-¥' : '¥') + nf2.format(Math.abs(v));
  }

  function parseNumber(value) {
    if (value === null || value === undefined || value === '') return NaN;
    var normalized = String(value).replace(/[¥￥元,\s，]/g, '');
    if (!normalized) return NaN;
    return Number(normalized);
  }

  function isValidISODate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) return false;
    return isoDate(parseISO(value)) === value;
  }

  function moneyParts(n) {
    var v = Math.max(0, round2(Number(n) || 0));
    var parts = nf2.format(v).split('.');
    return { int: parts[0], dec: parts[1] || '00' };
  }

  function qty(n) {
    return nfQty.format(round3(Number(n) || 0));
  }

  function esc(value) {
    var map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (c) { return map[c]; });
  }

  function attr(value) {
    return esc(value);
  }

  function uid(prefix) {
    return (prefix || 'r') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  }

  function icon(name, size, cls) {
    size = size || 24;
    return '<svg class="' + (cls || '') + '" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[name] || '') + '</svg>';
  }

  function productKindOf(record) {
    var p = productById(record.productId);
    return p ? p.kind : 'finished';
  }

  function recordMode(record) {
    var kind = productKindOf(record);
    if (kind === 'material') return record.type === 'in' ? 'purchase' : 'issue';
    return record.type === 'in' ? 'produce' : 'sale';
  }

  function recordLabel(record) {
    var mode = recordMode(record);
    return mode === 'purchase' ? '材料采购' : mode === 'issue' ? '原料领用' : mode === 'produce' ? '成品入库' : '销售出货';
  }

  function recordIconName(record) {
    var mode = recordMode(record);
    return mode === 'purchase' ? 'in' : mode === 'issue' ? 'out' : mode === 'produce' ? 'box' : 'out';
  }

  function recordAmount(record) {
    if (recordMode(record) === 'issue') {
      var ledger = buildCostLedger();
      var cost = ledger.byRecord[record.id];
      if (typeof cost === 'number') return round2(cost);
    }
    return round2(record.qty * record.price);
  }

  function recordUnitPrice(record) {
    if (recordMode(record) === 'issue') {
      return record.qty > 0 ? round2(recordAmount(record) / record.qty) : 0;
    }
    return record.price;
  }

  function seedData() {
    var now = Date.now();
    var tick = 0;
    var products = [
      { id: 'm-cotton', kind: 'material', name: '丝棉', spec: '高弹 3D', unit: '公斤', minStock: 80, createdAt: now },
      { id: 'm-fabric', kind: 'material', name: '户外布料', spec: '防水 米白', unit: '米', minStock: 200, createdAt: now },
      { id: 'm-steel', kind: 'material', name: '不锈钢管', spec: '304 25mm', unit: '根', minStock: 100, createdAt: now },
      { id: 'm-yarn', kind: 'material', name: '纺线', spec: '高强涤纶', unit: '卷', minStock: 20, createdAt: now },
      { id: 'm-screw', kind: 'material', name: '螺丝配件', spec: 'M6 组合', unit: '盒', minStock: 15, createdAt: now },
      { id: 'm-carton', kind: 'material', name: '包装纸箱', spec: '座椅专用', unit: '个', minStock: 60, createdAt: now },
      { id: 'f-chair', kind: 'finished', name: '户外单椅', spec: '铝框 柚木扶手', unit: '把', minStock: 20, createdAt: now },
      { id: 'f-bench', kind: 'finished', name: '户外长凳', spec: '1.8m 三人位', unit: '张', minStock: 5, createdAt: now },
      { id: 'f-swing', kind: 'finished', name: '双人秋千', spec: '铝架 防水布', unit: '套', minStock: 3, createdAt: now },
      { id: 'f-folding', kind: 'finished', name: '折叠露营椅', spec: '7075 铝架', unit: '把', minStock: 20, createdAt: now }
    ];

    function rec(type, daysAgo, productId, itemQty, price, party, note) {
      return {
        id: 'seed-' + (++tick),
        type: type,
        date: addDaysISO(-daysAgo),
        productId: productId,
        qty: itemQty,
        price: price,
        party: party,
        note: note || '',
        createdAt: now + tick
      };
    }

    var records = [
      rec('in', 30, 'm-cotton', 200, 18, '华丰丝棉', '首批原料'),
      rec('in', 30, 'm-fabric', 500, 26, '宏源布业', ''),
      rec('in', 30, 'm-steel', 300, 45, '鑫源钢业', ''),
      rec('in', 30, 'm-yarn', 100, 12, '恒信纺线', ''),
      rec('in', 25, 'm-screw', 50, 35, '标准件总汇', ''),
      rec('in', 25, 'm-carton', 200, 4, '恒信包装', ''),
      rec('in', 10, 'm-cotton', 100, 19, '华丰丝棉', '补货'),
      rec('in', 10, 'm-fabric', 300, 27, '宏源布业', '补货'),
      rec('out', 20, 'm-cotton', 80, 18, '生产车间', '冬款备料'),
      rec('out', 20, 'm-fabric', 200, 26, '生产车间', ''),
      rec('out', 20, 'm-steel', 100, 45, '生产车间', ''),
      rec('out', 20, 'm-yarn', 30, 12, '生产车间', ''),
      rec('out', 20, 'm-screw', 15, 35, '生产车间', ''),
      rec('out', 20, 'm-carton', 50, 4, '生产车间', ''),
      rec('in', 18, 'f-chair', 50, 420, '本厂车间', '首批成品'),
      rec('in', 18, 'f-bench', 15, 700, '本厂车间', ''),
      rec('in', 16, 'f-swing', 8, 1100, '本厂车间', ''),
      rec('in', 16, 'f-folding', 50, 130, '本厂车间', ''),
      rec('out', 16, 'f-chair', 18, 680, '山野营地', '营地改造'),
      rec('out', 16, 'f-bench', 6, 1080, '云栖民宿', ''),
      rec('out', 14, 'f-folding', 30, 168, '野趣户外店', ''),
      rec('out', 12, 'f-swing', 4, 1680, '云栖民宿', ''),
      rec('in', 5, 'm-cotton', 80, 19, '华丰丝棉', ''),
      rec('in', 5, 'm-fabric', 200, 27, '宏源布业', ''),
      rec('out', 8, 'm-cotton', 60, 18.33, '生产车间', ''),
      rec('out', 8, 'm-fabric', 150, 26.38, '生产车间', ''),
      rec('out', 8, 'm-steel', 80, 45, '生产车间', ''),
      rec('out', 8, 'm-yarn', 20, 12, '生产车间', ''),
      rec('out', 8, 'm-screw', 12, 35, '生产车间', ''),
      rec('out', 8, 'm-carton', 40, 4, '生产车间', ''),
      rec('in', 7, 'f-chair', 30, 430, '本厂车间', '补产'),
      rec('in', 7, 'f-bench', 10, 720, '本厂车间', ''),
      rec('in', 6, 'f-folding', 30, 135, '本厂车间', ''),
      rec('out', 9, 'f-chair', 22, 680, '森屿家居', ''),
      rec('out', 9, 'f-bench', 8, 1080, '森屿家居', ''),
      rec('out', 6, 'f-folding', 25, 168, '野趣户外店', ''),
      rec('out', 5, 'f-swing', 2, 1680, '森屿家居', ''),
      rec('out', 4, 'f-chair', 15, 680, '山野营地', ''),
      rec('out', 2, 'f-bench', 4, 1080, '云栖民宿', ''),
      rec('out', 1, 'f-chair', 10, 680, '森屿家居', '')
    ];

    return {
      version: 6,
      rev: uid('rev'),
      factoryName: '户外座椅厂',
      products: products,
      records: records
    };
  }

  function normalizeData(input) {
    var products = (Array.isArray(input.products) ? input.products : []).filter(function (p) {
      return p && p.id && p.name;
    }).map(function (p) {
      return {
        id: String(p.id),
        kind: p.kind === 'material' ? 'material' : 'finished',
        name: String(p.name),
        spec: String(p.spec || ''),
        unit: String(p.unit || '件'),
        minStock: Math.max(0, Number(p.minStock) || 0),
        createdAt: Number(p.createdAt) || Date.now()
      };
    });
    var ids = {};
    products.forEach(function (p) { ids[p.id] = true; });
    var records = (Array.isArray(input.records) ? input.records : []).filter(function (r) {
      return r && ids[r.productId] && (r.type === 'in' || r.type === 'out') && isValidISODate(String(r.date || '')) && Number(r.qty) > 0 && Number(r.price) >= 0;
    }).map(function (r) {
      return {
        id: String(r.id || uid('r')),
        type: r.type,
        date: String(r.date),
        productId: String(r.productId),
        qty: round3(Number(r.qty) || 0),
        price: round2(Number(r.price) || 0),
        party: String(r.party || ''),
        note: String(r.note || ''),
        createdAt: Number(r.createdAt) || Date.now()
      };
    });
    return {
      version: 6,
      rev: String(input.rev || ''),
      factoryName: String(input.factoryName || '我的工厂').trim() || '我的工厂',
      products: products,
      records: records
    };
  }

  function backupRaw(raw) {
    var key = STORAGE_KEY + '-backup-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5);
    localStorage.setItem(key, raw);
    localStorage.setItem(STORAGE_KEY + '-backup-latest', key);
    return key;
  }

  function loadData() {
    var raw = null;
    try {
      raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.records)) {
          throw new Error('数据结构不完整');
        }
        var normalized = normalizeData(parsed);
        var sourceCount = parsed.products.length + parsed.records.length;
        var keptCount = normalized.products.length + normalized.records.length;
        if (keptCount < sourceCount) {
          var backed = false;
          try {
            backupRaw(raw);
            backed = true;
          } catch (backupErr) {
            console.warn('备份异常数据失败', backupErr);
          }
          setTimeout(function () {
            toast('有 ' + (sourceCount - keptCount) + ' 条数据格式异常，未载入；' + (backed ? '原数据已备份' : '原数据备份失败'));
          }, 0);
        }
        return normalized;
      }
    } catch (err) {
      console.warn('读取本机数据失败', err);
      if (raw) {
        try {
          corruptBackup = backupRaw(raw);
        } catch (backupErr) {
          console.warn('备份原数据失败', backupErr);
          corruptBackup = 'FAILED';
        }
        setTimeout(function () {
          toast(corruptBackup === 'FAILED'
            ? '本机数据读取失败，自动备份也失败；请先不要继续记账'
            : '本机数据读取失败，原数据已备份；已恢复示例数据');
        }, 0);
        usedSeed = true;
        return seedData();
      }
    }

    usedSeed = true;
    return seedData();
  }

  function persist() {
    try {
      var existingRaw = localStorage.getItem(STORAGE_KEY);
      if (existingRaw) {
        try {
          var existing = JSON.parse(existingRaw);
          if (existing && existing.rev && state.data.rev && existing.rev !== state.data.rev) {
            toast('另一个页面已经更新了账目，请刷新后再保存');
            return false;
          }
        } catch (parseErr) {
          /* 已有数据损坏时交给 loadData 的备份逻辑，不阻塞本次保存 */
        }
      }
      var nextRev = uid('rev');
      localStorage.setItem(STORAGE_KEY, JSON.stringify({
        version: 6,
        rev: nextRev,
        factoryName: state.data.factoryName,
        products: state.data.products,
        records: state.data.records
      }));
      state.data.rev = nextRev;
      return true;
    } catch (err) {
      console.warn('保存本机数据失败', err);
      toast('保存失败：本机存储不可用，请先导出数据');
      return false;
    }
  }

  function syncFromStorage(showMessage) {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      var parsed = JSON.parse(raw);
      if (!parsed || !Array.isArray(parsed.products) || !Array.isArray(parsed.records)) return false;
      if (parsed.rev && state.data.rev && parsed.rev === state.data.rev) return false;
      var next = normalizeData(parsed);
      if (!next.rev) next.rev = parsed.rev || uid('rev');
      state.data = next;
      render();
      if (showMessage) toast('已同步另一个页面的最新账目');
      return true;
    } catch (err) {
      console.warn('同步本机数据失败', err);
      return false;
    }
  }

  function productById(id) {
    var list = state.data.products;
    for (var i = 0; i < list.length; i++) {
      if (list[i].id === id) return list[i];
    }
    return null;
  }

  function stockOf(productId) {
    return round3(state.data.records.reduce(function (sum, r) {
      if (r.productId !== productId) return sum;
      return sum + (r.type === 'in' ? r.qty : -r.qty);
    }, 0));
  }

  function stockAsOf(productId, date, excludeId) {
    return round3(state.data.records.reduce(function (sum, r) {
      if (r.productId !== productId || r.id === excludeId) return sum;
      if (r.date > date) return sum;
      return sum + (r.type === 'in' ? r.qty : -r.qty);
    }, 0));
  }

  function buildCostLedger() {
    var ledgers = {};
    var byProduct = {};
    var byRecord = {};
    state.data.products.forEach(function (p) {
      ledgers[p.id] = { qty: 0, cost: 0, avg: 0 };
    });
    state.data.records.forEach(function (r) {
      if (!byProduct[r.productId]) byProduct[r.productId] = [];
      byProduct[r.productId].push(r);
    });
    Object.keys(byProduct).forEach(function (productId) {
      if (!ledgers[productId]) ledgers[productId] = { qty: 0, cost: 0, avg: 0 };
      var ledger = ledgers[productId];
      byProduct[productId].slice().sort(sortRecordsAsc).forEach(function (r) {
        if (r.type === 'in') {
          ledger.qty += r.qty;
          ledger.cost += r.qty * r.price;
        } else {
          var unitCost = ledger.qty > 0 ? ledger.cost / ledger.qty : 0;
          var cogs = r.qty * unitCost;
          byRecord[r.id] = cogs;
          ledger.qty -= r.qty;
          ledger.cost -= cogs;
          if (ledger.qty < 0) {
            ledger.qty = 0;
            ledger.cost = 0;
          }
        }
      });
      ledger.avg = ledger.qty > 0 ? ledger.cost / ledger.qty : 0;
    });
    return { byRecord: byRecord, products: ledgers };
  }

  function currentAvgCost(productId) {
    var ledger = buildCostLedger();
    var productLedger = ledger.products[productId];
    return productLedger ? round2(productLedger.avg) : 0;
  }

  function inventory() {
    var ledger = buildCostLedger();
    return state.data.products.map(function (p) {
      var productLedger = ledger.products[p.id] || { qty: 0, cost: 0, avg: 0 };
      var stock = round3(productLedger.qty);
      return {
        id: p.id,
        kind: p.kind,
        name: p.name,
        spec: p.spec,
        unit: p.unit,
        minStock: p.minStock,
        stock: stock,
        avgCost: round2(productLedger.avg),
        value: round2(productLedger.cost),
        low: p.minStock > 0 && stock < p.minStock
      };
    }).sort(function (a, b) {
      if (a.low !== b.low) return a.low ? -1 : 1;
      return a.name.localeCompare(b.name, 'zh-CN');
    });
  }

  function statsForRecords(records) {
    var ledger = buildCostLedger();
    var materialPurchase = 0;
    var materialIssue = 0;
    var production = 0;
    var sales = 0;
    var salesCogs = 0;
    var countPurchase = 0;
    var countIssue = 0;
    var countProduce = 0;
    var countSale = 0;
    records.forEach(function (r) {
      var p = productById(r.productId);
      if (!p) return;
      var amount = r.qty * r.price;
      if (p.kind === 'material') {
        if (r.type === 'in') {
          materialPurchase += amount;
          countPurchase++;
        } else {
          materialIssue += ledger.byRecord[r.id] || 0;
          countIssue++;
        }
      } else if (r.type === 'in') {
        production += amount;
        countProduce++;
      } else {
        sales += amount;
        salesCogs += ledger.byRecord[r.id] || 0;
        countSale++;
      }
    });
    return {
      materialPurchase: round2(materialPurchase),
      materialIssue: round2(materialIssue),
      production: round2(production),
      sales: round2(sales),
      salesCogs: round2(salesCogs),
      gross: round2(sales - salesCogs),
      inbound: round2(materialPurchase),
      outbound: round2(sales),
      cogs: round2(salesCogs),
      countPurchase: countPurchase,
      countIssue: countIssue,
      countProduce: countProduce,
      countSale: countSale,
      countIn: countPurchase,
      countOut: countSale,
      total: records.length
    };
  }

  function monthStats(month) {
    return statsForRecords(state.data.records.filter(function (r) {
      return r.date.slice(0, 7) === month;
    }));
  }

  function recordsForMonth(month, type, kind) {
    return state.data.records.filter(function (r) {
      if (r.date.slice(0, 7) !== month) return false;
      if (type && r.type !== type) return false;
      if (kind && productKindOf(r) !== kind) return false;
      return true;
    }).sort(sortRecords);
  }

  function sortRecords(a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    return (b.createdAt || 0) - (a.createdAt || 0);
  }

  function sortRecordsAsc(a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    return (a.createdAt || 0) - (b.createdAt || 0);
  }

  function groupRecords(records) {
    var groups = [];
    var map = {};
    records.slice().sort(sortRecords).forEach(function (r) {
      if (!map[r.date]) {
        map[r.date] = { date: r.date, rows: [] };
        groups.push(map[r.date]);
      }
      map[r.date].rows.push(r);
    });
    return groups;
  }

  function dailyOutSeries(days) {
    var result = [];
    var now = new Date();
    for (var i = days - 1; i >= 0; i--) {
      var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      var key = isoDate(d);
      var total = state.data.records.reduce(function (sum, r) {
        return r.type === 'out' && r.date === key && productKindOf(r) === 'finished' ? sum + r.qty * r.price : sum;
      }, 0);
      result.push({ date: key, total: round2(total) });
    }
    return result;
  }

  function productRanking(month) {
    var map = {};
    state.data.records.forEach(function (r) {
      if (r.type !== 'out' || r.date.slice(0, 7) !== month || productKindOf(r) !== 'finished') return;
      if (!map[r.productId]) map[r.productId] = { productId: r.productId, revenue: 0, qty: 0 };
      map[r.productId].revenue += r.qty * r.price;
      map[r.productId].qty += r.qty;
    });
    return Object.keys(map).map(function (id) {
      var p = productById(id);
      return {
        productId: id,
        name: p ? p.name : '已删除货品',
        unit: p ? p.unit : '',
        revenue: round2(map[id].revenue),
        qty: round3(map[id].qty)
      };
    }).sort(function (a, b) { return b.revenue - a.revenue; });
  }

  function wouldGoNegative(productId, excludeId) {
    var byDate = {};
    state.data.records.forEach(function (r) {
      if (r.productId !== productId || r.id === excludeId) return;
      if (!byDate[r.date]) byDate[r.date] = 0;
      byDate[r.date] += r.type === 'in' ? r.qty : -r.qty;
    });
    var dates = Object.keys(byDate).sort();
    var stock = 0;
    for (var i = 0; i < dates.length; i++) {
      stock = round3(stock + byDate[dates[i]]);
      if (stock < -0.0001) return true;
    }
    return false;
  }

  function wouldGoNegativeWithRecord(productId, date, type, qty) {
    var byDate = {};
    state.data.records.forEach(function (r) {
      if (r.productId !== productId) return;
      if (!byDate[r.date]) byDate[r.date] = 0;
      byDate[r.date] += r.type === 'in' ? r.qty : -r.qty;
    });
    if (!byDate[date]) byDate[date] = 0;
    byDate[date] += type === 'in' ? qty : -qty;
    var dates = Object.keys(byDate).sort();
    var stock = 0;
    for (var i = 0; i < dates.length; i++) {
      stock = round3(stock + byDate[dates[i]]);
      if (stock < -0.0001) return true;
    }
    return false;
  }

  function statusbarHtml() {
    return '<div class="statusbar" aria-hidden="true">' +
      '<span class="status-time">9:41</span>' +
      '<span class="status-icons">' +
      '<svg viewBox="0 0 18 12" width="18" height="12" fill="currentColor" aria-hidden="true"><rect x="0" y="8" width="3" height="4" rx="1"/><rect x="5" y="5.5" width="3" height="6.5" rx="1"/><rect x="10" y="3" width="3" height="9" rx="1"/><rect x="15" y="0" width="3" height="12" rx="1"/></svg>' +
      '<svg viewBox="0 0 16 12" width="16" height="12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M1.5 4.2a10 10 0 0 1 13 0"/><path d="M4 6.7a6.4 6.4 0 0 1 8 0"/><path d="M6.5 9.2a2.7 2.7 0 0 1 3 0"/><circle cx="8" cy="11" r=".6" fill="currentColor" stroke="none"/></svg>' +
      '<svg viewBox="0 0 25 12" width="25" height="12" fill="none" stroke="currentColor" aria-hidden="true"><rect x=".5" y=".5" width="21" height="11" rx="3"/><rect x="2" y="2" width="17" height="8" rx="1.8" fill="currentColor" stroke="none"/><path d="M23 4v4" stroke-width="1.6" stroke-linecap="round"/></svg>' +
      '</span></div>';
  }

  function tabbarHtml() {
    return `<nav class="tabbar" aria-label="主导航">${TABS.map(function (tab) {
      var active = state.tab === tab.id;
      return `<button class="tab ${active ? 'active' : ''}" data-tab="${tab.id}" aria-current="${active ? 'page' : 'false'}">${icon(tab.icon, 23)}<span>${tab.label}</span></button>`;
    }).join('')}</nav>`;
  }

  function render() {
    document.documentElement.dataset.state = state.uiState;
    app.innerHTML = statusbarHtml() + `<main class="app-main">${renderCurrentView()}</main>` + tabbarHtml();
  }

  function renderCurrentView() {
    switch (state.tab) {
      case 'purchases': return renderLedger('purchase');
      case 'sales': return renderLedger('sale');
      case 'stock': return renderStock();
      case 'reports': return renderReports();
      default: return renderHome();
    }
  }

  function renderHome() {
    var month = currentMonth();
    var stats = monthStats(month);
    var inv = inventory();
    var low = inv.filter(function (p) { return p.low; });
    var recent = state.data.records.slice().sort(sortRecords).slice(0, 5);
    var series = dailyOutSeries(14);
    var max = Math.max.apply(null, series.map(function (s) { return s.total; }).concat([1]));
    var bars = series.map(function (s) {
      var h = Math.max(3, Math.round((s.total / max) * 34));
      var high = s.total > 0 && s.total === max;
      return `<i class="${high ? 'is-high' : ''}" style="height:${h}px"></i>`;
    }).join('');
    var parts = moneyParts(stats.outbound);
    var lowNames = low.slice(0, 2).map(function (p) { return p.name; }).join('、');
    if (low.length > 2) lowNames += ' 等 ' + low.length + ' 项';

    var inventoryCard = '';
    if (inv.length) {
      inventoryCard = low.length
        ? `<button class="alert-card" data-tab="stock" style="margin-top:12px"><span class="alert-icon">${icon('alert', 18)}</span><span class="alert-main"><span class="alert-title">${low.length} 项库存偏低</span><span class="alert-sub">${esc(lowNames)}</span></span><span class="alert-arrow">${icon('chevronRight', 17)}</span></button>`
        : `<div class="health-card" style="margin-top:12px"><span class="health-icon">${icon('check', 18)}</span><span class="alert-main"><span class="alert-title">库存状态正常</span><span class="alert-sub">${inv.length} 种货品都在安全线以上</span></span></div>`;
    }

    var recentHtml = recent.length
      ? renderRecordGroups(recent, { groupTotal: false, showSign: true })
      : renderEmpty({ icon: 'sheet', title: '还没有账目', text: '记下第一笔材料采购或成品销售，库存和报表会自动算好。', action: 'add-purchase', label: '记第一笔材料采购' });

    var storageWarning = '';
    if (corruptBackup) {
      storageWarning = `<div class="alert-card warning" role="alert" style="margin-top:12px"><span class="alert-icon">${icon('alert', 18)}</span><span class="alert-main"><span class="alert-title">${corruptBackup === 'FAILED' ? '本机数据读取失败' : '本机原账目读取失败'}</span><span class="alert-sub">${corruptBackup === 'FAILED' ? '自动备份也失败，先不要继续记账。' : '原数据已备份；当前是示例数据，继续记账会覆盖主数据。'}</span></span></div>`;
    }

    return `<header class="page-head">
      <div><p class="eyebrow">工厂账本 · ${dateLabel(todayISO())}</p><h1>${esc(state.data.factoryName)}</h1></div>
      <button class="icon-btn" data-action="export" aria-label="导出电子表格">${icon('download', 20)}</button>
    </header>
    <section class="hero" aria-label="本月销售概览">
      <div class="hero-head"><span class="hero-label">${monthShort(month)}销售</span><span class="hero-pill">本月</span></div>
      <div class="hero-amount"><span class="cur">¥</span>${parts.int}<span class="dec">.${parts.dec}</span></div>
      <div class="hero-sub">${stats.countSale} 笔销售 · ${stats.countPurchase} 笔采购</div>
      <div class="hero-stats">
        <div><span class="hero-stat-label">本月材料采购</span><span class="hero-stat-value">${money(stats.materialPurchase)}</span></div>
        <div><span class="hero-stat-label">估算毛利</span><span class="hero-stat-value ${stats.gross < 0 ? 'is-neg' : ''}">${money(stats.gross)}</span></div>
      </div>
      <div class="hero-spark" aria-hidden="true"><div class="hero-spark-label">近 14 天销售</div><div class="hero-bars">${bars}</div></div>
    </section>
    <div class="quick-grid">
      <button class="quick in" data-action="add-purchase"><span class="quick-icon">${icon('in', 20)}</span><span class="quick-label">材料采购</span></button>
      <button class="quick out" data-action="add-sale"><span class="quick-icon">${icon('out', 20)}</span><span class="quick-label">销售出货</span></button>
      <button class="quick export" data-action="export"><span class="quick-icon">${icon('sheet', 20)}</span><span class="quick-label">导表格</span></button>
    </div>
    <div class="production-bar">
      <button class="production-action" data-action="add-produce"><span class="production-icon">${icon('box', 18)}</span><span><b>成品入库</b><small>生产完成入库</small></span></button>
      <button class="production-action" data-action="add-issue"><span class="production-icon issue">${icon('out', 18)}</span><span><b>原料领用</b><small>从仓库领到车间</small></span></button>
    </div>
    ${storageWarning}
    ${inventoryCard}
    <div class="section-head"><h2>最近流水</h2><span class="section-note">本月 ${stats.total} 笔</span></div>
    ${recentHtml}`;
  }

  function renderLedger(mode) {
    var isPurchase = mode === 'purchase';
    var type = isPurchase ? 'in' : 'out';
    var kind = isPurchase ? 'material' : 'finished';
    var title = isPurchase ? '进货' : '出货';
    var summaryTitle = isPurchase ? '材料采购' : '销售';
    var stats = monthStats(state.month);
    var records = recordsForMonth(state.month, type, kind);
    var total = isPurchase ? stats.materialPurchase : stats.sales;
    var count = isPurchase ? stats.countPurchase : stats.countSale;
    var avg = count ? total / count : 0;
    var sub = isPurchase
      ? `${count} 笔 · 平均每笔 ${money(avg)}`
      : `${count} 笔 · 估算毛利 <b class="${stats.gross < 0 ? 'neg' : ''}">${money(stats.gross)}</b>`;

    var listHtml = records.length
      ? renderRecordGroups(records, { groupTotal: true, showSign: false })
      : renderEmpty({
          icon: isPurchase ? 'in' : 'out',
          title: '还没有' + title + '记录',
          text: isPurchase ? '把丝棉、布料、不锈钢等材料采购记下来，原料库存会自动增加。' : '先做成品入库，再记销售出货；成品库存不足时会提前提醒。',
          action: isPurchase ? 'add-purchase' : 'add-sale',
          label: '记第一笔' + (isPurchase ? '材料采购' : '销售出货')
        });

    return `<header class="page-head">
      <div><p class="eyebrow">${esc(state.data.factoryName)}</p><h1>${title}</h1></div>
      <button class="round-add" data-action="add-${mode}" aria-label="记一笔${summaryTitle}">${icon('plus', 21)}</button>
    </header>
    ${renderMonthBar()}
    <section class="summary-card ${isPurchase ? 'in' : 'out'}">
      <div class="summary-head"><span class="summary-icon">${icon(isPurchase ? 'in' : 'out', 15)}</span><span class="summary-label">${monthShort(state.month)}${summaryTitle}</span></div>
      <div class="summary-amount">${money(total)}</div>
      <div class="summary-sub">${sub}</div>
    </section>
    <div class="section-head"><h2>单据</h2><span class="section-note">${records.length} 笔</span></div>
    ${listHtml}`;
  }

  function renderMonthBar() {
    var isCurrent = state.month >= currentMonth();
    return `<div class="month-bar">
      <button class="month-btn" data-month-dir="-1" aria-label="上个月">${icon('chevronLeft', 19)}</button>
      <div class="month-label">${icon('calendar', 15)}<span>${monthLabel(state.month)}</span></div>
      <button class="month-btn" data-month-dir="1" aria-label="下个月" ${isCurrent ? 'disabled' : ''}>${icon('chevronRight', 19)}</button>
    </div>`;
  }

  function renderRecordGroups(records, options) {
    options = options || {};
    var groups = groupRecords(records);
    return groups.map(function (group) {
      var total = group.rows.reduce(function (sum, r) { return sum + recordAmount(r); }, 0);
      var meta = options.groupTotal ? `<b>${money(total)}</b>` : `<b>${group.rows.length} 笔</b>`;
      return `<div class="date-group">
        <div class="group-head"><span>${dateLabel(group.date)}</span>${meta}</div>
        <div class="card">${group.rows.map(function (r) { return renderRecordRow(r, options); }).join('')}</div>
      </div>`;
    }).join('');
  }

  function renderRecordRow(record, options) {
    options = options || {};
    var p = productById(record.productId);
    var mode = recordMode(record);
    var label = recordLabel(record);
    var amount = recordAmount(record);
    var sign = options.showSign ? (mode === 'sale' ? '+' : mode === 'purchase' ? '−' : '') : '';
    var party = record.party || '未填往来';
    var name = p ? p.name : '已删除货品';
    var unit = p ? p.unit : '';
    var priceLabel = mode === 'issue' ? '领用成本' : mode === 'produce' ? '入库成本' : '';
    return `<button class="record-row" data-record="${attr(record.id)}" aria-label="查看${label}详情：${attr(name)}">
      <span class="record-icon ${mode}">${icon(recordIconName(record), 18)}</span>
      <span class="record-main"><span class="record-title">${esc(name)}</span><span class="record-sub">${label} · ${esc(party)} · ${qty(record.qty)}${esc(unit)}</span></span>
      <span class="record-amount ${mode}"><b>${sign}${money(amount)}</b><span>${priceLabel || (money(record.price) + ' / ' + esc(unit))}</span></span>
    </button>`;
  }

  function renderEmpty(options) {
    options = options || {};
    return `<div class="empty">
      <div class="empty-illustration">${icon(options.icon || 'box', 28)}</div>
      <h3>${esc(options.title || '还没有数据')}</h3>
      <p>${esc(options.text || '')}</p>
      ${options.action ? `<button class="primary-btn" data-action="${attr(options.action)}">${icon('plus', 18)}${esc(options.label || '开始记录')}</button>` : ''}
    </div>`;
  }

  function renderStock() {
    var inv = inventory();
    var materials = inv.filter(function (p) { return p.kind === 'material'; });
    var finished = inv.filter(function (p) { return p.kind === 'finished'; });
    var lowCount = inv.filter(function (p) { return p.low; }).length;
    var totalValue = inv.reduce(function (sum, p) { return sum + p.value; }, 0);

    if (!inv.length) {
      return `<header class="page-head"><div><p class="eyebrow">${esc(state.data.factoryName)}</p><h1>库存</h1></div></header>
        ${renderEmpty({ icon: 'box', title: '还没有货品', text: '先记一笔材料采购，或做一笔成品入库，库存会自动建立。', action: 'add-purchase', label: '记第一笔材料采购' })}`;
    }

    var lowChip = lowCount
      ? `<span class="stock-chip warn">${lowCount} 项偏低</span>`
      : `<span class="stock-chip">库存正常</span>`;

    return `<header class="page-head"><div><p class="eyebrow">${esc(state.data.factoryName)}</p><h1>库存</h1></div></header>
    <section class="stock-hero">
      <div class="stock-label">库存总值</div>
      <div class="stock-total">${money(totalValue)}</div>
      <div class="stock-meta"><span class="stock-chip">${materials.length} 种原料</span><span class="stock-chip">${finished.length} 种成品</span>${lowChip}</div>
    </section>
    <div class="production-bar">
      <button class="production-action" data-action="add-produce"><span class="production-icon">${icon('box', 18)}</span><span><b>成品入库</b><small>生产完成入库</small></span></button>
      <button class="production-action" data-action="add-issue"><span class="production-icon issue">${icon('out', 18)}</span><span><b>原料领用</b><small>从仓库领到车间</small></span></button>
    </div>
    <label class="search">${icon('search', 18)}<input id="stock-search" type="search" aria-label="搜索原料或成品" autocomplete="off" placeholder="搜索原料或成品" value="${attr(state.stockQuery)}"></label>
    <div class="section-head"><h2>库存明细</h2><span class="section-note" id="stock-count">${filteredInventory().length} 种</span></div>
    <div id="stock-list">${renderStockGroups(filteredInventory())}</div>`;
  }

  function renderStockGroups(rows) {
    if (!rows.length) {
      return `<div class="card"><div class="stock-empty">没有匹配的原料或成品。<br>换个关键词，或清空搜索。</div></div>`;
    }
    var materials = rows.filter(function (p) { return p.kind === 'material'; });
    var finished = rows.filter(function (p) { return p.kind === 'finished'; });
    var html = '';
    if (materials.length) {
      html += `<div class="section-head"><h2>原料</h2><span class="section-note">${materials.length} 种</span></div><div class="card">${renderStockRows(materials)}</div>`;
    }
    if (finished.length) {
      html += `<div class="section-head"><h2>成品</h2><span class="section-note">${finished.length} 种</span></div><div class="card">${renderStockRows(finished)}</div>`;
    }
    return html;
  }

  function filteredInventory() {
    var q = state.stockQuery.trim().toLowerCase();
    var inv = inventory();
    if (!q) return inv;
    return inv.filter(function (p) {
      return (p.name + ' ' + p.spec).toLowerCase().indexOf(q) !== -1;
    });
  }

  function renderStockRows(rows) {
    if (!rows.length) {
      return `<div class="stock-empty">没有匹配的货品。<br>换个关键词，或清空搜索。</div>`;
    }
    return rows.map(function (p) {
      var barBase = Math.max(p.minStock * 2, 1);
      var barWidth = Math.max(0, Math.min(100, Math.round((p.stock / barBase) * 100)));
      var tag = p.low ? `<span class="tag warn">偏低</span>` : '';
      return `<button class="stock-row" data-product="${attr(p.id)}" aria-label="查看${attr(p.name)}库存详情">
        <span class="stock-main">
          <span class="stock-name"><span>${esc(p.name)}</span>${tag}</span>
          <span class="stock-spec">${esc(p.spec)} · 安全库存 ${qty(p.minStock)} ${esc(p.unit)}</span>
          <span class="stock-bar"><i class="${p.low ? 'low' : ''}" style="width:${barWidth}%"></i></span>
        </span>
        <span class="stock-right"><span class="stock-qty">${qty(p.stock)}<em>${esc(p.unit)}</em></span><span class="stock-value">${money(p.value)}</span></span>
      </button>`;
    }).join('');
  }

  function renderReports() {
    var stats = monthStats(state.month);
    var inv = inventory();
    var totalStockValue = inv.reduce(function (sum, p) { return sum + p.value; }, 0);
    var ranking = productRanking(state.month).slice(0, 4);
    var maxRevenue = ranking.length ? ranking[0].revenue : 1;

    var rankingHtml = ranking.length
      ? ranking.map(function (item, index) {
          return `<div class="rank-row">
            <span class="rank-no">${index + 1}</span>
            <span class="rank-main"><span class="rank-name">${esc(item.name)}</span><span class="rank-bar"><i style="width:${Math.max(4, Math.round(item.revenue / maxRevenue * 100))}%"></i></span></span>
            <span class="rank-value">${money(item.revenue)}</span>
          </div>`;
        }).join('')
      : `<div class="rank-empty">这个月还没有成品销售记录。</div>`;

    return `<header class="page-head"><div><p class="eyebrow">${esc(state.data.factoryName)}</p><h1>报表</h1></div></header>
    ${renderMonthBar()}
    <div class="metric-grid">
      <div class="metric"><div class="metric-label"><i class="metric-dot in"></i>材料采购</div><div class="metric-value">${money(stats.materialPurchase)}</div></div>
      <div class="metric"><div class="metric-label"><i class="metric-dot out"></i>销售收入</div><div class="metric-value">${money(stats.sales)}</div></div>
      <div class="metric"><div class="metric-label"><i class="metric-dot profit"></i>估算毛利</div><div class="metric-value ${stats.gross < 0 ? 'is-neg' : ''}">${money(stats.gross)}</div></div>
      <div class="metric"><div class="metric-label"><i class="metric-dot count"></i>单据数</div><div class="metric-value">${stats.total}<span class="metric-unit">笔</span></div></div>
      <div class="metric"><div class="metric-label"><i class="metric-dot production"></i>成品入库</div><div class="metric-value">${money(stats.production)}</div></div>
      <div class="metric"><div class="metric-label"><i class="metric-dot issue"></i>领料成本</div><div class="metric-value">${money(stats.materialIssue)}</div></div>
    </div>
    <p class="metric-note">毛利 = 销售收入 − 已售成品成本；成品成本按入库成本移动加权平均。领料成本单列。</p>
    <section class="export-card">
      <div class="export-head"><span class="export-icon">${icon('sheet', 21)}</span><div><h2>导出电子表格</h2><p>汇总、采购、领料、入库、销售、库存 6 张表</p></div></div>
      <button class="primary-btn" data-action="export">${icon('download', 18)}导出电子表格</button>
    </section>
    <div class="section-head"><h2>成品销售排行</h2><span class="section-note">按销售金额</span></div>
    <div class="card">${rankingHtml}</div>
    <div class="section-head"><h2>数据</h2></div>
    <div class="card data-list">
      <button class="data-row" data-action="factory"><span class="data-icon">${icon('building', 16)}</span><span class="data-label">工厂名称</span><span class="data-value">${esc(state.data.factoryName)}</span>${icon('chevronRight', 16)}</button>
      <button class="data-row" data-action="export-backup"><span class="data-icon">${icon('download', 16)}</span><span class="data-label">导出备份（JSON）</span><span class="data-value">可恢复</span>${icon('chevronRight', 16)}</button>
      <button class="data-row" data-action="import-backup"><span class="data-icon">${icon('refresh', 16)}</span><span class="data-label">导入备份（JSON）</span>${icon('chevronRight', 16)}</button>
      ${corruptBackup && corruptBackup !== 'FAILED' ? `<button class="data-row" data-action="download-raw-backup"><span class="data-icon">${icon('download', 16)}</span><span class="data-label">下载原始备份</span></button>` : ''}
      <button class="data-row" data-action="reset-demo"><span class="data-icon">${icon('refresh', 16)}</span><span class="data-label">恢复示例数据</span></button>
      <button class="data-row danger" data-action="clear-data"><span class="data-icon">${icon('trash', 16)}</span><span class="data-label">清空全部数据</span></button>
    </div>
    <input id="backup-file" type="file" accept=".json,application/json" hidden>
    <p class="footnote">数据只保存在这台设备的浏览器里，不会上传。<br>JSON 备份可恢复；Excel 只能查看。库存总值 ${money(totalStockValue)}</p>`;
  }

  function baseTitle() {
    return '厂记 · ' + state.data.factoryName;
  }

  function setDocTitle(label) {
    document.title = label ? label + ' · 厂记' : baseTitle();
  }

  function toast(message) {
    if (!toastEl) return;
    toastEl.textContent = message;
    toastEl.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.classList.remove('show');
    }, 2400);
  }

  function sheetHead(title, mode) {
    if (mode === 'close') {
      return `<div class="sheet-head"><span></span><h2 class="sheet-title" id="sheet-title">${esc(title)}</h2><button class="sheet-close" data-sheet-close aria-label="关闭">${icon('close', 18)}</button></div>`;
    }
    return `<div class="sheet-head"><button class="sheet-cancel" data-sheet-close>取消</button><h2 class="sheet-title" id="sheet-title">${esc(title)}</h2><span></span></div>`;
  }

  function mountSheet(html) {
    sheetSeq++;
    app.inert = true;
    sheetRoot.innerHTML = `<div class="sheet-layer"><div class="sheet-backdrop" data-sheet-close></div><section class="sheet" role="dialog" aria-modal="true" aria-labelledby="sheet-title"><div class="sheet-grabber"></div>${html}</section></div>`;
    document.body.classList.add('sheet-open');
    var layer = sheetRoot.firstElementChild;
    requestAnimationFrame(function () {
      if (layer) layer.classList.add('is-open');
    });
    setTimeout(function () {
      var target = sheetRoot.querySelector('[data-autofocus]');
      if (target) {
        try { target.focus({ preventScroll: true }); } catch (err) { target.focus(); }
      }
    }, 330);
  }

  function closeSheet(after) {
    var layer = sheetRoot.querySelector('.sheet-layer');
    document.body.classList.remove('sheet-open');
    app.inert = false;
    sheetSeq++;
    var seq = sheetSeq;
    if (layer) layer.classList.remove('is-open');
    setTimeout(function () {
      if (seq !== sheetSeq) return;
      sheetRoot.innerHTML = '';
      setDocTitle('');
      confirmCallback = null;
      if (state.uiState === 'addout' || state.uiState === 'export') {
        state.uiState = state.tab;
        updateURL(state.tab);
      }
      if (after) after();
    }, 300);
  }

  function openRecordSheet(mode, presetProductId) {
    mode = MODE_META[mode] ? mode : 'purchase';
    var meta = MODE_META[mode];
    formBusy = false;
    setDocTitle(meta.title);
    var products = state.data.products.filter(function (p) { return p.kind === meta.kind; }).sort(function (a, b) { return a.name.localeCompare(b.name, 'zh-CN'); });
    var selectedId = '';
    if (presetProductId) {
      var preset = productById(presetProductId);
      if (preset && preset.kind === meta.kind) selectedId = preset.id;
    }
    if (!selectedId && products.length === 1) selectedId = products[0].id;
    if (!products.length) selectedId = '__new';
    var isNew = selectedId === '__new';
    var selectedProduct = selectedId && selectedId !== '__new' ? productById(selectedId) : null;
    var unit = selectedProduct ? selectedProduct.unit : (meta.kind === 'material' ? '公斤' : '件');
    var parties = [];
    state.data.records.filter(function (r) { return recordMode(r) === mode && r.party; }).forEach(function (r) {
      if (parties.indexOf(r.party) === -1) parties.push(r.party);
    });
    var options = '<option value="">请选择' + (meta.kind === 'material' ? '原料' : '成品') + '</option>' + products.map(function (p) {
      return `<option value="${attr(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.name)} · ${esc(p.spec)}</option>`;
    }).join('') + '<option value="__new" ' + (isNew ? 'selected' : '') + '>＋ 新增' + (meta.kind === 'material' ? '原料' : '成品') + '…</option>';
    var partyValue = mode === 'produce' ? '本厂车间' : mode === 'issue' ? '生产车间' : '';
    var initialPrice = mode === 'issue' && selectedProduct ? currentAvgCost(selectedProduct.id) : '';

    formContext = { mode: mode, type: meta.type, kind: meta.kind };

    mountSheet(sheetHead(meta.title, 'cancel') +
      `<div class="sheet-body">
        <div id="form-error" class="form-error" role="alert" hidden></div>
        <form id="record-form" novalidate>
          <div class="form-card">
            <label class="form-row"><span class="form-label">日期</span><input class="form-control" id="f-date" name="date" type="date" value="${todayISO()}" max="${todayISO()}" required></label>
            <label class="form-row"><span class="form-label">${meta.kind === 'material' ? '原料' : '成品'}</span><span class="select-wrap"><select id="f-product" name="product">${options}</select>${icon('chevronDown', 16)}</span></label>
          </div>
          <div class="form-card new-fields" id="new-fields" ${isNew ? '' : 'hidden'}>
            <div class="form-row"><span class="form-label">名称</span><input class="form-control" id="f-new-name" maxlength="30" placeholder="${meta.kind === 'material' ? '如：丝棉' : '如：户外吧椅'}"></div>
            <div class="form-row"><span class="form-label">规格</span><input class="form-control" id="f-new-spec" maxlength="30" placeholder="${meta.kind === 'material' ? '如：高弹 3D' : '如：柚木 60cm'}"></div>
            <div class="form-row"><span class="form-label">单位</span><span class="select-wrap"><select id="f-new-unit">${UNITS.map(function (u) { return `<option value="${u}" ${u === (meta.kind === 'material' ? '公斤' : '件') ? 'selected' : ''}>${u}</option>`; }).join('')}</select>${icon('chevronDown', 16)}</span></div>
            <div class="form-row"><span class="form-label">安全库存</span><input class="form-control" id="f-new-min" inputmode="decimal" placeholder="0（选填）"></div>
          </div>
          <div class="form-card">
            <label class="form-row"><span class="form-label">数量</span><input class="form-control" id="f-qty" name="qty" inputmode="decimal" placeholder="0" required><span class="form-unit" id="qty-unit">${esc(unit)}</span></label>
            <label class="form-row"><span class="form-label">${meta.priceLabel}</span><input class="form-control" id="f-price" name="price" inputmode="decimal" placeholder="0.00" value="${initialPrice === '' ? '' : round2(initialPrice)}" ${mode === 'issue' ? 'readonly' : ''}><span class="form-unit">元</span></label>
            <label class="form-row"><span class="form-label">${meta.partyLabel}</span><input class="form-control" id="f-party" maxlength="30" list="party-list" value="${attr(partyValue)}" placeholder="${meta.partyPlaceholder}"></label>
            <label class="form-row"><span class="form-label">备注</span><input class="form-control" id="f-note" maxlength="50" placeholder="选填"></label>
          </div>
          <datalist id="party-list">${parties.map(function (p) { return `<option value="${attr(p)}"></option>`; }).join('')}</datalist>
          <p class="form-note" id="form-hint"></p>
          <div class="form-total"><span class="form-total-label">${meta.amountLabel}</span><span class="form-total-value" id="amount-preview">¥0.00</span></div>
          <div class="sheet-actions"><button class="primary-btn" type="submit" id="save-btn">保存并记入</button></div>
        </form>
      </div>`);

    setTimeout(function () {
      updateFormHints();
      updateAmount();
    }, 0);
  }

  function updateFormHints() {
    if (!formContext) return;
    var meta = MODE_META[formContext.mode];
    var type = meta.type;
    var mode = formContext.mode;
    var select = document.getElementById('f-product');
    if (!select) return;
    var isNew = select.value === '__new';
    var newFields = document.getElementById('new-fields');
    if (newFields) newFields.hidden = !isNew;
    var dateInput = document.getElementById('f-date');
    var date = dateInput ? dateInput.value : todayISO();
    var unit = '';
    var hint = '';
    var warn = false;
    var product = !isNew && select.value ? productById(select.value) : null;
    var priceInput = document.getElementById('f-price');

    if (isNew) {
      var unitSelect = document.getElementById('f-new-unit');
      unit = unitSelect ? unitSelect.value : (meta.kind === 'material' ? '公斤' : '件');
      if (type === 'out') {
        hint = mode === 'issue' ? '新原料当前库存为 0，请先做材料采购。' : '新成品当前库存为 0，请先做成品入库。';
        warn = true;
      } else {
        hint = '保存后会同时建立' + (meta.kind === 'material' ? '原料' : '成品') + '档案，安全库存可留空。';
      }
    } else if (product) {
      unit = product.unit;
      var available = stockAsOf(product.id, date);
      var qtyInput = document.getElementById('f-qty');
      var wanted = qtyInput ? parseNumber(qtyInput.value) : 0;
      if (type === 'out') {
        var short = isFinite(wanted) && wanted > available + 0.0001;
        hint = (date === todayISO() ? '当前可用库存 ' : '所选日期可用库存 ') + qty(available) + ' ' + unit;
        if (available <= 0) {
          hint += mode === 'issue' ? '，请先做材料采购' : '，请先做成品入库';
          warn = true;
        } else if (short) {
          hint += mode === 'issue' ? '，不够本次领用' : '，不够本次出货';
          warn = true;
        }
        if (mode === 'issue' && priceInput) {
          var cost = currentAvgCost(product.id);
          priceInput.value = round2(cost);
          hint += ' · 按平均成本 ' + money(cost);
        }
      } else {
        hint = '当前库存 ' + qty(stockOf(product.id)) + ' ' + unit + ' · 当前平均成本 ' + money(currentAvgCost(product.id));
        if (mode === 'produce' && priceInput && priceInput.value === '' && currentAvgCost(product.id) > 0) {
          priceInput.value = round2(currentAvgCost(product.id));
        }
      }
    } else {
      hint = '选择一项' + (meta.kind === 'material' ? '原料' : '成品') + '，或新增档案。';
    }

    var unitEl = document.getElementById('qty-unit');
    if (unitEl) unitEl.textContent = unit || '单位';
    var hintEl = document.getElementById('form-hint');
    if (hintEl) {
      hintEl.textContent = hint;
      hintEl.classList.toggle('warn', warn);
    }
    updateAmount();
  }

  function updateAmount() {
    var qtyInput = document.getElementById('f-qty');
    var priceInput = document.getElementById('f-price');
    var preview = document.getElementById('amount-preview');
    if (!qtyInput || !priceInput || !preview) return;
    var q = parseNumber(qtyInput.value);
    var p = parseNumber(priceInput.value);
    var amount = (isFinite(q) && q > 0 && isFinite(p) && p >= 0) ? round2(q * p) : 0;
    preview.textContent = money(amount);
  }

  function showFormError(message, fieldId) {
    formBusy = false;
    var saveBtn = document.getElementById('save-btn');
    if (saveBtn) saveBtn.disabled = false;
    var box = document.getElementById('form-error');
    if (box) {
      box.innerHTML = icon('alert', 15) + '<span>' + esc(message) + '</span>';
      box.hidden = false;
    }
    if (fieldId) {
      var field = document.getElementById(fieldId);
      if (field) {
        try { field.focus({ preventScroll: true }); } catch (err) { field.focus(); }
        if (field.scrollIntoView) field.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    }
  }

  function submitRecordForm() {
    if (!formContext) return;
    if (formBusy) return;
    syncFromStorage(false);
    formBusy = true;
    var saveBtn = document.getElementById('save-btn');
    if (saveBtn) saveBtn.disabled = true;
    var err = document.getElementById('form-error');
    if (err) err.hidden = true;
    var meta = MODE_META[formContext.mode];
    var mode = formContext.mode;
    var type = meta.type;
    var dateInput = document.getElementById('f-date');
    var date = dateInput ? dateInput.value : '';
    if (!isValidISODate(date)) return showFormError('请选择有效的日期。', 'f-date');
    if (date > todayISO()) return showFormError('日期不能晚于今天。', 'f-date');

    var select = document.getElementById('f-product');
    if (!select) return showFormError('表单没有加载完整，请关闭后重试。', 'save-btn');
    var isNew = select.value === '__new';
    var product = null;
    if (!isNew) {
      if (!select.value) return showFormError('请选择一项' + (meta.kind === 'material' ? '原料' : '成品') + '。', 'f-product');
      product = productById(select.value);
      if (!product || product.kind !== meta.kind) return showFormError('这项货品不存在，请重新选择。', 'f-product');
    } else {
      var name = document.getElementById('f-new-name').value.trim();
      var spec = document.getElementById('f-new-spec').value.trim();
      var unitSelect = document.getElementById('f-new-unit');
      var unit = unitSelect ? unitSelect.value : (meta.kind === 'material' ? '公斤' : '件');
      var minInput = document.getElementById('f-new-min');
      var minStock = minInput && minInput.value !== '' ? parseNumber(minInput.value) : 0;
      if (!name) return showFormError('请填写名称。', 'f-new-name');
      if (!isFinite(minStock) || minStock < 0) return showFormError('安全库存不能是负数。', 'f-new-min');
      if (type === 'out') return showFormError(mode === 'issue' ? '新原料还没有库存，请先做材料采购。' : '新成品还没有库存，请先做成品入库。', 'f-qty');
      product = { id: uid('p'), kind: meta.kind, name: name, spec: spec, unit: unit, minStock: round3(minStock), createdAt: Date.now() };
    }

    var qtyInput = document.getElementById('f-qty');
    var priceInput = document.getElementById('f-price');
    var qtyValue = qtyInput ? round3(parseNumber(qtyInput.value)) : NaN;
    if (!isFinite(qtyValue) || qtyValue <= 0) return showFormError('数量要大于 0。', 'f-qty');
    if (qtyValue > 10000000) return showFormError('数量太大了，请检查是否填错。', 'f-qty');

    var priceValue;
    if (mode === 'issue') {
      priceValue = round2(currentAvgCost(product.id));
    } else {
      priceValue = priceInput ? parseNumber(priceInput.value) : NaN;
      if (!priceInput || priceInput.value.trim() === '') return showFormError('请填写' + meta.priceLabel + '。', 'f-price');
      if (!isFinite(priceValue) || priceValue < 0) return showFormError(meta.priceLabel + '不能是负数。', 'f-price');
      if (priceValue > 100000000) return showFormError(meta.priceLabel + '太大了，请检查是否填错。', 'f-price');
      priceValue = round2(priceValue);
    }

    if (type === 'out') {
      var available = isNew ? 0 : stockAsOf(product.id, date);
      if (qtyValue > available + 0.0001) {
        return showFormError((mode === 'issue' ? '可用原料只有 ' : '可用成品只有 ') + qty(available) + ' ' + product.unit + '，不能' + (mode === 'issue' ? '领用 ' : '出货 ') + qty(qtyValue) + ' ' + product.unit + '。', 'f-qty');
      }
      if (!isNew && wouldGoNegativeWithRecord(product.id, date, 'out', qtyValue)) {
        return showFormError('这笔' + (mode === 'issue' ? '领用' : '出货') + '会让之后某天的库存变成负数，请先补录入库或调整日期。', 'f-qty');
      }
    }

    var amount = round2(qtyValue * priceValue);
    var record = {
      id: uid('r'),
      type: type,
      date: date,
      productId: product.id,
      qty: round3(qtyValue),
      price: round2(priceValue),
      party: (document.getElementById('f-party').value || '').trim(),
      note: (document.getElementById('f-note').value || '').trim(),
      createdAt: Date.now()
    };

    if (isNew) state.data.products.push(product);
    state.data.records.push(record);
    if (!persist()) {
      state.data.records.pop();
      if (isNew) state.data.products.pop();
      showFormError('保存失败：另一个页面更新了账目，或本机存储不可用。请刷新后重试。', 'f-qty');
      return;
    }

    closeSheet();
    state.month = date.slice(0, 7);
    state.tab = mode === 'purchase' ? 'purchases' : mode === 'sale' ? 'sales' : 'stock';
    state.uiState = state.tab;
    setDocTitle('');
    render();
    updateURL(state.tab);
    window.scrollTo(0, 0);
    var remaining = stockOf(product.id);
    if (mode === 'purchase') {
      toast('已记入采购 · ' + product.name + ' ' + qty(record.qty) + product.unit + ' · ' + money(amount));
    } else if (mode === 'produce') {
      toast('已入库 · ' + product.name + ' ' + qty(record.qty) + product.unit + ' · 成本 ' + money(amount));
    } else if (mode === 'issue') {
      toast('已领料 · ' + product.name + ' ' + qty(record.qty) + product.unit + ' · 成本 ' + money(amount));
    } else {
      toast('已出货 · 库存剩 ' + qty(remaining) + ' ' + product.unit);
    }
  }
  function openRecordDetail(id) {
    var record = null;
    for (var i = 0; i < state.data.records.length; i++) {
      if (state.data.records[i].id === id) { record = state.data.records[i]; break; }
    }
    if (!record) return;
    var p = productById(record.productId);
    var amount = recordAmount(record);
    var blocked = wouldGoNegative(record.productId, record.id);
    var name = p ? p.name : '已删除货品';
    var unit = p ? p.unit : '';
    var mode = recordMode(record);
    var meta = MODE_META[mode];
    var priceLabel = mode === 'issue' ? '领用单价' : mode === 'produce' ? '单位成本' : meta.priceLabel;
    var partyLabel = meta.partyLabel;
    setDocTitle('流水详情');

    mountSheet(sheetHead('流水详情', 'close') +
      `<div class="sheet-body">
        <div class="detail-hero">
          <span class="type-badge ${mode}">${icon(recordIconName(record), 13)}${recordLabel(record)}</span>
          <div class="detail-amount">${money(amount)}</div>
          <div class="detail-sub">${dateLabel(record.date)}</div>
        </div>
        <dl class="form-card detail-list">
          <div class="detail-row"><dt>货品</dt><dd>${esc(name)}</dd></div>
          <div class="detail-row"><dt>规格</dt><dd>${esc(p ? p.spec : '—')}</dd></div>
          <div class="detail-row"><dt>数量</dt><dd class="num">${qty(record.qty)} ${esc(unit)}</dd></div>
          <div class="detail-row"><dt>${priceLabel}</dt><dd class="num">${money(recordUnitPrice(record))} / ${esc(unit)}</dd></div>
          <div class="detail-row"><dt>${partyLabel}</dt><dd>${esc(record.party || '—')}</dd></div>
          <div class="detail-row"><dt>备注</dt><dd>${esc(record.note || '—')}</dd></div>
        </dl>
        <button class="danger-btn" data-action="delete-record" data-id="${attr(record.id)}" ${blocked ? 'disabled' : ''}>${icon('trash', 17)}删除这笔</button>
        ${blocked ? `<p class="footnote">删除后库存会变成负数，请先处理这笔之后的出库记录。</p>` : `<p class="footnote">删除后无法恢复，请确认后再操作。</p>`}
      </div>`);
  }

  function requestDeleteRecord(id) {
    syncFromStorage(false);
    var record = null;
    for (var i = 0; i < state.data.records.length; i++) {
      if (state.data.records[i].id === id) { record = state.data.records[i]; break; }
    }
    if (!record) return;
    var p = productById(record.productId);
    if (wouldGoNegative(record.productId, record.id)) {
      toast('删除后库存会变成负数，请先处理后续出货。');
      return;
    }
    var name = p ? p.name : '这笔记录';
    closeSheet(function () {
      openConfirm({
        title: '删除记录',
        icon: 'trash',
        danger: true,
        message: '删除 ' + dateLabel(record.date) + ' 的' + recordLabel(record) + '「' + name + '」后无法恢复。',
        confirmText: '删除',
        onConfirm: function () {
          var previousRecords = state.data.records;
          state.data.records = state.data.records.filter(function (r) { return r.id !== record.id; });
          if (!persist()) {
            state.data.records = previousRecords;
            toast('删除没有保存，请刷新后重试');
            return;
          }
          render();
          toast('记录已删除');
        }
      });
    });
  }

  function openProductSheet(id) {
    var item = null;
    inventory().forEach(function (p) { if (p.id === id) item = p; });
    if (!item) return;
    var records = state.data.records.filter(function (r) { return r.productId === id; }).sort(sortRecords);
    var recent = records.slice(0, 3);
    var archiveTitle = item.kind === 'material' ? '原料档案' : '成品档案';
    setDocTitle(archiveTitle);
    var mini = recent.length ? recent.map(function (r) {
      var sign = recordMode(r) === 'purchase' ? '−' : recordMode(r) === 'sale' ? '+' : '';
      return `<div class="mini-row"><span>${dateLabel(r.date)} · ${recordLabel(r)}</span><b>${sign}${money(recordAmount(r))}</b></div>`;
    }).join('') : `<div class="rank-empty">还没有流水。</div>`;

    mountSheet(sheetHead(archiveTitle, 'close') +
      `<div class="sheet-body">
        <div class="product-hero">
          <div class="product-name">${esc(item.name)}</div>
          <div class="product-spec">${item.kind === 'material' ? '原料' : '成品'} · ${esc(item.spec)} · 单位 ${esc(item.unit)}</div>
          <div class="product-stats">
            <div class="product-stat"><div class="product-stat-label">当前库存</div><div class="product-stat-value ${item.low ? 'warn' : ''}">${qty(item.stock)}<small>${esc(item.unit)}</small></div></div>
            <div class="product-stat"><div class="product-stat-label">当前平均成本</div><div class="product-stat-value">${money(item.avgCost)}</div></div>
            <div class="product-stat"><div class="product-stat-label">库存金额</div><div class="product-stat-value">${money(item.value)}</div></div>
            <div class="product-stat"><div class="product-stat-label">安全库存</div><div class="product-stat-value">${qty(item.minStock)}<small>${esc(item.unit)}</small></div></div>
          </div>
        </div>
        <div class="product-actions">
          ${item.kind === 'material'
            ? `<button class="primary-btn" data-action="product-purchase" data-id="${attr(item.id)}">${icon('in', 17)}记采购</button><button class="ghost-btn" data-action="product-issue" data-id="${attr(item.id)}" ${item.stock <= 0 ? 'disabled' : ''}>${icon('out', 17)}领料</button>`
            : `<button class="primary-btn" data-action="product-produce" data-id="${attr(item.id)}">${icon('box', 17)}成品入库</button><button class="ghost-btn" data-action="product-sale" data-id="${attr(item.id)}" ${item.stock <= 0 ? 'disabled' : ''}>${icon('out', 17)}记出货</button>`}
        </div>
        ${item.stock <= 0 ? `<p class="form-note warn">库存为 0，暂时不能${item.kind === 'material' ? '领用' : '出货'}。</p>` : ''}
        <div class="section-head"><h2>最近流水</h2><span class="section-note">${records.length} 笔</span></div>
        <div class="card">${mini}</div>
        <p class="footnote">库存 = 入库数量 − 出库数量</p>
      </div>`);
  }

  function exportSelection(scope) {
    scope = scope === 'month' ? 'month' : 'all';
    var records = state.data.records.filter(function (r) {
      return scope === 'all' || r.date.slice(0, 7) === state.month;
    }).slice().sort(sortRecordsAsc);
    return {
      scope: scope,
      label: scope === 'all' ? '全部数据' : monthLabel(state.month),
      records: records,
      purchases: records.filter(function (r) { return recordMode(r) === 'purchase'; }),
      issues: records.filter(function (r) { return recordMode(r) === 'issue'; }),
      produces: records.filter(function (r) { return recordMode(r) === 'produce'; }),
      sales: records.filter(function (r) { return recordMode(r) === 'sale'; })
    };
  }

  function openExportSheet() {
    setDocTitle('导出电子表格');
    mountSheet(sheetHead('导出电子表格', 'close') +
      `<div class="sheet-body">
        <p class="sheet-caption">选择范围，下载后可用 Excel、Numbers 或 WPS 打开。</p>
        <div class="range-options">
          <button class="range-row ${state.exportScope === 'all' ? 'active' : ''}" data-export-scope="all" role="radio" aria-checked="${state.exportScope === 'all'}">
            <span class="range-radio">${icon('check', 12)}</span><span class="range-text"><b>全部数据</b><span>所有采购、领料、入库和销售记录</span></span>
          </button>
          <button class="range-row ${state.exportScope === 'month' ? 'active' : ''}" data-export-scope="month" role="radio" aria-checked="${state.exportScope === 'month'}">
            <span class="range-radio">${icon('check', 12)}</span><span class="range-text"><b>${monthLabel(state.month)}</b><span>只导出这个月的记录</span></span>
          </button>
        </div>
        <p class="export-summary" id="export-summary"></p>
        <div class="export-contents">
          <div class="export-content-row">${icon('check', 14)}<span>汇总</span><b>指标与月度汇总</b></div>
          <div class="export-content-row">${icon('check', 14)}<span>材料采购</span><b id="export-count-purchase"></b></div>
          <div class="export-content-row">${icon('check', 14)}<span>材料领用</span><b id="export-count-issue"></b></div>
          <div class="export-content-row">${icon('check', 14)}<span>成品入库</span><b id="export-count-produce"></b></div>
          <div class="export-content-row">${icon('check', 14)}<span>销售出货</span><b id="export-count-sale"></b></div>
          <div class="export-content-row">${icon('check', 14)}<span>库存</span><b id="export-count-stock"></b></div>
        </div>
        <button class="primary-btn" data-action="download-export">${icon('download', 18)}下载 .xlsx</button>
        <p class="export-note">6 张工作表 · Excel、Numbers、WPS 均可打开</p>
      </div>`);
    refreshExportSheet();
  }

  function refreshExportSheet() {
    var sel = exportSelection(state.exportScope);
    var buttons = sheetRoot.querySelectorAll('[data-export-scope]');
    for (var i = 0; i < buttons.length; i++) {
      var active = buttons[i].getAttribute('data-export-scope') === state.exportScope;
      buttons[i].classList.toggle('active', active);
      buttons[i].setAttribute('aria-checked', active ? 'true' : 'false');
    }
    var summary = document.getElementById('export-summary');
    if (summary) summary.textContent = '共 ' + sel.records.length + ' 笔 · 采购 ' + sel.purchases.length + ' / 领料 ' + sel.issues.length + ' / 入库 ' + sel.produces.length + ' / 销售 ' + sel.sales.length;
    var counts = {
      purchase: document.getElementById('export-count-purchase'),
      issue: document.getElementById('export-count-issue'),
      produce: document.getElementById('export-count-produce'),
      sale: document.getElementById('export-count-sale'),
      stock: document.getElementById('export-count-stock')
    };
    if (counts.purchase) counts.purchase.textContent = sel.purchases.length + ' 笔';
    if (counts.issue) counts.issue.textContent = sel.issues.length + ' 笔';
    if (counts.produce) counts.produce.textContent = sel.produces.length + ' 笔';
    if (counts.sale) counts.sale.textContent = sel.sales.length + ' 笔';
    if (counts.stock) counts.stock.textContent = state.data.products.length + ' 种';
  }

  function T(value, style) {
    return { v: value, s: style || 'text' };
  }

  function M(value) {
    return { v: round2(Number(value) || 0), s: 'money' };
  }

  function Q(value) {
    return { v: round3(Number(value) || 0), s: 'qty' };
  }

  function detailSheet(name, title, records, partyHeader, priceHeader, amountHeader, itemHeader) {
    var rows = [
      [T(state.data.factoryName + ' · ' + title, 'title')],
      [T('导出范围：' + exportSelection(state.exportScope).label + '    共 ' + records.length + ' 笔    导出时间：' + nowStamp(), 'subtitle')],
      [],
      [T('日期', 'header'), T(itemHeader, 'header'), T('规格', 'header'), T('数量', 'header'), T('单位', 'header'), T(priceHeader, 'header'), T(amountHeader, 'header'), T(partyHeader, 'header'), T('备注', 'header')]
    ];
    records.forEach(function (r) {
      var p = productById(r.productId);
      var amount = recordMode(r) === 'issue' ? recordAmount(r) : round2(r.qty * r.price);
      var unitPrice = recordMode(r) === 'issue' ? (r.qty > 0 ? amount / r.qty : 0) : r.price;
      rows.push([
        T(r.date, 'date'),
        T(p ? p.name : '已删除货品'),
        T(p ? p.spec : ''),
        Q(r.qty),
        T(p ? p.unit : '', 'center'),
        M(unitPrice),
        M(amount),
        T(r.party || ''),
        T(r.note || '')
      ]);
    });
    if (!records.length) rows.push([T('该范围暂无记录', 'muted')]);
    return { name: name, cols: [12, 20, 16, 10, 8, 12, 14, 18, 24], rows: rows, freezeRows: 4, headerRow: 4, autoFilter: true };
  }

  function buildWorkbook(scope) {
    if (!window.XLSXLite || typeof window.XLSXLite.buildXlsx !== 'function') {
      throw new Error('Excel 组件没有加载');
    }
    var sel = exportSelection(scope);
    var stats = statsForRecords(sel.records);
    var inv = inventory();
    var stockValue = inv.reduce(function (sum, p) { return sum + p.value; }, 0);
    var monthMap = {};
    sel.records.forEach(function (r) {
      var key = r.date.slice(0, 7);
      if (!monthMap[key]) monthMap[key] = [];
      monthMap[key].push(r);
    });
    var monthKeys = Object.keys(monthMap).sort();
    var summaryRows = [
      [T(state.data.factoryName + ' · 工厂记账', 'title')],
      [T('导出范围：' + sel.label + '    导出时间：' + nowStamp(), 'subtitle')],
      [],
      [T('指标', 'header'), T('数值', 'header'), T('说明', 'header')],
      [T('材料采购'), M(stats.materialPurchase), T('共 ' + stats.countPurchase + ' 笔', 'muted')],
      [T('销售收入'), M(stats.sales), T('共 ' + stats.countSale + ' 笔', 'muted')],
      [T('估算毛利'), M(stats.gross), T('销售收入 − 已售成品成本', 'muted')],
      [T('成品入库'), M(stats.production), T('共 ' + stats.countProduce + ' 笔', 'muted')],
      [T('领料成本'), M(stats.materialIssue), T('共 ' + stats.countIssue + ' 笔', 'muted')],
      [T('库存总值'), M(stockValue), T('当前 ' + inv.length + ' 种货品', 'muted')],
      [T('货品数量'), { v: inv.length, s: 'integer' }, T('种', 'muted')],
      [T('单据数'), { v: stats.total, s: 'integer' }, T('笔', 'muted')],
      [],
      [T('月度汇总', 'section')],
      [T('月份', 'header'), T('材料采购', 'header'), T('销售收入', 'header'), T('估算毛利', 'header'), T('成品入库', 'header'), T('材料领用', 'header'), T('单据数', 'header')]
    ];
    if (monthKeys.length) {
      monthKeys.forEach(function (key) {
        var s = statsForRecords(monthMap[key]);
        summaryRows.push([T(key), M(s.materialPurchase), M(s.sales), M(s.gross), M(s.production), M(s.materialIssue), { v: s.total, s: 'integer' }]);
      });
    } else {
      summaryRows.push([T('这个范围还没有账目', 'muted')]);
    }
    summaryRows.push([]);
    summaryRows.push([T('说明：毛利 = 销售收入 − 已售成品成本；成品成本按入库成本移动加权平均。领料成本单列，不重复计入毛利。库存为当前库存。', 'muted')]);

    var stockRows = [
      [T(state.data.factoryName + ' · 当前库存', 'title')],
      [T('导出时间：' + nowStamp() + '    共 ' + inv.length + ' 种货品', 'subtitle')],
      [],
      [T('类型', 'header'), T('货品', 'header'), T('规格', 'header'), T('库存', 'header'), T('单位', 'header'), T('当前平均成本', 'header'), T('库存金额', 'header'), T('安全库存', 'header'), T('状态', 'header')]
    ];
    inv.forEach(function (p) {
      stockRows.push([
        T(p.kind === 'material' ? '原料' : '成品', 'center'),
        T(p.name),
        T(p.spec),
        Q(p.stock),
        T(p.unit, 'center'),
        M(p.avgCost),
        M(p.value),
        Q(p.minStock),
        T(p.low ? '偏低' : '正常', p.low ? 'danger' : 'success')
      ]);
    });
    if (!inv.length) stockRows.push([T('还没有货品', 'muted')]);

    return window.XLSXLite.buildXlsx({
      sheets: [
        { name: '汇总', cols: [26, 16, 16, 16, 16, 16, 12], rows: summaryRows },
        detailSheet('材料采购', '材料采购', sel.purchases, '供应商', '采购单价', '采购金额', '原料'),
        detailSheet('材料领用', '材料领用', sel.issues, '领用车间', '领用单价', '领用成本', '原料'),
        detailSheet('成品入库', '成品入库', sel.produces, '生产批次', '单位成本', '入库成本', '成品'),
        detailSheet('销售出货', '销售出货', sel.sales, '客户', '销售单价', '销售金额', '成品'),
        { name: '库存', cols: [8, 20, 16, 10, 8, 12, 14, 10, 10], rows: stockRows, freezeRows: 4, headerRow: 4, autoFilter: true }
      ]
    });
  }
  function saveBlob(blob, fileName) {
    var url = URL.createObjectURL(blob);
    var link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }

  function downloadBackup() {
    try {
      var payload = {
        format: 'factory-ledger-backup',
        formatVersion: 1,
        app: '厂记',
        exportedAt: new Date().toISOString(),
        data: state.data
      };
      var safeName = state.data.factoryName.replace(/[\\/:*?"<>|\r\n]/g, '-') || '工厂';
      var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      saveBlob(blob, safeName + '-备份-' + todayISO() + '.json');
      toast('JSON 备份已生成，请保存到文件或网盘');
    } catch (err) {
      console.error('导出 JSON 备份失败', err);
      toast('备份导出失败，请重试');
    }
  }

  function importBackupFile(file) {
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('备份文件太大了，请确认选的是厂记的 JSON 备份');
      return;
    }
    file.text().then(function (text) {
      var parsed;
      try {
        parsed = JSON.parse(text);
      } catch (err) {
        toast('这个文件不是有效的 JSON 备份');
        return;
      }
      var raw = parsed && parsed.data ? parsed.data : parsed;
      if (!raw || !Array.isArray(raw.products) || !Array.isArray(raw.records)) {
        toast('备份格式不对，找不到货品或流水');
        return;
      }
      var normalized = normalizeData(raw);
      var sourceCount = raw.products.length + raw.records.length;
      var keptCount = normalized.products.length + normalized.records.length;
      pendingImport = {
        data: normalized,
        sourceCount: sourceCount,
        keptCount: keptCount,
        exportedAt: parsed && parsed.exportedAt ? String(parsed.exportedAt) : ''
      };
      var message = '导入会覆盖当前账目。备份里是 ' + normalized.products.length + ' 种货品、' + normalized.records.length + ' 笔流水。';
      if (keptCount < sourceCount) message += ' 有 ' + (sourceCount - keptCount) + ' 条格式异常，不会被导入。';
      if (parsed && parsed.exportedAt) message += ' 备份时间：' + String(parsed.exportedAt).slice(0, 19).replace('T', ' ') + '。';
      openConfirm({
        title: '导入备份',
        icon: 'refresh',
        danger: false,
        message: message,
        confirmText: '导入并覆盖',
        onConfirm: applyImportedBackup
      });
    }).catch(function (err) {
      console.error('读取备份失败', err);
      toast('读取备份失败，请重新选择文件');
    });
  }

  function applyImportedBackup() {
    if (!pendingImport) return;
    syncFromStorage(false);
    var previous = state.data;
    var imported = pendingImport.data;
    imported.rev = state.data.rev;
    state.data = imported;
    state.month = currentMonth();
    state.stockQuery = '';
    state.exportScope = 'all';
    if (!persist()) {
      state.data = previous;
      pendingImport = null;
      toast('导入没有保存，请刷新后重试');
      return;
    }
    pendingImport = null;
    state.tab = 'home';
    state.uiState = 'home';
    setDocTitle('');
    render();
    updateURL('home');
    window.scrollTo(0, 0);
    toast('备份已导入 · ' + state.data.products.length + ' 种货品 · ' + state.data.records.length + ' 笔流水');
  }

  function downloadRawBackup() {
    try {
      if (!corruptBackup || corruptBackup === 'FAILED') throw new Error('没有可下载的备份');
      var raw = localStorage.getItem(corruptBackup);
      if (!raw) throw new Error('备份内容不存在');
      var blob = new Blob([raw], { type: 'application/json' });
      saveBlob(blob, '原始账目备份-' + todayISO() + '.json');
      toast('原始备份已生成，请在下载里查看');
    } catch (err) {
      console.error('下载原始备份失败', err);
      toast('原始备份下载失败');
    }
  }

  function downloadExport() {
    try {
      var bytes = buildWorkbook(state.exportScope);
      var suffix = state.exportScope === 'all' ? '全部' : state.month;
      var safeName = state.data.factoryName.replace(/[\\/:*?"<>|\r\n]/g, '-') || '工厂';
      var fileName = safeName + '-记账-' + suffix + '-' + todayISO() + '.xlsx';
      var blob = new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      saveBlob(blob, fileName);
      toast('Excel 表格已生成，请在下载里查看');
    } catch (err) {
      console.error('导出失败', err);
      toast('导出失败，请重试');
    }
  }

  function openFactorySheet() {
    setDocTitle('工厂名称');
    mountSheet(sheetHead('工厂名称', 'cancel') +
      `<div class="sheet-body">
        <form id="factory-form" novalidate>
          <div class="form-card">
            <label class="form-row"><span class="form-label">名称</span><input class="form-control" id="factory-name" maxlength="30" value="${attr(state.data.factoryName)}" data-autofocus required></label>
          </div>
          <div class="form-error" id="factory-error" role="alert" hidden></div>
          <div class="sheet-actions"><button class="primary-btn" type="submit">保存</button></div>
        </form>
      </div>`);
  }

  function openConfirm(options) {
    confirmCallback = options.onConfirm || null;
    setDocTitle('请确认');
    var iconName = options.icon || (options.danger ? 'trash' : 'refresh');
    mountSheet(sheetHead('请确认', 'close') +
      `<div class="sheet-body confirm-body">
        <div class="confirm-icon ${options.danger ? '' : 'neutral'}">${icon(iconName, 22)}</div>
        <p class="confirm-msg">${esc(options.message || '')}</p>
        <div class="confirm-actions">
          <button class="primary-btn ${options.danger ? 'danger-solid' : ''}" data-confirm-action>${esc(options.confirmText || '确认')}</button>
          <button class="ghost-btn" data-sheet-close>取消</button>
        </div>
      </div>`);
  }

  function clearAllData() {
    syncFromStorage(false);
    var previous = state.data;
    state.data.products = [];
    state.data.records = [];
    state.month = currentMonth();
    state.stockQuery = '';
    state.exportScope = 'all';
    if (!persist()) {
      state.data = previous;
      toast('清空没有保存，请刷新后重试');
      return;
    }
    state.tab = 'home';
    state.uiState = 'home';
    setDocTitle('');
    render();
    updateURL('home');
    window.scrollTo(0, 0);
    toast('已清空全部数据');
  }

  function resetDemoData() {
    syncFromStorage(false);
    var previous = state.data;
    var keepName = state.data.factoryName;
    var previousRev = state.data.rev;
    state.data = seedData();
    state.data.factoryName = keepName;
    state.data.rev = previousRev;
    state.month = currentMonth();
    state.stockQuery = '';
    state.exportScope = 'all';
    if (!persist()) {
      state.data = previous;
      toast('恢复示例没有保存，请刷新后重试');
      return;
    }
    state.tab = 'home';
    state.uiState = 'home';
    setDocTitle('');
    render();
    updateURL('home');
    window.scrollTo(0, 0);
    toast('已恢复示例数据');
  }

  function shiftMonth(dir) {
    var parts = state.month.split('-');
    var d = new Date(Number(parts[0]), Number(parts[1]) - 1 + dir, 1);
    var key = d.getFullYear() + '-' + pad2(d.getMonth() + 1);
    if (key > currentMonth()) return;
    state.month = key;
    render();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function navigate(tab) {
    if (!STATE_TABS[tab] || ['addout', 'export'].indexOf(tab) !== -1) return;
    setDocTitle('');
    state.tab = tab;
    state.uiState = tab;
    closeSheet();
    render();
    updateURL(tab);
    window.scrollTo(0, 0);
  }

  function updateURL(tab) {
    try {
      var url = new URL(window.location.href);
      url.searchParams.set('state', tab);
      window.history.replaceState(null, '', url.toString());
    } catch (err) {
      /* file:// 下部分浏览器会拒绝 replaceState，忽略即可 */
    }
  }

  function handleAppClick(event) {
    var tabButton = event.target.closest('[data-tab]');
    if (tabButton) {
      navigate(tabButton.getAttribute('data-tab'));
      return;
    }
    var monthButton = event.target.closest('[data-month-dir]');
    if (monthButton) {
      shiftMonth(Number(monthButton.getAttribute('data-month-dir')));
      return;
    }
    var recordButton = event.target.closest('[data-record]');
    if (recordButton) {
      openRecordDetail(recordButton.getAttribute('data-record'));
      return;
    }
    var productButton = event.target.closest('[data-product]');
    if (productButton) {
      openProductSheet(productButton.getAttribute('data-product'));
      return;
    }
    var actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    var action = actionButton.getAttribute('data-action');
    if (action === 'add-purchase') openRecordSheet('purchase');
    else if (action === 'add-sale') openRecordSheet('sale');
    else if (action === 'add-produce') openRecordSheet('produce');
    else if (action === 'add-issue') openRecordSheet('issue');
    else if (action === 'export') openExportSheet();
    else if (action === 'export-backup') downloadBackup();
    else if (action === 'import-backup') {
      var backupInput = document.getElementById('backup-file');
      if (backupInput) backupInput.click();
    }
    else if (action === 'download-raw-backup') downloadRawBackup();
    else if (action === 'factory') openFactorySheet();
    else if (action === 'clear-data') {
      openConfirm({
        title: '清空全部数据',
        icon: 'trash',
        danger: true,
        message: '所有材料采购、领料、成品入库、销售和货品都会被删除，无法恢复。工厂名称会保留。',
        confirmText: '清空',
        onConfirm: clearAllData
      });
    } else if (action === 'reset-demo') {
      openConfirm({
        title: '恢复示例数据',
        icon: 'refresh',
        danger: false,
        message: '会用一套新的示例数据覆盖当前账目，无法撤销。工厂名称会保留。',
        confirmText: '恢复示例',
        onConfirm: resetDemoData
      });
    }
  }

  function handleSheetClick(event) {
    if (event.target.closest('[data-sheet-close]')) {
      closeSheet();
      return;
    }
    var scopeButton = event.target.closest('[data-export-scope]');
    if (scopeButton) {
      state.exportScope = scopeButton.getAttribute('data-export-scope') === 'month' ? 'month' : 'all';
      refreshExportSheet();
      return;
    }
    var confirmButton = event.target.closest('[data-confirm-action]');
    if (confirmButton) {
      var callback = confirmCallback;
      confirmCallback = null;
      closeSheet();
      if (callback) callback();
      return;
    }
    var actionButton = event.target.closest('[data-action]');
    if (!actionButton) return;
    var action = actionButton.getAttribute('data-action');
    var id = actionButton.getAttribute('data-id');
    if (action === 'delete-record') {
      requestDeleteRecord(id);
    } else if (action === 'product-purchase' || action === 'product-issue' || action === 'product-produce' || action === 'product-sale') {
      var mode = action === 'product-purchase' ? 'purchase' : action === 'product-issue' ? 'issue' : action === 'product-produce' ? 'produce' : 'sale';
      closeSheet(function () { openRecordSheet(mode, id); });
    } else if (action === 'download-export') {
      downloadExport();
    }
  }

  function handleSheetInput(event) {
    var target = event.target;
    if (!target || !target.id) return;
    if (['f-product', 'f-date', 'f-new-unit', 'f-qty'].indexOf(target.id) !== -1) {
      updateFormHints();
    }
    if (['f-qty', 'f-price'].indexOf(target.id) !== -1) {
      updateAmount();
    }
  }

  function handleSubmit(event) {
    if (event.target.id === 'record-form') {
      event.preventDefault();
      submitRecordForm();
      return;
    }
    if (event.target.id === 'factory-form') {
      event.preventDefault();
      syncFromStorage(false);
      var input = document.getElementById('factory-name');
      var err = document.getElementById('factory-error');
      var value = input ? input.value.trim() : '';
      if (!value) {
        if (err) {
          err.innerHTML = icon('alert', 15) + '<span>请填写工厂名称。</span>';
          err.hidden = false;
        }
        if (input) input.focus();
        return;
      }
      var previousName = state.data.factoryName;
      state.data.factoryName = value;
      if (!persist()) {
        state.data.factoryName = previousName;
        if (err) {
          err.innerHTML = icon('alert', 15) + '<span>保存失败：另一个页面更新了账目，或本机存储不可用。</span>';
          err.hidden = false;
        }
        return;
      }
      closeSheet();
      render();
      toast('工厂名称已更新');
    }
  }

  function handleKeydown(event) {
    var layer = sheetRoot.querySelector('.sheet-layer');
    if (!layer) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      closeSheet();
      return;
    }
    if (event.key !== 'Tab') return;
    var focusable = Array.prototype.slice.call(layer.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter(function (el) {
      return el.offsetParent !== null;
    });
    if (!focusable.length) return;
    var first = focusable[0];
    var last = focusable[focusable.length - 1];
    if (!layer.contains(document.activeElement)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleAppInput(event) {
    var target = event.target;
    if (!target || target.id !== 'stock-search') return;
    state.stockQuery = target.value;
    var rows = filteredInventory();
    var list = document.getElementById('stock-list');
    if (list) list.innerHTML = renderStockGroups(rows);
    var count = document.getElementById('stock-count');
    if (count) count.textContent = rows.length + ' 种';
  }

  function handleAppChange(event) {
    var target = event.target;
    if (!target || target.id !== 'backup-file') return;
    var file = target.files && target.files[0];
    target.value = '';
    if (file) importBackupFile(file);
  }

  function bindEvents() {
    app.addEventListener('click', handleAppClick);
    app.addEventListener('input', handleAppInput);
    app.addEventListener('change', handleAppChange);
    sheetRoot.addEventListener('click', handleSheetClick);
    sheetRoot.addEventListener('input', handleSheetInput);
    sheetRoot.addEventListener('change', handleSheetInput);
    document.addEventListener('submit', handleSubmit);
    document.addEventListener('keydown', handleKeydown);
    window.addEventListener('storage', function (event) {
      if (event.key === STORAGE_KEY) syncFromStorage(true);
    });
  }

  function registerOffline() {
    if (!('serviceWorker' in navigator)) return;
    var secure = location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1';
    if (!secure) return;
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('sw.js').catch(function (err) {
        console.warn('离线缓存没有注册成功', err);
      });
    });
  }

  function init() {
    state.data = loadData();
    if (!state.data.rev) state.data.rev = uid('rev');
    setDocTitle('');
    if (usedSeed && !corruptBackup) persist();
    try {
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
    } catch (storageErr) {
      /* 浏览器不支持持久化时仍照常使用，靠导出 Excel 备份 */
    }
    if (state.month > currentMonth()) state.month = currentMonth();
    var initial = new URLSearchParams(window.location.search).get('state') || 'home';
    if (STATE_TABS[initial]) {
      state.tab = STATE_TABS[initial];
      state.uiState = initial;
    } else {
      state.tab = 'home';
      state.uiState = 'home';
    }
    render();
    bindEvents();
    registerOffline();
    if (initial === 'addout') {
      openRecordSheet('sale');
    } else if (initial === 'export') {
      try {
        openExportSheet();
      } catch (err) {
        console.error(err);
        toast('导出面板打开失败：' + err.message);
      }
    }
  }

  init();
})();
