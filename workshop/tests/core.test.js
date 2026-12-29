'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Core = require('../core.js');
const XLSX = require('../xlsx-lite.js');

let passed = 0;
function test(name, fn) {
  try { fn(); passed += 1; console.log('  ok  ' + name); }
  catch (err) { console.error('FAIL  ' + name + '\n' + (err && err.stack || err)); process.exitCode = 1; }
}

console.log('厂记 · 车间记工 core tests');

test('日期与月份工具', () => {
  assert.strictEqual(Core.weekday('2026-12-29'), '周二');
  assert.strictEqual(Core.isDateKey('2026-02-30'), false);
  assert.strictEqual(Core.isDateKey('2026-12-29'), true);
  assert.strictEqual(Core.addDays('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(Core.addDays('2026-03-01', -1), '2026-02-28');
  assert.strictEqual(Core.shiftMonth('2026-12', 1), '2027-01');
  assert.strictEqual(Core.shiftMonth('2026-01', -1), '2025-12');
  assert.strictEqual(Core.monthLabel('2026-12'), '2026年12月');
  assert.strictEqual(Core.fullDateLabel('2026-12-29'), '2026年12月29日 周二');
  assert.strictEqual(Core.roundMoney(0.1 + 0.2), 0.3);
});

test('示例数据：29 日有今天和以前的记工，金额等于数量×工价', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  assert.strictEqual(data.workers.length, 6);
  assert.strictEqual(data.processes.length, 8);
  assert.strictEqual(data.demo, true);
  assert.ok(data.records.length > 20);
  assert.ok(data.records.every(r => r.date <= '2026-12-29'));
  assert.ok(data.records.every(r => r.amount === Core.roundMoney(r.qty * r.rate)));
  assert.strictEqual(Core.recordsOn(data, '2026-12-29').length, 6);
});

test('示例数据：每月 1 日也能生成，不出现未来日期', () => {
  const data = Core.makeSeed(new Date(2027, 0, 1));
  assert.ok(data.records.length === 6);
  assert.ok(data.records.every(r => r.date === '2027-01-01'));
  assert.strictEqual(Core.dayStats(data, '2027-01-01').entries, 6);
});

test('normalize：去重、过滤非法项并重算金额', () => {
  const raw = {
    workshop: ' 测试厂 ', adminName: '主管',
    workers: [{ id: 'a', name: '甲', team: '一组' }, { id: 'a', name: '重复' }, { id: '', name: '无 id' }, { id: 'b', name: '乙', active: false }],
    processes: [{ id: 'p', name: '焊接', rate: '2.5' }, { id: 'p', name: '重复' }, { id: 'q', name: '零工价', rate: 0 }],
    records: [
      { id: 'r1', workerId: 'a', workerName: '甲', processId: 'p', processName: '焊接', date: '2026-12-01', qty: 4, rate: 2.5, amount: 999 },
      { id: 'r1', workerId: 'a', processId: 'p', date: '2026-12-01', qty: 1, rate: 2.5, amount: 2.5 },
      { id: 'r2', workerId: 'a', processId: 'p', date: '2026-12-01', qty: 0, rate: 2.5 },
      { id: 'r3', workerId: 'a', processId: 'p', date: 'bad', qty: 1, rate: 2.5 },
      { id: 'r4', workerId: 'x', workerName: '已离开', processId: 'z', processName: '旧工序', date: '2026-12-02', qty: 3, rate: 1.1, amount: 3.3 }
    ]
  };
  const d = Core.normalize(raw);
  assert.strictEqual(d.workshop, '测试厂');
  assert.strictEqual(d.workers.length, 2);
  assert.strictEqual(d.processes.length, 1);
  assert.strictEqual(d.records.length, 2);
  assert.strictEqual(d.records[0].amount, 10);
  assert.strictEqual(d.records[1].amount, 3.3);
  assert.strictEqual(Core.workerName(d, 'x', '已离开'), '已离开');
  assert.strictEqual(Core.processName(d, 'z', '旧工序'), '旧工序');
  assert.strictEqual(d.records[0].source, 'admin');
  assert.throws(() => Core.normalize(null));
});

test('按天、按月统计一致', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  const month = Core.recordsInMonth(data, '2026-12');
  const total = month.reduce((a, r) => a + r.amount, 0);
  const ms = Core.monthStats(data, '2026-12');
  assert.strictEqual(ms.amount, Core.roundMoney(total));
  assert.strictEqual(ms.qty, month.reduce((a, r) => a + r.qty, 0));
  assert.strictEqual(ms.entries, month.length);
  const workers = Core.summarizeWorkers(data, '2026-12');
  assert.strictEqual(Core.roundMoney(workers.reduce((a, r) => a + r.amount, 0)), ms.amount);
  assert.strictEqual(workers.reduce((a, r) => a + r.qty, 0), ms.qty);
  assert.strictEqual(Core.roundMoney(Core.summarizeProcesses(data, '2026-12').reduce((a, r) => a + r.amount, 0)), ms.amount);
  for (let i = 1; i < workers.length; i++) assert.ok(workers[i - 1].amount >= workers[i].amount);
});

test('个人月度明细：工序拆分之和等于个人合计', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  const top = Core.summarizeWorkers(data, '2026-12')[0];
  const detail = Core.workerDetail(data, top.workerId, '2026-12');
  assert.strictEqual(detail.amount, top.amount);
  assert.strictEqual(detail.qty, top.qty);
  assert.strictEqual(detail.entries, top.entries);
  assert.strictEqual(Core.roundMoney(detail.breakdown.reduce((a, r) => a + r.amount, 0)), top.amount);
  assert.ok(detail.records.every(r => r.workerId === top.workerId));
  for (let i = 1; i < detail.records.length; i++) assert.ok(detail.records[i - 1].date >= detail.records[i].date);
});

test('多档工价分开记，不把历史单价覆盖', () => {
  const data = Core.normalize({
    workers: [{ id: 'w', name: '甲' }], processes: [{ id: 'p', name: '焊接', rate: 2 }], records: [
      { id: 'a', workerId: 'w', processId: 'p', date: '2026-12-01', qty: 10, rate: 2 },
      { id: 'b', workerId: 'w', processId: 'p', date: '2026-12-02', qty: 10, rate: 3 }
    ]
  });
  const d = Core.workerDetail(data, 'w', '2026-12');
  assert.strictEqual(d.amount, 50);
  assert.strictEqual(d.breakdown.length, 1);
  assert.strictEqual(d.breakdown[0].rate, null);
  assert.strictEqual(d.amount, 50);
  const lines = Core.payrollLines(data, '2026-12');
  assert.strictEqual(lines.length, 2);
  assert.strictEqual(lines.reduce((a, r) => a + r.amount, 0), 50);
});

test('数量与新增记工校验', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  assert.strictEqual(Core.validateQty('12').ok, true);
  assert.strictEqual(Core.validateQty('12.5').ok, false);
  assert.strictEqual(Core.validateQty('0').ok, false);
  assert.strictEqual(Core.validateQty('-3').ok, false);
  assert.strictEqual(Core.validateQty('abc').ok, false);
  assert.strictEqual(Core.validateQty('100000').ok, false);
  const good = Core.validateNewRecord(data, { workerId: 'w1', processId: 'p3', date: '2026-12-29', qty: '24' });
  assert.strictEqual(good.ok, true);
  assert.strictEqual(good.value.amount, 60);
  assert.strictEqual(good.value.rate, 2.5);
  assert.strictEqual(Core.validateNewRecord(data, { workerId: 'w1', processId: 'p3', date: '2026-12-30', qty: 2 }).message, '日期不能晚于今天');
  assert.strictEqual(Core.validateNewRecord(data, { workerId: 'w1', processId: 'p3', date: '2026-12-20', qty: 2 }).ok, true);
  const inactive = Core.normalize({ workers: [{ id: 'w', name: '甲', active: false }], processes: [{ id: 'p', name: '焊接', rate: 2 }], records: [] });
  assert.strictEqual(Core.validateNewRecord(inactive, { workerId: 'w', processId: 'p', date: Core.dateKey(new Date()), qty: 1 }).ok, false);
  const made = Core.makeRecord(data, { workerId: 'w1', processId: 'p3', date: '2026-12-29', qty: 24 });
  assert.ok(made.ok && made.record.id && made.record.amount === 60);
  assert.strictEqual(made.record.source, 'admin');
  const staffMade = Core.makeRecord(data, { workerId: 'w1', processId: 'p3', date: '2026-12-29', qty: 10, source: 'employee' });
  assert.ok(staffMade.ok && staffMade.record.source === 'employee');
});

test('Excel 行与月度汇总一致', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  const sheets = Core.monthSheets(data, '2026-12');
  assert.deepStrictEqual(sheets.map(s => s.name), ['工资汇总', '工序明细', '记工明细']);
  const ms = Core.monthStats(data, '2026-12');
  const workers = Core.summarizeWorkers(data, '2026-12');
  assert.strictEqual(sheets[0].rows[2][4].v, workers[0].amount);
  assert.strictEqual(sheets[0].rows[sheets[0].rows.length - 1][4].v, ms.amount);
  assert.strictEqual(sheets[0].rows[sheets[0].rows.length - 1][3].v, ms.qty);
  const lines = Core.payrollLines(data, '2026-12');
  assert.strictEqual(sheets[1].rows.length, 2 + lines.length);
  assert.strictEqual(Core.roundMoney(sheets[1].rows.slice(2).reduce((a, row) => a + row[5].v, 0)), ms.amount);
  assert.strictEqual(sheets[2].rows.length, 2 + ms.entries + 1);
  assert.strictEqual(sheets[2].rows[sheets[2].rows.length - 1][7].v, ms.amount);
});

test('导出的 xlsx 是有效的 Office 文件', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  const bytes = XLSX.buildXlsx({ sheets: Core.monthSheets(data, '2026-12') });
  assert.ok(bytes.length > 3000);
  assert.strictEqual(bytes[0], 0x50);
  assert.strictEqual(bytes[1], 0x4b);
  const out = path.join(__dirname, '_sample-export.xlsx');
  fs.writeFileSync(out, Buffer.from(bytes));
  console.log('       -> ' + out);
});

test('导出的备份不包含登录校验信息', () => {
  const data = Core.makeSeed(new Date(2026, 11, 29));
  const backup = Core.exportable(data);
  assert.strictEqual(backup.app, 'changji-workshop');
  assert.strictEqual(backup.workers.length, 6);
  assert.strictEqual(backup.records.length, data.records.length);
  assert.ok(!('auth' in backup) && !('salt' in backup) && !('hash' in backup));
  assert.strictEqual(Core.normalize(backup).records.length, data.records.length);
  const withSource = Object.assign({}, backup, { records: backup.records.map((r, i) => i === 0 ? Object.assign({}, r, { source: 'employee' }) : r) });
  const restored = Core.normalize(withSource);
  assert.strictEqual(restored.records.find(r => r.id === withSource.records[0].id).source, 'employee');
});

console.log(passed + ' tests passed.');
