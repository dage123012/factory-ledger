(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.LedgerCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function outValue(record, getProductPrice) {
    var qty = Number(record.qty) || 0;
    var price = Number(record.price) || 0;
    if (!price && record.productId && typeof getProductPrice === 'function') {
      price = Number(getProductPrice(record.productId)) || 0;
    }
    if (qty > 0 && price > 0) return qty * price;
    return Number(record.amount) || 0;
  }

  function workItemAmount(item) {
    var qty = Number(item && item.qty) || 0;
    var rate = Number(item && item.rate) || 0;
    if (qty > 0 && rate > 0) return qty * rate;
    return Number(item && item.amount) || 0;
  }

  function calc(records, getProductPrice) {
    var out = { receivable: 0, received: 0, expense: 0, wage: 0, otherExpense: 0, gross: 0, cash: 0, categories: {} };
    records.forEach(function (r) {
      if (r.type === 'out') out.receivable += outValue(r, getProductPrice);
      if (r.type === 'receipt') out.received += Number(r.amount) || 0;
      if (r.type === 'expense') {
        out.expense += Number(r.amount) || 0;
        out.otherExpense += Number(r.amount) || 0;
        out.categories[r.category || '其他'] = (out.categories[r.category || '其他'] || 0) + (Number(r.amount) || 0);
      }
      if (r.type === 'wage') {
        out.expense += Number(r.amount) || 0;
        out.wage += Number(r.amount) || 0;
      }
      if (r.type === 'finishedIn' && Array.isArray(r.workItems)) {
        r.workItems.forEach(function (item) {
          var amount = workItemAmount(item);
          out.expense += amount;
          out.wage += amount;
        });
      }
      if (r.type === 'work') {
        var workAmount = workItemAmount(r);
        out.expense += workAmount;
        out.wage += workAmount;
      }
    });
    out.gross = out.receivable - out.expense;
    out.cash = out.received - out.expense;
    return out;
  }

  function wageEntries(records) {
    var out = [];
    records.forEach(function (r) {
      if (r.type === 'wage') {
        out.push({ worker: r.worker || '未填姓名', amount: Number(r.amount) || 0, date: r.date, factoryId: r.factoryId, processName: '', qty: 0, rate: 0, manual: true });
      }
      if (r.type === 'finishedIn' && Array.isArray(r.workItems)) {
        r.workItems.forEach(function (item) {
          out.push({ worker: item.worker || '未填姓名', amount: workItemAmount(item), date: r.date, factoryId: r.factoryId, processName: item.processName || '', qty: Number(item.qty) || 0, rate: Number(item.rate) || 0, manual: false });
        });
      }
      if (r.type === 'work') {
        out.push({ worker: r.worker || '未填姓名', amount: workItemAmount(r), date: r.date, factoryId: r.factoryId, processName: r.processName || '', qty: Number(r.qty) || 0, rate: Number(r.rate) || 0, manual: false });
      }
    });
    return out;
  }

  function allOutstanding(records, getProductPrice) {
    var receivable = 0;
    var received = 0;
    records.forEach(function (r) {
      if (r.type === 'out') receivable += outValue(r, getProductPrice);
      if (r.type === 'receipt') received += Number(r.amount) || 0;
    });
    return { receivable: receivable, received: received, unpaid: receivable - received };
  }

  function monthRecords(records, yearMonth) {
    return records.filter(function (r) { return String(r.date || '').slice(0, 7) === yearMonth; });
  }

  function nameKey(value) { return String(value == null ? '' : value).trim().toLowerCase(); }

  // A finished product consumes the same-named material in the same quantity.
  // If no material has that name, or several do, do not guess.
  function materialConsumption(records, products, materials) {
    var productById = {};
    (products || []).forEach(function (p) { productById[p.id] = p; });
    var materialsByName = {};
    (materials || []).forEach(function (m) {
      var key = nameKey(m.name);
      if (!key) return;
      if (!materialsByName[key]) materialsByName[key] = [];
      materialsByName[key].push(m.id);
    });
    var used = {};
    records.forEach(function (r) {
      if (r.type !== 'finishedIn') return;
      var p = productById[r.productId];
      if (!p) return;
      var ids = materialsByName[nameKey(p.name)] || [];
      if (ids.length !== 1) return;
      used[ids[0]] = (used[ids[0]] || 0) + (Number(r.qty) || 0);
    });
    return used;
  }

  function stockData(records, meta) {
    var materials = {};
    var products = {};
    records.forEach(function (r) {
      if (r.type === 'materialIn') { materials[r.materialId] = materials[r.materialId] || { in: 0, out: 0 }; materials[r.materialId].in += Number(r.qty) || 0; }
      if (r.type === 'materialOut') { materials[r.materialId] = materials[r.materialId] || { in: 0, out: 0 }; materials[r.materialId].out += Number(r.qty) || 0; }
      if (r.type === 'finishedIn') { products[r.productId] = products[r.productId] || { in: 0, out: 0 }; products[r.productId].in += Number(r.qty) || 0; }
      if (r.type === 'out') { products[r.productId] = products[r.productId] || { in: 0, out: 0 }; products[r.productId].out += Number(r.qty) || 0; }
    });
    var consumed = meta ? materialConsumption(records, meta.products, meta.materials) : {};
    Object.keys(consumed).forEach(function (id) {
      if (!materials[id]) materials[id] = { in: 0, out: 0 };
      materials[id].used = consumed[id];
    });
    Object.keys(materials).forEach(function (id) { if (materials[id].used === undefined) materials[id].used = 0; });
    return { materials: materials, products: products, consumed: consumed };
  }

  function finishedStock(records, factoryId, productId) {
    var qty = 0;
    records.forEach(function (r) {
      if (r.factoryId !== factoryId || r.productId !== productId) return;
      if (r.type === 'finishedIn') qty += Number(r.qty) || 0;
      if (r.type === 'out') qty -= Number(r.qty) || 0;
    });
    return qty;
  }

  function materialStock(records, factoryId, materialId, meta) {
    var qty = 0;
    records.forEach(function (r) {
      if (r.factoryId !== factoryId || r.materialId !== materialId) return;
      if (r.type === 'materialIn') qty += Number(r.qty) || 0;
      if (r.type === 'materialOut') qty -= Number(r.qty) || 0;
    });
    if (meta) {
      var scoped = records.filter(function (r) { return r.factoryId === factoryId; });
      var consumed = materialConsumption(scoped, meta.products, meta.materials);
      qty -= Number(consumed[materialId]) || 0;
    }
    return qty;
  }

  return { outValue: outValue, calc: calc, wageEntries: wageEntries, workItemAmount: workItemAmount, allOutstanding: allOutstanding, monthRecords: monthRecords, stockData: stockData, materialConsumption: materialConsumption, finishedStock: finishedStock, materialStock: materialStock };
});
