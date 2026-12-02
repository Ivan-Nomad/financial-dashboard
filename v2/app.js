(function(){
'use strict';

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
const MONTHS = ['2026-12', '2027-01'];
const MN = {'2026-12': 'Декабрь', '2027-01': 'Январь'};
const MP = {'2026-12': 'декабре', '2027-01': 'январе'};
const MG = {'2026-12': 'декабря', '2027-01': 'января'};
const MBASE = {'2026-12': 0, '2027-01': 31};
const BUF = {work: 5000, personal: 15000};
const GROUPS = [['base', 'Базовые'], ['kids', 'Дети'], ['extra', 'Допы']];
const GCOL = {base: '#17b981', kids: '#7fdfef', extra: '#e1f527', company: '#0b3b2a'};
const CH = ['Payoneer', 'Bybit', 'ФОП', 'TBC', 'Mono'];
const FUND = {Bybit: 1, TBC: 1, Mono: 1};

let D = null, rates = null, today = {month: '2026-12', day: 1};
let curMonth = '2026-12';

function usd(n){ return (n < 0 ? '−' : '') + '$' + nf.format(Math.abs(n)); }
function money(a, cur){ return cur === 'USD' ? '$' + nf.format(a) : nf.format(a) + ' ' + SYM[cur]; }
function toUsd(a, cur){
  if (cur === 'USD') return a;
  if (cur === 'EUR') return a * rates.usdPerEur;
  if (cur === 'UAH') return a / rates.uahPerUsd;
  return 0;
}
function chan(c){
  c = String(c || '').toLowerCase();
  if (c.indexOf('tbc') >= 0) return 'TBC';
  if (c.indexOf('mono') >= 0 || c.indexOf('моно') >= 0) return 'Mono';
  if (c.indexOf('bybit') >= 0 || c.indexOf('байбит') >= 0) return 'Bybit';
  if (c.indexOf('фоп') >= 0 || c.indexOf('fop') >= 0) return 'ФОП';
  return 'Payoneer';
}
function isPast(month, day){ return month < today.month || (month === today.month && day <= today.day); }

/* ---------- data ---------- */
function fin(o){
  return {id: o.id, name: String(o.name || ''), day: Number(o.day) || 0, dayLabel: String(o.dayLabel || ''), amount: Number(o.amount) || 0,
    cur: (o.cur === 'EUR' || o.cur === 'UAH') ? o.cur : 'USD', channel: String(o.channel || ''), note: String(o.note || ''),
    month: String(o.month || ''), kind: o.kind === 'in' ? 'in' : 'out', debt: !!o.debt, scope: o.scope === 'personal' ? 'personal' : 'work',
    group: String(o.group || ''), who: String(o.who || ''), actual: (o.actual == null || o.actual === '') ? null : Number(o.actual)};
}
function prep(raw){
  D = {
    tasks: (raw.tasks || []).map(function(t){ return {id: t.id, title: String(t.title || ''), tab: t.tab === 'personal' ? 'personal' : 'work', done: !!t.done, createdAt: Number(t.createdAt) || 0}; }).sort(function(a, b){ return a.createdAt - b.createdAt; }),
    income: (raw.income || []).map(fin), expenses: (raw.expenses || []).map(fin), personal: (raw.personal || []).map(fin), oneoffs: (raw.oneoffs || []).map(fin),
    notes: (raw.settings && raw.settings.notes) || {},
    accounts: (raw.accounts || []).map(function(a){ return {id: a.id, name: String(a.name || ''), group: a.group === 'personal' || a.group === 'savings' ? a.group : 'work', balance: Number(a.balance) || 0, cur: (a.cur === 'EUR' || a.cur === 'UAH') ? a.cur : 'USD', note: String(a.note || ''), order: Number(a.order) || 0}; })
  };
  const s = raw.settings || {};
  rates = {uahPerUsd: Number(s.rates && s.rates.uahPerUsd) || 45, usdPerEur: Number(s.rates && s.rates.usdPerEur) || 1.1, asOf: String((s.rates && s.rates.asOf) || '')};
  if (s.today && s.today.month) today = {month: String(s.today.month), day: Number(s.today.day) || 1};
}

function allItems(month){
  const rows = [];
  function add(k, grp, x){ rows.push({k: k, grp: grp, x: x, usd: toUsd(x.amount, x.cur), ch: chan(x.channel), day: x.day, month: month}); }
  D.income.forEach(function(x){ add('in', 'client', x); });
  D.expenses.forEach(function(x){ add('out', 'company', x); });
  D.personal.forEach(function(x){ add('out', 'personal', x); });
  D.oneoffs.forEach(function(o){ if (o.month !== month) return; add(o.kind === 'in' ? 'in' : 'out', o.scope === 'personal' ? 'personal' : (o.kind === 'in' ? 'oneoffin' : 'company'), o); });
  return rows;
}
function persItems(month, future){
  return allItems(month).filter(function(r){ return r.grp === 'personal' && r.k === 'out' && !(future && isPast(month, r.day)); })
    .map(function(r){ r.group = (r.x.group === 'kids' || r.x.group === 'extra') ? r.x.group : 'base'; return r; });
}
function persTotals(month, future){
  const t = {base: 0, kids: 0, extra: 0, all: 0};
  persItems(month, future).forEach(function(i){ t[i.group] += i.usd; t.all += i.usd; });
  return t;
}

function model(){
  let liquidWork = 0, liquidPers = 0, persSav = 0, aptNow = 0;
  D.accounts.forEach(function(a){
    const u = toUsd(a.balance, a.cur);
    if (a.group === 'work') liquidWork += u; else if (a.group === 'personal') liquidPers += u; else { persSav += u; if (a.id === 'bof_apt') aptNow = u; }
  });
  const res = [], buf = BUF.work + BUF.personal;
  let prevEnd = 0, prevSweep = 0, apt = aptNow;
  MONTHS.forEach(function(mo, i){
    const items = allItems(mo).filter(function(r){ return !isPast(mo, r.day); });
    let inn = 0, wout = 0;
    items.forEach(function(r){ if (r.k === 'in') inn += r.usd; else if (r.grp === 'company') wout += r.usd; });
    const pt = persTotals(mo, true), start = i === 0 ? liquidWork + liquidPers : prevEnd - prevSweep;
    const end = start + inn - wout - pt.all, sweep = Math.max(0, end - buf);
    apt += sweep;
    res.push({mo: mo, start: start, inn: inn, wout: wout, pout: pt.all, pt: pt, result: inn - wout, end: end, sweep: sweep, apt: apt, gap: Math.min(0, end - buf), buf: buf});
    prevEnd = end; prevSweep = sweep;
  });
  let debt = 0; const debtNames = [];
  D.oneoffs.forEach(function(o){ if (o.debt && o.kind === 'in'){ debt += toUsd(o.amount, o.cur); debtNames.push(o.name.split(':')[0]); } });
  return {liquidWork: liquidWork, liquidPers: liquidPers, persSav: persSav, aptNow: aptNow, months: res, otherSavName: (D.accounts.filter(function(x){ return x.group === 'savings' && x.id !== 'bof_apt'; })[0] || {name: 'Другие сбережения'}).name, debt: debt, debtNames: debtNames.join(', ')};
}

function simulate(){
  const bal = {}, ids = {payoneer: 'Payoneer', bybit: 'Bybit', fop: 'ФОП', tbc: 'TBC', mono: 'Mono'};
  CH.forEach(function(c){ bal[c] = 0; });
  D.accounts.forEach(function(a){ if (ids[a.id]) bal[ids[a.id]] = toUsd(a.balance, a.cur); });
  const start = JSON.parse(JSON.stringify(bal)), ev = [];
  MONTHS.forEach(function(mo){ allItems(mo).forEach(function(r){ if (!isPast(mo, r.day)) ev.push(r); }); });
  ev.sort(function(a, b){ return a.month < b.month ? -1 : a.month > b.month ? 1 : ((a.day - b.day) || ((a.k === 'in' ? 0 : 1) - (b.k === 'in' ? 0 : 1))); });
  const out = [], problems = [], snap = {};
  let minPay = {v: bal.Payoneer, month: '', day: 0};
  ev.forEach(function(r){
    const ch = r.ch;
    if (r.k === 'in'){ bal[ch] += r.usd; out.push({type: 'in', r: r, after: bal[ch]}); }
    else {
      const via = []; let short = 0;
      if (FUND[ch] && bal[ch] < r.usd - 0.5){
        let need = r.usd - bal[ch];
        if (ch === 'Mono' && bal['ФОП'] > 0.5){
          const t = Math.min(need, bal['ФОП']);
          bal['ФОП'] -= t; bal[ch] += t; need -= t; via.push('ФОП');
          out.push({type: 'xfer', from: 'ФОП', month: r.month, day: r.day, to: ch, amount: t, afterFrom: bal['ФОП']});
        }
        if (need > 0.5){
          bal.Payoneer -= need; bal[ch] += need; via.push('Payoneer');
          out.push({type: 'xfer', from: 'Payoneer', month: r.month, day: r.day, to: ch, amount: need, afterFrom: bal.Payoneer});
        }
        if (bal.Payoneer < -0.5){ problems.push({month: r.month, day: r.day, text: 'Payoneer: не хватает ' + usd(-bal.Payoneer) + ' на перевод в ' + ch}); short += -bal.Payoneer; bal.Payoneer = 0; }
      }
      bal[ch] -= r.usd;
      let bad = false;
      if (bal[ch] < -0.5){ bad = true; short += -bal[ch]; problems.push({month: r.month, day: r.day, text: ch + ': не хватает ' + usd(-bal[ch]) + ' на «' + r.x.name + '»'}); bal[ch] = 0; }
      if (short > 0.5) bad = true;
      out.push({type: 'out', r: r, after: bal[ch], bad: bad, via: via, short: short});
    }
    if (bal.Payoneer < minPay.v) minPay = {v: bal.Payoneer, month: r.month, day: r.day};
    snap[r.month] = JSON.parse(JSON.stringify(bal));
  });
  return {out: out, problems: problems, snap: snap, start: start, minPay: minPay};
}

/* ---------- ui parts ---------- */
function card(l, v, s, cls, bar){
  const c = h('div', 'card ' + (cls || ''), h('div', 'l', l), h('div', 'v', v), s ? h('div', 's', s) : null);
  if (bar != null){ const i = h('i'); i.style.width = Math.max(0, Math.min(100, bar)) + '%'; c.append(h('div', 'bar', i)); }
  return c;
}
function panel(title, sub){ return h('div', 'panel', h('h2', '', title, sub ? h('small', '', sub) : null)); }
function table(cols, rows){
  const t = h('table'), tr = h('tr');
  cols.forEach(function(c){ tr.append(h('th', c[1] || '', c[0])); });
  t.append(tr);
  (rows || []).forEach(function(r){ t.append(r); });
  return t;
}
function tr(cells, cls){
  const r = h('tr', cls || '');
  cells.forEach(function(c){ r.append(h('td', c[1] || '', c[0])); });
  return r;
}
function wrap(t){ return h('div', 'tbl', t); }
function monthPills(on){
  const box = h('div', 'pills');
  MONTHS.forEach(function(m){
    const b = h('button', 'pill', MN[m]); b.type = 'button'; b.setAttribute('aria-pressed', String(m === curMonth));
    b.addEventListener('click', function(){ curMonth = m; render(true); }); box.append(b);
  });
  return box;
}
function header(title, sub, withMonths){
  return h('div', 'top', h('div', '', h('h1', 'page', title), sub ? h('div', 'sub', sub) : null), withMonths ? monthPills() : null);
}

function barChart(model){
  const W = 560, H = 230, pl = 44, pb = 28, pt = 12, n = model.months.length;
  let max = 0; model.months.forEach(function(m){ max = Math.max(max, m.inn, m.wout + m.pout); });
  max = Math.ceil(max / 2000) * 2000 || 2000;
  const s = svg('svg', {viewBox: '0 0 ' + W + ' ' + H, width: '100%', role: 'img', 'aria-label': 'Приход и расход по месяцам'});
  for (let i = 0; i <= 4; i++){
    const y = pt + (H - pt - pb) * i / 4, v = max * (1 - i / 4);
    s.append(svg('line', {x1: pl, x2: W, y1: y, y2: y, stroke: 'currentColor', 'stroke-opacity': '.12'}));
    const t = svg('text', {x: pl - 8, y: y + 4, 'text-anchor': 'end', 'font-size': '10', fill: 'currentColor', 'fill-opacity': '.55'}); t.textContent = nf.format(v); s.append(t);
  }
  const gw = (W - pl) / n, bw = Math.min(46, gw / 4);
  model.months.forEach(function(m, i){
    const cx = pl + gw * i + gw / 2;
    [[m.inn, '#17b981', -bw - 3], [m.wout + m.pout, '#7fdfef', 3]].forEach(function(b){
      const hh = (H - pt - pb) * b[0] / max;
      s.append(svg('rect', {x: cx + b[2], y: H - pb - hh, width: bw, height: Math.max(hh, 1), rx: 8, fill: b[1]}));
    });
    const t = svg('text', {x: cx, y: H - 8, 'text-anchor': 'middle', 'font-size': '12', fill: 'currentColor', 'fill-opacity': '.7'}); t.textContent = MN[m.mo]; s.append(t);
  });
  return s;
}
function legend(items){
  const l = h('div', 'legend');
  items.forEach(function(i){ const sw = h('i'); sw.style.background = i[1]; l.append(h('span', '', sw, i[0])); });
  return l;
}
function donut(items){
  const total = items.reduce(function(s, i){ return s + i.v; }, 0) || 1, R = 54, C = 2 * Math.PI * R;
  const s = svg('svg', {viewBox: '0 0 140 140', width: '150', height: '150', role: 'img', 'aria-label': 'Структура расходов'});
  s.append(svg('circle', {cx: 70, cy: 70, r: R, fill: 'none', stroke: 'currentColor', 'stroke-opacity': '.08', 'stroke-width': 18}));
  let off = 0;
  items.forEach(function(i){
    const len = C * i.v / total;
    s.append(svg('circle', {cx: 70, cy: 70, r: R, fill: 'none', stroke: i.c, 'stroke-width': 18, 'stroke-dasharray': len + ' ' + (C - len), 'stroke-dashoffset': -off, transform: 'rotate(-90 70 70)'}));
    off += len;
  });
  const ul = h('ul');
  items.forEach(function(i){ const sw = h('i'); sw.style.background = i.c; ul.append(h('li', '', sw, i.l + ': ' + usd(i.v) + ' (' + Math.round(i.v / total * 100) + '%)')); });
  return h('div', 'donut', s, ul);
}
function hbars(items, cls){
  const max = Math.max.apply(null, items.map(function(i){ return i.v; }).concat([1])), box = h('div');
  items.forEach(function(i){ const f = h('i'); f.style.width = (i.v / max * 100) + '%'; box.append(h('div', 'hb', h('span', '', i.l), h('span', 't', f), h('b', cls || '', usd(i.v)))); });
  return box;
}

/* ---------- pages ---------- */
function cardsFor(md, sc){
  const wrapc = h('div', 'cards'), liq = md.liquidWork + md.liquidPers, tot = BUF.work + BUF.personal;
  if (sc === 'personal'){
    wrapc.append(card('Личные счета', usd(md.liquidPers), 'TBC, Mono'), card('Буфер личных', usd(BUF.personal), 'цель, хранится на Payoneer'),
      card('Копилка на квартиру', usd(md.aptNow), 'BOF', 'hero'), card(md.otherSavName, usd(md.persSav - md.aptNow), 'сбережения'));
  } else if (sc === 'work'){
    wrapc.append(card('Рабочие деньги', usd(md.liquidWork), 'Payoneer, Bybit, ФОП', 'hero'), card('Буфер компании', usd(BUF.work), 'цель, хранится на Payoneer'),
      card('Ждём долгов', usd(md.debt), md.debtNames));
  } else {
    const pct = liq / tot * 100;
    wrapc.append(card('Ликвидные сейчас', usd(liq), 'Payoneer, Bybit, TBC, Mono', 'hero'),
      card('Общий буфер', usd(tot), 'компания ' + usd(BUF.work) + ' + личные ' + usd(BUF.personal) + ' · ' + Math.round(pct) + '%', '', pct),
      card('Копилка на квартиру', usd(md.aptNow), 'BOF'), card('Ждём долгов', usd(md.debt), md.debtNames));
  }
  return wrapc;
}

function persTable(month){
  const items = persItems(month, false), tt = persTotals(month, false), rows = [];
  GROUPS.forEach(function(g){
    const gi = items.filter(function(i){ return i.group === g[0]; });
    if (!gi.length) return;
    rows.push(tr([[g[1], ''], [usd(tt[g[0]]), 'r']], 'tot'));
    const whos = [];
    if (g[0] === 'kids') gi.forEach(function(i){ const w = i.x.who || 'Дети'; if (whos.indexOf(w) < 0) whos.push(w); });
    (g[0] === 'kids' ? whos : [null]).forEach(function(w){
      const wi = w === null ? gi : gi.filter(function(i){ return (i.x.who || 'Дети') === w; });
      if (w !== null){ let sum = 0; wi.forEach(function(i){ sum += i.usd; }); rows.push(tr([[w, ''], [usd(sum), 'r']], 'grp')); }
      wi.forEach(function(i){
        rows.push(tr([[h('div', '', i.x.name, h('div', 'small', (i.x.dayLabel ? i.x.dayLabel + ' · ' : '') + i.ch + (i.x.note ? ' · ' + i.x.note : ''))), ''],
          ['−' + money(i.x.amount, i.x.cur) + (i.x.cur !== 'USD' ? ' (' + usd(i.usd) + ')' : ''), 'r out']]));
      });
    });
  });
  rows.push(tr([['Итого личные расходы', ''], ['−' + usd(tt.all), 'r out']], 'hl'));
  return table([['Статья', ''], ['Сумма', 'r']], rows);
}

function acctCard(title, list, cls, extra){
  let total = 0; const ul = h('ul', 'al');
  list.forEach(function(a){
    const u = toUsd(a.balance, a.cur); total += u;
    ul.append(h('li', '', h('span', '', a.name), h('b', '', a.cur === 'USD' ? usd(u) : usd(u) + ' (' + money(a.balance, a.cur) + ')')));
  });
  return h('div', 'card ' + (cls || ''), h('div', 'l', title), h('div', 'v', usd(total)), ul, extra || null);
}
let sumMi = 0, sumScope = 'all';
function seg(opts, cur, set){
  const box = h('div', 'pills');
  opts.forEach(function(o){ const x = h('button', 'pill', o[1]); x.type = 'button'; x.setAttribute('aria-pressed', String(o[0] === cur)); x.addEventListener('click', function(){ set(o[0]); render(true); }); box.append(x); });
  return box;
}
/* плановые остатки по счетам на КОНЕЦ выбранного месяца (после платежей и вывода излишка в копилку) */
function projAccounts(md, sim, mi){
  const snap = sim.snap[md.months[mi].mo] || sim.start, idMap = {payoneer: 'Payoneer', bybit: 'Bybit', fop: 'ФОП', tbc: 'TBC', mono: 'Mono'};
  let sweep = 0; md.months.forEach(function(r, i){ if (i <= mi) sweep += r.sweep; });
  const apt = sweep;
  return D.accounts.map(function(a){
    const o = {id: a.id, name: a.name, group: a.group, cur: a.cur, order: a.order, balance: a.balance};
    if (idMap[a.id]){ let u = snap[idMap[a.id]]; if (a.id === 'payoneer'){ const t = Math.min(sweep, u); u -= t; sweep -= t; } o.balance = a.cur === 'UAH' ? u * rates.uahPerUsd : a.cur === 'EUR' ? u / rates.usdPerEur : u; }
    if (o.id === 'bof_apt') o.balance += apt;
    return o;
  });
}
function pageSummary(){
  const md = model(), sim = simulate(), m = $('main'); m.textContent = '';
  const mi = Math.min(sumMi, md.months.length - 1), cur = md.months[mi];
  const now = D.accounts.map(function(a){ return {id: a.id, name: a.name, group: a.group, cur: a.cur, order: a.order, balance: a.balance}; });
  const A0 = mi === 0 ? now : projAccounts(md, sim, mi - 1), A1 = projAccounts(md, sim, mi);
  const t0 = mi === 0 ? 'сейчас, ' + today.day + ' ' + MG[cur.mo] : '1 ' + MG[cur.mo], t1 = 'конец ' + MG[cur.mo];
  const byG = function(A, g){ return A.filter(function(a){ return a.group === g; }).sort(function(x, y){ return x.order - y.order; }); };
  const U = function(l){ return l.reduce(function(t, a){ return t + toUsd(a.balance, a.cur); }, 0); };
  const dl = function(v){ return Math.abs(v) < 0.5 ? '—' : (v > 0 ? '+' : '−') + usd(Math.abs(v)); };
  m.append(header('План · начало и конец месяца', 'Версия 2 (черновик) · данные на ' + today.day + ' декабря'));
  m.append(seg(md.months.map(function(x, i){ return [i, (i === 0 ? 'Текущий месяц · ' : 'Следующий (план) · ') + MN[x.mo]]; }), mi, function(v){ sumMi = v; }));
  const arows = [];
  [['work', 'Рабочие счета', 'hl'], ['personal', 'Личные счета', 'hl'], ['savings', 'Копилка', 'hl']].forEach(function(g){
    const l0 = byG(A0, g[0]), l1 = byG(A1, g[0]);
    arows.push(tr([[g[1], ''], [usd(U(l0)), 'r'], [dl(U(l1) - U(l0)), 'r small'], [usd(U(l1)), 'r']], 'tot'));
    l1.forEach(function(a, i){ const u0 = toUsd(l0[i].balance, l0[i].cur), u1 = toUsd(a.balance, a.cur);
      arows.push(tr([[h('div', 'small', a.name), ''], [usd(u0), 'r small'], [dl(u1 - u0), 'r small'], [usd(u1), 'r small']])); });
  });
  arows.push(tr([['Всего на всех счетах', ''], [usd(U(A0)), 'r'], [dl(U(A1) - U(A0)), 'r'], [usd(U(A1)), 'r']], 'hl'));
  const liq0 = U(A0) - U(byG(A0, 'savings')), liq1 = U(A1) - U(byG(A1, 'savings'));
  const p0 = h('div', 'panel', h('h2', '', 'Деньги на счетах', h('small', '', 'USD')));
  p0.append(wrap(table([['', ''], ['На начало · ' + t0, 'r'], ['Изменение', 'r'], ['На ' + t1, 'r']], arows)));
  m.append(p0);
  const fl = [
    tr([['Ликвидные деньги (без копилки)', ''], [usd(liq0), 'r'], [dl(liq1 - liq0), 'r small'], [usd(liq1), 'r']], 'tot'),
    tr([['Нужный буфер (компания ' + usd(BUF.work) + ' + личные ' + usd(BUF.personal) + ')', ''], [usd(cur.buf), 'r'], ['', 'r'], [usd(cur.buf), 'r']]),
    tr([['Приход за месяц' + (mi === 0 ? ' (ещё ждём)' : ''), ''], ['', 'r'], ['+' + usd(cur.inn), 'r in'], ['', 'r']]),
    tr([['Рабочие затраты' + (mi === 0 ? ' (ещё впереди)' : ''), ''], ['', 'r'], ['−' + usd(cur.wout), 'r out'], ['', 'r']]),
    tr([['Личные затраты' + (mi === 0 ? ' (ещё впереди)' : ''), ''], ['', 'r'], ['−' + usd(cur.pout), 'r out'], ['', 'r']]),
    tr([['Всего затрат', ''], ['', 'r'], ['−' + usd(cur.wout + cur.pout), 'r out'], ['', 'r']], 'tot'),
    tr([['Перевод излишка в копилку по итогам месяца', ''], ['', 'r'], [usd(cur.sweep), 'r'], ['', 'r']], 'hl')];
  const p1 = h('div', 'panel', h('h2', '', 'Движение за месяц и буфер', h('small', '', 'USD')));
  p1.append(wrap(table([['', ''], ['На начало', 'r'], ['За месяц', 'r'], ['На ' + t1, 'r']], fl)));
  p1.append(h('p', 'note', 'Начало текущего месяца: сегодняшние остатки (платежи 1–' + today.day + ' числа уже в них). Конец месяца: прогноз по плану платежей, излишек сверх общего буфера переведён в копилку. Начало следующего месяца равно концу текущего.'));
  m.append(p1);
  if (sim.problems.length) m.append(h('div', 'alert', h('b', '', 'Есть огрехи в платежах: ' + sim.problems.length + '. '), sim.problems.slice(0, 3).map(function(p){ return p.day + '-е ' + MG[p.month] + ': ' + p.text + '. '; }).join(''), ' Подробности в «Платёжном календаре».'));
  else m.append(h('div', 'ok', 'Огрехов в графике платежей не нашёл: на каждый платёж хватает денег на источнике.'));
  const p3 = panel('Прогноз по месяцам', 'USD');
  p3.append(seg([['all', 'Все'], ['personal', 'Личные'], ['work', 'Рабочие']], sumScope, function(v){ sumScope = v; }));
  const cols = [['', '']]; md.months.forEach(function(r){ cols.push([MN[r.mo], 'r']); });
  const L = function(label, get, cls, sign, rc){ const cells = [[label, '']]; md.months.forEach(function(r, i){ cells.push([(sign || '') + usd(get(r, i)), 'r ' + (cls || '')]); }); return tr(cells, rc); };
  /* раздельный расчёт: личные расходы покрываются выплатой из рабочих денег ровно на недостающую сумму */
  const sc = []; let sw = md.liquidWork, sp = md.liquidPers;
  md.months.forEach(function(r){
    const top = Math.max(0, r.pout - sp), wEnd = sw + r.inn - r.wout - top, pEnd = sp + top - r.pout;
    sc.push({sw: sw, sp: sp, top: top, wEnd: wEnd, pEnd: pEnd}); sw = wEnd - r.sweep; sp = pEnd;
  });
  let rows;
  if (sumScope === 'work') rows = [
    L('Деньги на начало месяца', function(r, i){ return sc[i].sw; }), L('Приход', function(r){ return r.inn; }, 'in', '+'),
    L('Расходы компании', function(r){ return r.wout; }, 'out', '−'), L('Выплата на личные расходы', function(r, i){ return sc[i].top; }, 'out', '−'),
    L('Остаток на конец месяца', function(r, i){ return sc[i].wEnd; }, '', '', 'tot'), L('Уходит в копилку на квартиру', function(r){ return r.sweep; }, '', '', 'hl')];
  else if (sumScope === 'personal') rows = [
    L('Деньги на начало месяца', function(r, i){ return sc[i].sp; }), L('Пополнение из рабочих денег', function(r, i){ return sc[i].top; }, 'in', '+'),
    L('Личные расходы', function(r){ return r.pout; }, 'out', '−'), L('Остаток на конец месяца', function(r, i){ return sc[i].pEnd; }, '', '', 'tot'),
    L('Нужный буфер личных', function(){ return BUF.personal; }), L('Не хватает до буфера', function(r, i){ return Math.max(0, BUF.personal - sc[i].pEnd); }, 'out', '', 'hl')];
  else rows = [
    L('Старт месяца', function(r){ return r.start; }), L('Приход', function(r){ return r.inn; }, 'in', '+'),
    L('Расходы компании', function(r){ return r.wout; }, 'out', '−'), L('Личные расходы', function(r){ return r.pout; }, 'out', '−'),
    L('Конец месяца', function(r){ return r.end; }, '', '', 'tot'), L('Общий буфер', function(r){ return r.buf; }),
    L('Уходит в копилку на квартиру', function(r){ return r.sweep; }, '', '', 'hl'), L('Копилка после месяца', function(r){ return r.apt; })];
  p3.append(wrap(table(cols, rows)));
  p3.append(h('p', 'note', sumScope === 'all' ? 'Приход — клиенты и разовые долги. Остаток выше общего буфера каждый месяц уходит в копилку на квартиру. Если буфер ниже нормы, из копилки он не пополняется.' : 'Деньги компании и личные делятся так: личные счета (TBC, Mono) показаны как есть, а недостающее на личные расходы выплачивается из рабочих денег. Сумма двух таблиц равна таблице «Все». В копилку излишек уходит из рабочих денег.'));
  m.append(p3);
  const outs = sim.out.filter(function(e){ return e.type === 'out'; });
  function status(e){
    if (e.bad) return h('span', 'out', 'не хватает ' + usd(e.short || 0));
    if (e.via && e.via.length) return h('span', 'ok2', 'хватит после перевода с ' + e.via.join(' + '));
    return h('span', 'ok2', 'деньги на счёте есть');
  }
  [['Рабочие платежи', function(e){ return e.r.grp !== 'personal'; }], ['Личные платежи', function(e){ return e.r.grp === 'personal'; }]].forEach(function(g){
    const up = outs.filter(g[1]).slice(0, 6), p = panel('Ближайшие ' + g[0].toLowerCase());
    p.append(wrap(table([['Когда', ''], ['Что', ''], ['Источник', ''], ['Сумма', 'r'], ['Деньги к дате', '']], up.map(function(e){
      return tr([[(e.r.x.dayLabel || e.r.day) + ' ' + MG[e.r.month].slice(0, 3), 'day'], [e.r.x.name, ''], [e.r.ch, ''], ['−' + money(e.r.x.amount, e.r.x.cur), 'r out'], [status(e), 'small']], e.bad ? 'bad' : '');
    }))));
    if (!up.length) p.append(h('p', 'note', 'Платежей впереди нет.'));
    m.append(p);
  });
  m.append(h('p', 'note', 'Проверка учитывает остатки на счетах и порядок платежей: если на источнике не хватает, деньги переводятся с Payoneer (на Mono сначала с ФОП). Приход «до N» считаю пришедшим в день N.'));
}

function pageWork(){
  const md = model(), m = $('main'); m.textContent = '';
  m.append(header('Рабочие', 'Компания: поступления от клиентов и расходы', true), cardsFor(md, 'work'));
  const items = allItems(curMonth), clients = items.filter(function(r){ return r.k === 'in'; }).sort(function(a, b){ return b.usd - a.usd; });
  const grid = h('div', 'grid2');
  const p1 = panel('Поступления по клиентам', MN[curMonth]);
  p1.append(hbars(clients.map(function(r){ return {l: r.x.name, v: r.usd}; }), 'in')); grid.append(p1);
  let inn = 0, out = 0; items.forEach(function(r){ if (r.grp === 'client' || r.grp === 'oneoffin') inn += r.usd; else if (r.grp === 'company') out += r.usd; });
  const p2 = panel('Результат месяца', MN[curMonth]);
  p2.append(wrap(table([['', ''], ['USD', 'r']], [tr([['Приход', ''], ['+' + usd(inn), 'r in']]), tr([['Расходы компании', ''], ['−' + usd(out), 'r out']]), tr([['Результат', ''], [usd(inn - out), 'r']], 'hl'), tr([['Маржа', 'small'], [inn ? Math.round((inn - out) / inn * 100) + '%' : '—', 'r small']])])));
  grid.append(p2); m.append(grid);
  const p3 = panel('Расходы компании', MN[curMonth]);
  const ex = items.filter(function(r){ return r.grp === 'company'; }).sort(function(a, b){ return a.day - b.day; });
  p3.append(wrap(table([['День', ''], ['Статья', ''], ['Источник', ''], ['Сумма', 'r']], ex.map(function(r){ return tr([[r.x.dayLabel || r.day, 'day'], [r.x.name, ''], [r.ch, ''], ['−' + money(r.x.amount, r.x.cur), 'r out']], isPast(curMonth, r.day) ? '' : ''); }))));
  p3.append(h('p', 'note', 'Налоги и расходы с ФОП, зарплаты, подписки. Буфер компании: ' + usd(BUF.work) + '.'));
  m.append(p3);
}

function pagePersonal(){
  const md = model(), m = $('main'); m.textContent = '';
  m.append(header('Личные', 'Расходы семьи, копилка и буфер', true), cardsFor(md, 'personal'));
  const pt = persTotals(curMonth, false), grid = h('div', 'grid2');
  const p1 = panel('Расходы по группам', MN[curMonth]);
  p1.append(donut(GROUPS.map(function(g){ return {l: g[1], v: pt[g[0]], c: GCOL[g[0]]}; }))); grid.append(p1);
  const p2 = panel('Итого за месяц'); p2.append(h('div', 'card', h('div', 'v out', '−' + usd(pt.all)), h('div', 's', 'Базовые ' + usd(pt.base) + ' · Дети ' + usd(pt.kids) + ' · Допы ' + usd(pt.extra))));
  if (D.notes.personal) p2.append(h('p', 'note', D.notes.personal)); grid.append(p2); m.append(grid);
  const p3 = panel('Расходы по статьям', MN[curMonth]); p3.append(wrap(persTable(curMonth))); m.append(p3);
}

function pageAccounts(){
  const m = $('main'); m.textContent = '';
  m.append(header('Счета', 'Остатки и назначение'));
  const groups = [['work', 'Рабочие'], ['personal', 'Личные'], ['savings', 'Сбережения']], rows = []; let total = 0;
  groups.forEach(function(g){
    const items = D.accounts.filter(function(a){ return a.group === g[0]; }).sort(function(a, b){ return a.order - b.order; });
    if (!items.length) return;
    rows.push(tr([[g[1], '']].concat([['', ''], ['', ''], ['', '']]), 'grp'));
    let sum = 0;
    items.forEach(function(a){ const u = toUsd(a.balance, a.cur); sum += u; rows.push(tr([[a.name, ''], [a.note, 'small'], [money(a.balance, a.cur), 'r'], [usd(u), 'r']])); });
    rows.push(tr([['Итого ' + g[1].toLowerCase(), ''], ['', ''], ['', ''], [usd(sum), 'r']], 'tot')); total += sum;
  });
  rows.push(tr([['Всего', ''], ['', ''], ['', ''], [usd(total), 'r']], 'hl'));
  const p = panel('Все счета'); p.append(wrap(table([['Счёт', ''], ['Назначение', ''], ['Остаток', 'r'], ['В USD', 'r']], rows)));
  p.append(h('p', 'note', 'Курс: ' + rates.uahPerUsd + ' грн за $, $' + rates.usdPerEur + ' за € (на ' + rates.asOf + ', ориентировочный). Модель личная, небольшая погрешность допустима.'));
  m.append(p);
}

function pagePayCal(){
  const sim = simulate(), m = $('main'); m.textContent = '';
  m.append(header('Платёжный календарь', 'Откуда платим и чем пополняется источник', true));
  const mo = curMonth, merged = [], xmap = {};
  sim.out.filter(function(e){ return (e.type === 'xfer' ? e.month : e.r.month) === mo; }).forEach(function(e){
    if (e.type === 'xfer'){ const k = e.day + '|' + e.from + '|' + e.to; if (xmap[k]){ xmap[k].amount += e.amount; xmap[k].afterFrom = e.afterFrom; return; } xmap[k] = {type: 'xfer', from: e.from, day: e.day, to: e.to, amount: e.amount, afterFrom: e.afterFrom}; merged.push(xmap[k]); }
    else merged.push(e);
  });
  let nOut = 0, xsum = 0; merged.forEach(function(e){ if (e.type === 'out') nOut++; if (e.type === 'xfer' && e.from === 'Payoneer') xsum += e.amount; });
  const probs = sim.problems.filter(function(p){ return p.month === mo; });
  m.append(h('div', 'cards', card('Платежей впереди', String(nOut), 'в ' + MP[mo]), card('Переводов с Payoneer', usd(xsum), 'чтобы хватило на платежи'),
    card('Минимум на Payoneer', usd(sim.minPay.v), sim.minPay.month ? MN[sim.minPay.month] + ', ' + sim.minPay.day + '-е' : 'сейчас'),
    card('Огрехи', String(probs.length), probs.length ? 'платёж без денег на источнике' : 'не найдены', probs.length ? 'out' : '')));
  if (probs.length) m.append(h('div', 'alert', probs.map(function(p){ return h('div', '', h('b', '', p.day + '-е: '), p.text); })));
  const endSnap = sim.snap[mo] || sim.snap[MONTHS[0]] || sim.start;
  const p1 = panel('Источники'); p1.append(wrap(table([['Источник', ''], ['Сейчас', 'r'], ['Конец ' + MG[mo], 'r']], CH.map(function(c){ return tr([[c, ''], [usd(sim.start[c]), 'r'], [usd(endSnap[c]), 'r']]); })))); m.append(p1);
  const p2 = panel('Платежи и переводы по дням', MN[mo]);
  const rows = merged.map(function(e){
    if (e.type === 'xfer') return tr([['до ' + e.day, 'day'], ['Перевод, чтобы хватило на платёж', ''], [e.from + ' → ' + e.to, ''], ['→ ' + usd(e.amount), 'r'], [usd(e.afterFrom), 'r small']], 'tot');
    const x = e.r.x, isIn = e.type === 'in';
    return tr([[x.dayLabel || String(x.day), 'day'], [x.name, ''], [e.r.ch, ''], [(isIn ? '+' : '−') + money(x.amount, x.cur), 'r ' + (isIn ? 'in' : 'out')], [usd(e.after), 'r']], e.bad ? 'bad' : '');
  });
  p2.append(wrap(table([['День', ''], ['Что', ''], ['Источник', ''], ['Сумма', 'r'], ['Остаток', 'r']], rows)));
  p2.append(h('p', 'note', 'Считаю от текущих остатков: всё, что оплачено до ' + today.day + ' декабря, уже в них. Поступления «до N» считаю пришедшими в день N, это оптимистично. Если на TBC, Mono или Bybit не хватает, показываю перевод: на Mono сначала с ФОП, остальное с Payoneer. ФОП пополнить переводом нельзя, поэтому нехватка на ФОП идёт в огрехи. Гривны по ориентировочному курсу.'));
  m.append(p2);
}

function factOf(r, mo){
  if (r.x.actual != null && !isNaN(r.x.actual)) return {v: toUsd(r.x.actual, r.x.cur), auto: false};
  if (isPast(mo, r.day)) return {v: r.usd, auto: true};
  return null;
}
function pageBVA(){
  const mo = curMonth, m = $('main'); m.textContent = '';
  m.append(header('План-факт', 'Что планировали и что реально прошло', true));
  const rows = allItems(mo), out = [], res = {in: [0, 0], out: [0, 0]};
  [['client', 'Поступления от клиентов', 'in'], ['oneoffin', 'Разовые поступления и долги', 'in'], ['company', 'Расходы компании', 'out'], ['personal', 'Личные расходы', 'out']].forEach(function(g){
    const items = rows.filter(function(r){ return r.grp === g[0]; }).sort(function(a, b){ return a.day - b.day; });
    if (!items.length) return;
    let plan = 0, fact = 0, fp = 0;
    items.forEach(function(r){ plan += r.usd; const f = factOf(r, mo); if (f){ fact += f.v; fp += r.usd; } });
    const sg = g[2] === 'in' ? '+' : '−';
    out.push(tr([[g[1], ''], [usd(plan), 'r'], [usd(fact), 'r'], [Math.abs(fact - fp) < 0.5 ? '' : (fact - fp > 0 ? '+' : '−') + usd(Math.abs(fact - fp)), 'r']], 'grp'));
    res[g[2]][0] += plan; res[g[2]][1] += fact;
    items.forEach(function(r){
      const f = factOf(r, mo), dv = f ? f.v - r.usd : 0, good = g[2] === 'in' ? dv >= 0 : dv <= 0;
      out.push(tr([[h('div', '', r.x.name, h('div', 'small', (r.x.dayLabel || r.day) + ' · ' + r.ch + (f && f.auto ? ' · факт по дате, автоматически' : ''))), ''],
        [sg + usd(r.usd).replace('−', ''), 'r'], [f ? sg + usd(f.v).replace('−', '') : '—', 'r'],
        [f ? (Math.abs(dv) < 0.5 ? '0' : (dv > 0 ? '+' : '−') + usd(Math.abs(dv))) : '', 'r ' + (!f || Math.abs(dv) < 0.5 ? 'small' : good ? 'in' : 'out')]]));
    });
  });
  out.push(tr([['Результат (поступления − расходы)', ''], [usd(res.in[0] - res.out[0]), 'r'], [usd(res.in[1] - res.out[1]), 'r'], ['', '']], 'hl'));
  m.append(h('div', 'cards', card('План: результат', usd(res.in[0] - res.out[0]), MN[mo]), card('Факт на сегодня', usd(res.in[1] - res.out[1]), 'уже наступившие даты')));
  const p = panel('Статьи'); p.append(wrap(table([['Статья', ''], ['План', 'r'], ['Факт', 'r'], ['Отклонение', 'r']], out)));
  p.append(h('p', 'note', 'Факт по датам, которые уже прошли, считается равным плану, пока вы не назовёте реальную сумму. Скажите её Claude в чате, и он внесёт точное значение.'));
  m.append(p);
}

function pagePL(){
  const m = $('main'); m.textContent = '';
  m.append(header('P&L', 'Прибыль и убытки, плановый кассовый отчёт'));
  const data = MONTHS.map(allItems), cols = [['', '']]; MONTHS.forEach(function(x){ cols.push([MN[x], 'r']); }); cols.push(['Итого', 'r']);
  const rows = [];
  function names(g){ const n = []; data.forEach(function(d){ d.forEach(function(r){ if (g.indexOf(r.grp) >= 0 && n.indexOf(r.x.name) < 0) n.push(r.x.name); }); }); return n; }
  function val(i, g, name){ let v = 0; data[i].forEach(function(r){ if (g.indexOf(r.grp) >= 0 && r.x.name === name) v += r.usd; }); return v; }
  function lineRow(label, vals, cls, sign, rc){
    const cells = [[label, '']]; let sum = 0;
    vals.forEach(function(v){ sum += v; cells.push([v ? sign + usd(Math.abs(v)) : '—', 'r ' + (v ? cls : 'small')]); });
    cells.push([sign + usd(Math.abs(sum)), 'r ' + cls]); rows.push(tr(cells, rc)); return vals;
  }
  function block(title, g, cls, sign){
    rows.push(tr([[title, ''], ['', ''], ['', ''], ['', '']], 'grp'));
    const tot = MONTHS.map(function(){ return 0; });
    names(g).forEach(function(n){ const vals = MONTHS.map(function(x, i){ return val(i, g, n); }); vals.forEach(function(v, i){ tot[i] += v; }); lineRow(n, vals, cls, sign); });
    lineRow('Итого: ' + title.toLowerCase(), tot, cls, sign, 'tot'); return tot;
  }
  const rev = block('Выручка', ['client', 'oneoffin'], 'in', '+'), cost = block('Расходы компании', ['company'], 'out', '−');
  const profit = rev.map(function(v, i){ return v - cost[i]; });
  const pc = [['Прибыль компании', '']]; let ps = 0, rs = 0;
  profit.forEach(function(v, i){ ps += v; rs += rev[i]; pc.push([usd(v), 'r']); }); pc.push([usd(ps), 'r']); rows.push(tr(pc, 'hl'));
  const mg = [['Маржа', 'small']]; profit.forEach(function(v, i){ mg.push([rev[i] ? Math.round(v / rev[i] * 100) + '%' : '—', 'r small']); }); mg.push([rs ? Math.round(ps / rs * 100) + '%' : '—', 'r small']); rows.push(tr(mg));
  rows.push(tr([['Личные расходы владельца', ''], ['', ''], ['', ''], ['', '']], 'grp'));
  const pts = MONTHS.map(function(x){ return persTotals(x, false); });
  GROUPS.forEach(function(g){ lineRow(g[1], pts.map(function(p){ return p[g[0]]; }), 'out', '−'); });
  const lc = [['Остаток после личных расходов', '']]; let ls = 0;
  profit.forEach(function(v, i){ const x = v - pts[i].all; ls += x; lc.push([usd(x), 'r ' + (x < 0 ? 'out' : '')]); }); lc.push([usd(ls), 'r']); rows.push(tr(lc, 'hl'));
  const cardsw = h('div', 'cards', card('Прибыль за 2 месяца', usd(ps), 'маржа ' + (rs ? Math.round(ps / rs * 100) : 0) + '%', 'hero'), card('Выручка', usd(rs), 'декабрь + январь'), card('После личных расходов', usd(ls), 'остаток'));
  m.append(cardsw);
  const p = panel('Отчёт по месяцам', 'USD'); p.append(wrap(table(cols, rows)));
  p.append(h('p', 'note', 'Плановый кассовый P&L: сумма попадает в месяц, когда платёж должен прийти или уйти. Долги прошлых периодов стоят отдельной строкой в выручке. Прибыль по клиентам пока не считаю: расходы не разнесены по клиентам.'));
  m.append(p);
}

function pageAR(){
  const ti = MBASE[today.month] + today.day, rec = [], pay = [], m = $('main'); m.textContent = '';
  MONTHS.forEach(function(mo){ allItems(mo).forEach(function(r){ if (isPast(mo, r.day)) return; r.days = MBASE[mo] + r.day - ti; (r.k === 'in' ? rec : pay).push(r); }); });
  const by = function(a, b){ return a.days - b.days; }; rec.sort(by); pay.sort(by);
  const sum = function(a, lim){ let v = 0; a.forEach(function(r){ if (lim == null || r.days <= lim) v += r.usd; }); return v; };
  let debts = 0; rec.forEach(function(r){ if (r.x.debt) debts += r.usd; });
  m.append(header('Дебиторка и кредиторка', 'Кто должен нам и кому должны мы'));
  m.append(h('div', 'cards', card('Нам должны', usd(sum(rec)), 'из них долги клиентов ' + usd(debts), 'hero'), card('Нужно заплатить', usd(sum(pay)), 'компания и личные'),
    card('Разница', usd(sum(rec) - sum(pay)), 'декабрь и январь'), card('Ближайшие 7 дней', '+' + usd(sum(rec, 7)) + ' / −' + usd(sum(pay, 7)), 'получить / заплатить')));
  function tbl(title, list, cls, sign){
    const p = panel(title);
    p.append(wrap(table([['Кто / за что', ''], ['Срок', ''], ['Через', 'r'], ['Сумма', 'r']], list.map(function(r){
      return tr([[h('div', '', r.x.name + (r.x.debt ? ' (долг)' : ''), h('div', 'small', (r.grp === 'personal' ? 'личные' : r.k === 'in' ? 'клиент' : 'компания') + ' · ' + r.ch)), ''],
        [(r.month === MONTHS[1] ? 'янв ' : '') + (r.x.dayLabel || r.day), ''], [r.days + ' дн', 'r ' + (r.days <= 3 ? 'warn' : '')], [sign + money(r.x.amount, r.x.cur), 'r ' + cls]]);
    }))));
    m.append(p);
  }
  tbl('Дебиторка: нам должны', rec, 'in', '+'); tbl('Кредиторка: мы должны', pay, 'out', '−');
  m.append(h('p', 'note', 'Срок «до N» считаю как день N. Просрочку пока не вижу: данных о задержках клиентов нет. Скажите Claude в чате, и он внесёт.'));
}

function pageTasks(){
  const m = $('main'); m.textContent = '';
  const open = D.tasks.filter(function(t){ return !t.done; }).length;
  m.append(header('Задачи', 'Открытых: ' + open + ' · задачи добавляйте в чате с Claude'));
  [['work', 'Рабочие'], ['personal', 'Личные']].forEach(function(g){
    const list = D.tasks.filter(function(t){ return t.tab === g[0]; }).sort(function(a, b){ return (a.done - b.done) || (a.createdAt - b.createdAt); });
    const p = panel(g[1], list.filter(function(t){ return !t.done; }).length + ' открыто');
    if (!list.length) p.append(h('div', 'empty', 'Пока пусто.'));
    list.forEach(function(t){ p.append(h('div', 'taskrow' + (t.done ? ' done' : ''), h('span', 'dot'), h('span', '', t.title))); });
    m.append(p);
  });
}

/* ---------- routing ---------- */
/* Факт: заготовка. Показывает план месяца и фактические суммы, если они внесены в данные (поле actual). */
function pageFact(){
  const mo = curMonth, m = $('main'); m.textContent = '';
  m.append(header('Факт', 'Что реально пришло и ушло · заготовка раздела', true));
  const rows = allItems(mo).sort(function(a, b){ return a.day - b.day; });
  let plan = 0, got = 0, n = 0;
  const trs = rows.map(function(r){
    const hasF = r.x.actual != null && !isNaN(r.x.actual), f = hasF ? toUsd(r.x.actual, r.x.cur) : null, sg = r.k === 'in' ? 1 : -1;
    plan += sg * r.usd; if (hasF){ got += sg * f; n++; }
    const dv = hasF ? f - r.usd : 0;
    return tr([[h('div', '', r.x.name, h('div', 'small', (r.x.dayLabel || r.day) + ' · ' + r.ch)), ''], [(sg > 0 ? '+' : '−') + usd(r.usd), 'r'],
      [hasF ? (sg > 0 ? '+' : '−') + usd(f) : '—', 'r ' + (hasF ? '' : 'small')], [hasF ? (Math.abs(dv) < 0.5 ? '0' : (dv > 0 ? '+' : '−') + usd(Math.abs(dv))) : '', 'r small']]);
  });
  m.append(h('div', 'cards', card('План месяца', usd(plan), 'приход − расход', 'hero'), card('Внесено фактов', String(n) + ' из ' + rows.length, 'операций с фактической суммой'), card('Факт по внесённым', usd(got), 'сумма внесённых операций')));
  const p = panel('Операции ' + MN[mo], 'план и факт'); p.append(wrap(table([['Операция', ''], ['План', 'r'], ['Факт', 'r'], ['Отклонение', 'r']], trs)));
  p.append(h('p', 'note', 'Заготовка. Здесь будет: фактические остатки на счетах и дата сверки с банком, фактические поступления и платежи по датам, просрочки клиентов, отклонения от плана и фактический курс. Сейчас факт появляется, когда вы называете сумму в чате и она вносится в данные.'));
  m.append(p);
}
const PAGES = [
  ['summary', 'План', pageSummary, 'Обзор'], ['work', 'Рабочие', pageWork], ['accounts', 'Счета', pageAccounts],
  ['fact', 'Факт', pageFact, 'Учёт']
];
function route(){ const k = (location.hash || '').replace(/^#\/?/, ''); return PAGES.filter(function(p){ return p[0] === k; })[0] || PAGES[0]; }
function renderNav(){
  const nav = $('nav'); nav.textContent = ''; nav.append(h('div', 'brand', h('i'), 'Мои финансы · v2'));
  const cur = route()[0];
  PAGES.forEach(function(p){
    if (p[3]) nav.append(h('h3', '', p[3]));
    const a = h('a', '', p[1]); a.href = '#/' + p[0]; if (p[0] === cur) a.setAttribute('aria-current', 'page'); nav.append(a);
  });
  nav.append(h('div', 'foot', 'Данные на ' + today.day + ' декабря 2026. Курс ' + rates.uahPerUsd + ' грн/$.'));
}
function render(keep){ const y = window.scrollY; renderNav(); route()[2](); window.scrollTo(0, keep === true ? y : 0); }
window.addEventListener('hashchange', function(){ if (D) render(); });

/* ---------- unlock ---------- */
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
try { const saved = sessionStorage.getItem('pw'); if (saved) unlock(saved).then(start).catch(function(){ try { sessionStorage.removeItem('pw'); } catch (x) {} }); } catch (x) {}
})();
