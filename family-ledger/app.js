'use strict';

/* ==========================================================
   家账本 · 应用逻辑
   纯静态、离线可用、数据只保存在本机 localStorage。
   金额一律用「分」的整数保存，避免小数误差。
   ========================================================== */

const STORAGE_KEY = 'family-ledger-v1';
const APP_VERSION = '1.1.4';
const BACKUP_VERSION = 1;
const DEFAULT_HOUSEHOLD = '我们家的账本';
const DEFAULT_MEMBERS = ['我', '老伴', '女儿'];
const FONT_IDS = ['normal', 'large', 'xlarge'];
const ROUTES = ['home', 'records', 'report', 'settings'];
const QUICK_EXPENSE_IDS = ['groceries', 'meals', 'medical', 'utility', 'transport', 'gift'];
const FALLBACK_CAT = { expense: 'other_expense', income: 'other_income' };
const MAX_QUICK_EXPENSE = 8;
const MAX_CUSTOM_PER_TYPE = 8;
const MAX_CUSTOM_TOTAL = 60;
const CUSTOM_TONES = ['green', 'orange', 'rose', 'blue', 'amber', 'teal', 'red', 'purple', 'sky', 'magenta', 'yellow', 'slate'];
const CUSTOM_ICON_OPTIONS = [
  { id: 'i-heart', label: '爱心' },
  { id: 'i-gift', label: '礼物' },
  { id: 'i-bag', label: '购物' },
  { id: 'i-veg', label: '蔬菜' },
  { id: 'i-bowl', label: '吃饭' },
  { id: 'i-apple', label: '水果' },
  { id: 'i-medical', label: '医疗' },
  { id: 'i-bus', label: '出行' },
  { id: 'i-shirt', label: '衣服' },
  { id: 'i-ticket', label: '娱乐' },
  { id: 'i-lolli', label: '孙辈' },
  { id: 'i-wallet', label: '钱包' },
  { id: 'i-book', label: '学习' },
  { id: 'i-bolt', label: '水电' },
  { id: 'i-coin', label: '零钱' },
  { id: 'i-more', label: '其他' }
];
const CUSTOM_ICON_IDS = CUSTOM_ICON_OPTIONS.map(function (x) { return x.id; });

const CATEGORIES = {
  expense: [
    { id: 'groceries', name: '买菜', icon: 'i-veg', tone: 'green' },
    { id: 'meals', name: '吃饭', icon: 'i-bowl', tone: 'orange' },
    { id: 'snacks', name: '水果零食', icon: 'i-apple', tone: 'rose' },
    { id: 'daily', name: '日用', icon: 'i-bag', tone: 'blue' },
    { id: 'utility', name: '水电燃气', icon: 'i-bolt', tone: 'amber' },
    { id: 'transport', name: '出行', icon: 'i-bus', tone: 'teal' },
    { id: 'medical', name: '看病买药', icon: 'i-medical', tone: 'red' },
    { id: 'clothes', name: '衣服', icon: 'i-shirt', tone: 'purple' },
    { id: 'gift', name: '人情往来', icon: 'i-gift', tone: 'magenta' },
    { id: 'grandkids', name: '给孙辈', icon: 'i-lolli', tone: 'yellow' },
    { id: 'leisure', name: '娱乐', icon: 'i-ticket', tone: 'sky' },
    { id: 'other_expense', name: '其他', icon: 'i-more', tone: 'slate' }
  ],
  income: [
    { id: 'pension', name: '退休金', icon: 'i-wallet', tone: 'green' },
    { id: 'salary', name: '工资', icon: 'i-briefcase', tone: 'blue' },
    { id: 'children', name: '儿女孝敬', icon: 'i-heart', tone: 'rose' },
    { id: 'interest', name: '利息分红', icon: 'i-bank', tone: 'amber' },
    { id: 'subsidy', name: '补贴', icon: 'i-coin', tone: 'teal' },
    { id: 'other_income', name: '其他收入', icon: 'i-more', tone: 'slate' }
  ]
};

const BUILTIN_CATEGORY_IDS = {
  expense: new Set(CATEGORIES.expense.map(function (c) { return c.id; })),
  income: new Set(CATEGORIES.income.map(function (c) { return c.id; }))
};

const TONES = {
  green: '#4d8d73', orange: '#d98256', rose: '#ce7484', blue: '#5f8fae',
  amber: '#d1a04a', teal: '#4c9a92', red: '#cd6959', purple: '#9176ad',
  magenta: '#c3749f', yellow: '#c7a04c', sky: '#5a96ab', slate: '#7d9087'
};

const MEMBER_COLORS = ['#2e725a', '#bd633f', '#527e9d', '#8d6fa7', '#b26782', '#987c37', '#3d8c86', '#876a54'];

const FONT_OPTIONS = [
  { id: 'normal', label: '标准', desc: '紧凑一些' },
  { id: 'large', label: '大字', desc: '推荐使用' },
  { id: 'xlarge', label: '特大', desc: '看得更清楚' }
];

/* ---------- 小工具 ---------- */

/* 固定分类 + 自定义分类（已停用的自定义分类只在查历史账目时返回） */
function getCategories(type, includeArchived) {
  const base = CATEGORIES[type] || CATEGORIES.expense;
  const list = base.slice();
  const custom = store.customCategories || [];
  for (let i = 0; i < custom.length; i++) {
    const c = custom[i];
    if (c.type === type && (includeArchived || !c.archived)) list.push(c);
  }
  return list;
}

function getCategory(type, id) {
  const list = getCategories(type, true);
  for (let i = 0; i < list.length; i++) {
    if (list[i].id === id) return list[i];
  }
  return list[list.length - 1];
}

function getQuickCategories() {
  const active = getCategories('expense');
  const byId = new Map();
  for (let i = 0; i < active.length; i++) byId.set(active[i].id, active[i]);
  const wanted = Array.isArray(store.quickExpenseIds) ? store.quickExpenseIds : QUICK_EXPENSE_IDS;
  const out = [];
  for (let i = 0; i < wanted.length && out.length < MAX_QUICK_EXPENSE; i++) {
    const c = byId.get(wanted[i]);
    if (c && !out.some(function (x) { return x.id === c.id; })) out.push(c);
  }
  if (!out.length) {
    for (let i = 0; i < QUICK_EXPENSE_IDS.length; i++) {
      const c = byId.get(QUICK_EXPENSE_IDS[i]);
      if (c) out.push(c);
    }
  }
  return out;
}

function customIconLabel(iconId) {
  for (let i = 0; i < CUSTOM_ICON_OPTIONS.length; i++) {
    if (CUSTOM_ICON_OPTIONS[i].id === iconId) return CUSTOM_ICON_OPTIONS[i].label;
  }
  return '其他';
}

function icon(name, extraClass) {
  return '<svg class="icon' + (extraClass ? ' ' + extraClass : '') + '" aria-hidden="true"><use href="#' + name + '"></use></svg>';
}

function esc(value) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) { return map[ch]; });
}

function pad2(n) {
  return String(n).padStart(2, '0');
}

function isoFromDate(d) {
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
}

function todayISO() {
  return isoFromDate(new Date());
}

function currentMonthKey() {
  return todayISO().slice(0, 7);
}

function parseISODate(iso) {
  const p = String(iso).split('-');
  return new Date(Number(p[0]), Number(p[1]) - 1, Number(p[2]));
}

function isValidISODate(iso) {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const p = iso.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  return d.getFullYear() === p[0] && d.getMonth() === p[1] - 1 && d.getDate() === p[2];
}

function addDaysISO(iso, delta) {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + delta);
  return isoFromDate(d);
}

function shiftMonthKey(key, delta) {
  const p = key.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1 + delta, 1);
  return d.getFullYear() + '-' + pad2(d.getMonth() + 1);
}

function monthLabel(key) {
  return key.slice(0, 4) + '年' + Number(key.slice(5, 7)) + '月';
}

function monthShort(key) {
  return Number(key.slice(5, 7)) + '月';
}

function daysInMonthKey(key) {
  const p = key.split('-').map(Number);
  return new Date(p[0], p[1], 0).getDate();
}

function lastDayOfMonth(key) {
  return key + '-' + pad2(daysInMonthKey(key));
}

function defaultDateForMonth(key) {
  return key === currentMonthKey() ? todayISO() : lastDayOfMonth(key);
}

function weekdayLabel(iso) {
  return '星期' + '日一二三四五六'[parseISODate(iso).getDay()];
}

function chineseDate(iso, withWeekday) {
  const d = parseISODate(iso);
  const base = (d.getMonth() + 1) + '月' + d.getDate() + '日';
  return withWeekday ? base + ' ' + weekdayLabel(iso) : base;
}

function friendlyDate(iso) {
  const today = todayISO();
  if (iso === today) return '今天';
  if (iso === addDaysISO(today, -1)) return '昨天';
  const d = parseISODate(iso);
  if (d.getFullYear() !== new Date().getFullYear()) {
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  return (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function relativeDayTag(iso) {
  const today = todayISO();
  if (iso === today) return '今天';
  if (iso === addDaysISO(today, -1)) return '昨天';
  return '';
}

function todayTitle() {
  return chineseDate(todayISO(), false) + ' ' + weekdayLabel(todayISO());
}

function greetingText() {
  const h = new Date().getHours();
  if (h < 5) return '夜深了';
  if (h < 11) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

const MONEY_FMT = new Intl.NumberFormat('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function money(cents) {
  return '¥' + MONEY_FMT.format(Math.abs(cents) / 100);
}

function signedMoney(cents) {
  return (cents < 0 ? '−' : '') + money(cents);
}

function moneyPlain(cents) {
  return (cents / 100).toFixed(2);
}

function shortMoney(cents) {
  const yuan = Math.abs(cents) / 100;
  if (yuan >= 100000000) return (yuan / 100000000).toFixed(1).replace(/\.0$/, '') + '亿';
  if (yuan >= 100000) return (yuan / 10000).toFixed(1).replace(/\.0$/, '') + '万';
  return Math.round(yuan).toLocaleString('en-US');
}

function formatTyping(raw) {
  if (!raw) return '';
  const parts = String(raw).split('.');
  let whole = parts[0] || '0';
  whole = whole.replace(/^0+(?=\d)/, '');
  whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  if (parts.length > 1) return whole + '.' + parts[1];
  return whole;
}

function parseAmountToCents(raw) {
  if (!raw) return 0;
  const parts = String(raw).split('.');
  const whole = parseInt(parts[0] || '0', 10);
  if (!isFinite(whole)) return 0;
  let frac = (parts[1] || '') + '00';
  frac = parseInt(frac.slice(0, 2), 10) || 0;
  return whole * 100 + frac;
}

function centsToRaw(cents) {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  if (!frac) return String(whole);
  return String(whole) + '.' + pad2(frac).replace(/0+$/, '');
}

function formatPct(ratio) {
  if (!ratio) return '0%';
  if (ratio > 0 && ratio < 0.005) return '<1%';
  return Math.round(ratio * 100) + '%';
}

function makeId() {
  return 'r-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
}

function memberColor(name) {
  let h = 0;
  const s = String(name || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return MEMBER_COLORS[h % MEMBER_COLORS.length];
}

/* ---------- 本地存储与数据整理 ---------- */

function buildAllowedCategoryIds(customCategories) {
  const sets = {
    expense: new Set(BUILTIN_CATEGORY_IDS.expense),
    income: new Set(BUILTIN_CATEGORY_IDS.income)
  };
  for (let i = 0; i < customCategories.length; i++) {
    const c = customCategories[i];
    if (c && sets[c.type]) sets[c.type].add(c.id);
  }
  return sets;
}

function normalizeCustomCategories(input) {
  const out = [];
  if (!Array.isArray(input)) return out;
  const seenIds = new Set();
  const activeCount = { expense: 0, income: 0 };
  const activeNames = {
    expense: new Set(CATEGORIES.expense.map(function (c) { return c.name; })),
    income: new Set(CATEGORIES.income.map(function (c) { return c.name; }))
  };
  for (let i = 0; i < input.length && out.length < MAX_CUSTOM_TOTAL; i++) {
    const c = input[i];
    if (!c || typeof c !== 'object') continue;
    const type = c.type === 'income' ? 'income' : (c.type === 'expense' ? 'expense' : null);
    if (!type) continue;
    const id = typeof c.id === 'string' ? c.id.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,60}$/.test(id)) continue;
    if (BUILTIN_CATEGORY_IDS.expense.has(id) || BUILTIN_CATEGORY_IDS.income.has(id) || seenIds.has(id)) continue;
    const name = (typeof c.name === 'string' ? c.name.trim() : '').slice(0, 4);
    if (!name) continue;
    const archived = c.archived === true;
    if (!archived) {
      if (activeCount[type] >= MAX_CUSTOM_PER_TYPE) continue;
      if (activeNames[type].has(name)) continue;
    }
    const icon = CUSTOM_ICON_IDS.indexOf(c.icon) >= 0 ? c.icon : 'i-more';
    const tone = CUSTOM_TONES.indexOf(c.tone) >= 0 ? c.tone : CUSTOM_TONES[(out.length + 2) % CUSTOM_TONES.length];
    const createdAt = (typeof c.createdAt === 'number' && isFinite(c.createdAt)) ? c.createdAt : Date.now() - i;
    seenIds.add(id);
    if (!archived) { activeCount[type] += 1; activeNames[type].add(name); }
    out.push({ id: id, type: type, name: name, icon: icon, tone: tone, custom: true, archived: archived, createdAt: createdAt });
  }
  return out;
}

function sanitizeQuickExpenseIds(ids, customCategories) {
  const allowed = new Set(BUILTIN_CATEGORY_IDS.expense);
  for (let i = 0; i < customCategories.length; i++) {
    const c = customCategories[i];
    if (c.type === 'expense' && !c.archived) allowed.add(c.id);
  }
  const out = [];
  if (Array.isArray(ids)) {
    for (let i = 0; i < ids.length && out.length < MAX_QUICK_EXPENSE; i++) {
      const id = ids[i];
      if (typeof id === 'string' && allowed.has(id) && out.indexOf(id) < 0) out.push(id);
    }
  }
  return out.length ? out : QUICK_EXPENSE_IDS.slice();
}

function normalizeRecord(rec, index, allowedCategories) {
  if (!rec || typeof rec !== 'object') return null;
  const type = rec.type === 'income' ? 'income' : (rec.type === 'expense' ? 'expense' : null);
  if (!type) return null;
  const amountCents = Number(rec.amountCents);
  if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 99999999999) return null;
  if (!isValidISODate(rec.date)) return null;
  if (rec.date > todayISO()) return null;
  let category = typeof rec.category === 'string' ? rec.category : '';
  const known = allowedCategories ? allowedCategories[type].has(category) : BUILTIN_CATEGORY_IDS[type].has(category);
  if (!known) category = FALLBACK_CAT[type];
  const memberRaw = typeof rec.member === 'string' ? rec.member.trim() : '';
  const member = (memberRaw || '家人').slice(0, 8);
  const note = (typeof rec.note === 'string' ? rec.note.trim() : '').slice(0, 40);
  const id = (typeof rec.id === 'string' && rec.id.trim()) ? rec.id.trim().slice(0, 80) : 'r-import-' + Date.now().toString(36) + '-' + index;
  const createdAt = (typeof rec.createdAt === 'number' && isFinite(rec.createdAt)) ? rec.createdAt : Date.now() - (100000 - index);
  const updatedAt = (typeof rec.updatedAt === 'number' && isFinite(rec.updatedAt)) ? rec.updatedAt : createdAt;
  return {
    id: id, type: type, amountCents: amountCents, category: category, date: rec.date,
    member: member, note: note, createdAt: createdAt, updatedAt: updatedAt
  };
}

function sanitizeStore(input) {
  if (!input || typeof input !== 'object' || !Array.isArray(input.records)) return null;
  const members = [];
  if (Array.isArray(input.members)) {
    for (let i = 0; i < input.members.length; i++) {
      const m = input.members[i];
      if (typeof m !== 'string') continue;
      const t = m.trim().slice(0, 8);
      if (t && members.indexOf(t) < 0) members.push(t);
      if (members.length >= 10) break;
    }
  }
  const finalMembers = members.length ? members : DEFAULT_MEMBERS.slice();
  const customCategories = normalizeCustomCategories(input.customCategories);
  const allowedCategories = buildAllowedCategoryIds(customCategories);
  const records = [];
  const seen = new Set();
  for (let i = 0; i < input.records.length; i++) {
    const r = normalizeRecord(input.records[i], i, allowedCategories);
    if (!r) continue;
    while (seen.has(r.id)) r.id = r.id + '-' + i;
    seen.add(r.id);
    records.push(r);
  }
  const nameRaw = typeof input.householdName === 'string' ? input.householdName.trim() : '';
  const name = nameRaw ? nameRaw.slice(0, 20) : DEFAULT_HOUSEHOLD;
  const font = FONT_IDS.indexOf(input.font) >= 0 ? input.font : 'large';
  return {
    version: BACKUP_VERSION,
    householdName: name,
    members: finalMembers,
    font: font,
    isDemo: input.isDemo === true,
    quickExpenseIds: sanitizeQuickExpenseIds(input.quickExpenseIds, customCategories),
    customCategories: customCategories,
    records: records
  };
}

function extractBackupObject(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  if (parsed.app === '家账本' && parsed.data && typeof parsed.data === 'object') return parsed.data;
  return parsed;
}

function validateBackupText(text) {
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: '这个文件不是有效的备份文件，请选择从家账本导出的 .json 文件。' };
  }
  const obj = extractBackupObject(parsed);
  if (!obj || !Array.isArray(obj.records)) {
    return { ok: false, error: '这个文件里没有找到家账本的账目，换一个备份文件试试。' };
  }
  const customCategories = normalizeCustomCategories(obj.customCategories);
  const allowedCategories = buildAllowedCategoryIds(customCategories);
  for (let i = 0; i < obj.records.length; i++) {
    const rec = obj.records[i];
    if (rec && typeof rec.category === 'string' && rec.category) {
      const recType = rec.type === 'income' ? 'income' : (rec.type === 'expense' ? 'expense' : null);
      if (recType && !allowedCategories[recType].has(rec.category)) {
        return { ok: false, error: '备份里第 ' + (i + 1) + ' 笔账目的分类无法识别，没法导入。' };
      }
    }
    if (!normalizeRecord(rec, i, allowedCategories)) {
      if (rec && typeof rec.date === 'string' && isValidISODate(rec.date) && rec.date > todayISO()) {
        return { ok: false, error: '备份里第 ' + (i + 1) + ' 笔账目的日期晚于今天，没法导入。' };
      }
      return { ok: false, error: '备份里第 ' + (i + 1) + ' 笔账目无法识别，没法导入。' };
    }
  }
  const value = sanitizeStore(obj);
  if (!value) return { ok: false, error: '这个备份文件读不出来，换一个文件试试。' };
  value.isDemo = false;
  return { ok: true, value: value };
}

function createDemoStore() {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const todayDay = now.getDate();
  const records = [];
  let order = 0;

  function pushRecord(obj) {
    const createdAt = obj.createdAt != null ? obj.createdAt : (Date.now() - 3600000 + order * 1000);
    records.push({
      id: obj.id, type: obj.type, amountCents: obj.amountCents, category: obj.category,
      date: obj.date, member: obj.member, note: obj.note, createdAt: createdAt, updatedAt: createdAt
    });
    order += 1;
  }

  const currentItems = [
    ['expense', 28.60, 'groceries', '我', '早市买了白菜和豆腐', 1],
    ['expense', 46.80, 'groceries', '老伴', '菜市场：排骨和青菜', 2],
    ['expense', 22.50, 'snacks', '我', '砂糖橘', 3],
    ['expense', 35.20, 'groceries', '我', '鸡蛋和西红柿', 4],
    ['income', 700, 'subsidy', '我', '本月补贴', 5],
    ['expense', 268.50, 'utility', '老伴', '上月水电燃气', 5],
    ['expense', 68.00, 'meals', '我', '和老伴吃了碗面', 6],
    ['expense', 186.40, 'medical', '老伴', '降压药两盒', 7],
    ['income', 4200, 'pension', '我', '本月退休金', 8],
    ['expense', 39.80, 'groceries', '我', '鲫鱼和冬瓜', 8],
    ['expense', 89.90, 'daily', '女儿', '洗衣液、纸巾', 9],
    ['income', 2800, 'salary', '女儿', '本月工资', 10],
    ['expense', 32.00, 'transport', '我', '公交卡充值', 10],
    ['expense', 41.50, 'groceries', '我', '菠菜、蘑菇和肉', 11],
    ['expense', 300.00, 'gift', '老伴', '老同事孙子满月', 12],
    ['expense', 320.00, 'daily', '老伴', '小区物业费', 12],
    ['expense', 200.00, 'grandkids', '我', '给外孙买画笔', 13],
    ['expense', 52.40, 'groceries', '女儿', '牛肉和萝卜', 14],
    ['expense', 25.80, 'snacks', '我', '桃酥和核桃', 14],
    ['income', 600, 'children', '我', '女儿给的生活费', 15],
    ['expense', 299.00, 'clothes', '老伴', '过冬棉鞋', 16],
    ['expense', 48.60, 'groceries', '我', '早市：莲藕和带鱼', 17],
    ['expense', 128.00, 'meals', '女儿', '周末一家人吃饭', 18],
    ['expense', 38.30, 'groceries', '我', '青菜、土豆和葱', 19],
    ['expense', 65.00, 'leisure', '老伴', '公园喝茶听戏', 19],
    ['income', 300, 'interest', '老伴', '存款利息', 20],
    ['expense', 120.00, 'groceries', '老伴', '周末聚餐食材', 21],
    ['expense', 80.00, 'leisure', '我', '和老伴看电影', 21],
    ['expense', 20.00, 'snacks', '我', '香蕉', 22],
    ['expense', 200.00, 'gift', '我', '邻居乔迁随礼', 23],
    ['expense', 43.80, 'medical', '我', '创可贴和钙片', 'today'],
    ['expense', 160.00, 'utility', '我', '燃气充值', 28],
    ['expense', 79.60, 'snacks', '女儿', '苹果和一箱牛奶', 26],
    ['expense', 200.00, 'grandkids', '老伴', '外孙生日红包', 27],
    ['expense', 46.80, 'groceries', '老伴', '早市：白菜、粉条和豆腐', 'today']
  ];

  for (let i = 0; i < currentItems.length; i++) {
    const it = currentItems[i];
    const day = it[5] === 'today' ? todayDay : Math.max(1, Math.min(todayDay, it[5]));
    pushRecord({
      id: 'demo-' + y + pad2(m + 1) + '-' + i,
      type: it[0], amountCents: Math.round(it[1] * 100), category: it[2], member: it[3], note: it[4],
      date: y + '-' + pad2(m + 1) + '-' + pad2(day)
    });
  }

  const prevExpenseTargets = [377250, 354020, 388000, 340230, 361880];
  const weights = [0.20, 0.10, 0.08, 0.07, 0.07, 0.09, 0.08, 0.08, 0.04, 0.11, 0.05, 0.03];
  const templates = [
    ['groceries', '早市买菜', '我'],
    ['groceries', '菜市场买菜', '老伴'],
    ['meals', '一家人吃饭', '女儿'],
    ['utility', '水电燃气', '老伴'],
    ['medical', '常用药', '老伴'],
    ['groceries', '超市买菜', '我'],
    ['daily', '日用杂货', '女儿'],
    ['transport', '出门坐车', '我'],
    ['gift', '人情往来', '老伴'],
    ['grandkids', '给孙辈零花', '我'],
    ['leisure', '喝茶听戏', '老伴'],
    ['snacks', '水果零食', '我']
  ];
  const expDays = [2, 5, 7, 9, 11, 13, 16, 18, 20, 23, 25, 27];
  const incomes = [
    [4200, 'pension', '我', '本月退休金', 8],
    [2800, 'salary', '女儿', '本月工资', 10],
    [600, 'children', '我', '女儿给的生活费', 15],
    [300, 'interest', '老伴', '存款利息', 20],
    [700, 'subsidy', '我', '本月补贴', 5]
  ];

  for (let off = 1; off <= 5; off++) {
    const target = prevExpenseTargets[off - 1];
    const first = new Date(y, m - off, 1);
    const py = first.getFullYear();
    const pm = first.getMonth();
    const lastDay = new Date(py, pm + 1, 0).getDate();
    const prefix = py + '-' + pad2(pm + 1);
    const baseTime = new Date(py, pm, 1, 9, 0, 0).getTime();
    let allocated = 0;
    for (let i = 0; i < templates.length; i++) {
      let amt;
      if (i === templates.length - 1) amt = target - allocated;
      else { amt = Math.max(100, Math.round((target * weights[i]) / 10) * 10); allocated += amt; }
      const day = Math.min(lastDay, expDays[i]);
      pushRecord({
        id: 'demo-prev-' + off + '-' + i, type: 'expense', amountCents: amt,
        category: templates[i][0], date: prefix + '-' + pad2(day), member: templates[i][2], note: templates[i][1],
        createdAt: baseTime + i * 60000
      });
    }
    for (let j = 0; j < incomes.length; j++) {
      const inc = incomes[j];
      const day = Math.min(lastDay, inc[4]);
      pushRecord({
        id: 'demo-prev-' + off + '-in-' + j, type: 'income', amountCents: inc[0] * 100,
        category: inc[1], date: prefix + '-' + pad2(day), member: inc[2], note: inc[3],
        createdAt: baseTime + (20 + j) * 60000
      });
    }
  }

  return {
    version: BACKUP_VERSION,
    householdName: DEFAULT_HOUSEHOLD,
    members: DEFAULT_MEMBERS.slice(),
    font: 'large',
    isDemo: true,
    quickExpenseIds: QUICK_EXPENSE_IDS.slice(),
    customCategories: [],
    records: records
  };
}

function loadStore() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      const val = sanitizeStore(parsed);
      if (val) return val;
    }
  } catch (err) { /* 本地存储不可用时，先用一份示例在内存里运行 */ }
  return createDemoStore();
}

function persistStore() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    return true;
  } catch (err) {
    return false;
  }
}

function showPersistError(actionLabel) {
  showToast((actionLabel ? actionLabel + '没有保存成功：' : '') + '这台设备暂时写不进存储，可能是空间满了或浏览器禁用了本地存储。请先别关闭页面，检查一下浏览器设置。', { tone: 'error', duration: 6500 });
}

function snapshotStore() {
  return {
    householdName: store.householdName,
    members: store.members.slice(),
    font: store.font,
    isDemo: store.isDemo,
    quickExpenseIds: store.quickExpenseIds.slice(),
    customCategories: store.customCategories.map(function (c) { return Object.assign({}, c); }),
    records: store.records.slice()
  };
}

function restoreStoreSnapshot(snap) {
  store.householdName = snap.householdName;
  store.members = snap.members.slice();
  store.font = snap.font;
  store.isDemo = snap.isDemo;
  store.quickExpenseIds = snap.quickExpenseIds.slice();
  store.customCategories = snap.customCategories.map(function (c) { return Object.assign({}, c); });
  store.records = snap.records.slice();
}

function applyFont() {
  document.documentElement.dataset.font = store.font;
}

/* ---------- 统计 ---------- */

function summarize(records) {
  let income = 0, expense = 0, incomeCount = 0, expenseCount = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.type === 'income') { income += r.amountCents; incomeCount += 1; }
    else { expense += r.amountCents; expenseCount += 1; }
  }
  return {
    income: income, expense: expense, balance: income - expense,
    incomeCount: incomeCount, expenseCount: expenseCount, count: records.length
  };
}

function recordsForMonth(monthKey, records) {
  const list = records || store.records;
  return list.filter(function (r) { return r.date.slice(0, 7) === monthKey; });
}

function sortRecordsDesc(records) {
  return records.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.createdAt !== b.createdAt) return b.createdAt - a.createdAt;
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  });
}

function sortRecordsAsc(records) {
  return records.slice().sort(function (a, b) {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id < b.id ? -1 : (a.id > b.id ? 1 : 0);
  });
}

function categoryStats(records, type) {
  const map = new Map();
  let total = 0;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (r.type !== type) continue;
    const cat = getCategory(type, r.category);
    let item = map.get(cat.id);
    if (!item) {
      item = { category: cat, cents: 0, count: 0 };
      map.set(cat.id, item);
    }
    item.cents += r.amountCents;
    item.count += 1;
    total += r.amountCents;
  }
  const list = Array.from(map.values());
  list.sort(function (a, b) { return b.cents - a.cents; });
  for (let i = 0; i < list.length; i++) {
    list[i].pct = total ? list[i].cents / total : 0;
  }
  return list;
}

function groupStats(stats, max) {
  if (stats.length <= max) return stats.slice();
  const top = stats.slice(0, max);
  let restCents = 0, restCount = 0, total = 0;
  for (let i = 0; i < stats.length; i++) {
    total += stats[i].cents;
    if (i >= max) { restCents += stats[i].cents; restCount += stats[i].count; }
  }
  if (restCents > 0) {
    top.push({
      category: { id: 'other_group', name: '其他分类', icon: 'i-more', tone: 'slate' },
      cents: restCents, count: restCount, pct: total ? restCents / total : 0
    });
  }
  return top;
}

/* ---------- 全局状态 ---------- */

const store = loadStore();
const ui = {
  route: 'home',
  month: currentMonthKey(),
  detailType: 'all',
  detailSearch: '',
  reportType: 'expense',
  settingsCatType: 'expense',
  customIcon: CUSTOM_ICON_OPTIONS[0].id,
  updateStatus: 'idle',
  updateMessage: ''
};
let deferredInstallPrompt = null;
let installBannerDismissed = false;

/* ---------- 公用界面组件 ---------- */

function monthSwitchHtml() {
  const atCurrent = ui.month >= currentMonthKey();
  return '<div class="month-switch" role="group" aria-label="切换月份">' +
    '<button class="month-btn" type="button" data-action="prev-month" aria-label="上个月">' + icon('i-chevron-left') + '</button>' +
    '<span class="month-label" aria-live="polite">' + esc(monthLabel(ui.month)) + '</span>' +
    '<button class="month-btn" type="button" data-action="next-month" aria-label="下个月"' + (atCurrent ? ' disabled' : '') + '>' + icon('i-chevron-right') + '</button>' +
    '</div>';
}

function demoBannerHtml() {
  if (!store.isDemo) return '';
  return '<div class="demo-banner" role="region" aria-label="示例账本提示">' +
    '<span class="demo-icon" aria-hidden="true">' + icon('i-book') + '</span>' +
    '<div class="demo-copy"><strong>现在看到的是示例账本</strong><p>先随便点一点熟悉一下；准备好了，就清空示例，开始记自家的账。</p></div>' +
    '<button class="btn" type="button" data-action="clear-demo">开始记自家账</button>' +
    '</div>';
}

function pageHeadHtml(eyebrowText, titleHtml, subText, actionsHtml) {
  return '<div class="page-head">' +
    '<div class="page-head-copy">' +
    '<p class="eyebrow"><span class="eyebrow-dot"></span>' + esc(eyebrowText) + '</p>' +
    '<h1 class="display-title">' + titleHtml + '</h1>' +
    (subText ? '<p class="page-sub">' + esc(subText) + '</p>' : '') +
    '</div>' +
    (actionsHtml ? '<div class="head-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
}

function addButtonHtml(label, categoryId, extraClass) {
  const pref = categoryId ? ' data-category="' + esc(categoryId) + '"' : '';
  return '<button class="btn btn-primary ' + (extraClass || '') + '" type="button" data-action="add"' + pref + '>' +
    icon('i-plus') + '<span>' + esc(label || '记一笔') + '</span></button>';
}

function recordRowHtml(record) {
  const cat = getCategory(record.type, record.category);
  const metaParts = [friendlyDate(record.date), record.member];
  if (record.note) metaParts.push(record.note);
  const meta = metaParts.join(' · ');
  const sign = record.type === 'expense' ? '−' : '+';
  return '<button class="record-row" type="button" data-action="edit" data-id="' + esc(record.id) + '" aria-label="修改账目：' + esc(cat.name + '，' + money(record.amountCents) + '，' + meta) + '">' +
    '<span class="cat-badge tone-' + cat.tone + '" aria-hidden="true">' + icon(cat.icon) + '</span>' +
    '<span class="record-main"><span class="record-title">' + esc(cat.name) + '</span><span class="record-meta">' + esc(meta) + '</span></span>' +
    '<span class="record-amount is-' + record.type + '">' + sign + money(record.amountCents) + '</span>' +
    icon('i-chevron-right', 'record-chevron') +
    '</button>';
}

function statCardHtml(tone, iconName, label, value, note, extraClass) {
  const longClass = value.length > 13 ? ' is-long' : '';
  return '<div class="stat-card is-' + tone + '">' +
    '<span class="stat-icon" aria-hidden="true">' + icon(iconName) + '</span>' +
    '<div class="stat-copy"><span class="stat-label">' + esc(label) + '</span>' +
    '<strong class="stat-value' + longClass + (extraClass ? ' ' + extraClass : '') + '">' + esc(value) + '</strong>' +
    '<span class="stat-note">' + esc(note) + '</span></div></div>';
}

function statCardsHtml(totals) {
  const balanceNegative = totals.balance < 0;
  return '<div class="summary-row" aria-label="本月收支合计">' +
    statCardHtml('expense', 'i-receipt', '本月支出', money(totals.expense), '共 ' + totals.expenseCount + ' 笔', '') +
    statCardHtml('income', 'i-wallet', '本月收入', money(totals.income), '共 ' + totals.incomeCount + ' 笔', '') +
    statCardHtml('balance', 'i-coin', '本月结余', signedMoney(totals.balance), balanceNegative ? '支出比收入多' : '收入减去支出', balanceNegative ? 'is-negative' : '') +
    '</div>';
}

function emptyArtHtml() {
  return '<svg class="empty-art" viewBox="0 0 260 170" aria-hidden="true" focusable="false">' +
    '<ellipse cx="130" cy="148" rx="92" ry="11" fill="#e6dccd" opacity=".8"/>' +
    '<path d="M174 40c8-19 25-26 42-20-3 19-17 31-38 30" fill="#cfe2d8"/>' +
    '<path d="M172 54c-4-20 6-37 24-46" fill="none" stroke="#3d7661" stroke-width="4" stroke-linecap="round"/>' +
    '<rect x="57" y="42" width="136" height="102" rx="20" fill="#fffdf9" stroke="#d2c3ad" stroke-width="3"/>' +
    '<path d="M57 62a20 20 0 0 1 20-20h14v102H77a20 20 0 0 1-20-20z" fill="#2a644f"/>' +
    '<circle cx="76" cy="93" r="7" fill="#f5e8d1" opacity=".92"/>' +
    '<rect x="107" y="65" width="60" height="10" rx="5" fill="#e5d8c5"/>' +
    '<rect x="107" y="87" width="42" height="8" rx="4" fill="#efe6d8"/>' +
    '<rect x="107" y="105" width="52" height="8" rx="4" fill="#efe6d8"/>' +
    '<circle cx="183" cy="118" r="26" fill="#f2d7a9" stroke="#fffdf9" stroke-width="4"/>' +
    '<circle cx="183" cy="118" r="20" fill="#e2b667"/>' +
    '<path d="M176 108l7 10 7-10M183 118v9M177 119h12M177 124h12" fill="none" stroke="#7b4f1c" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>' +
    '</svg>';
}

function emptyStateHtml(title, text, actionsHtml) {
  return '<div class="panel empty-state">' + emptyArtHtml() +
    '<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' +
    (actionsHtml ? '<div class="empty-actions">' + actionsHtml + '</div>' : '') +
    '</div>';
}

function homeCompareHtml(cur, prev, samePeriod) {
  if (prev.expense > 0 && cur.expense > 0) {
    const diff = prev.expense - cur.expense;
    const label = samePeriod ? '比上月同期' : '比上月';
    if (diff > 0) return '<span class="hero-compare">' + icon('i-trend-down') + label + '少花 ' + money(diff) + '</span>';
    if (diff < 0) return '<span class="hero-compare is-up">' + icon('i-trend-up') + label + '多花 ' + money(-diff) + '</span>';
    return '<span class="hero-compare">' + icon('i-coin') + (samePeriod ? '和上月同期花得一样多' : '和上月花得一样多') + '</span>';
  }
  if (cur.count > 0) return '<span class="hero-compare">' + icon('i-book') + '这个月已记 ' + cur.count + ' 笔</span>';
  return '<span class="hero-compare">' + icon('i-bulb') + '点「记一笔」开始吧</span>';
}

function heroAmountHtml(cents) {
  const parts = MONEY_FMT.format(cents / 100).split('.');
  const intPart = parts[0] || '0';
  const decPart = parts[1] || '00';
  const longClass = intPart.replace(/,/g, '').length > 7 ? ' is-long' : '';
  return '<div class="hero-amount' + longClass + '">' +
    '<span class="hero-currency" aria-hidden="true">¥</span>' +
    '<span>' + intPart + '</span>' +
    '<span class="hero-cents">.' + decPart + '</span>' +
    '</div>';
}

/* ---------- 首页 ---------- */

function homePageHtml() {
  const monthRecords = recordsForMonth(ui.month);
  const totals = summarize(monthRecords);
  const isCurrentMonth = ui.month === currentMonthKey();
  const prevMonthKey = shiftMonthKey(ui.month, -1);
  let prevRecords = recordsForMonth(prevMonthKey);
  if (isCurrentMonth) {
    /* 本月还没过完：用上月同期（同一天数）来比，避免月初看起来“少花了很多” */
    const cutoffDay = Math.min(new Date().getDate(), daysInMonthKey(prevMonthKey));
    prevRecords = prevRecords.filter(function (r) { return Number(r.date.slice(8, 10)) <= cutoffDay; });
  }
  const prevTotals = summarize(prevRecords);
  const recent = sortRecordsDesc(monthRecords).slice(0, 5);
  const expenseStats = categoryStats(monthRecords, 'expense');
  const grouped = groupStats(expenseStats, 4);
  const totalExpense = totals.expense;

  const headHtml = pageHeadHtml(
    greetingText() + ' · ' + todayTitle(),
    '这是咱家 <span class="title-accent">' + esc(monthShort(ui.month)) + '</span>的账',
    '',
    monthSwitchHtml() + addButtonHtml('记一笔', '', 'btn-add')
  );

  const heroHtml = '<section class="hero-card" aria-label="本月收支概览">' +
    '<div class="hero-top"><span class="hero-kicker">本月支出 · ' + esc(monthLabel(ui.month)) + '</span>' +
    '<span class="hero-pill">' + (totals.count ? '共 ' + totals.count + ' 笔' : '还没记账') + '</span></div>' +
    heroAmountHtml(totals.expense) +
    '<div class="hero-foot">' +
    '<div class="hero-stat"><span class="hero-stat-label">本月收入</span><strong class="hero-stat-value">' + money(totals.income) + '</strong></div>' +
    '<div class="hero-stat"><span class="hero-stat-label">本月结余</span><strong class="hero-stat-value' + (totals.balance < 0 ? ' is-negative' : '') + '">' + signedMoney(totals.balance) + '</strong></div>' +
    homeCompareHtml(totals, prevTotals, isCurrentMonth) +
    '</div></section>';

  const quickCats = getQuickCategories();
  const quickCols = quickCats.length <= 6 ? Math.max(3, quickCats.length) : 4;
  const quickHtml = '<section class="panel quick-panel" aria-label="常用支出">' +
    '<div class="panel-head"><div><h2>常记的账，点一下就开始</h2><p class="panel-sub">分类和日期已经帮你选好了，填个金额就能记。</p></div></div>' +
    '<div class="quick-grid" style="--quick-cols:' + quickCols + '">' +
    quickCats.map(function (c) {
      return '<button class="quick-btn" type="button" data-action="add" data-category="' + esc(c.id) + '" aria-label="记一笔' + esc(c.name) + '">' +
        '<span class="cat-badge tone-' + c.tone + '" aria-hidden="true">' + icon(c.icon) + '</span>' +
        '<span class="quick-label">' + esc(c.name) + '</span></button>';
    }).join('') +
    '</div></section>';

  const recentHtml = '<section class="panel recent-panel" aria-label="最近记的账">' +
    '<div class="panel-head"><div><h2>最近记的账</h2><p class="panel-sub">点任意一笔，就能修改或删除</p></div>' +
    '<a class="text-link" href="#/records">看全部' + icon('i-arrow-right') + '</a></div>' +
    (recent.length
      ? '<div class="recent-list">' + recent.map(recordRowHtml).join('') + '</div>'
      : '<div class="empty-inline"><p>这个月还没有记账，记下第一笔吧。</p>' + addButtonHtml('记一笔', '', 'btn-soft') + '</div>') +
    '</section>';

  let donutHtml;
  if (!grouped.length) {
    donutHtml = '<div class="mini-empty">' + icon('i-coin') + '<strong>这个月还没有支出</strong><span>记下一笔，就能看到钱花在哪儿。</span></div>';
  } else {
    let acc = 0;
    const stops = grouped.map(function (s, idx) {
      const start = acc * 100;
      acc += s.pct;
      const end = idx === grouped.length - 1 ? 100 : acc * 100;
      return TONES[s.category.tone] + ' ' + start.toFixed(3) + '% ' + end.toFixed(3) + '%';
    });
    const donutStyle = ' style="--donut-bg: conic-gradient(' + stops.join(', ') + ')"';
    const legendHtml = grouped.map(function (s) {
      return '<li class="legend-row">' +
        '<span class="legend-dot" style="--legend-color:' + TONES[s.category.tone] + '"></span>' +
        '<span class="legend-name">' + esc(s.category.name) + '</span>' +
        '<span class="legend-val">' + money(s.cents) + '</span>' +
        '<span class="legend-pct">' + esc(formatPct(s.pct)) + '</span></li>';
    }).join('');
    donutHtml = '<div class="donut-layout">' +
      '<div class="donut-chart"' + donutStyle + ' role="img" aria-label="本月支出分类占比，' + esc(grouped.map(function (s) { return s.category.name + ' ' + formatPct(s.pct); }).join('，')) + '">' +
      '<div class="donut-center" aria-hidden="true"><small>总支出</small><strong>¥' + esc(shortMoney(totalExpense)) + '</strong></div>' +
      '</div>' +
      '<ul class="legend" aria-label="支出分类明细">' + legendHtml + '</ul>' +
      '</div>';
  }

  const categoryHtml = '<section class="panel category-panel" aria-label="本月支出分类">' +
    '<div class="panel-head"><div><h2>这个月花在哪</h2><p class="panel-sub">按分类算得明明白白</p></div>' +
    '<a class="text-link" href="#/report">看月报' + icon('i-arrow-right') + '</a></div>' + donutHtml + '</section>';

  const noteHtml = noteCardHtml(monthRecords, totals, expenseStats);

  return headHtml + installBannerHtml() + demoBannerHtml() +
    '<div class="home-grid">' +
    '<div class="home-main">' + heroHtml + quickHtml + recentHtml + '</div>' +
    '<aside class="home-side" aria-label="本月小结与分类">' + categoryHtml + noteHtml + '</aside>' +
    '</div>';
}

function noteCardHtml(monthRecords, totals, stats) {
  let text = '';
  let foot = '';
  if (!monthRecords.length) {
    text = '这个月还没有记账。点一下「记一笔」，把第一笔收支记下来，心里就有数了。';
    foot = '不着急，记一笔只花半分钟。';
  } else if (totals.expense > 0) {
    const key = ui.month;
    const isCur = key === currentMonthKey();
    const dayBasis = isCur ? Math.max(1, Math.min(new Date().getDate(), daysInMonthKey(key))) : daysInMonthKey(key);
    const avg = Math.round(totals.expense / dayBasis);
    const top = stats[0];
    text = '这个月一共记了 ' + totals.count + ' 笔，平均每天花 ' + money(avg) + '。';
    if (top) {
      text += '花钱最多的是' + top.category.name + '，一共 ' + money(top.cents) + '，占了 ' + formatPct(top.pct) + '。';
    }
    if (totals.balance >= 0) foot = '收入减去支出，这个月还余下 ' + money(totals.balance) + '。';
    else foot = '这个月支出比收入多了 ' + money(-totals.balance) + '，后面几笔可以留意一下。';
  } else {
    text = '这个月记了 ' + totals.count + ' 笔收入，一共 ' + money(totals.income) + '，还没有支出记录。';
    foot = '每一笔收入，都是一家人生活的底气。';
  }
  return '<section class="note-card" aria-label="这个月的小结">' +
    '<span class="seal" aria-hidden="true">家</span>' +
    '<p class="note-kicker">这个月的小结</p>' +
    '<p class="note-text">' + esc(text) + '</p>' +
    '<div class="note-foot">' + icon('i-heart') + '<span>' + esc(foot) + '</span></div>' +
    '</section>';
}

/* ---------- 收支明细 ---------- */

function filterDetailRecords(records) {
  const query = ui.detailSearch.trim().toLowerCase();
  const terms = query ? query.split(/\s+/).filter(Boolean) : [];
  return records.filter(function (r) {
    if (ui.detailType !== 'all' && r.type !== ui.detailType) return false;
    if (!terms.length) return true;
    const cat = getCategory(r.type, r.category);
    const hay = [cat.name, r.note, r.member, r.type === 'expense' ? '支出' : '收入', moneyPlain(r.amountCents), money(r.amountCents)].join(' ').toLowerCase();
    for (let i = 0; i < terms.length; i++) {
      if (hay.indexOf(terms[i]) < 0) return false;
    }
    return true;
  });
}

function daysAgoTag(iso) {
  return relativeDayTag(iso);
}

function detailsResultsHtml() {
  const monthRecords = recordsForMonth(ui.month);
  if (!monthRecords.length) {
    return emptyStateHtml('这个月还没有记账', '点一下「记一笔」，把第一笔收支记下来。', addButtonHtml('记一笔', '', ''));
  }
  const filtered = sortRecordsDesc(filterDetailRecords(monthRecords));
  if (!filtered.length) {
    return emptyStateHtml('没找到符合条件的账', '换个词搜搜，或者把筛选改成「全部」。', '<button class="btn btn-secondary" type="button" data-action="clear-filters">' + icon('i-check') + '清除筛选</button>');
  }
  const isFiltered = ui.detailType !== 'all' || ui.detailSearch.trim() !== '';
  const groups = [];
  const map = new Map();
  for (let i = 0; i < filtered.length; i++) {
    const r = filtered[i];
    let g = map.get(r.date);
    if (!g) { g = { date: r.date, records: [] }; map.set(r.date, g); groups.push(g); }
    g.records.push(r);
  }
  let html = '<p class="results-meta">' + (isFiltered ? '找到 ' + filtered.length + ' 笔符合条件的账' : '这个月共 ' + filtered.length + ' 笔账') + '</p>';
  for (let i = 0; i < groups.length; i++) {
    const g = groups[i];
    const t = summarize(g.records);
    const parts = [];
    if (t.expense) parts.push('支出 <strong>' + money(t.expense) + '</strong>');
    if (t.income) parts.push('收入 <strong>' + money(t.income) + '</strong>');
    const tag = daysAgoTag(g.date);
    html += '<section class="day-group" aria-label="' + esc(chineseDate(g.date, false)) + '的账目">' +
      '<div class="day-head"><h2 class="day-title">' + esc(chineseDate(g.date, false)) +
      ' <span class="day-week">' + esc(weekdayLabel(g.date)) + '</span>' +
      (tag ? '<span class="day-tag">' + esc(tag) + '</span>' : '') + '</h2>' +
      '<p class="day-total">' + parts.join(' <span aria-hidden="true">·</span> ') + '</p></div>' +
      '<div class="panel record-panel">' + g.records.map(recordRowHtml).join('') + '</div>' +
      '</section>';
  }
  return html;
}

function recordsPageHtml() {
  const monthRecords = recordsForMonth(ui.month);
  const totals = summarize(monthRecords);
  const headHtml = pageHeadHtml(
    '收支明细 · ' + monthLabel(ui.month),
    '每一笔账，都<span class="title-accent">明明白白</span>',
    '点任意一笔可以修改或删除；也可以搜分类、备注或家里人。',
    monthSwitchHtml() + addButtonHtml('记一笔', '', 'btn-add')
  );
  const filterHtml = '<section class="panel filter-panel" aria-label="筛选明细">' +
    '<div class="filters-row">' +
    '<div class="segmented" role="group" aria-label="按收支类型筛选">' +
    [['all', '全部'], ['expense', '支出'], ['income', '收入']].map(function (item) {
      const active = ui.detailType === item[0];
      return '<button class="seg-btn' + (active ? ' active' : '') + '" type="button" data-action="detail-type" data-value="' + item[0] + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + item[1] + '</button>';
    }).join('') +
    '</div>' +
    '<label class="search-box"><span class="sr-only">搜索明细</span>' + icon('i-search') +
    '<input class="search-input" id="detailSearch" type="search" maxlength="40" placeholder="搜分类、备注或谁花的" autocomplete="off" value="' + esc(ui.detailSearch) + '"></label>' +
    '<button class="btn btn-secondary" type="button" data-action="export-month">' + icon('i-download') + '<span>导出表格</span></button>' +
    '</div></section>';
  return headHtml + demoBannerHtml() + filterHtml + statCardsHtml(totals) +
    '<div class="results-wrap" id="detailsResults" aria-live="polite">' + detailsResultsHtml() + '</div>';
}

/* ---------- 月度报表 ---------- */

function breakdownRowHtml(stat) {
  const c = stat.category;
  const width = Math.max(2, Math.round(stat.pct * 100));
  return '<div class="breakdown-row">' +
    '<div class="breakdown-top">' +
    '<span class="cat-badge cat-badge-sm tone-' + c.tone + '" aria-hidden="true">' + icon(c.icon) + '</span>' +
    '<div class="breakdown-info"><span class="breakdown-name">' + esc(c.name) + '</span><span class="breakdown-count">' + stat.count + ' 笔 · 占 ' + esc(formatPct(stat.pct)) + '</span></div>' +
    '<strong class="breakdown-amt">' + money(stat.cents) + '</strong>' +
    '</div>' +
    '<div class="bar-track" role="presentation"><span class="bar-fill" style="width:' + width + '%;--bar-color:' + TONES[c.tone] + '"></span></div>' +
    '</div>';
}

function trendChartHtml() {
  const months = [];
  for (let i = 5; i >= 0; i--) months.push(shiftMonthKey(ui.month, -i));
  const rows = months.map(function (key) {
    return { key: key, total: summarize(recordsForMonth(key)).expense };
  });
  let max = 0;
  let any = false;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].total > max) max = rows[i].total;
    if (rows[i].total > 0) any = true;
  }
  if (!any) {
    return '<div class="mini-empty">' + icon('i-chart') + '<strong>这 6 个月还没有支出记录</strong><span>记下几笔之后，这里就能看出每个月花多花少。</span></div>';
  }
  const ariaParts = rows.map(function (r) { return monthShort(r.key) + ' ' + money(r.total); });
  const cols = rows.map(function (r) {
    const isActive = r.key === ui.month;
    const isZero = !r.total;
    const frac = isZero ? 0 : Math.min(1, r.total / max);
    const barH = isZero ? 0 : Math.max(0.07, frac * 0.95);
    return '<div class="trend-col' + (isActive ? ' is-active' : '') + (isZero ? ' is-zero' : '') + '" title="' + esc(monthLabel(r.key) + '支出 ' + money(r.total)) + '">' +
      '<div class="trend-bar-area">' +
      '<span class="trend-val">' + esc(shortMoney(r.total)) + '</span>' +
      '<span class="trend-bar" style="--bar-h:' + barH.toFixed(3) + '"></span>' +
      '</div></div>';
  }).join('');
  const monthLabels = rows.map(function (r) {
    return '<span class="trend-month' + (r.key === ui.month ? ' is-active' : '') + '">' + esc(monthShort(r.key)) + '</span>';
  }).join('');
  return '<div class="trend-chart">' +
    '<div class="trend-plot" role="img" aria-label="近 6 个月支出：' + esc(ariaParts.join('，')) + '">' +
    '<div class="trend-lines" aria-hidden="true"><span></span><span></span><span></span><span></span></div>' +
    '<div class="trend-cols" aria-hidden="true">' + cols + '</div>' +
    '</div>' +
    '<div class="trend-months" aria-hidden="true">' + monthLabels + '</div>' +
    '<div class="chart-caption"><span class="chart-key">正在看的月份</span><span class="chart-key is-muted">其他月份</span><span>柱子上是当月支出（约数）</span></div>' +
    '</div>';
}

function insightsHtml(monthRecords, totals, expenseStats) {
  const isCur = ui.month === currentMonthKey();
  const dayBasis = isCur ? Math.max(1, Math.min(new Date().getDate(), daysInMonthKey(ui.month))) : daysInMonthKey(ui.month);
  const avg = totals.expenseCount ? Math.round(totals.expense / dayBasis) : 0;
  const top = expenseStats[0] || null;
  const expenseRecords = monthRecords.filter(function (r) { return r.type === 'expense'; });
  let biggest = null;
  for (let i = 0; i < expenseRecords.length; i++) {
    if (!biggest || expenseRecords[i].amountCents > biggest.amountCents) biggest = expenseRecords[i];
  }
  const tiles = [
    { label: '一共记了', value: totals.count + ' 笔', moneyValue: false, note: '支出 ' + totals.expenseCount + ' 笔 · 收入 ' + totals.incomeCount + ' 笔' },
    { label: '平均每天花', value: money(avg), moneyValue: true, note: isCur ? '按这个月到今天算' : '按整月天数算' },
    { label: '花得最多的一类', value: top ? top.category.name : '—', moneyValue: false, note: top ? money(top.cents) + ' · 占 ' + formatPct(top.pct) : '还没有支出记录' },
    { label: '单笔最大支出', value: biggest ? money(biggest.amountCents) : '—', moneyValue: true, note: biggest ? (friendlyDate(biggest.date) + ' · ' + getCategory('expense', biggest.category).name + (biggest.note ? ' · ' + biggest.note : '')) : '还没有支出记录' }
  ];
  return '<section class="panel insights-panel" aria-label="本月小结">' +
    '<div class="panel-head"><div><h2>这个月的小结</h2><p class="panel-sub">几个数字，帮你看清这个月的花销</p></div></div>' +
    '<div class="insight-grid">' +
    tiles.map(function (t) {
      return '<div class="insight-tile"><div class="insight-label">' + esc(t.label) + '</div>' +
        '<div class="insight-value' + (t.moneyValue ? ' is-money' : '') + '" title="' + esc(t.value) + '">' + esc(t.value) + '</div>' +
        '<div class="insight-note" title="' + esc(t.note) + '">' + esc(t.note) + '</div></div>';
    }).join('') +
    '</div></section>';
}

function reportPageHtml() {
  const monthRecords = recordsForMonth(ui.month);
  const totals = summarize(monthRecords);
  const type = ui.reportType === 'income' ? 'income' : 'expense';
  const stats = categoryStats(monthRecords, type);
  const expenseStats = categoryStats(monthRecords, 'expense');

  const headHtml = pageHeadHtml(
    '月度报表 · ' + monthLabel(ui.month),
    '这个月，钱都花在<span class="title-accent">哪儿</span>',
    '收入多少、支出多少、花在哪一类，一眼看明白。',
    monthSwitchHtml() + addButtonHtml('记一笔', '', 'btn-add')
  );

  const breakdownHtml = stats.length
    ? '<div class="breakdown-list">' + stats.map(breakdownRowHtml).join('') + '</div>'
    : '<div class="mini-empty">' + icon('i-coin') + '<strong>这个月还没有' + (type === 'expense' ? '支出' : '收入') + '</strong><span>记一笔之后，这里会自动算好。</span></div>';

  const categoryPanel = '<section class="panel" aria-label="分类统计">' +
    '<div class="panel-head"><div><h2>' + (type === 'expense' ? '钱花在哪几类' : '收入从哪儿来') + '</h2>' +
    '<p class="panel-sub">' + (type === 'expense' ? '按花销金额从多到少排' : '按收入金额从多到少排') + '</p></div>' +
    '<div class="segmented report-toggle" role="group" aria-label="切换分类统计的收支类型">' +
    [['expense', '支出'], ['income', '收入']].map(function (item) {
      const active = type === item[0];
      return '<button class="seg-btn' + (active ? ' active' : '') + '" type="button" data-action="report-type" data-value="' + item[0] + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + item[1] + '</button>';
    }).join('') +
    '</div></div>' + breakdownHtml + '</section>';

  const trendPanel = '<section class="panel" aria-label="近 6 个月支出">' +
    '<div class="panel-head"><div><h2>近 6 个月花了多少</h2><p class="panel-sub">看看这几个月的支出变化</p></div></div>' +
    trendChartHtml() + '</section>';

  return headHtml + demoBannerHtml() + statCardsHtml(totals) +
    '<div class="report-grid">' + categoryPanel + trendPanel + '</div>' +
    insightsHtml(monthRecords, totals, expenseStats);
}

/* ---------- 设置 ---------- */

function quickPickerHtml() {
  const expenseCats = getCategories('expense');
  const selectedCount = store.quickExpenseIds.length;
  const tiles = expenseCats.map(function (c) {
    const pinned = store.quickExpenseIds.indexOf(c.id) >= 0;
    return '<button class="quick-pick' + (pinned ? ' is-on' : '') + '" type="button" data-action="toggle-quick" data-id="' + esc(c.id) + '" aria-pressed="' + (pinned ? 'true' : 'false') + '" aria-label="' + (pinned ? '从首页快捷移除：' : '放到首页快捷：') + esc(c.name) + '">' +
      '<span class="quick-pick-mark" aria-hidden="true">' + icon('i-check') + '</span>' +
      '<span class="cat-badge tone-' + c.tone + '" aria-hidden="true">' + icon(c.icon) + '</span>' +
      '<span class="quick-pick-name">' + esc(c.name) + '</span></button>';
  }).join('');
  return '<section class="panel settings-panel quick-picker-panel" aria-label="首页快捷按钮">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-list') + '</span>' +
    '<div class="panel-head-text"><h2>首页快捷按钮</h2><p class="panel-sub">点一下，决定哪些放在首页；点亮的才会显示</p></div></div>' +
    '<div class="quick-pick-grid">' + tiles + '</div>' +
    '<p class="field-help quick-pick-help">已选 <strong>' + selectedCount + '</strong> / ' + MAX_QUICK_EXPENSE + ' 个，至少留 1 个；这里只放支出分类。</p>' +
    '</section>';
}

function categorySettingsHtml() {
  const type = ui.settingsCatType === 'income' ? 'income' : 'expense';
  const typeLabel = type === 'income' ? '收入' : '支出';
  const activeList = getCategories(type);
  const customList = activeList.filter(function (c) { return c.custom === true; });
  const tabButtons = [['expense', '支出分类'], ['income', '收入分类']].map(function (item) {
    const active = type === item[0];
    return '<button class="seg-btn' + (active ? ' active' : '') + '" type="button" data-action="settings-cat-type" data-value="' + item[0] + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + item[1] + '</button>';
  }).join('');
  const rows = customList.map(function (c) {
    return '<li class="cat-row">' +
      '<span class="cat-badge cat-badge-sm tone-' + c.tone + '" aria-hidden="true">' + icon(c.icon) + '</span>' +
      '<div class="cat-row-main"><span class="cat-row-name">' + esc(c.name) + '</span><span class="cat-row-meta">自定义' + typeLabel + '分类</span></div>' +
      '<div class="cat-row-actions"><button class="cat-mini-btn is-danger" type="button" data-action="archive-category" data-id="' + esc(c.id) + '" aria-label="删除自定义分类：' + esc(c.name) + '">' + icon('i-trash') + '<span>删除</span></button></div>' +
      '</li>';
  }).join('');
  const iconButtons = CUSTOM_ICON_OPTIONS.map(function (opt) {
    const active = ui.customIcon === opt.id;
    return '<button class="icon-choice' + (active ? ' active' : '') + '" type="button" data-action="pick-custom-icon" data-value="' + opt.id + '" aria-pressed="' + (active ? 'true' : 'false') + '" aria-label="图标：' + esc(opt.label) + '" title="' + esc(opt.label) + '">' +
      icon(opt.id) + '<span class="icon-choice-check" aria-hidden="true">' + icon('i-check') + '</span></button>';
  }).join('');
  const fixedNames = CATEGORIES[type].map(function (c) { return c.name; }).join('、');
  return '<section class="panel settings-panel category-settings-panel" aria-label="分类管理">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-heart') + '</span>' +
    '<div class="panel-head-text"><h2>分类</h2><p class="panel-sub">固定的都在，也能添上自家常用的</p></div></div>' +
    '<div class="segmented cat-type-toggle" role="group" aria-label="管理支出或收入分类">' + tabButtons + '</div>' +
    '<form class="category-add-form" id="customCategoryForm" novalidate>' +
    '<div class="form-field"><label class="field-label" for="customCategoryName">添加自定义' + typeLabel + '分类</label>' +
    '<div class="cat-add-row"><input class="text-input" id="customCategoryName" name="categoryName" type="text" maxlength="4" autocomplete="off" placeholder="比如：' + (type === 'expense' ? '旅游、宠物、话费' : '房租、分红、红包') + '" aria-describedby="customCategoryHelp customCategoryError">' +
    '<button class="btn btn-soft" type="submit">' + icon('i-plus') + '<span>添加分类</span></button></div>' +
    '<p class="field-help" id="customCategoryHelp">名字最多 4 个字；每类最多 ' + MAX_CUSTOM_PER_TYPE + ' 个自定义分类。</p>' +
    '<p class="field-error" id="customCategoryError" role="alert" hidden></p></div>' +
    '<div class="form-field"><span class="field-label" id="customIconLabel">选个图标</span>' +
    '<div class="icon-picker" id="customIconPicker" role="group" aria-labelledby="customIconLabel">' + iconButtons + '</div>' +
    '<p class="field-help" id="customIconHelp" aria-live="polite">已选图标：<span id="customIconHelpText">' + esc(customIconLabel(ui.customIcon)) + '</span></p></div>' +
    '</form>' +
    '<div class="custom-cats-block">' +
    '<div class="custom-cats-head"><h3>我的自定义' + typeLabel + '分类</h3><span class="optional">' + customList.length + ' / ' + MAX_CUSTOM_PER_TYPE + '</span></div>' +
    (customList.length ? '<ul class="cat-custom-list" aria-label="自定义' + typeLabel + '分类">' + rows + '</ul>' : '<p class="cat-empty-hint">还没有自定义' + typeLabel + '分类，在上面添一个吧。</p>') +
    '<p class="fixed-cats-note">' + icon('i-check') + '<span>固定的' + typeLabel + '分类（' + esc(fixedNames) + '）一直都在，不用添加。</span></p>' +
    '</div></section>';
}

function isNativeApp() { return !!window.FamilyLedgerNative; }

function isStandaloneMode() {
  return (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) || window.navigator.standalone === true;
}

function isPhoneDevice() {
  const ua = navigator.userAgent || '';
  if (/android|iphone|ipad|ipod|mobile/i.test(ua)) return true;
  return !!(navigator.maxTouchPoints > 0 && window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
}

function installGuideText() {
  if (/iphone|ipad|ipod/i.test(navigator.userAgent || '')) {
    return '在 Safari 点底部「分享」按钮，再选「添加到主屏幕」，桌面上就会出现家账本图标。';
  }
  return '在浏览器菜单（右上角 ⋮ 或 ≡）里点「安装应用」或「添加到主屏幕」，确认后桌面上就会出现家账本图标。';
}

function canOfferInstall() {
  return !isNativeApp() && !isStandaloneMode() && isPhoneDevice();
}

function installBannerHtml() {
  if (!canOfferInstall() || installBannerDismissed || !deferredInstallPrompt) return '';
  return '<div class="install-banner" id="installBanner" role="region" aria-label="安装到手机">' +
    '<span class="install-icon" aria-hidden="true">' + icon('i-download') + '</span>' +
    '<div class="install-copy"><strong>把家账本装到手机</strong><p>桌面上多一个图标，点开就是独立应用；离线也能记账。</p>' +
    '<button class="install-later" type="button" data-action="dismiss-install">以后再说</button></div>' +
    '<button class="btn btn-primary" type="button" data-action="install-app">' + icon('i-check') + '<span>安装到手机</span></button>' +
    '</div>';
}

function installPanelHtml() {
  if (!canOfferInstall()) return '';
  const hasPrompt = !!deferredInstallPrompt;
  const message = hasPrompt
    ? '点下面的按钮，按手机提示确认安装。装好后桌面上有家账本图标，打开是独立窗口，没有浏览器地址栏，离线也能记账。'
    : installGuideText();
  return '<section class="panel settings-panel install-panel" aria-label="安装到手机">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-download') + '</span>' +
    '<div class="panel-head-text"><h2>安装到手机</h2><p class="panel-sub">同一个链接，装到桌面当应用用</p></div></div>' +
    '<p class="install-panel-text" id="installPanelText">' + esc(message) + '</p>' +
    '<button class="btn btn-primary install-app-btn" type="button" data-action="install-app">' + icon('i-check') + '<span>安装到手机</span></button>' +
    '</section>';
}

function refreshInstallUi() {
  if (ui.route !== 'home' && ui.route !== 'settings') return;
  const active = document.activeElement;
  if (active && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName)) return;
  if (document.querySelector('.modal-layer:not([hidden])')) return;
  render({ scroll: false });
}

async function installApp() {
  if (deferredInstallPrompt) {
    const promptEvent = deferredInstallPrompt;
    deferredInstallPrompt = null;
    try {
      promptEvent.prompt();
      let choice = null;
      try { choice = await promptEvent.userChoice; } catch (err) { choice = null; }
      if (choice && choice.outcome === 'accepted') {
        showToast('按手机提示确认安装后，桌面上就有家账本图标了。', { duration: 5200 });
      } else if (choice) {
        showToast('没有安装也没关系；想装时在「设置 → 安装到手机」里再点一次。', { tone: 'warn' });
      }
      refreshInstallUi();
    } catch (err) {
      showToast(installGuideText(), { tone: 'warn', duration: 6500 });
      refreshInstallUi();
    }
    return;
  }
  showToast(installGuideText(), { duration: 6500 });
}

function setupInstallPrompt() {
  if (isNativeApp()) return;
  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault();
    deferredInstallPrompt = e;
    refreshInstallUi();
  });
  window.addEventListener('appinstalled', function () {
    deferredInstallPrompt = null;
    showToast('家账本已经装到手机桌面，可以从图标打开了。', { duration: 4500 });
    refreshInstallUi();
  });
}

function updateStatusText() {
  if (ui.updateStatus === 'idle' && !ui.updateMessage) {
    if (location.protocol !== 'http:' && location.protocol !== 'https:') {
      return '当前是本地文件打开，替换新版文件即可更新；账目不会受影响。';
    }
    return '点一下检查更新；更新不会动您的账目。';
  }
  return ui.updateMessage || '';
}

function updateButtonLabel() {
  if (ui.updateStatus === 'checking') return '正在检查…';
  if (ui.updateStatus === 'updating') return '正在更新…';
  return '检查更新';
}

function versionPanelHtml() {
  const busy = ui.updateStatus === 'checking' || ui.updateStatus === 'updating';
  const isError = ui.updateStatus === 'error' || ui.updateStatus === 'offline';
  return '<section class="panel settings-panel version-panel" aria-label="版本与更新">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-refresh') + '</span>' +
    '<div class="panel-head-text"><h2>版本与更新</h2><p class="panel-sub">有新版本时，点一下就能更新</p></div></div>' +
    '<div class="version-box">' +
    '<div class="version-row"><span class="version-label">当前版本</span><strong class="version-number" id="currentVersionText">v' + esc(APP_VERSION) + '</strong></div>' +
    '<button class="btn btn-soft version-check-btn" id="checkUpdateBtn" type="button" data-action="check-update"' + (busy ? ' disabled' : '') + '>' +
    icon('i-refresh') + '<span id="checkUpdateBtnText">' + esc(updateButtonLabel()) + '</span></button>' +
    '<p class="field-help version-status' + (isError ? ' is-error' : '') + '" id="updateStatus" role="status" aria-live="polite">' + esc(updateStatusText()) + '</p>' +
    '</div>' +
    '<p class="version-line">家账本 v' + esc(APP_VERSION) + ' · 离线可用 · 账目不上传</p>' +
    '</section>';
}

function settingsPageHtml() {
  const n = store.records.length;
  const headHtml = pageHeadHtml(
    '设置',
    '把账本调成<span class="title-accent">最顺手</span>的样子',
    '改称呼、换大字、管分类、做备份，都在这里。',
    ''
  );

  const householdPanel = '<section class="panel settings-panel" aria-label="家庭信息">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-people') + '</span>' +
    '<div class="panel-head-text"><h2>我们家的账本</h2><p class="panel-sub">改个家里人熟悉的称呼</p></div></div>' +
    '<form class="household-form" id="householdForm" novalidate>' +
    '<div class="form-field"><label class="field-label" for="householdNameInput">账本叫什么</label>' +
    '<input class="text-input" id="householdNameInput" name="householdName" type="text" maxlength="20" autocomplete="off" placeholder="比如：我们家的账本" value="' + esc(store.householdName) + '">' +
    '<p class="field-help">取个家里人看得懂的名字，会显示在首页和侧边。</p></div>' +
    '<div class="form-field"><label class="field-label" for="householdMembersInput">家里人 <span class="optional">记一笔时可选是谁花的</span></label>' +
    '<input class="text-input" id="householdMembersInput" name="members" type="text" autocomplete="off" placeholder="我，老伴，女儿" value="' + esc(store.members.join('，')) + '" aria-describedby="membersHelp membersError">' +
    '<p class="field-help" id="membersHelp">用逗号或空格隔开，最多 10 位；每位名字不超过 8 个字。</p>' +
    '<p class="field-error" id="membersError" role="alert" hidden></p></div>' +
    '<button class="btn btn-primary" type="submit">' + icon('i-check') + '<span>保存称呼</span></button>' +
    '</form></section>';

  const fontPanel = '<section class="panel settings-panel" aria-label="字体大小">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-book') + '</span>' +
    '<div class="panel-head-text"><h2>字大看得清</h2><p class="panel-sub">点一下，整本账马上变大</p></div></div>' +
    '<div class="font-options" role="group" aria-label="选择字体大小">' +
    FONT_OPTIONS.map(function (f) {
      const active = store.font === f.id;
      return '<button class="font-option' + (active ? ' active' : '') + '" type="button" data-action="font" data-value="' + f.id + '" aria-pressed="' + (active ? 'true' : 'false') + '">' +
        '<span class="font-word">' + f.label + '</span><span class="font-desc">' + f.desc + '</span>' +
        '<span class="font-check" aria-hidden="true">' + icon('i-check') + '</span></button>';
    }).join('') +
    '</div>' +
    '<div class="font-preview" aria-live="polite"><div class="font-preview-copy"><span class="font-preview-caption">预览 · 本月支出</span><strong class="font-preview-amount">¥3,286.50</strong></div>' +
    '<span class="font-preview-chip">' + icon('i-check') + '大字，看得清</span></div>' +
    '</section>';

  const privacyPanel = '<section class="panel settings-panel" aria-label="隐私与存储">' +
    '<div class="privacy-box"><span class="privacy-badge" aria-hidden="true">' + icon('i-shield') + '</span>' +
    '<div><h2>账本只存在这台设备</h2><p>没有账号，不上传网络，也没有广告。您的每一笔账，只留在当前浏览器里。</p></div></div>' +
    '<ul class="privacy-list">' +
    '<li>' + icon('i-check') + '<span>换手机、换浏览器或清理浏览器数据之前，先导出一份备份。</span></li>' +
    '<li>' + icon('i-check') + '<span>导出的表格只适合查看和打印，不能用它恢复账本；恢复请用 .json 备份。</span></li>' +
    '</ul></section>';

  const backupPanel = '<section class="panel settings-panel" aria-label="备份与导出">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-download') + '</span>' +
    '<div class="panel-head-text"><h2>备份与搬家</h2><p class="panel-sub">换设备前，先留一份底</p></div></div>' +
    '<div class="backup-actions">' +
    '<button class="btn btn-soft" type="button" data-action="export-json">' + icon('i-download') + '<span>导出备份（.json）</span></button>' +
    '<button class="btn btn-secondary" type="button" data-action="import-json">' + icon('i-upload') + '<span>从备份恢复</span></button>' +
    '<button class="btn btn-secondary is-wide" type="button" data-action="export-csv-all">' + icon('i-receipt') + '<span>导出全部明细（表格）</span></button>' +
    '</div>' +
    '<div class="backup-note">' + icon('i-info') + '<span>备份文件可以恢复整本账；表格（.csv）用 Excel、WPS 都能打开，适合查看、打印和留档。</span></div>' +
    '</section>';

  let dataStatus;
  let dataActions;
  if (store.isDemo) {
    dataStatus = '<div class="data-status"><span class="data-status-icon" aria-hidden="true">' + icon('i-book') + '</span>' +
      '<div><strong>正在使用示例账本</strong><p>先熟悉一下；准备好后，清空示例，开始记自家的真实账目。</p></div></div>';
    dataActions = '<div class="data-actions">' +
      '<button class="btn btn-primary" type="button" data-action="clear-demo">' + icon('i-check') + '<span>清空示例，开始记自家的账</span></button>' +
      '</div>';
  } else {
    dataStatus = '<div class="data-status"><span class="data-status-icon' + (n ? ' is-ok' : '') + '" aria-hidden="true">' + icon(n ? 'i-shield' : 'i-book') + '</span>' +
      '<div><strong>' + (n ? '现在记的是自家的账' : '账本还是空的') + '</strong><p>' + (n ? '这台设备上共有 ' + n + ' 笔账目。' : '回到总览，点「记一笔」把第一笔记下来吧。') + '</p></div></div>';
    dataActions = '<div class="data-actions">' +
      '<button class="btn btn-secondary" type="button" data-action="load-demo">' + icon('i-book') + '<span>载入示例看看</span></button>' +
      '<button class="btn btn-danger-ghost" type="button" data-action="clear-all"' + (n ? '' : ' disabled') + '>' + icon('i-trash') + '<span>清空全部账目</span></button>' +
      '</div>';
  }

  const dataPanel = '<section class="panel settings-panel" aria-label="示例与清空">' +
    '<div class="panel-head panel-head-with-icon"><span class="panel-icon" aria-hidden="true">' + icon('i-edit') + '</span>' +
    '<div class="panel-head-text"><h2>示例与清空</h2><p class="panel-sub">开始记自家的真实账目</p></div></div>' +
    '<div class="data-box">' + dataStatus + dataActions + '</div>' +
    '</section>';

  return headHtml +
    '<div class="settings-grid">' +
    '<div class="settings-col">' + householdPanel + fontPanel + quickPickerHtml() + categorySettingsHtml() + '</div>' +
    '<div class="settings-col">' + installPanelHtml() + versionPanelHtml() + privacyPanel + backupPanel + dataPanel + '</div>' +
    '</div>';
}


/* ==========================================================
   弹窗、录入、导入导出与事件
   ========================================================== */

const AMOUNT_HELP = '用下面的数字键盘输入，也可以直接打字';
const PAGE_TITLES = { home: '总览', records: '收支明细', report: '月度报表', settings: '设置' };

const dom = {};
let entry = null;
let confirmState = null;
let confirmReturnFocus = null;
let modalReturnFocus = null;
let toastTimer = null;

function cacheDom() {
  const ids = [
    'app', 'sideHouseholdName', 'sideHouseholdMeta', 'sideMembers',
    'entryLayer', 'entryDialog', 'entryClose', 'entryBody', 'entryEyebrow', 'entryTitle',
    'keypad', 'amountInput', 'amountBox', 'amountClear', 'amountHelp', 'entryCategories',
    'categoryLabel', 'categoryHint', 'entryDate', 'dateRow', 'entryMembers', 'memberLabel',
    'entryNote', 'entryDelete', 'entryCancel', 'entrySave', 'entrySaveText',
    'confirmLayer', 'confirmDialog', 'confirmIcon', 'confirmTitle', 'confirmMessage',
    'confirmCancel', 'confirmOk', 'toastWrap', 'importFile'
  ];
  for (let i = 0; i < ids.length; i++) dom[ids[i]] = document.getElementById(ids[i]);
}

function parseRouteFromHash() {
  const raw = String(location.hash || '').replace(/^#\/?/, '').split('?')[0].trim();
  return ROUTES.indexOf(raw) >= 0 ? raw : null;
}

function initRoute() {
  const r = parseRouteFromHash();
  if (r) { ui.route = r; return; }
  ui.route = 'home';
  if (location.hash) {
    try { history.replaceState(null, '', '#/home'); } catch (err) { /* file:// 下忽略 */ }
  }
}

function updateChrome() {
  document.documentElement.dataset.font = store.font;
  dom.sideHouseholdName.textContent = store.householdName;
  dom.sideHouseholdMeta.textContent = '只存在这台设备里';

  const avatars = store.members.slice(0, 4).map(function (m) {
    return '<span class="member-avatar" style="background:' + memberColor(m) + '">' + esc(m.slice(0, 1)) + '</span>';
  }).join('');
  dom.sideMembers.innerHTML = avatars + '<span class="member-count">' + store.members.length + ' 位家里人</span>';

  document.querySelectorAll('[data-nav]').forEach(function (el) {
    const active = el.dataset.nav === ui.route;
    el.classList.toggle('active', active);
    if (active) el.setAttribute('aria-current', 'page');
    else el.removeAttribute('aria-current');
  });
  document.title = (PAGE_TITLES[ui.route] || '总览') + ' · 家账本';
}

function render(opts) {
  opts = opts || {};
  let html;
  if (ui.route === 'records') html = recordsPageHtml();
  else if (ui.route === 'report') html = reportPageHtml();
  else if (ui.route === 'settings') html = settingsPageHtml();
  else html = homePageHtml();
  dom.app.innerHTML = html;
  dom.app.classList.remove('page-enter');
  void dom.app.offsetWidth;
  dom.app.classList.add('page-enter');
  updateChrome();
  if (opts.scroll === 'top') window.scrollTo(0, 0);
}

function replaceStore(next) {
  store.version = BACKUP_VERSION;
  store.householdName = next.householdName;
  store.members = next.members.slice();
  store.font = next.font;
  store.isDemo = next.isDemo;
  store.quickExpenseIds = (next.quickExpenseIds || QUICK_EXPENSE_IDS).slice();
  store.customCategories = (next.customCategories || []).map(function (c) { return Object.assign({}, c); });
  store.records = next.records.slice();
}

function resetUiToCurrentMonth() {
  ui.month = currentMonthKey();
  ui.detailType = 'all';
  ui.detailSearch = '';
  ui.reportType = 'expense';
  ui.settingsCatType = 'expense';
  ui.customIcon = CUSTOM_ICON_OPTIONS[0].id;
}

function focusAction(action, value) {
  const nodes = document.querySelectorAll('[data-action="' + action + '"]');
  for (let i = 0; i < nodes.length; i++) {
    if (value === undefined || nodes[i].dataset.value === value) {
      const el = nodes[i];
      if (el.getClientRects().length > 0) { el.focus({ preventScroll: true }); return; }
    }
  }
}

function focusActionById(action, id) {
  const nodes = document.querySelectorAll('[data-action="' + action + '"]');
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].dataset.id === id && nodes[i].getClientRects().length > 0) { nodes[i].focus({ preventScroll: true }); return; }
  }
}

function findVisibleAddButton() {
  const nodes = document.querySelectorAll('[data-action="add"]');
  for (let i = 0; i < nodes.length; i++) {
    if (nodes[i].getClientRects().length > 0) return nodes[i];
  }
  return null;
}

/* ---------- 轻提示 ---------- */

function hideToast() {
  if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
  if (dom.toastWrap) dom.toastWrap.innerHTML = '';
}

function showToast(message, opts) {
  opts = opts || {};
  if (!dom.toastWrap) return;
  hideToast();
  const tone = opts.tone || 'success';
  const toast = document.createElement('div');
  toast.className = 'toast' + (tone === 'warn' ? ' is-warn' : (tone === 'error' ? ' is-error' : ''));
  toast.setAttribute('role', (tone === 'error' || tone === 'warn') ? 'alert' : 'status');
  const ic = document.createElement('span');
  ic.className = 'toast-icon';
  ic.innerHTML = icon((tone === 'error' || tone === 'warn') ? 'i-info' : 'i-check');
  const msg = document.createElement('span');
  msg.className = 'toast-msg';
  msg.textContent = message;
  toast.appendChild(ic);
  toast.appendChild(msg);
  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const act = document.createElement('button');
    act.type = 'button';
    act.className = 'toast-action';
    act.textContent = opts.actionLabel;
    act.addEventListener('click', function () { hideToast(); opts.onAction(); });
    toast.appendChild(act);
  }
  dom.toastWrap.appendChild(toast);
  toastTimer = setTimeout(function () { hideToast(); }, opts.duration || 3400);
}

function syncModalA11y() {
  const modalActive = !!(entry || confirmState);
  const appShell = document.querySelector('.app-shell');
  const bottomNav = document.querySelector('.bottom-nav');
  const skipLink = document.querySelector('.skip-link');
  if (appShell) appShell.inert = modalActive;
  if (bottomNav) bottomNav.inert = modalActive;
  if (skipLink) skipLink.inert = modalActive;
  dom.entryDialog.inert = !!confirmState;
}

/* ---------- 确认弹窗 ---------- */

function openConfirm(opts) {
  if (confirmState) return;
  confirmState = opts;
  confirmReturnFocus = document.activeElement && document.activeElement.focus ? document.activeElement : null;
  const tone = opts.tone || 'primary';
  dom.confirmIcon.className = 'confirm-icon' + (tone === 'danger' ? ' is-danger' : (tone === 'warm' ? ' is-warm' : ''));
  dom.confirmIcon.innerHTML = icon(opts.icon || (tone === 'danger' ? 'i-trash' : 'i-info'));
  dom.confirmTitle.textContent = opts.title || '确定吗？';
  dom.confirmMessage.textContent = opts.message || '';
  dom.confirmOk.textContent = opts.confirmLabel || '确定';
  dom.confirmCancel.textContent = opts.cancelLabel || '取消';
  dom.confirmOk.className = 'btn ' + (tone === 'danger' ? 'btn-danger' : 'btn-primary');
  dom.confirmLayer.hidden = false;
  document.body.classList.add('modal-open');
  syncModalA11y();
  const focusTarget = opts.focus === 'ok' ? dom.confirmOk : dom.confirmCancel;
  focusTarget.focus({ preventScroll: true });
}

function restoreConfirmFocus() {
  const rf = confirmReturnFocus;
  confirmReturnFocus = null;
  if (rf && document.contains(rf) && rf.getClientRects().length > 0) {
    rf.focus({ preventScroll: true });
    return true;
  }
  return false;
}

function dismissConfirm() {
  if (!confirmState) return;
  confirmState = null;
  dom.confirmLayer.hidden = true;
  if (!entry) document.body.classList.remove('modal-open');
  syncModalA11y();
  if (entry) {
    if (!restoreConfirmFocus()) dom.entryDialog.focus({ preventScroll: true });
  } else {
    restoreConfirmFocus();
  }
}

function answerConfirm(ok) {
  const s = confirmState;
  if (!s) return;
  const hadEntry = !!entry && !dom.entryLayer.hidden;
  confirmState = null;
  dom.confirmLayer.hidden = true;
  if (!entry) document.body.classList.remove('modal-open');
  syncModalA11y();
  const cb = ok ? s.onConfirm : s.onCancel;
  if (typeof cb === 'function') cb();
  if (hadEntry && entry && !dom.entryLayer.hidden) {
    /* 记一笔还开着：把焦点带回刚才的位置 */
    if (confirmReturnFocus) {
      if (!restoreConfirmFocus()) dom.entryDialog.focus({ preventScroll: true });
    }
  } else if (!hadEntry && entry && !dom.entryLayer.hidden) {
    /* 确认后刚打开了记一笔：焦点交给记账弹窗 */
    confirmReturnFocus = null;
    dom.entryDialog.focus({ preventScroll: true });
  } else if (!hadEntry && !entry) {
    restoreConfirmFocus();
  }
}

function trapFocus(e, container) {
  const selector = 'a[href],button:not([disabled]):not([hidden]),input:not([disabled]),textarea:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
  const list = Array.prototype.slice.call(container.querySelectorAll(selector)).filter(function (el) {
    return el.getClientRects().length > 0;
  });
  if (!list.length) { e.preventDefault(); container.focus(); return; }
  const first = list[0];
  const last = list[list.length - 1];
  const active = document.activeElement;
  if (e.shiftKey) {
    if (active === first || !container.contains(active)) { e.preventDefault(); last.focus(); }
  } else if (active === last || !container.contains(active)) {
    e.preventDefault(); first.focus();
  }
}

/* ---------- 记一笔：表单状态 ---------- */

function entrySnapshot() {
  if (!entry) return '';
  return [entry.type, entry.amountRaw, entry.categoryId || '', entry.date || '', entry.member || '', entry.note || ''].join('|');
}

function isEntryDirty() {
  return !!entry && entrySnapshot() !== entry.original;
}

function updateAmountUi() {
  if (!dom.amountInput) return;
  const text = formatTyping(entry.amountRaw);
  dom.amountInput.value = text;
  dom.amountInput.setAttribute('aria-label', entry.amountRaw ? ('金额 ' + text + ' 元') : '金额，还没有输入');
  dom.amountClear.disabled = !entry.amountRaw;
}

function updateCategoryHint() {
  dom.categoryHint.classList.remove('is-error');
  dom.entryCategories.classList.remove('is-error');
  if (entry && entry.categoryId) {
    dom.categoryHint.textContent = '已选：' + getCategory(entry.type, entry.categoryId).name;
  } else {
    dom.categoryHint.textContent = '点一个最接近的分类';
  }
}

function renderEntryCategories() {
  const list = getCategories(entry.type);
  if (entry.categoryId) {
    let exists = false;
    for (let i = 0; i < list.length; i++) if (list[i].id === entry.categoryId) { exists = true; break; }
    if (!exists) {
      /* 修改旧账时，已停用的自定义分类仍作为可保留的选项出现 */
      const old = getCategory(entry.type, entry.categoryId);
      if (old && old.archived && old.id === entry.categoryId) list.unshift(old);
    }
  }
  dom.entryCategories.innerHTML = list.map(function (c) {
    const selected = entry.categoryId === c.id;
    return '<button class="category-option' + (selected ? ' selected' : '') + '" type="button" data-entry-cat="' + esc(c.id) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' +
      '<span class="cat-badge tone-' + c.tone + '" aria-hidden="true">' + icon(c.icon) + '</span>' +
      '<span class="category-name">' + esc(c.name) + '</span>' +
      '<span class="cat-check" aria-hidden="true">' + icon('i-check') + '</span></button>';
  }).join('');
  updateCategoryHint();
}

function renderEntryMembers() {
  const members = store.members.slice();
  if (entry.member && members.indexOf(entry.member) < 0) members.push(entry.member);
  if (!members.length) members.push('我');
  if (!entry.member || members.indexOf(entry.member) < 0) entry.member = members[0];
  dom.entryMembers.innerHTML = members.map(function (m) {
    const selected = entry.member === m;
    return '<button class="member-chip' + (selected ? ' selected' : '') + '" type="button" data-entry-member="' + esc(m) + '" aria-pressed="' + (selected ? 'true' : 'false') + '">' + esc(m) + '</button>';
  }).join('');
}

function syncTypeUi() {
  dom.entryLayer.querySelectorAll('[data-entry-type]').forEach(function (btn) {
    const active = btn.dataset.entryType === entry.type;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function syncDatePresets() {
  const today = todayISO();
  const yesterday = addDaysISO(today, -1);
  dom.dateRow.querySelectorAll('[data-date-preset]').forEach(function (btn) {
    const value = btn.dataset.datePreset === 'today' ? today : yesterday;
    const active = entry.date === value;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function clearEntryErrors() {
  dom.amountBox.classList.remove('is-error', 'shake');
  dom.amountHelp.classList.remove('is-error');
  dom.amountHelp.textContent = AMOUNT_HELP;
  dom.categoryHint.classList.remove('is-error');
  dom.entryCategories.classList.remove('is-error');
  dom.dateRow.classList.remove('is-error');
  updateCategoryHint();
}

function syncEntryTypeCopy() {
  dom.categoryLabel.textContent = entry.type === 'expense' ? '2. 钱花在哪儿？' : '2. 钱从哪儿来？';
  dom.memberLabel.textContent = entry.type === 'expense' ? '谁花的？' : '谁收的？';
  dom.entryNote.placeholder = entry.type === 'expense' ? '比如：早市买了白菜和鸡蛋' : '比如：这个月退休金';
}

function syncEntryUi() {
  const isEdit = entry.mode === 'edit';
  dom.entryEyebrow.textContent = isEdit ? '修改这笔账' : '记一笔';
  dom.entryTitle.textContent = isEdit ? '哪一步要改，直接改' : '把这一笔记清楚';
  dom.entrySaveText.textContent = isEdit ? '保存修改' : '记好了';
  dom.entryCancel.textContent = isEdit ? '不改了' : '先不记了';
  dom.entryDelete.hidden = !isEdit;
  syncTypeUi();
  syncEntryTypeCopy();
  dom.entryNote.value = entry.note || '';
  dom.entryDate.max = todayISO();
  dom.entryDate.value = entry.date || '';
  renderEntryCategories();
  renderEntryMembers();
  updateAmountUi();
  syncDatePresets();
  clearEntryErrors();
}

function setEntryAmountError(message, doShake) {
  dom.amountHelp.textContent = message;
  dom.amountHelp.classList.add('is-error');
  dom.amountBox.classList.add('is-error');
  if (doShake) {
    dom.amountBox.classList.remove('shake');
    void dom.amountBox.offsetWidth;
    dom.amountBox.classList.add('shake');
    setTimeout(function () { dom.amountBox.classList.remove('shake'); }, 380);
  }
  dom.amountBox.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}

function clearAmountError() {
  dom.amountBox.classList.remove('is-error', 'shake');
  dom.amountHelp.classList.remove('is-error');
  dom.amountHelp.textContent = AMOUNT_HELP;
}

function setEntryCategoryError(message) {
  dom.categoryHint.textContent = message;
  dom.categoryHint.classList.add('is-error');
  dom.entryCategories.classList.add('is-error');
  dom.entryCategories.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  const first = dom.entryCategories.querySelector('button');
  if (first) first.focus({ preventScroll: true });
}

function setEntryDateError(message) {
  dom.dateRow.classList.add('is-error');
  dom.dateRow.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  dom.entryDate.focus({ preventScroll: true });
  showToast(message, { tone: 'error', duration: 3800 });
}

function openEntry(opts) {
  opts = opts || {};
  if (confirmState || entry) return;
  const record = opts.record || null;
  const today = todayISO();
  let base;
  if (record) {
    base = {
      mode: 'edit', id: record.id, type: record.type, amountRaw: centsToRaw(record.amountCents),
      categoryId: record.category, date: record.date, member: record.member, note: record.note || ''
    };
  } else {
    const type = opts.type === 'income' ? 'income' : 'expense';
    let defaultDate = opts.date || defaultDateForMonth(ui.month);
    if (!isValidISODate(defaultDate) || defaultDate > today) defaultDate = today;
    base = {
      mode: 'new', id: null, type: type, amountRaw: '',
      categoryId: opts.categoryId || null, date: defaultDate, member: store.members[0] || '我', note: ''
    };
  }
  entry = base;
  entry.original = entrySnapshot();
  modalReturnFocus = document.activeElement && document.activeElement.focus ? document.activeElement : null;
  syncEntryUi();
  dom.entryLayer.hidden = false;
  document.body.classList.add('modal-open');
  syncModalA11y();
  dom.entryBody.scrollTop = 0;
  dom.entryDialog.focus({ preventScroll: true });
}

function forceCloseEntry() {
  if (!entry) return;
  dom.entryLayer.hidden = true;
  entry = null;
  if (!confirmState) document.body.classList.remove('modal-open');
  syncModalA11y();
  const target = modalReturnFocus;
  modalReturnFocus = null;
  if (target && document.contains(target) && target.getClientRects().length > 0) {
    target.focus({ preventScroll: true });
  } else {
    const fb = findVisibleAddButton();
    if (fb) fb.focus({ preventScroll: true });
  }
}

function requestCloseEntry() {
  if (!entry) return;
  if (isEntryDirty()) {
    openConfirm({
      title: '这笔账还没记好',
      message: entry.mode === 'edit' ? '现在离开，刚才改的内容不会保存。' : '现在离开，刚才填的内容不会保存。',
      confirmLabel: '接着记',
      cancelLabel: '先不记了',
      tone: 'warm',
      icon: 'i-edit',
      focus: 'ok',
      onCancel: function () { forceCloseEntry(); }
    });
    return;
  }
  forceCloseEntry();
}

/* ---------- 记一笔：输入与保存 ---------- */

function handleAmountKey(key) {
  if (!entry) return;
  let raw = entry.amountRaw || '';
  if (key === 'back') {
    raw = raw.slice(0, -1);
  } else if (key === '.') {
    if (!raw) raw = '0.';
    else if (raw.indexOf('.') < 0) raw += '.';
  } else if (/^[0-9]$/.test(key)) {
    if (!raw) raw = key;
    else if (raw === '0') raw = key;
    else if (raw === '0.') raw += key;
    else {
      const parts = raw.split('.');
      if (parts.length > 1) {
        if (parts[1].length >= 2) return;
        raw += key;
      } else {
        if (parts[0].length >= 9) return;
        raw += key;
      }
    }
  } else {
    return;
  }
  entry.amountRaw = raw;
  updateAmountUi();
  clearAmountError();
}

function handleEntryTypeChange(type) {
  if (!entry || entry.type === type) return;
  entry.type = type;
  entry.categoryId = null;
  syncTypeUi();
  syncEntryTypeCopy();
  renderEntryCategories();
  clearEntryErrors();
}

function validateEntryForm() {
  const cents = parseAmountToCents(entry.amountRaw);
  if (!entry.amountRaw || cents <= 0) {
    const msg = !entry.amountRaw ? '还没输入金额呢，先用下面的数字键盘输入吧。' : '金额要大于 0，再检查一下输入的数字。';
    setEntryAmountError(msg, true);
    return null;
  }
  if (!entry.categoryId) {
    setEntryCategoryError('还差一步：先点选一个分类。');
    return null;
  }
  let categoryOk = false;
  const list = getCategories(entry.type, true);
  for (let i = 0; i < list.length; i++) if (list[i].id === entry.categoryId) { categoryOk = true; break; }
  if (!categoryOk) {
    setEntryCategoryError('还差一步：先点选一个分类。');
    return null;
  }
  if (!entry.date) {
    setEntryDateError('日期还空着，请选择是哪天的账。');
    return null;
  }
  if (!isValidISODate(entry.date)) {
    setEntryDateError('日期看不明白，请重新选一下日期。');
    return null;
  }
  if (entry.date > todayISO()) {
    setEntryDateError('日期不能晚于今天，检查一下日期吧。');
    return null;
  }
  return {
    type: entry.type, cents: cents, category: entry.categoryId, date: entry.date,
    member: entry.member || store.members[0] || '我', note: String(entry.note || '').trim().slice(0, 40)
  };
}

function saveEntry() {
  if (!entry) return;
  const data = validateEntryForm();
  if (!data) return;
  const wasEdit = entry.mode === 'edit';
  const editingId = entry.id;
  const cat = getCategory(data.type, data.category);
  const now = Date.now();
  let previousRecord = null;
  if (wasEdit) {
    const rec = store.records.find(function (r) { return r.id === editingId; });
    if (!rec) {
      forceCloseEntry();
      showToast('这笔账已经不在了，可能刚被删除。', { tone: 'warn' });
      return;
    }
    previousRecord = Object.assign({}, rec);
    rec.type = data.type;
    rec.amountCents = data.cents;
    rec.category = data.category;
    rec.date = data.date;
    rec.member = data.member;
    rec.note = data.note;
    rec.updatedAt = now;
  } else {
    store.records.push({
      id: makeId(), type: data.type, amountCents: data.cents, category: data.category,
      date: data.date, member: data.member, note: data.note, createdAt: now, updatedAt: now
    });
  }
  if (!persistStore()) {
    /* 写不进本机存储就回滚内存状态，保留弹窗里的内容，绝不假装“已记好” */
    if (wasEdit && previousRecord) {
      const rec = store.records.find(function (r) { return r.id === editingId; });
      if (rec) Object.assign(rec, previousRecord);
    } else {
      store.records.pop();
    }
    showPersistError('这笔账');
    return;
  }
  ui.month = data.date.slice(0, 7);
  if (ui.route === 'records') { ui.detailType = 'all'; ui.detailSearch = ''; }
  if (ui.route === 'report') ui.reportType = data.type;
  const message = (wasEdit ? '已改好：' : '已记好：') + cat.name + ' ' + money(data.cents);
  forceCloseEntry();
  render({ scroll: 'top' });
  showToast(message);
  const fb = findVisibleAddButton();
  if (fb && !document.body.classList.contains('modal-open')) fb.focus({ preventScroll: true });
}

function deleteRecordWithUndo(id) {
  const idx = store.records.findIndex(function (r) { return r.id === id; });
  if (idx < 0) return;
  const removed = store.records.splice(idx, 1)[0];
  const cat = getCategory(removed.type, removed.category);
  if (!persistStore()) {
    store.records.splice(idx, 0, removed);
    showPersistError('这笔账的删除');
    return;
  }
  forceCloseEntry();
  render({ scroll: false });
  showToast('已删除：' + cat.name + ' ' + money(removed.amountCents), {
    duration: 6500,
    actionLabel: '撤销',
    onAction: function () {
      if (store.records.some(function (r) { return r.id === removed.id; })) {
        showToast('这笔账已经在账本里了');
        return;
      }
      store.records.push(removed);
      if (!persistStore()) {
        const back = store.records.indexOf(removed);
        if (back >= 0) store.records.splice(back, 1);
        showPersistError('这笔账的恢复');
        return;
      }
      ui.month = removed.date.slice(0, 7);
      render({ scroll: false });
      showToast('已经恢复这笔账');
    }
  });
}

function requestDeleteEntry() {
  if (!entry || entry.mode !== 'edit') return;
  const rec = store.records.find(function (r) { return r.id === entry.id; });
  if (!rec) {
    forceCloseEntry();
    showToast('这笔账已经不在了，可能刚被删除。', { tone: 'warn' });
    return;
  }
  const cat = getCategory(rec.type, rec.category);
  openConfirm({
    title: '要删除这笔账吗？',
    message: '「' + cat.name + ' ' + money(rec.amountCents) + '」删除后，这个月的合计也会跟着减少。',
    confirmLabel: '删除这笔',
    cancelLabel: '再想想',
    tone: 'danger',
    icon: 'i-trash',
    focus: 'cancel',
    onConfirm: function () { deleteRecordWithUndo(rec.id); }
  });
}

/* ---------- 添加前的示例检查 ---------- */

function startRealLedger() {
  const prev = snapshotStore();
  store.records = [];
  store.isDemo = false;
  if (!persistStore()) {
    restoreStoreSnapshot(prev);
    showPersistError('开始记自家的账');
    return false;
  }
  resetUiToCurrentMonth();
  return true;
}

function handleAdd(categoryId) {
  const goAdd = function () {
    if (ui.route === 'settings') {
      ui.route = 'home';
      try { history.pushState(null, '', '#/home'); } catch (err) { location.hash = '#/home'; }
      render({ scroll: 'top' });
    }
    openEntry({ categoryId: categoryId || null });
  };
  if (store.isDemo) {
    openConfirm({
      title: '先清空示例，再记自家的账',
      message: '现在账本里是示例内容。开始记自家的账之前，会先把示例清空，这样例子和自家的账不会混在一起。',
      confirmLabel: '清空示例，开始记',
      cancelLabel: '先不记',
      tone: 'primary',
      icon: 'i-check',
      focus: 'cancel',
      onConfirm: function () {
        if (startRealLedger()) goAdd();
      }
    });
    return;
  }
  goAdd();
}

/* ---------- 月份与筛选 ---------- */

function changeMonth(delta) {
  const next = shiftMonthKey(ui.month, delta);
  if (next > currentMonthKey()) return;
  ui.month = next;
  render({ scroll: 'top' });
  focusAction('prev-month');
}

function clearDemoRequest() {
  if (!store.isDemo) return;
  openConfirm({
    title: '清空示例，开始记自家的账？',
    message: '示例里的 ' + store.records.length + ' 笔账目会全部清空，之后记下的就是自家真实的账目了。',
    confirmLabel: '开始记自家账',
    cancelLabel: '再看看',
    tone: 'primary',
    icon: 'i-check',
    focus: 'cancel',
    onConfirm: function () {
      const prev = snapshotStore();
      store.records = [];
      store.isDemo = false;
      if (!persistStore()) {
        restoreStoreSnapshot(prev);
        showPersistError('清空示例');
        return;
      }
      resetUiToCurrentMonth();
      render({ scroll: 'top' });
      showToast('示例已经清空，点「记一笔」记下第一笔自家账吧');
    }
  });
}

function loadDemoRequest() {
  const applyDemo = function () {
    const prev = snapshotStore();
    const demo = createDemoStore();
    demo.householdName = store.householdName;
    demo.members = store.members.slice();
    demo.font = store.font;
    replaceStore(demo);
    if (!persistStore()) {
      restoreStoreSnapshot(prev);
      showPersistError('载入示例');
      return;
    }
    applyFont();
    resetUiToCurrentMonth();
    render({ scroll: 'top' });
    showToast('示例账本已经准备好了，家里的称呼和字号都保留着');
  };
  if (store.records.length > 0) {
    openConfirm({
      title: '载入示例账本？',
      message: '现在这台设备上有 ' + store.records.length + ' 笔账目。载入示例会用示例账目替换它们，并把自定义分类和首页快捷恢复为默认；账本称呼、家里人和字号会保留。',
      confirmLabel: '载入示例',
      cancelLabel: '先不换',
      tone: 'warm',
      icon: 'i-book',
      focus: 'cancel',
      onConfirm: applyDemo
    });
  } else {
    applyDemo();
  }
}

function clearAllRequest() {
  if (!store.records.length) return;
  openConfirm({
    title: '清空全部账目？',
    message: '这台设备上的 ' + store.records.length + ' 笔账目会全部删除，删了就找不回来。建议先导出一份备份。',
    confirmLabel: '清空全部账目',
    cancelLabel: '先不清空',
    tone: 'danger',
    icon: 'i-trash',
    focus: 'cancel',
    onConfirm: function () {
      const prev = snapshotStore();
      store.records = [];
      store.isDemo = false;
      if (!persistStore()) {
        restoreStoreSnapshot(prev);
        showPersistError('清空账目');
        return;
      }
      resetUiToCurrentMonth();
      render({ scroll: 'top' });
      showToast('账目已经全部清空');
    }
  });
}

function saveHouseholdForm() {
  const nameInput = document.getElementById('householdNameInput');
  const membersInput = document.getElementById('householdMembersInput');
  const errorEl = document.getElementById('membersError');
  if (!nameInput || !membersInput || !errorEl) return;
  const showError = function (message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    membersInput.setAttribute('aria-invalid', 'true');
    membersInput.focus();
  };
  errorEl.hidden = true;
  errorEl.textContent = '';
  membersInput.removeAttribute('aria-invalid');

  const rawMembers = membersInput.value.split(/[,，、;；\s]+/).map(function (s) { return s.trim(); }).filter(Boolean);
  if (!rawMembers.length) {
    showError('至少留一位家里人，记一笔时才好选是谁花的。');
    return;
  }
  for (let i = 0; i < rawMembers.length; i++) {
    if (rawMembers[i].length > 8) {
      showError('每位家人的名字最多 8 个字，「' + rawMembers[i] + '」太长了，改短一点再保存。');
      return;
    }
  }
  const members = [];
  for (let i = 0; i < rawMembers.length; i++) {
    if (members.indexOf(rawMembers[i]) < 0) members.push(rawMembers[i]);
  }
  if (members.length > 10) {
    showError('最多添加 10 位家里人，现在填了 ' + members.length + ' 位。');
    return;
  }
  const prevName = store.householdName;
  const prevMembers = store.members.slice();
  const name = nameInput.value.trim().slice(0, 20) || DEFAULT_HOUSEHOLD;
  store.householdName = name;
  store.members = members;
  if (!persistStore()) {
    store.householdName = prevName;
    store.members = prevMembers;
    showPersistError('称呼');
    return;
  }
  render({ scroll: false });
  showToast('称呼已经保存好了');
}

/* ---------- 字体 ---------- */

function setFont(fontId) {
  if (FONT_IDS.indexOf(fontId) < 0 || store.font === fontId) return;
  const prevFont = store.font;
  store.font = fontId;
  if (!persistStore()) {
    store.font = prevFont;
    applyFont();
    showPersistError('字号');
    return;
  }
  applyFont();
  document.querySelectorAll('.font-option').forEach(function (btn) {
    const active = btn.dataset.value === store.font;
    btn.classList.toggle('active', active);
    btn.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

/* ---------- 分类与首页快捷 ---------- */

function pickCustomTone(type) {
  const counts = {};
  const list = getCategories(type, true);
  for (let i = 0; i < list.length; i++) {
    const tone = list[i].tone;
    if (CUSTOM_TONES.indexOf(tone) >= 0) counts[tone] = (counts[tone] || 0) + 1;
  }
  let best = CUSTOM_TONES[0];
  let min = Infinity;
  for (let i = 0; i < CUSTOM_TONES.length; i++) {
    const n = counts[CUSTOM_TONES[i]] || 0;
    if (n < min) { min = n; best = CUSTOM_TONES[i]; }
  }
  return best;
}

function makeCustomCategoryId(type) {
  let id = '';
  do {
    id = 'c-' + (type === 'income' ? 'i' : 'e') + '-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
  } while (store.customCategories.some(function (c) { return c.id === id; }) || BUILTIN_CATEGORY_IDS.expense.has(id) || BUILTIN_CATEGORY_IDS.income.has(id));
  return id;
}

function addCustomCategory() {
  const type = ui.settingsCatType === 'income' ? 'income' : 'expense';
  const input = document.getElementById('customCategoryName');
  const errorEl = document.getElementById('customCategoryError');
  if (!input || !errorEl) return;
  const showError = function (message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.setAttribute('aria-invalid', 'true');
    input.focus();
  };
  errorEl.hidden = true;
  errorEl.textContent = '';
  input.removeAttribute('aria-invalid');

  const name = input.value.trim();
  if (!name) {
    showError('先给分类起个名字吧，比如：旅游、宠物、话费。');
    return;
  }
  if (name.length > 4) {
    showError('分类名字最多 4 个字，再短一点吧。');
    return;
  }
  const activeList = getCategories(type);
  for (let i = 0; i < activeList.length; i++) {
    if (activeList[i].name === name) {
      showError('已经有叫「' + name + '」的分类了，换个名字吧。');
      return;
    }
  }
  const activeCustomCount = store.customCategories.filter(function (c) { return c.type === type && !c.archived; }).length;
  if (activeCustomCount >= MAX_CUSTOM_PER_TYPE) {
    showError('每类最多添加 ' + MAX_CUSTOM_PER_TYPE + ' 个自定义分类，先删掉不用的再加吧。');
    return;
  }
  if (store.customCategories.length >= MAX_CUSTOM_TOTAL) {
    showError('自定义分类数量已达上限，先删掉不用的再加吧。');
    return;
  }
  const iconId = CUSTOM_ICON_IDS.indexOf(ui.customIcon) >= 0 ? ui.customIcon : CUSTOM_ICON_OPTIONS[0].id;
  const cat = {
    id: makeCustomCategoryId(type), type: type, name: name, icon: iconId,
    tone: pickCustomTone(type), custom: true, archived: false, createdAt: Date.now()
  };
  const prev = snapshotStore();
  store.customCategories.push(cat);
  let addedToQuick = false;
  if (type === 'expense' && store.quickExpenseIds.length < MAX_QUICK_EXPENSE) {
    store.quickExpenseIds.push(cat.id);
    addedToQuick = true;
  }
  if (!persistStore()) {
    restoreStoreSnapshot(prev);
    showPersistError('新增分类');
    return;
  }
  render({ scroll: false });
  showToast('已经添加「' + name + '」' + (type === 'income' ? '，记收入时就能选。' : (addedToQuick ? '，也放到首页快捷了。' : '，可以在列表里点「首页」放上去。')));
}

function toggleQuickCategory(id) {
  const active = getCategories('expense');
  if (!active.some(function (c) { return c.id === id; })) return;
  const idx = store.quickExpenseIds.indexOf(id);
  const next = store.quickExpenseIds.slice();
  if (idx >= 0) {
    if (next.length <= 1) {
      showToast('首页至少留一个快捷按钮，先把别的放上去再取消这个吧。', { tone: 'warn' });
      return;
    }
    next.splice(idx, 1);
  } else {
    if (next.length >= MAX_QUICK_EXPENSE) {
      showToast('首页快捷最多放 ' + MAX_QUICK_EXPENSE + ' 个，先取消一个再添加。', { tone: 'warn' });
      return;
    }
    next.push(id);
  }
  const prevQuick = store.quickExpenseIds.slice();
  store.quickExpenseIds = next;
  if (!persistStore()) {
    store.quickExpenseIds = prevQuick;
    showPersistError('首页快捷');
    return;
  }
  render({ scroll: false });
  focusActionById('toggle-quick', id);
  showToast(idx >= 0 ? '已从首页快捷里拿掉' : '已经放到首页快捷了');
}

function setSettingsCategoryType(type) {
  if (type !== 'income' && type !== 'expense') return;
  if (ui.settingsCatType === type) return;
  ui.settingsCatType = type;
  render({ scroll: false });
  focusAction('settings-cat-type', type);
}

function pickCustomIcon(iconId) {
  if (CUSTOM_ICON_IDS.indexOf(iconId) < 0) return;
  ui.customIcon = iconId;
  const picker = document.getElementById('customIconPicker');
  if (picker) {
    picker.querySelectorAll('[data-action="pick-custom-icon"]').forEach(function (btn) {
      const active = btn.dataset.value === iconId;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
  }
  const label = document.getElementById('customIconHelpText');
  if (label) label.textContent = customIconLabel(iconId);
}

function archiveCategoryRequest(id) {
  const cat = store.customCategories.find(function (c) { return c.id === id && !c.archived; });
  if (!cat) return;
  let usedCount = 0;
  for (let i = 0; i < store.records.length; i++) if (store.records[i].category === cat.id) usedCount += 1;
  openConfirm({
    title: '删除这个自定义分类？',
    message: '「' + cat.name + '」会从记一笔和首页快捷里移除；' + (usedCount > 0 ? '已经用它记过的 ' + usedCount + ' 笔账仍会照常显示。' : '以后想再用，可以重新添加。'),
    confirmLabel: '删除分类',
    cancelLabel: '再想想',
    tone: 'danger',
    icon: 'i-trash',
    focus: 'cancel',
    onConfirm: function () {
      const prev = snapshotStore();
      const target = store.customCategories.find(function (c) { return c.id === id && !c.archived; });
      if (!target) return;
      target.archived = true;
      store.quickExpenseIds = store.quickExpenseIds.filter(function (qid) { return qid !== id; });
      if (!store.quickExpenseIds.length) store.quickExpenseIds = sanitizeQuickExpenseIds([], store.customCategories);
      if (!persistStore()) {
        restoreStoreSnapshot(prev);
        showPersistError('删除分类');
        return;
      }
      render({ scroll: false });
      showToast('「' + cat.name + '」已经删除，以前记过的账仍会照常显示');
    }
  });
}

/* ---------- 检查更新 ---------- */

function compareVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  const pb = String(b).replace(/^v/i, '').split('.').map(function (n) { return parseInt(n, 10) || 0; });
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const x = pa[i] || 0;
    const y = pb[i] || 0;
    if (x > y) return 1;
    if (x < y) return -1;
  }
  return 0;
}

function refreshUpdateUi() {
  const statusEl = document.getElementById('updateStatus');
  if (!statusEl) return;
  const btn = document.getElementById('checkUpdateBtn');
  const btnText = document.getElementById('checkUpdateBtnText');
  const busy = ui.updateStatus === 'checking' || ui.updateStatus === 'updating';
  if (btn) btn.disabled = busy;
  if (btnText) btnText.textContent = updateButtonLabel();
  statusEl.textContent = updateStatusText();
  statusEl.classList.toggle('is-error', ui.updateStatus === 'error' || ui.updateStatus === 'offline');
}

function setUpdateState(status, message) {
  ui.updateStatus = status;
  ui.updateMessage = message || '';
  refreshUpdateUi();
}

function fetchWithTimeout(url, options, timeoutMs) {
  return new Promise(function (resolve, reject) {
    let done = false;
    const timer = setTimeout(function () {
      if (!done) { done = true; reject(new Error('timeout')); }
    }, timeoutMs);
    fetch(url, options).then(function (res) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(res);
    }, function (err) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      reject(err);
    });
  });
}

async function checkForUpdates() {
  if (ui.updateStatus === 'checking' || ui.updateStatus === 'updating') return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') {
    setUpdateState('local', '当前是本地文件打开，无法在线自动更新；下载新版文件替换即可，账目不会受影响。');
    return;
  }
  if (!window.isSecureContext || !('serviceWorker' in navigator) || !('caches' in window)) {
    setUpdateState('unsupported', '当前打开方式不支持在线更新，请用 HTTPS 网址打开；账目不会受影响。');
    return;
  }
  setUpdateState('checking', '正在检查更新…');
  let remoteInfo = null;
  try {
    const res = await fetchWithTimeout('./version.json?t=' + Date.now(), { cache: 'no-store' }, 10000);
    if (res && res.ok) {
      const data = await res.json();
      const clean = data && typeof data.version === 'string' ? data.version.replace(/^v/i, '') : '';
      if (/^\d+(\.\d+){0,2}$/.test(clean)) remoteInfo = { version: clean };
    }
  } catch (err) {
    remoteInfo = null;
  }
  if (!remoteInfo) {
    if (navigator.onLine === false) setUpdateState('offline', '现在没有网络，连上网后再试；本机记账不受影响。');
    else setUpdateState('error', '暂时检查不到更新，请确认网络后再试；本机记账不受影响。');
    return;
  }
  if (compareVersions(remoteInfo.version, APP_VERSION) <= 0) {
    setUpdateState('latest', '已经是最新版本（v' + APP_VERSION + '）。');
    return;
  }
  const remoteVersion = remoteInfo.version;
  setUpdateState('updating', '发现新版本 v' + remoteVersion + '，正在更新…');
  try {
    const keys = await caches.keys();
    const ours = keys.filter(function (key) { return key.indexOf('family-ledger-') === 0; });
    await Promise.all(ours.map(function (key) { return caches.delete(key); }));
  } catch (err) { /* 缓存不可清理时仍继续重新载入 */ }
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (reg) {
      await Promise.race([
        reg.update().catch(function () { /* 网络波动时忽略，下面直接重新载入 */ }),
        new Promise(function (resolve) { setTimeout(resolve, 1500); })
      ]);
    }
  } catch (err) { /* ignore */ }
  try { sessionStorage.setItem('family-ledger-update-target', remoteVersion); } catch (err) { /* ignore */ }
  const nextUrl = new URL(location.href);
  nextUrl.searchParams.set('updated', String(Date.now()));
  location.replace(nextUrl.toString());
}

function showUpdateResultToast() {
  let target = null;
  try {
    target = sessionStorage.getItem('family-ledger-update-target');
    if (target) sessionStorage.removeItem('family-ledger-update-target');
  } catch (err) { target = null; }
  if (!target) return;
  if (target === APP_VERSION) {
    showToast('已更新到 v' + APP_VERSION, { duration: 4200 });
  } else {
    showToast('页面已重新载入，当前版本 v' + APP_VERSION + '；如仍是旧版，请稍后再试。', { tone: 'warn', duration: 5200 });
  }
}

/* ---------- 导出、备份与恢复 ---------- */

function downloadFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(function () {
    URL.revokeObjectURL(url);
    if (a.parentNode) a.parentNode.removeChild(a);
  }, 1200);
}

function buildBackupText() {
  const payload = {
    app: '家账本',
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    data: {
      version: BACKUP_VERSION,
      householdName: store.householdName,
      members: store.members,
      font: store.font,
      isDemo: store.isDemo,
      quickExpenseIds: store.quickExpenseIds,
      customCategories: store.customCategories,
      records: store.records
    }
  };
  return JSON.stringify(payload, null, 2);
}

function exportBackup() {
  downloadFile('家账本-备份-' + todayISO() + '.json', buildBackupText(), 'application/json;charset=utf-8');
  showToast('备份已经导出，收好这个文件');
}

function csvCell(value) {
  let s = String(value == null ? '' : value);
  if (/^(?:\s*[=+\-@]|[\t\r])/.test(s)) s = "'" + s;
  if (/[",\r\n]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
  return s;
}

function buildCsvText(records) {
  const lines = ['日期,收支类型,分类,金额（元）,家里谁,备注'];
  const asc = sortRecordsAsc(records);
  for (let i = 0; i < asc.length; i++) {
    const r = asc[i];
    const cat = getCategory(r.type, r.category);
    lines.push([
      r.date,
      r.type === 'expense' ? '支出' : '收入',
      cat.name,
      moneyPlain(r.amountCents),
      r.member,
      r.note || ''
    ].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function exportAllCsv() {
  if (!store.records.length) {
    showToast('账本里还没有账目，先记一笔再导出吧。', { tone: 'warn' });
    return;
  }
  downloadFile('家账本-全部明细-' + todayISO() + '.csv', buildCsvText(store.records), 'text/csv;charset=utf-8');
  showToast('表格已经导出，可以用 Excel 或 WPS 打开');
}

function exportMonthCsv() {
  const monthRecords = recordsForMonth(ui.month);
  const filtered = sortRecordsAsc(filterDetailRecords(monthRecords));
  if (!filtered.length) {
    showToast('这个月没有符合条件的账目可以导出', { tone: 'warn' });
    return;
  }
  const y = ui.month.slice(0, 4);
  const m = Number(ui.month.slice(5, 7));
  const suffix = ui.detailType === 'expense' ? '-支出' : (ui.detailType === 'income' ? '-收入' : '');
  downloadFile('家账本-' + y + '年' + m + '月' + suffix + '-明细.csv', buildCsvText(filtered), 'text/csv;charset=utf-8');
  showToast('这个月的 ' + filtered.length + ' 笔账已经导出成表格');
}

function handleImportText(text) {
  const result = validateBackupText(text);
  if (!result.ok) {
    showToast(result.error, { tone: 'error', duration: 5200 });
    return;
  }
  const value = result.value;
  openConfirm({
    title: '从备份恢复账本？',
    message: '备份里有 ' + value.records.length + ' 笔账目、' + value.members.length + ' 位家里人。恢复后，会替换掉现在这台设备上的账目、称呼和字号设置。',
    confirmLabel: '恢复备份',
    cancelLabel: '先不恢复',
    tone: 'primary',
    icon: 'i-upload',
    focus: 'cancel',
    onConfirm: function () {
      const prev = snapshotStore();
      replaceStore(value);
      if (!persistStore()) {
        restoreStoreSnapshot(prev);
        applyFont();
        showPersistError('恢复备份');
        return;
      }
      applyFont();
      resetUiToCurrentMonth();
      render({ scroll: 'top' });
      showToast('已经恢复 ' + value.records.length + ' 笔账目');
    }
  });
}

/* ---------- 全局事件 ---------- */

function bindEvents() {
  const skipLink = document.querySelector('.skip-link');
  if (skipLink) {
    skipLink.addEventListener('click', function (e) {
      /* 跳到主要内容时不要改动 hash，否则会被路由器当成新页面 */
      e.preventDefault();
      dom.app.focus({ preventScroll: true });
      dom.app.scrollIntoView({ block: 'start' });
    });
  }

  document.addEventListener('click', function (e) {
    const el = e.target.closest ? e.target.closest('[data-action]') : null;
    if (!el || el.disabled) return;
    const action = el.dataset.action;
    if (action === 'add') { handleAdd(el.dataset.category || null); return; }
    if (action === 'edit') {
      const rec = store.records.find(function (r) { return r.id === el.dataset.id; });
      if (rec) openEntry({ record: rec });
      else showToast('这笔账已经不在了', { tone: 'warn' });
      return;
    }
    if (action === 'prev-month') { changeMonth(-1); return; }
    if (action === 'next-month') { changeMonth(1); return; }
    if (action === 'clear-demo') { clearDemoRequest(); return; }
    if (action === 'detail-type') {
      ui.detailType = el.dataset.value || 'all';
      render({ scroll: false });
      focusAction('detail-type', ui.detailType);
      return;
    }
    if (action === 'report-type') {
      ui.reportType = el.dataset.value === 'income' ? 'income' : 'expense';
      render({ scroll: false });
      focusAction('report-type', ui.reportType);
      return;
    }
    if (action === 'clear-filters') {
      ui.detailType = 'all';
      ui.detailSearch = '';
      render({ scroll: false });
      const input = document.getElementById('detailSearch');
      if (input) input.focus({ preventScroll: true });
      return;
    }
    if (action === 'export-month') { exportMonthCsv(); return; }
    if (action === 'export-json') { exportBackup(); return; }
    if (action === 'import-json') { dom.importFile.value = ''; dom.importFile.click(); return; }
    if (action === 'export-csv-all') { exportAllCsv(); return; }
    if (action === 'font') { setFont(el.dataset.value); return; }
    if (action === 'settings-cat-type') { setSettingsCategoryType(el.dataset.value); return; }
    if (action === 'pick-custom-icon') { pickCustomIcon(el.dataset.value); return; }
    if (action === 'toggle-quick') { toggleQuickCategory(el.dataset.id || el.dataset.value); return; }
    if (action === 'archive-category') { archiveCategoryRequest(el.dataset.id); return; }
    if (action === 'check-update') { checkForUpdates(); return; }
    if (action === 'install-app') { installApp(); return; }
    if (action === 'dismiss-install') { installBannerDismissed = true; refreshInstallUi(); return; }
    if (action === 'load-demo') { loadDemoRequest(); return; }
    if (action === 'clear-all') { clearAllRequest(); return; }
  });

  document.addEventListener('input', function (e) {
    if (e.target && e.target.id === 'detailSearch') {
      ui.detailSearch = e.target.value.slice(0, 40);
      const box = document.getElementById('detailsResults');
      if (box) box.innerHTML = detailsResultsHtml();
    }
    if (e.target && e.target.id === 'customCategoryName') {
      const errorEl = document.getElementById('customCategoryError');
      if (errorEl) { errorEl.hidden = true; errorEl.textContent = ''; }
      e.target.removeAttribute('aria-invalid');
    }
  });

  document.addEventListener('submit', function (e) {
    if (e.target && e.target.id === 'householdForm') {
      e.preventDefault();
      saveHouseholdForm();
    }
    if (e.target && e.target.id === 'customCategoryForm') {
      e.preventDefault();
      addCustomCategory();
    }
  });

  window.addEventListener('hashchange', function () {
    const r = parseRouteFromHash();
    if (!r) {
      try { history.replaceState(null, '', '#/home'); } catch (err) { /* ignore */ }
      ui.route = 'home';
    } else {
      ui.route = r;
    }
    render({ scroll: 'top' });
  });

  window.addEventListener('storage', function (e) {
    if (e.key !== STORAGE_KEY || !e.newValue) return;
    try {
      const next = sanitizeStore(JSON.parse(e.newValue));
      if (!next) return;
      replaceStore(next);
      applyFont();
      if (!entry && !confirmState) {
        render({ scroll: false });
        showToast('账本已经在另一个窗口更新，这里是同步后的内容');
      } else {
        updateChrome();
      }
    } catch (err) { /* ignore */ }
  });

  /* 记一笔弹窗 */
  dom.entryClose.addEventListener('click', requestCloseEntry);
  dom.entryCancel.addEventListener('click', requestCloseEntry);
  dom.entryLayer.querySelector('[data-close-entry]').addEventListener('click', requestCloseEntry);
  dom.entrySave.addEventListener('click', saveEntry);
  dom.entryDelete.addEventListener('click', requestDeleteEntry);

  dom.entryLayer.querySelectorAll('[data-entry-type]').forEach(function (btn) {
    btn.addEventListener('click', function () { handleEntryTypeChange(btn.dataset.entryType); });
  });

  dom.keypad.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-key]');
    if (!btn) return;
    handleAmountKey(btn.dataset.key);
  });

  dom.amountClear.addEventListener('click', function () {
    if (!entry) return;
    entry.amountRaw = '';
    updateAmountUi();
    clearAmountError();
  });

  dom.entryCategories.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-entry-cat]');
    if (!btn || !entry) return;
    entry.categoryId = btn.dataset.entryCat;
    dom.entryCategories.querySelectorAll('[data-entry-cat]').forEach(function (b) {
      const selected = b.dataset.entryCat === entry.categoryId;
      b.classList.toggle('selected', selected);
      b.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
    updateCategoryHint();
    dom.categoryHint.classList.remove('is-error');
    dom.entryCategories.classList.remove('is-error');
  });

  dom.dateRow.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-date-preset]');
    if (!btn || !entry) return;
    const today = todayISO();
    entry.date = btn.dataset.datePreset === 'today' ? today : addDaysISO(today, -1);
    dom.entryDate.value = entry.date;
    dom.dateRow.classList.remove('is-error');
    syncDatePresets();
  });

  dom.entryDate.addEventListener('change', function () {
    if (!entry) return;
    entry.date = dom.entryDate.value || '';
    dom.dateRow.classList.remove('is-error');
    syncDatePresets();
  });
  dom.entryDate.addEventListener('input', function () {
    if (!entry) return;
    entry.date = dom.entryDate.value || '';
    dom.dateRow.classList.remove('is-error');
    syncDatePresets();
  });

  dom.entryMembers.addEventListener('click', function (e) {
    const btn = e.target.closest('[data-entry-member]');
    if (!btn || !entry) return;
    entry.member = btn.dataset.entryMember;
    dom.entryMembers.querySelectorAll('[data-entry-member]').forEach(function (b) {
      const selected = b.dataset.entryMember === entry.member;
      b.classList.toggle('selected', selected);
      b.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  });

  dom.entryNote.addEventListener('input', function () {
    if (!entry) return;
    entry.note = dom.entryNote.value.slice(0, 40);
  });

  /* 确认弹窗 */
  dom.confirmOk.addEventListener('click', function () { answerConfirm(true); });
  dom.confirmCancel.addEventListener('click', function () { answerConfirm(false); });
  dom.confirmLayer.querySelector('[data-confirm-dismiss]').addEventListener('click', dismissConfirm);

  /* 导入备份 */
  dom.importFile.addEventListener('change', function () {
    const file = dom.importFile.files && dom.importFile.files[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      dom.importFile.value = '';
      showToast('备份文件太大了，可能不是家账本的备份。', { tone: 'error' });
      return;
    }
    const finish = function () { dom.importFile.value = ''; };
    if (typeof file.text === 'function') {
      file.text().then(function (text) { finish(); handleImportText(text); }).catch(function () {
        finish();
        showToast('这个文件读不出来，换一个文件试试。', { tone: 'error' });
      });
    } else {
      const reader = new FileReader();
      reader.onload = function () { finish(); handleImportText(String(reader.result || '')); };
      reader.onerror = function () { finish(); showToast('这个文件读不出来，换一个文件试试。', { tone: 'error' }); };
      reader.readAsText(file, 'utf-8');
    }
  });

  /* 键盘：数字键、退格、Esc、Enter 与焦点循环 */
  document.addEventListener('keydown', function (e) {
    if (e.isComposing || e.keyCode === 229) return;
    if (confirmState) {
      if (e.key === 'Escape') { e.preventDefault(); dismissConfirm(); }
      else if (e.key === 'Tab') trapFocus(e, dom.confirmDialog);
      return;
    }
    if (!entry) return;
    if (e.key === 'Escape') { e.preventDefault(); requestCloseEntry(); return; }
    if (e.key === 'Tab') { trapFocus(e, dom.entryDialog); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const active = document.activeElement;
    const inEditableField = active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT') && active !== dom.amountInput;
    if (inEditableField) {
      if (e.key === 'Enter' && active.id === 'entryNote') { e.preventDefault(); saveEntry(); }
      return;
    }
    if (/^[0-9]$/.test(e.key)) { e.preventDefault(); handleAmountKey(e.key); return; }
    if (e.key === '.' || e.key === ',') { e.preventDefault(); handleAmountKey('.'); return; }
    if (e.key === 'Backspace') { e.preventDefault(); handleAmountKey('back'); return; }
    if (e.key === 'Enter') {
      if (active && active.tagName === 'BUTTON') return;
      if (active === dom.entryDialog || active === dom.amountInput) { e.preventDefault(); saveEntry(); }
    }
  });
}

function ensureManifestLink() {
  /* manifest 只给 http(s) 使用；file:// 下加载会被浏览器按跨域拦截，直接省略更干净 */
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  if (document.querySelector('link[rel="manifest"]')) return;
  const link = document.createElement('link');
  link.rel = 'manifest';
  link.href = 'manifest.webmanifest';
  document.head.appendChild(link);
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return;
  const doRegister = function () {
    navigator.serviceWorker.register('./sw.js').catch(function () { /* 离线缓存不可用时，页面仍可正常使用 */ });
  };
  if (document.readyState === 'complete') doRegister();
  else window.addEventListener('load', doRegister);
}

function init() {
  cacheDom();
  initRoute();
  applyFont();
  bindEvents();
  render({ scroll: false });
  if (!persistStore()) {
    showToast('这台设备暂时不能保存账目：可能是存储空间满了，或浏览器禁用了本地存储。现在记的账在关闭页面后会丢失。', { tone: 'warn', duration: 6500 });
  }
  ensureManifestLink();
  setupInstallPrompt();
  registerServiceWorker();
  showUpdateResultToast();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
