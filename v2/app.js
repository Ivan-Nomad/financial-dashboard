(function(){
'use strict';
/* Версия 2 (черновик). Читает те же зашифрованные данные, что и основной сайт, ничего не пишет.
   Всё, что помечено «условно», это допущение до подтверждения владельцем. */

/* ---------- helpers ---------- */
const $ = (id) => document.getElementById(id);
function h(tag, cls){
  const e = document.createElement(tag); if (cls) e.className = cls;
  for (let i = 2; i < arguments.length; i++){
    [].concat(arguments[i]).forEach(function(k){ if (k == null || k === false) return; e.append(k.nodeType ? k : document.createTextNode(String(k))); });
  }
  return e;
}
const NS = 'http://www.w3.org/2000/svg';
function svg(tag, attrs){ const e = document.createElementNS(NS, tag); Object.keys(attrs || {}).forEach(function(k){ e.setAttribute(k, attrs[k]); }); return e; }
const nf = new Intl.NumberFormat('ru-RU', {maximumFractionDigits: 0});
const SYM = {USD: '$', EUR: '€', UAH: 'грн'};
const usd = (n) => (n < 0 ? '−' : '') + '$' + nf.format(Math.abs(n));
const money = (a, cur) => cur === 'USD' ? '$' + nf.format(a) : nf.format(a) + ' ' + SYM[cur];
const pct = (x) => Math.round(x * 100) + '%';

/* допущения (условно, ждут подтверждения) */
const ASSUME = {bufWork: 5000, bufPers: 15000, runwayMonths: 3, aptGoal: 50000, horizon: 6, staleDays: 7};
const GROUPS = {base: 'Базовые', kids: 'Дети', extra: 'Допы'};

let D = null, rates = null, today = {month: '2026-12', day: 1}, MONTHS = [], curMonth = '';

/* локальные пометки (только в этом браузере, демо) */
function store(key, val){
  try { if (val === undefined) return JSON.parse(localStorage.getItem('v2_' + key) || 'null'); localStorage.setItem('v2_' + key, JSON.stringify(val)); } catch (e) {}
  return null;
}

/* ---------- data ---------- */
function toUsd(a, cur){ return cur === 'EUR' ? a * rates.usdPerEur : cur === 'UAH' ? a / rates.uahPerUsd : a; }
function chan(c){
  c = String(c || '').toLowerCase();
  if (c.indexOf('tbc') >= 0) return 'TBC';
  if (c.indexOf('mono') >= 0 || c.indexOf('моно') >= 0) return 'Mono';
  if (c.indexOf('bybit') >= 0) return 'Bybit';
  if (c.indexOf('фоп') >= 0 || c.indexOf('fop') >= 0) return 'ФОП';
  return 'Payoneer';
}
function fin(o){
  return {id: o.id, name: String(o.name || ''), day: Number(o.day) || 1, dayLabel: String(o.dayLabel || ''), amount: Number(o.amount) || 0,
    cur: (o.cur === 'EUR' || o.cur === 'UAH') ? o.cur : 'USD', channel: String(o.channel || ''), note: String(o.note || ''),
    month: String(o.month || ''), kind: o.kind === 'in' ? 'in' : 'out', debt: !!o.debt, scope: o.scope === 'personal' ? 'personal' : 'work',
    group: String(o.group || ''), who: String(o.who || '')};
}
function addMonth(m, n){ const p = m.split('-'), d = new Date(Number(p[0]), Number(p[1]) - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
function mname(m){ const p = m.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, 1).toLocaleString('ru-RU', {month: 'long', year: 'numeric'}); }
function mshort(m){ const p = m.split('-'); return new Date(Number(p[0]), Number(p[1]) - 1, 1).toLocaleString('ru-RU', {month: 'short'}); }
function isPast(m, day){ return m < today.month || (m === today.month && day <= today.day); }
let CANON = {};
function baseName(name){ return String(name).split(':')[0].replace(/^SMM\s+/, '').replace(/\s*\(.*\)/, '').trim(); }
function clientOf(name){ const n = baseName(name); return CANON[n.split(' ')[0].toLowerCase()] || n; }

function prep(raw){
  const s = raw.settings || {}, r = s.rates || {};
  rates = {uahPerUsd: Number(r.uahPerUsd) || 45, usdPerEur: Number(r.usdPerEur) || 1.1, asOf: String(r.asOf || '')};
  if (s.today && s.today.month) today = {month: String(s.today.month), day: Number(s.today.day) || 1};
  D = {income: (raw.income || []).map(fin), expenses: (raw.expenses || []).map(fin), personal: (raw.personal || []).map(fin), oneoffs: (raw.oneoffs || []).map(fin),
    accounts: (raw.accounts || []).map(function(a){ return {id: a.id, name: String(a.name || ''), group: a.group === 'personal' || a.group === 'savings' ? a.group : 'work', balance: Number(a.balance) || 0, cur: (a.cur === 'EUR' || a.cur === 'UAH') ? a.cur : 'USD'}; })};
  CANON = {}; D.income.concat(D.oneoffs).forEach(function(x){ const n = baseName(x.name), k = n.split(' ')[0].toLowerCase(); if (!CANON[k] || n.length > CANON[k].length) CANON[k] = n; });
  MONTHS = []; for (let i = 0; i < ASSUME.horizon; i++) MONTHS.push(addMonth(today.month, i));
  curMonth = MONTHS[0];
}

/* все операции месяца. Повторяющиеся идут в каждый месяц, разовые только в свой. */
function items(m){
  const rows = [];
  function add(k, grp, x, rec){ rows.push({k: k, grp: grp, x: x, rec: rec, usd: toUsd(x.amount, x.cur), ch: chan(x.channel), day: x.day, month: m, key: m + '|' + x.id}); }
  D.income.forEach(function(x){ add('in', 'client', x, true); });
  D.expenses.forEach(function(x){ add('out', 'company', x, true); });
  D.personal.forEach(function(x){ add('out', 'personal', x, true); });
  D.oneoffs.forEach(function(o){ if (o.month === m) add(o.kind, o.scope === 'personal' ? 'personal' : (o.kind === 'in' ? 'oneoffin' : 'company'), o, false); });
  return rows;
}
function sum(rows, f){ let t = 0; rows.forEach(function(r){ if (!f || f(r)) t += r.usd; }); return t; }

/* прогноз по месяцам: ликвидность, правило «всё сверх буфера в копилку» */
function forecast(){
  let liq = 0, apt = 0, sav = 0;
  D.accounts.forEach(function(a){ const u = toUsd(a.balance, a.cur); if (a.group === 'savings'){ sav += u; if (a.id === 'bof_apt') apt += u; } else liq += u; });
  const buf = ASSUME.bufWork + ASSUME.bufPers, out = [];
  MONTHS.forEach(function(m, i){
    const all = items(m), fut = all.filter(function(r){ return !(i === 0 && isPast(m, r.day)); });
    const inn = sum(fut, function(r){ return r.k === 'in'; }), cout = sum(fut, function(r){ return r.k === 'out' && r.grp === 'company'; }), pout = sum(fut, function(r){ return r.grp === 'personal' && r.k === 'out'; });
    const end = liq + inn - cout - pout, sweep = Math.max(0, end - buf);
    out.push({m: m, all: all, inn: inn, cout: cout, pout: pout, start: liq, end: end, sweep: sweep, apt: apt + sweep, net: end - sweep + apt + sweep + (sav - apt)});
    liq = end - sweep; apt += sweep;
  });
  return out;
}

/* ---------- ui parts ---------- */
function card(l, v, s, cls){ return h('div', 'card ' + (cls || ''), h('div', 'l', l), h('div', 'v', v), s ? h('div', 's', s) : null); }
function panel(title, sub){ return h('div', 'panel', h('h2', '', title, sub ? h('small', '', sub) : null)); }
function table(cols, rows){ const t = h('table'), r = h('tr'); cols.forEach(function(c){ r.append(h('th', c[1] || '', c[0])); }); t.append(r); rows.forEach(function(x){ t.append(x); }); return t; }
function tr(cells, cls){ const r = h('tr', cls || ''); cells.forEach(function(c){ r.append(h('td', c[1] || '', c[0])); }); return r; }
function wrap(t){ return h('div', 'tbl', t); }
function ph(t){ return h('span', 'ph', t || 'условно'); }
function header(title, sub){ return h('div', 'top', h('div', '', h('h1', 'page', title), sub ? h('div', 'sub', sub) : null)); }
function draft(text){ return h('div', 'draft', text); }
function page(title, sub, note){ const m = $('main'); m.textContent = ''; m.append(header(title, sub)); if (note) m.append(draft(note)); return m; }
function monthPills(){
  const box = h('div', 'pills');
  MONTHS.forEach(function(m){ const b = h('button', 'pill', mshort(m)); b.type = 'button'; b.setAttribute('aria-pressed', String(m === curMonth)); b.addEventListener('click', function(){ curMonth = m; render(); }); box.append(b); });
  return box;
}

function lineChart(labels, series, opts){
  const W = 640, H = 240, pl = 48, pb = 28, pt = 12, n = labels.length; opts = opts || {};
  let mx = 0, mn = 0; series.forEach(function(s){ s.v.forEach(function(v){ mx = Math.max(mx, v); mn = Math.min(mn, v); }); });
  const step = mx > 40000 ? 10000 : mx > 12000 ? 5000 : 2000; mx = Math.ceil(mx / step) * step || step; mn = mn < 0 ? Math.floor(mn / step) * step : 0;
  const y = (v) => pt + (H - pt - pb) * (1 - (v - mn) / (mx - mn)), gw = (W - pl) / n, x = (i) => pl + gw * i + gw / 2;
  const s = svg('svg', {viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': opts.label || 'График'});
  for (let i = 0; i <= 4; i++){ const v = mn + (mx - mn) * i / 4, yy = y(v); s.append(svg('line', {x1: pl, x2: W, y1: yy, y2: yy, stroke: 'currentColor', 'stroke-opacity': '.12'})); const t = svg('text', {x: pl - 8, y: yy + 4, 'text-anchor': 'end', 'font-size': '10', fill: 'currentColor', 'fill-opacity': '.55'}); t.textContent = nf.format(v); s.append(t); }
  labels.forEach(function(l, i){ const t = svg('text', {x: x(i), y: H - 8, 'text-anchor': 'middle', 'font-size': '11', fill: 'currentColor', 'fill-opacity': '.7'}); t.textContent = l; s.append(t); });
  series.forEach(function(se){
    if (se.bars){ const bw = Math.min(26, gw / (series.length + 1)); se.v.forEach(function(v, i){ const hh = Math.abs(y(v) - y(0)); s.append(svg('rect', {x: x(i) + (se.off === 1 ? -bw - 2 : 2), y: Math.min(y(v), y(0)), width: bw, height: Math.max(hh, 1), rx: 6, fill: se.c}));}); return; }
    s.append(svg('polyline', {points: se.v.map(function(v, i){ return x(i) + ',' + y(v); }).join(' '), fill: 'none', stroke: se.c, 'stroke-width': 3, 'stroke-linejoin': 'round'}));
    se.v.forEach(function(v, i){ s.append(svg('circle', {cx: x(i), cy: y(v), r: 4, fill: se.c})); });
  });
  return s;
}
function legend(items){ const l = h('div', 'legend'); items.forEach(function(i){ const sw = h('i'); sw.style.background = i[1]; l.append(h('span', '', sw, i[0])); }); return l; }
function hbars(rows, cls){
  const max = Math.max.apply(null, rows.map(function(i){ return i.v; }).concat([1])), box = h('div');
  rows.forEach(function(i){ const f = h('i'); f.style.width = (i.v / max * 100) + '%'; box.append(h('div', 'hb', h('span', '', i.l), h('span', 't', f), h('b', cls || '', usd(i.v)))); });
  return box;
}

/* ---------- pages ---------- */

/* 1. Обзор: быстрые победы 7, 9, 10 + тренд (8) */
function pageOverview(){
  const m = page('Обзор', 'Версия 2 (черновик): запас в месяцах, чистый капитал, динамика', 'Это черновик новой версии. Основной сайт не тронут, данные те же. Пометка «условно» значит допущение, которое нужно подтвердить.');
  const fc = forecast(), liqNow = fc[0].start, capNow = D.accounts.reduce(function(t, a){ return t + toUsd(a.balance, a.cur); }, 0);
  const apt = D.accounts.filter(function(a){ return a.id === 'bof_apt'; }).reduce(function(t, a){ return t + toUsd(a.balance, a.cur); }, 0);
  const avgOut = (fc.reduce(function(t, f){ return t + f.cout + f.pout; }, 0)) / fc.length, runway = avgOut ? liqNow / avgOut : 0;
  const stale = staleAccounts();
  m.append(h('div', 'cards', card('Чистый капитал', usd(capNow), 'все счета, включая копилки', 'hero'), card('Запас в месяцах', runway.toFixed(1) + ' мес', 'ликвидные ÷ средние расходы · цель ' + ASSUME.runwayMonths + ' мес'), card('Копилка на квартиру', usd(apt), 'цель ' + usd(ASSUME.aptGoal) + ' (условно)'), card('Сверка счетов', (D.accounts.length - stale.length) + ' из ' + D.accounts.length, 'счетов сверено; давность более ' + ASSUME.staleDays + ' дн считается устаревшей')));
  const p = panel('Динамика на 6 месяцев', 'прогноз: повторяющиеся платежи + разовые, что уже внесены');
  p.append(lineChart(fc.map(function(f){ return mshort(f.m); }), [{v: fc.map(function(f){ return f.inn; }), c: '#17b981', bars: true, off: 1}, {v: fc.map(function(f){ return f.cout + f.pout; }), c: '#7fdfef', bars: true, off: 0}, {v: fc.map(function(f){ return f.end; }), c: '#0b3b2a'}], {label: 'Приход, расход, ликвидность'}));
  p.append(legend([['Приход', '#17b981'], ['Расход (компания + личные)', '#7fdfef'], ['Ликвидные на конец месяца', '#0b3b2a']]));
  m.append(p);
  const cl = concentration(fc[0].all);
  const q = panel('Зависимость от клиентов', 'доля в поступлениях ' + mname(MONTHS[0]));
  q.append(hbars(cl.rows.map(function(c){ return {l: c.n + ' · ' + pct(c.v / cl.total), v: c.v}; }), 'in'));
  q.append(h('p', 'note', 'Крупнейший клиент даёт ' + pct(cl.rows[0].v / cl.total) + ' поступлений. Если больше 40%, это риск.'));
  m.append(q);
}
function concentration(rows){
  const by = {}; let total = 0;
  rows.forEach(function(r){ if (r.k !== 'in') return; const n = clientOf(r.x.name); by[n] = (by[n] || 0) + r.usd; total += r.usd; });
  return {total: total || 1, rows: Object.keys(by).map(function(n){ return {n: n, v: by[n]}; }).sort(function(a, b){ return b.v - a.v; })};
}

/* 2. Компания и владелец (пункт 1) */
function pageOwner(){
  const m = page('Компания и владелец', 'Сколько заработала компания и сколько владелец вывел себе', 'Допущение: все личные расходы считаются выплатой владельцу из денег компании. Это нужно подтвердить, см. вопрос ниже.');
  const fc = forecast(), rows = [];
  fc.forEach(function(f){
    const a = f.all, inn = sum(a, function(r){ return r.k === 'in'; }), co = sum(a, function(r){ return r.grp === 'company'; }), pe = sum(a, function(r){ return r.grp === 'personal' && r.k === 'out'; });
    rows.push(tr([[mname(f.m), ''], ['+' + usd(inn), 'r in'], ['−' + usd(co), 'r'], [usd(inn - co), 'r'], ['−' + usd(pe), 'r'], [usd(inn - co - pe), 'r ' + (inn - co - pe < 0 ? 'out' : '')]]));
  });
  const p = panel('Три кармана'); p.append(wrap(table([['Месяц', ''], ['Выручка', 'r'], ['Расходы компании', 'r'], ['Прибыль компании', 'r'], ['Выплата владельцу', 'r'], ['Осталось в компании', 'r']], rows)));
  p.append(h('p', 'note', 'Если «Осталось в компании» отрицательно, владелец выводит больше, чем компания зарабатывает: разницу покрывают накопления.'));
  m.append(p);
  const q = panel('Деньги по назначению'); const w = D.accounts.filter(function(a){ return a.group === 'work'; }), pe = D.accounts.filter(function(a){ return a.group === 'personal'; }), sv = D.accounts.filter(function(a){ return a.group === 'savings'; });
  const tot = (l) => l.reduce(function(t, a){ return t + toUsd(a.balance, a.cur); }, 0);
  q.append(hbars([{l: 'Компания (Payoneer, Bybit, ФОП)', v: tot(w)}, {l: 'Личные (TBC, Mono)', v: tot(pe)}, {l: 'Накопления (BOF)', v: tot(sv)}]));
  q.append(h('p', 'note', 'Сейчас личные деньги живут на Payoneer вместе с рабочими, поэтому «личные» выглядят почти пустыми. Вопрос владельцу: ' + 'какую часть Payoneer считать личной?'));
  m.append(q);
}

/* 3. P&L: касса и начисление (пункт 4) */
function pagePL(){
  const m = page('P&L: касса и начисление', 'Два взгляда на прибыль', 'Допущение: поступления-долги относятся к предыдущему месяцу (начисление), остальное к месяцу прихода. Для точности нужно поле «за какой период» у каждого платежа.');
  const fc = forecast(), rows = [], cash = [], accr = [];
  fc.forEach(function(f, i){
    const a = f.all, co = sum(a, function(r){ return r.grp === 'company'; });
    const cashRev = sum(a, function(r){ return r.k === 'in'; });
    const debtNow = sum(a, function(r){ return r.k === 'in' && r.x.debt; });
    const debtNext = i + 1 < fc.length ? sum(fc[i + 1].all, function(r){ return r.k === 'in' && r.x.debt; }) : 0;
    const accRev = cashRev - debtNow + debtNext;
    cash.push(cashRev - co); accr.push(accRev - co);
    rows.push(tr([[mname(f.m), ''], [usd(cashRev), 'r'], [usd(accRev), 'r'], [usd(co), 'r'], [usd(cashRev - co), 'r'], [usd(accRev - co), 'r'], [debtNow ? usd(debtNow) : '—', 'r small']]));
  });
  const p = panel('Кассовая прибыль и по начислению', 'USD');
  p.append(wrap(table([['Месяц', ''], ['Выручка (касса)', 'r'], ['Выручка (начисление)', 'r'], ['Расходы компании', 'r'], ['Прибыль (касса)', 'r'], ['Прибыль (начисление)', 'r'], ['Долги прошлых периодов', 'r']], rows)));
  p.append(h('p', 'note', 'Касса: деньги в месяце, когда пришли. Начисление: выручка в месяце, за который работа выполнена. Разница в «Долгах прошлых периодов» объясняет, почему месяц мог казаться лучше, чем он был.'));
  m.append(p);
  const q = panel('Прибыль по месяцам'); q.append(lineChart(fc.map(function(f){ return mshort(f.m); }), [{v: cash, c: '#17b981'}, {v: accr, c: '#0b3b2a'}], {label: 'Прибыль'})); q.append(legend([['Касса', '#17b981'], ['Начисление', '#0b3b2a']])); m.append(q);
}

/* 4. Клиенты и маржа (пункт 5) */
function pageClients(){
  const m = page('Клиенты и маржа', 'Выручка по клиентам и расходы, отнесённые к ним', 'Расходы пока не разнесены. Выберите «клиент» у каждой строки (сохраняется только в этом браузере). Не выбранные остаются в «общих».');
  const all = items(curMonth), tags = store('tags') || {}, cl = concentration(all);
  const names = cl.rows.map(function(c){ return c.n; });
  const exp = all.filter(function(r){ return r.grp === 'company' && r.k === 'out'; });
  const direct = {}; let unalloc = 0;
  exp.forEach(function(r){ const t = tags[r.x.id]; if (t && names.indexOf(t) >= 0) direct[t] = (direct[t] || 0) + r.usd; else unalloc += r.usd; });
  const rows = cl.rows.map(function(c){ const d = direct[c.n] || 0; return tr([[c.n, ''], [usd(c.v), 'r'], [pct(c.v / cl.total), 'r small'], ['−' + usd(d), 'r'], [usd(c.v - d), 'r'], [c.v ? pct((c.v - d) / c.v) : '—', 'r small']]); });
  rows.push(tr([['Общие расходы (не разнесены)', ''], ['', ''], ['', ''], ['−' + usd(unalloc), 'r out'], ['', ''], ['', '']], 'grp'));
  rows.push(tr([['Итого прибыль компании', ''], [usd(cl.total), 'r'], ['', ''], ['−' + usd(sum(exp)), 'r'], [usd(cl.total - sum(exp)), 'r'], ['', '']], 'hl'));
  const top = h('div', 'top'); top.append(h('div'), (function(){ const b = h('div', 'pills'); MONTHS.slice(0, 3).forEach(function(mm){ const x = h('button', 'pill', mshort(mm)); x.type = 'button'; x.setAttribute('aria-pressed', String(mm === curMonth)); x.addEventListener('click', function(){ curMonth = mm; render(); }); b.append(x); }); return b; })()); m.append(top);
  const p = panel('Маржа по клиентам · ' + mname(curMonth)); p.append(wrap(table([['Клиент', ''], ['Выручка', 'r'], ['Доля', 'r'], ['Прямые расходы', 'r'], ['Маржа', 'r'], ['%', 'r']], rows))); m.append(p);
  const q = panel('Разнести расходы компании', 'к какому клиенту относится'); const trs = exp.map(function(r){
    const sel = h('select'); [['', 'общие']].concat(names.map(function(n){ return [n, n]; })).forEach(function(o){ const op = h('option', '', o[1]); op.value = o[0]; if ((tags[r.x.id] || '') === o[0]) op.selected = true; sel.append(op); });
    sel.addEventListener('change', function(){ const t = store('tags') || {}; if (sel.value) t[r.x.id] = sel.value; else delete t[r.x.id]; store('tags', t); render(); });
    return tr([[r.x.name, ''], ['−' + usd(r.usd), 'r'], [sel, '']]);
  });
  q.append(wrap(table([['Расход', ''], ['Сумма', 'r'], ['Клиент', '']], trs))); m.append(q);
}

/* 5. Налоги ФОП: фиксированные платежи (пункт 3) */
function pageTax(){
  const m = page('Налоги ФОП', 'Фиксированные платежи и покрытие поступлениями на ФОП', 'Налоги фиксированные: от суммы поступлений не зависят. Сейчас в данных это одна строка «Налоги» 100 $ на 10 число. Раздел на единый налог / ЕСВ / военный сбор и точные даты нужно внести.');
  const taxItems = D.expenses.filter(function(x){ return /налог/i.test(x.name); }), rows = [];
  MONTHS.forEach(function(mo){
    const all = items(mo), tax = sum(all, function(r){ return /налог/i.test(r.x.name); });
    const fopIn = sum(all, function(r){ return r.k === 'in' && r.ch === 'ФОП'; });
    rows.push(tr([[mname(mo), ''], ['10 число', 'small'], ['−' + usd(tax), 'r out'], ['+' + usd(fopIn), 'r in'], [tax ? (fopIn / tax).toFixed(1) + '×' : '—', 'r ' + (fopIn < tax ? 'out' : '')]]));
  });
  const yr = taxItems.reduce(function(t, x){ return t + toUsd(x.amount, x.cur); }, 0) * 12;
  m.append(h('div', 'cards', card('Налоги в месяц', usd(taxItems.reduce(function(t, x){ return t + toUsd(x.amount, x.cur); }, 0)), 'фиксированно', 'hero'), card('Налоги в год', usd(yr), 'по текущей строке'), card('ФОП покрывает налог', 'каждый месяц', 'поступления на ФОП ÷ налог')));
  const p = panel('График фиксированных платежей'); p.append(wrap(table([['Месяц', ''], ['Срок', ''], ['Налог', 'r'], ['Поступило на ФОП', 'r'], ['Покрытие', 'r']], rows)));
  p.append(h('p', 'note', 'Нужно от владельца: какие именно платежи (единый налог, ЕСВ, военный сбор), в какой сумме и в какие даты по кварталам. Тогда добавлю напоминания «налог через N дней».'));
  m.append(p);
}

/* 6. Валюта (пункт 6) */
function pageFx(){
  const m = page('Валюта', 'В какой валюте деньги и что будет при изменении курса', 'Курс сейчас один на все даты. В версии 2 к каждой операции добавится курс на дату платежа (см. вкладку «Факт»).');
  const cur = ['USD', 'EUR', 'UAH'], bal = {USD: 0, EUR: 0, UAH: 0};
  D.accounts.forEach(function(a){ bal[a.cur] += toUsd(a.balance, a.cur); });
  const all = items(curMonth), inn = {USD: 0, EUR: 0, UAH: 0}, out = {USD: 0, EUR: 0, UAH: 0};
  all.forEach(function(r){ if (r.k === 'in') inn[r.x.cur] += r.usd; else out[r.x.cur] += r.usd; });
  const top = h('div', 'top'); top.append(h('div'), monthPills()); m.append(top);
  const rows = cur.map(function(c){ return tr([[c, ''], [usd(bal[c]), 'r'], ['+' + usd(inn[c]), 'r in'], ['−' + usd(out[c]), 'r'], [usd(inn[c] - out[c]), 'r']]); });
  const p = panel('Деньги по валютам · ' + mname(curMonth), 'в долларах по курсу НБУ ' + rates.asOf); p.append(wrap(table([['Валюта', ''], ['Остатки', 'r'], ['Приход', 'r'], ['Расход', 'r'], ['Нетто', 'r']], rows))); m.append(p);
  const net = (c, k) => { let t = 0; all.forEach(function(r){ if (r.x.cur === c) t += (r.k === 'in' ? 1 : -1) * r.usd; }); return t * (1 / k - 1); };
  const s = panel('Если курс изменится на 10%', 'влияние на месяц, $');
  s.append(wrap(table([['Сценарий', ''], ['Эффект', 'r']], [
    tr([['Гривна дешевеет на 10% (курс × 1,1)', ''], [usd(net('UAH', 1.1)), 'r']]), tr([['Гривна дорожает на 10% (курс × 0,9)', ''], [usd(net('UAH', 0.9)), 'r']]),
    tr([['Евро дешевеет на 10%', ''], [usd(-0.1 * (inn.EUR - out.EUR)), 'r']])])));
  s.append(h('p', 'note', 'Курс: ' + rates.uahPerUsd + ' грн/$, ' + rates.usdPerEur + ' $/€. Курсовую разницу как отдельную строку покажу, когда в журнале будут реальные курсы операций.'));
  m.append(s);
}

/* 7. Резерв и капитал (пункты 7, 9) */
function pageReserve(){
  const m = page('Резерв и капитал', 'Запас в месяцах, чистый капитал и цель по квартире', 'Буфер теперь считается как N месяцев расходов, а не фиксированное число. Цель по квартире условная.');
  const fc = forecast(), avgW = fc.reduce(function(t, f){ return t + f.cout; }, 0) / fc.length, avgP = fc.reduce(function(t, f){ return t + f.pout; }, 0) / fc.length;
  const target = (avgW + avgP) * ASSUME.runwayMonths, liq = fc[0].start;
  m.append(h('div', 'cards', card('Ликвидные сейчас', usd(liq), 'без копилок', 'hero'), card('Нужный запас', usd(target), ASSUME.runwayMonths + ' мес × ' + usd(avgW + avgP) + ' (условно)'), card('Сейчас фикс. буфер', usd(ASSUME.bufWork + ASSUME.bufPers), 'компания ' + usd(ASSUME.bufWork) + ' + личные ' + usd(ASSUME.bufPers)), card('Запас', (liq / (avgW + avgP)).toFixed(1) + ' мес', 'ликвидные ÷ средние расходы')));
  const p = panel('Чистый капитал по месяцам', 'ликвидные + копилки, по прогнозу');
  p.append(lineChart(fc.map(function(f){ return mshort(f.m); }), [{v: fc.map(function(f){ return f.net; }), c: '#17b981'}, {v: fc.map(function(f){ return f.apt; }), c: '#7fdfef'}], {label: 'Капитал'}));
  p.append(legend([['Чистый капитал', '#17b981'], ['Копилка на квартиру', '#7fdfef']])); m.append(p);
  const goal = store('goal') || ASSUME.aptGoal, last = fc[fc.length - 1].apt;
  const q = panel('Цель по квартире'); const inp = h('input', 'inp'); inp.type = 'number'; inp.value = goal; inp.addEventListener('change', function(){ store('goal', Number(inp.value) || ASSUME.aptGoal); render(); });
  q.append(h('p', '', 'Целевая сумма, $ ', inp, ph()), hbars([{l: 'Сейчас в копилке', v: fc[0].apt}, {l: 'Через ' + (fc.length - 1) + ' мес по прогнозу', v: last}, {l: 'Цель', v: goal}]));
  q.append(h('p', 'note', last >= goal ? 'К концу периода цель достигнута.' : 'К концу периода не хватает ' + usd(goal - last) + '.')); m.append(q);
}

/* 8. Факт (пункт 2): демо журнала */
function pageFact(){
  const m = page('Факт', 'Журнал фактических операций (демо)', 'Демо: отметки сохраняются только в этом браузере и не попадают в основные данные. Настоящий журнал появится после выбора способа хранения (см. вопрос к владельцу).');
  const top = h('div', 'top'); top.append(h('div'), monthPills()); m.append(top);
  const all = items(curMonth).filter(function(r){ return r.k === 'in' || r.grp !== 'personal' || true; }).sort(function(a, b){ return a.day - b.day; });
  const fact = store('fact') || {}; let plan = 0, got = 0, late = 0;
  const rows = all.map(function(r){
    const f = fact[r.key] || {}, sg = r.k === 'in' ? '+' : '−', due = isPast(curMonth, r.day);
    const ck = h('input'); ck.type = 'checkbox'; ck.checked = !!f.done; ck.setAttribute('aria-label', 'Состоялось');
    const amt = h('input'); amt.type = 'number'; amt.placeholder = 'факт, ' + r.x.cur; amt.value = f.amount == null ? '' : f.amount;
    const rate = h('input'); rate.type = 'number'; rate.step = '0.01'; rate.placeholder = 'курс'; rate.value = f.rate == null ? '' : f.rate; rate.style.maxWidth = '80px';
    function save(){ const t = store('fact') || {}; t[r.key] = {done: ck.checked, amount: amt.value === '' ? null : Number(amt.value), rate: rate.value === '' ? null : Number(rate.value)}; store('fact', t); render(); }
    ck.addEventListener('change', save); amt.addEventListener('change', save); rate.addEventListener('change', save);
    plan += r.k === 'in' ? r.usd : -r.usd;
    if (f.done) got += (r.k === 'in' ? 1 : -1) * (f.amount != null ? toUsd(f.amount, r.x.cur) : r.usd); else if (due && r.k === 'in') late += r.usd;
    const status = f.done ? h('span', 'in', 'готово') : due ? h('span', r.k === 'in' ? 'out' : 'warn', r.k === 'in' ? 'ждём' : 'не подтверждено') : h('span', 'small', 'впереди');
    return tr([[h('div', '', r.x.name + (r.x.debt ? ' (долг)' : ''), h('div', 'small', (r.x.dayLabel || r.day) + ' · ' + r.ch)), ''], [sg + money(r.x.amount, r.x.cur), 'r'], [ck, ''], [amt, ''], [rate, ''], [status, '']]);
  });
  m.append(h('div', 'cards', card('План месяца', usd(plan), 'приход − расход', 'hero'), card('Факт (отмечено)', usd(got), 'только отмеченные'), card('Прошли сроки, ждём приход', usd(late), 'просрочки клиентов')));
  const p = panel('Операции ' + mname(curMonth)); p.append(wrap(table([['Операция', ''], ['План', 'r'], ['Состоялось', ''], ['Факт', ''], ['Курс', ''], ['Статус', '']], rows))); m.append(p);
}

/* 9. Счета и сверка (пункт 10) */
function staleAccounts(){
  const rec = store('recon') || {}, now = Date.parse(today.month + '-' + String(today.day).padStart(2, '0'));
  return D.accounts.filter(function(a){ const d = rec[a.id]; return !d || (now - Date.parse(d)) / 86400000 > ASSUME.staleDays; });
}
function pageAccounts(){
  const m = page('Счета и сверка', 'Когда остаток последний раз сверяли с банком', 'Даты сверки сохраняются только в этом браузере (демо). В основной версии дата будет храниться у каждого счёта в данных.');
  const rec = store('recon') || {}, now = Date.parse(today.month + '-' + String(today.day).padStart(2, '0'));
  const rows = D.accounts.map(function(a){
    const d = rec[a.id], age = d ? Math.round((now - Date.parse(d)) / 86400000) : null, bad = age == null || age > ASSUME.staleDays;
    const inp = h('input'); inp.type = 'date'; inp.value = d || ''; inp.addEventListener('change', function(){ const t = store('recon') || {}; t[a.id] = inp.value; store('recon', t); render(); });
    return tr([[a.name, ''], [money(a.balance, a.cur), 'r'], [inp, ''], [age == null ? 'не сверялся' : age + ' дн назад', 'r ' + (bad ? 'warn' : 'in')]]);
  });
  const p = panel('Остатки'); p.append(wrap(table([['Счёт', ''], ['Остаток', 'r'], ['Дата сверки', ''], ['Давность', 'r']], rows))); m.append(p);
}

/* ---------- routing ---------- */
const PAGES = [
  ['overview', 'Обзор', pageOverview, 'Главное'], ['owner', 'Компания и владелец', pageOwner], ['reserve', 'Резерв и капитал', pageReserve],
  ['pl', 'P&L: касса и начисление', pagePL, 'Отчёты'], ['clients', 'Клиенты и маржа', pageClients], ['tax', 'Налоги ФОП', pageTax], ['fx', 'Валюта', pageFx],
  ['fact', 'Факт', pageFact, 'Учёт'], ['accounts', 'Счета и сверка', pageAccounts]
];
function route(){ const k = (location.hash || '').replace(/^#\/?/, ''); return PAGES.filter(function(p){ return p[0] === k; })[0] || PAGES[0]; }
function renderNav(){
  const nav = $('nav'); nav.textContent = ''; nav.append(h('div', 'brand', h('i'), 'Финансы v2'));
  const cur = route()[0];
  PAGES.forEach(function(p){ if (p[3]) nav.append(h('h3', '', p[3])); const a = h('a', '', p[1]); a.href = '#/' + p[0]; if (p[0] === cur) a.setAttribute('aria-current', 'page'); nav.append(a); });
  const old = h('a', 'old', '← Основная версия'); old.href = '../'; nav.append(old);
  nav.append(h('div', 'foot', 'Данные на ' + today.day + '.' + today.month.slice(5) + '.' + today.month.slice(0, 4) + '. Курс ' + rates.uahPerUsd + ' грн/$.'));
}
function render(){ renderNav(); route()[2](); }
window.addEventListener('hashchange', function(){ if (D){ render(); window.scrollTo(0, 0); } });

/* ---------- unlock (тот же формат data.enc) ---------- */
function unb64(s){ return Uint8Array.from(atob(s), function(c){ return c.charCodeAt(0); }); }
async function unlock(pw){
  const res = await fetch('../data.enc', {cache: 'no-store'});
  if (!res.ok) throw new Error('file');
  const e = await res.json();
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey({name: 'PBKDF2', salt: unb64(e.salt), iterations: e.iter, hash: 'SHA-256'}, base, {name: 'AES-GCM', length: 256}, false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({name: 'AES-GCM', iv: unb64(e.iv)}, key, unb64(e.ct));
  return JSON.parse(new TextDecoder().decode(plain));
}
function start(raw){ prep(raw); $('login').hidden = true; $('app').hidden = false; render(); }
$('lf').addEventListener('submit', async function(ev){
  ev.preventDefault();
  const pw = $('pw').value, err = $('err'); err.textContent = '';
  if (!pw) return;
  try { const raw = await unlock(pw); try { sessionStorage.setItem('pw', pw); } catch (x) {} start(raw); }
  catch (x) { err.textContent = x && x.message === 'file' ? 'Не найден файл данных.' : 'Пароль не подошёл.'; }
});
try { const saved = sessionStorage.getItem('pw'); if (saved) unlock(saved).then(start).catch(function(){}); } catch (x) {}
})();
