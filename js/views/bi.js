/* =========================================================
   views/bi.js — Análises: perceber o teu dinheiro e decidir. Tudo conta só até hoje, como em Movimentos.
     Mês: para onde foi o que entrou? o que está diferente do normal? onde gastaste?
          (no primeiro mês: o que já dá para ver e quando chega o resto). A previsão do mês vive no Início.
     Ano: como está a correr? quanto sobrou por mês? o custo de vida está a subir? quanto tens no total?
          onde gastaste? (quanto tempo estás protegido é a Reserva, no Futuro).
     Categoria (tocar numa categoria): este mês face ao normal e ao plano, 12 meses e em quê.
   Cada título é a pergunta que o cartão responde; a frase no fim de cada cartão é a resposta.
   ========================================================= */

import { ADJUST_CAT, SHOP_CAT, SUPPORT_CAT } from '../core/constants.js';
import { categoryProducts, productStats, unnamedSpend } from '../core/products.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qsa } from '../core/dom.js';
import { catColor } from '../core/finance-selectors.js';
import { daysInMonth, formatKz, formatKzCompact, formatNum, shiftMonth, todayISO } from '../core/format.js';
import { iconChevronLeft, iconChevronRight } from '../core/icons.js';
import {
  categoryMonths, categorySubs, compareToNormal, costOfLiving, firstMonth, monthEntries, monthLine,
  peopleNet, totalBalanceOn, yearByMonth, yearCategories, yearNetWorth
} from '../core/analysis.js';
import { limitsFor, variableSpend } from '../core/budget.js';
import { billsDue, ledger } from '../core/ledger.js';
import { personById, shortName, supportByPerson } from '../core/people.js';
import { potById, totalSavings } from '../core/savings.js';
import { UI } from '../core/state.js';
import { divergingColumnsHtml, lineChartHtml, stackedColumnsHtml, wireTips } from '../ui/viz.js';
import { catDotHtml } from '../ui/widgets.js';
import { openSheet } from '../ui/sheet.js';
import { plural, listText, ask, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

/** "março" ou "março de 2025" (quando não é deste ano). */
const lowY = (k) => `${low(k)}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` de ${k.slice(0, 4)}` : ''}`;
const signed = (v) => formatKzCompact(v, true).replace('Kz ', '');
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
/** "A e B", "A, B e C". */

export function renderBI(main) {
  if (UI.biCat) { renderCategory(main); return; }
  const year = UI.biSection === 'ano';
  const wrap = el(`
    <div class="stack an">
      <div class="chip-group an-period" role="tablist" aria-label="Período">
        <button type="button" role="tab" aria-selected="${!year}" class="chip${year ? '' : ' active'}" data-action="bi-section" data-value="mes">Mês</button>
        <button type="button" role="tab" aria-selected="${year}" class="chip${year ? ' active' : ''}" data-action="bi-section" data-value="ano">Ano</button>
      </div>
    </div>`);
  main.appendChild(wrap);
  if (year) renderYear(wrap); else renderMonth(wrap);
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/** Cabeçalho com setas: o seguinte fica desligado quando já é o atual (o futuro ainda não aconteceu). */
function periodNav(label, sub, prev, next, canNext, canPrev = true) {
  return `
    <div class="mv-nav an-nav">
      <button type="button" class="icon-btn" data-action="${prev}" aria-label="Anterior"${canPrev ? '' : ' disabled'}>${iconChevronLeft}</button>
      <div class="mv-nav__label"><b>${label}</b><span>${sub}</span></div>
      <button type="button" class="icon-btn" data-action="${next}" aria-label="Seguinte"${canNext ? '' : ' disabled'}>${iconChevronRight}</button>
    </div>`;
}

/* ======================= O mês ======================= */

function renderMonth(wrap) {
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const first = firstMonth(all);
  wrap.appendChild(el(periodNav(`${monthName(mKey)}${mKey.slice(0, 4) !== cur.slice(0, 4) ? ` ${mKey.slice(0, 4)}` : ''}`,
    partial ? `até dia ${Number(today.slice(8, 10))}` : 'o mês inteiro', 'bi-month-prev', 'bi-month-next', !partial, !!first && mKey > first)));
  const flow = monthLine(mKey, today, all);
  if (!flow.count) {
    wrap.appendChild(el(all.length ? `<section class="card"><p class="card-note">Ainda não há movimentos em ${lowY(mKey)}.</p></section>`
      : '<section class="empty card" data-first-use><p class="display">Ainda sem análises</p><p>Aparecem aqui assim que registares movimentos.</p><button type="button" class="btn btn-accent" data-action="open-tx-sheet">Registar o primeiro</button></section>'));
    return;
  }
  const cmp = compareToNormal(mKey, today, all);
  wrap.appendChild(flowCard(mKey, flow, partial));
  if (cmp) wrap.appendChild(diffCard(mKey, cmp));
  else if (partial) wrap.appendChild(soonCard(first || cur, all, today));
  wrap.appendChild(whereCard(mKey, cmp, today, all));
}

/* ----------------------- Para onde foi o que entrou? ----------------------- */
/* A linha do mês (monthLine): entrou → saiu (contas fixas, dia a dia, apoio, pessoas) → reserva, poupança e
   investimento → ficou nas contas. Tirar de um pilar não é entrada: aparece no texto como "tiraste de". */
const names = (ids, f) => ids.map(f).filter(Boolean);
const PILLAR_TO = { reserve: 'para a Reserva', saving: 'para a Poupança', invest: 'para o Investimento' };
const PILLAR_FROM = { reserve: 'da Reserva', saving: 'da Poupança', invest: 'do Investimento' };
function flowParts(mKey, f, partial) {
  const person = (id) => { const p = personById(id); return p ? shortName(p.name) : ''; };
  const pots = (k) => names(f.names.pots[k], (id) => (potById(id) || {}).name).slice(0, 2).join(', ');
  const due = partial ? billsDue(mKey) : { count: 0 };
  const fixedNote = [f.names.fixed.slice(0, 2).join(', '), due.count ? `${due.count === 1 ? 'falta 1' : `faltam ${due.count}`} por pagar` : ''].filter(Boolean).join('; ');
  // As classes ficam escritas por inteiro (an-seg--fixed, …) para se encontrarem ao procurar no código.
  const segs = [
    { k: 'an-seg--fixed', name: 'Contas fixas', v: f.out.fixed, note: fixedNote },
    { k: 'an-seg--daily', name: 'Dia a dia', v: f.out.daily, note: f.names.dailyCats.slice(0, 3).join(', ') },
    { k: 'an-seg--support', name: 'Apoio a pessoas', v: f.out.support, note: names(f.names.support, person).join(', ') },
    { k: 'an-seg--kilapes', name: 'Pessoas', v: f.out.people, note: `Kilapes${f.names.outPeople.length ? `: ${names(f.names.outPeople, person).slice(0, 2).join(', ')}` : ''}` },
    { k: 'an-seg--reserve', name: 'Reserva', v: f.saved.reserve, note: pots('reserve') },
    { k: 'an-seg--saving', name: 'Poupança', v: f.saved.saving, note: pots('saving') },
    { k: 'an-seg--invest', name: 'Investimento', v: f.saved.invest, note: pots('invest') },
    { k: 'an-seg--kept', name: partial ? 'Ficou nas contas' : 'Sobrou', v: Math.max(0, f.kept), note: partial ? 'Por agora' : 'Ficou nas contas' }
  ].filter((x) => x.v > 0);
  const over = f.kept < 0;
  const took = ['reserve', 'saving', 'invest'].filter((k) => f.saved[k] < 0);
  const putAway = ['reserve', 'saving', 'invest'].reduce((s, k) => s + Math.max(0, f.saved[k]), 0);
  const base = over ? f.out.total + putAway : f.in.total + took.reduce((s, k) => s - f.saved[k], 0);
  const from = [f.in.people ? `<b>${formatKz(f.in.people)}</b> de pessoas` : ''].filter(Boolean);
  const tookTxt = took.map((k) => `tiraste <b>${formatKz(-f.saved[k])}</b> ${PILLAR_FROM[k]}`);
  const sub = f.in.total
    ? `Entraram <b>${formatKz(f.in.total)}</b> ${partial ? 'até hoje' : `em ${low(mKey)}`}${from.length ? `, ${listText(from)}` : ''}${tookTxt.length ? `; e ${listText(tookTxt)}` : ''}.`
    : `Ainda não entrou dinheiro em ${low(mKey)}${tookTxt.length ? `; ${listText(tookTxt)}` : ''}.`;
  const outPct = pct(f.out.total, base);
  const toPillars = ['reserve', 'saving', 'invest'].filter((k) => f.saved[k] > 0).map((k) => `<b>${formatKz(f.saved[k])}</b> ${PILLAR_TO[k]}`);
  const rest = [
    toPillars.length ? `foram ${toPillars.join(', ')}` : '',
    f.kept > 0 ? `${partial ? 'ficam' : 'ficaram'} <b>${formatKz(f.kept)}</b> nas contas` : ''
  ].filter(Boolean);
  const a = over ? `Saiu e guardaste mais ${formatKz(-f.kept)} do que entrou.` : outPct >= 100 ? 'Saiu tudo o que entrou.' : outPct >= 80 ? `Saiu quase tudo o que entrou (${outPct}%).` : `Saiu ${outPct}% do que entrou.`;
  const long = over ? 'A diferença veio do que já tinhas.'
    : `Saíram <b>${formatKz(f.out.total)}</b>${f.out.people ? ` (${formatKz(f.out.people)} para pessoas)` : ''}.${rest.length ? ` Do resto, ${listText(rest)}.` : ''}`;
  return { segs, over, base, outPct, putAway, sub, a, long };
}

function flowCard(mKey, f, partial) {
  const x = flowParts(mKey, f, partial);
  const row = (label, v) => `<div class="kv-row"><span>${label}</span><b>${formatKz(v)}</b></div>`;
  return el(`
    <section class="card" aria-label="Para onde foi o que entrou">
      ${ask('Para onde foi o que entrou?', x.a, x.sub)}
      <div class="in-lines">
        ${row('Saiu', f.out.total)}
        ${x.putAway ? row('Foi para o Futuro', x.putAway) : ''}
        ${f.kept > 0 ? row(partial ? 'Está nas contas' : 'Ficou nas contas', f.kept) : ''}
      </div>
      ${more('Ver em que partes', `data-action="bi-flow" data-month="${mKey}"`)}
    </section>`);
}

/** As partes do mês (folha): a barra, cada parte com o seu valor e a frase longa. */
export function openFlowSheet(mKey) {
  const today = todayISO();
  const partial = mKey === today.slice(0, 7);
  const f = monthLine(mKey, today, ledger());
  const x = flowParts(mKey, f, partial);
  openSheet('Para onde foi o que entrou?', el(`
    <div class="stack">
      <div><p class="card__a">${x.a}</p><p class="card__b">${x.long}</p></div>
      <div>
        <div class="an-bar" role="img" aria-label="${x.segs.map((s) => `${s.name} ${pct(s.v, x.base)}%`).join(', ')}">
          ${x.segs.map((s) => `<i class="an-seg ${s.k}" style="flex:${s.v} 1 0"></i>`).join('')}
        </div>
        ${!x.over && x.base ? `<div class="an-bar__key"><span>saiu ${x.outPct}%</span><span>guardado e nas contas ${100 - x.outPct}%</span></div>` : ''}
      </div>
      <div class="an-lg">
        ${x.segs.map((s) => `
          <div class="an-lg__row">
            <i class="an-seg ${s.k}"></i>
            <span class="an-lg__name"><b>${s.name}</b>${s.note ? `<small>${escapeHtml(s.note)}</small>` : ''}</span>
            <b class="an-lg__v">${formatKz(s.v)}</b>
            <span class="an-lg__p">${pct(s.v, x.base)}%</span>
          </div>`).join('')}
      </div>
    </div>`));
}

/* ----------------------- O que está diferente do normal? ----------------------- */
/** "novembro", "a média de outubro e novembro", "a média de setembro a novembro". */
function normalText(months) {
  if (months.length === 1) return lowY(months[0]);
  return months.length === 2 ? `a média de ${low(months[0])} e ${lowY(months[1])}` : `a média de ${low(months[0])} a ${lowY(months[2])}`;
}

/** O que está perto do normal (menos de 1.000 Kz ou 5 %) conta como igual. */
const nearNormal = (r) => Math.abs(r.diff) < Math.max(1000, r.normal * 0.05);
/** O normal é uma média: mostra-se arredondado a 100 Kz. */
const round100 = (v) => Math.round(v / 100) * 100;

function diffCard(mKey, c) {
  const rows = c.rows.filter((r) => !nearNormal(r)).slice(0, 5);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.diff)));
  const sub = c.partial ? `Até dia ${c.day}, comparado com ${normalText(c.months)} no mesmo dia` : `O mês inteiro, comparado com ${normalText(c.months)}`;
  let a, why = '';
  if (Math.abs(c.diff) < Math.max(1000, c.normalTotal * 0.03)) a = `Estás a gastar como é normal${c.partial ? ' até este dia' : ''}.`;
  else {
    const up = c.diff > 0;
    const drivers = c.rows.filter((r) => (up ? r.diff > 0 : r.diff < 0));
    const [d1, d2] = drivers;
    why = d1 && d2 && Math.abs(d1.diff + d2.diff) >= Math.abs(c.diff) * 0.7 ? `<b>${escapeHtml(d1.cat)}</b> e <b>${escapeHtml(d2.cat)}</b> explicam quase tudo. `
      : d1 && Math.abs(d1.diff) >= Math.abs(c.diff) * 0.5 ? `Sobretudo em <b>${escapeHtml(d1.cat)}</b>. ` : '';
    a = `Gastaste ${formatKz(Math.abs(round100(c.diff)))} a ${up ? 'mais' : 'menos'} do que é normal${c.partial ? ' até este dia' : ''}.`;
  }
  return el(`
    <section class="card" aria-label="O que está diferente do normal">
      ${ask('O que está diferente do normal?', a, why + sub + '.')}
      ${rows.length ? `
      <div class="an-diff">
        <div class="an-diff__key" aria-hidden="true"><span>← menos</span><span>mais →</span></div>
        ${rows.map((r) => {
          const w = ((Math.abs(r.diff) / max) * 48).toFixed(1);
          return `
          <button type="button" class="an-diff__row" data-action="bi-cat" data-cat="${escapeHtml(r.cat)}" data-month="${mKey}"
            aria-label="${escapeHtml(r.cat)}: ${formatKz(Math.abs(round100(r.diff)))} ${r.diff > 0 ? 'a mais' : 'a menos'} do que o normal">
            <span class="an-diff__name">${escapeHtml(r.cat)}</span>
            <span class="an-diff__track" aria-hidden="true"><i class="an-diff__bar ${r.diff > 0 ? 'is-up' : 'is-down'}" style="width:${w}%"></i></span>
            <b class="an-diff__v">${signed(r.diff)}</b>
          </button>`;
        }).join('')}
      </div>` : ''}
    </section>`);
}

/* ----------------------- Primeiro mês: o resto aparece com o tempo ----------------------- */
function soonCard(first, all, today) {
  const start = all.length ? all.filter((e) => !(e.src === 'tx' && e.rec.offBook)).pop() : null;
  const startDate = start ? start.date : today;
  const firstFull = Number(startDate.slice(8, 10)) <= 3 ? first : shiftMonth(first, 1);
  const when = (k) => `1 ${mon3(k)}${k.slice(0, 4) !== today.slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}`;
  const mEnd = `${today.slice(0, 7)}-${String(daysInMonth(today.slice(0, 7))).padStart(2, '0')}`;
  const span = Math.max(1, (new Date(mEnd) - new Date(startDate)) / 864e5);
  const done = Math.min(100, Math.max(4, ((new Date(today) - new Date(startDate)) / 864e5 / span) * 100));
  const left = Math.round((new Date(mEnd) - new Date(today)) / 864e5);
  const items = [
    [shiftMonth(firstFull, 1), 'O que está diferente do normal?', 'Compara cada mês com os anteriores, categoria a categoria.'],
    [shiftMonth(firstFull, 1), 'Quanto custa o teu mês?', 'Precisa de um mês completo de movimentos.'],
    [shiftMonth(firstFull, 6), 'O teu custo de vida está a subir?', 'Com 6 meses já se vê para onde vai.']
  ];
  return el(`
    <section class="card" aria-label="O que vem a seguir">
      ${ask('E o resto?', 'Aparece com o tempo.', `Para comparar, o app precisa de meses completos. Começaste a ${Number(startDate.slice(8, 10))} de ${lowY(startDate.slice(0, 7))}.`)}
      <div class="an-soon__bar" role="img" aria-label="${left ? `Faltam ${plural(left, 'dia', 'dias')} para o fim do mês` : 'Último dia do mês'}">
        <span class="an-meter"><i style="width:${done.toFixed(1)}%"></i></span>
        <span class="an-soon__axis"><span>${Number(startDate.slice(8, 10))} ${mon3(startDate)}</span><span>${left ? `faltam ${plural(left, 'dia', 'dias')}` : 'hoje acaba'}</span><span>${daysInMonth(today.slice(0, 7))} ${mon3(today)}</span></span>
      </div>
      <div class="an-soon">
        ${items.map(([k, q, s], i) => `<div class="an-soon__row"><span class="an-soon__when${i ? '' : ' is-next'}">${when(k)}</span><span><b>${q}</b><small>${s}</small></span></div>`).join('')}
      </div>
      <p class="card-note">Regista também os gastos pequenos: as análises ficam mais certas.</p>
    </section>`);
}

/* ----------------------- Onde gastaste? ----------------------- */
function sparkHtml(values) {
  const max = Math.max(1, ...values);
  return `<span class="an-spark" aria-hidden="true">${values.map((v, i) => `<i class="${i === values.length - 1 ? 'is-now' : ''}" style="height:${Math.max(2, Math.round((v / max) * 22))}px"></i>`).join('')}</span>`;
}

function whereCard(mKey, cmp, today, all) {
  const by = {};
  monthEntries(mKey, today, all).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; });
  const total = Object.values(by).reduce((s, v) => s + v, 0);
  const sorted = Object.entries(by).sort((a, b) => b[1] - a[1]);
  const keep = sorted.length > 5 ? sorted.slice(0, 4) : sorted;
  const rest = sorted.slice(keep.length);
  const note = (cat, v) => {
    const r = cmp && cmp.rows.find((x) => x.cat === cat);
    if (!r || cat === ADJUST_CAT) return `${pct(v, total)}% dos gastos`;
    if (!r.normal) return 'não costumas ter';
    if (nearNormal(r)) return 'igual ao normal';
    return `${r.diff > 0 ? '+' : '−'}${formatNum(Math.abs(round100(r.diff)))} do normal`;
  };
  const row = (cat, v) => `
    <button type="button" class="an-cat" data-action="bi-cat" data-cat="${escapeHtml(cat)}" data-month="${mKey}">
      <i class="an-cat__sw" style="background:${colorVar(catColor(cat, 'expense'))}"></i>
      <span class="an-cat__name"><b>${escapeHtml(cat)}</b><small>${note(cat, v)}</small></span>
      ${sparkHtml(categoryMonths(cat, mKey, 6, today, all).map((x) => x.value))}
      <b class="an-cat__v">${formatNum(v)}</b>
    </button>`;
  return el(`
    <section class="card" aria-label="Onde gastaste">
      ${ask(`Onde gastaste em ${low(mKey)}?`,
        !sorted.length ? 'Ainda sem gastos.'
          : sorted[0][0] === 'Outros' && pct(sorted[0][1], total) >= 25 ? `${pct(sorted[0][1], total)}% dos gastos ficou em Outros.`
          : `Mais em ${escapeHtml(sorted[0][0])}: ${formatKz(sorted[0][1])}.`,
        sorted.length && sorted[0][0] === 'Outros' && pct(sorted[0][1], total) >= 25 ? `Toca em Outros e passa-os para a categoria certa: as análises ficam mais verdadeiras. <b>${formatKz(total)}</b> em gastos.` : `<b>${formatKz(total)}</b> em gastos.`)}
      <div class="an-cats">
        ${keep.map(([c, v]) => row(c, v)).join('')}
        ${rest.length ? `
        <div class="an-cat">
          <i class="an-cat__sw" style="background:var(--c0)"></i>
          <span class="an-cat__name"><b>Outras ${rest.length}</b><small>${escapeHtml(rest.map(([c]) => c).join(', '))}</small></span>
          <b class="an-cat__v">${formatNum(rest.reduce((s, [, v]) => s + v, 0))}</b>
        </div>` : ''}
      </div>
      <p class="card-note">As barrinhas são os últimos 6 meses.</p>
    </section>`);
}


/* ======================= O ano ======================= */

function renderYear(wrap) {
  const today = todayISO();
  const curY = Number(today.slice(0, 4));
  const all = ledger();
  const first = firstMonth(all);
  const firstY = first ? Number(first.slice(0, 4)) : curY;
  const year = Math.min(curY, Math.max(firstY, UI.biYear || curY));
  const isNow = year === curY;
  wrap.appendChild(el(periodNav(String(year), isNow ? `até ${Number(today.slice(8, 10))} ${mon3(today)}` : 'o ano inteiro', 'bi-year-prev', 'bi-year-next', !isNow, year > firstY)));
  const months = yearByMonth(year, today, all).filter((m) => !first || m.key >= first);
  if (!months.some((m) => m.count)) {
    wrap.appendChild(el(`<section class="card"><p class="card-note">Ainda não há movimentos em ${year}.</p></section>`));
    return;
  }
  const cur = today.slice(0, 7);
  const label = (k) => mon3(k);
  const tipName = (k) => `${monthName(k)}${k === cur ? ' (até hoje)' : ''}`;
  const sum = (f) => months.reduce((s, m) => s + f(m), 0);
  const inc = sum((m) => m.in), out = sum((m) => m.out), saved = sum((m) => m.saved);
  const nw = yearNetWorth(year, today, all);
  const points = nw.points.filter((p) => !first || p.key >= first);

  // 1. Como está a correr?
  wrap.appendChild(el(`
    <section class="card" aria-label="Resumo do ano">
      ${ask(isNow ? `Como está a correr ${year}?` : `Como correu ${year}?`, inc > 0 ? `Saiu ${pct(out, inc)}% do que entrou${saved > 0 ? ` e guardaste ${pct(saved, inc)}%` : ''}.` : 'Ainda não entrou dinheiro este ano.')}
      <div class="in-lines">
        <div class="kv-row"><span>Entrou</span><b class="t-pos">${formatKz(inc)}</b></div>
        <div class="kv-row"><span>Saiu</span><b>${formatKz(out)}</b></div>
        ${saved ? `<div class="kv-row"><span>${saved > 0 ? 'Foi para o Futuro' : 'Tiraste do Futuro'}</span><b>${formatKz(Math.abs(saved))}</b></div>` : ''}
      </div>
    </section>`));

  // 2. Quanto sobrou por mês?
  const past = months.filter((m) => m.key !== cur && m.count);
  const neg = past.filter((m) => m.left < 0);
  const avgLeft = past.length ? Math.round(past.reduce((s, m) => s + m.left, 0) / past.length / 1000) * 1000 : null;
  const negText = !past.length ? '' : !neg.length ? ' Em todos os meses sobrou dinheiro.'
    : neg.length <= 3 ? ` Só em ${listText(neg.map((m) => low(m.key)))} saiu mais do que entrou.` : ` Em ${neg.length} meses saiu mais do que entrou.`;
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto sobrou por mês">
      ${ask('Quanto sobrou por mês?', avgLeft !== null ? `Em média ${avgLeft >= 0 ? 'sobraram' : 'faltaram'} ${formatKz(Math.abs(avgLeft))} por mês.` : 'Ainda não há um mês completo.', negText.trim())}
      ${divergingColumnsHtml(months.map((m) => ({
        label: label(m.key), value: m.left, current: m.key === cur,
        tip: `${tipName(m.key)}: ${m.left >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(m.left))}`
      })), signed)}
    </section>`));

  // 3. O custo de vida está a subir?
  const cost = isNow ? costOfLiving(today, all) : null;
  const GROUP = { fixed: 'nas contas fixas', daily: 'no dia a dia', support: 'no apoio a pessoas' };
  let costA, costB = '';
  if (cost && cost.trend) {
    const t = cost.trend;
    const range = (ks) => `de ${low(ks[0])} a ${low(ks[ks.length - 1])}`;
    if (Math.abs(t.pct) < 3) {
      costA = 'Não: está igual.';
      costB = `O teu mês custa em média <b>${formatKz(cost.avg)}</b>, o mesmo que nos 3 meses anteriores.`;
    } else {
      costA = t.pct > 0 ? `Sim, ${Math.abs(t.pct)}% mais, sobretudo ${GROUP[t.group]}.` : `Não: desceu ${Math.abs(t.pct)}%, sobretudo ${GROUP[t.group]}.`;
      costB = `O teu mês custa em média <b>${formatKz(cost.avg)}</b>; compara ${range(t.to)} com ${range(t.from)}.`;
    }
  } else if (cost) costA = `O teu mês custa em média ${formatKz(cost.avg)}${cost.months.length < 3 ? '' : ', nos últimos 3 meses completos'}.`;
  else {
    const full = past.length ? Math.round(past.reduce((s, m) => s + m.spend, 0) / past.length / 1000) * 1000 : 0;
    costA = full ? `Em ${year} gastaste em média ${formatKz(full)} por mês.` : 'Ainda não há um mês completo para calcular.';
  }
  wrap.appendChild(el(`
    <section class="card" aria-label="Custo de vida">
      ${ask(isNow ? 'O teu custo de vida está a subir?' : `Quanto custou cada mês de ${year}?`, costA, costB)}
      ${stackedColumnsHtml(months.map((m) => ({
        label: label(m.key), parts: [m.fixed, m.daily, m.support], current: m.key === cur,
        tip: `${tipName(m.key)}: ${formatKz(m.spend)} (fixas ${short(m.fixed)}, dia a dia ${short(m.daily)}, apoio ${short(m.support)})`
      })), ['Contas fixas', 'Dia a dia', 'Apoio a pessoas'])}
    </section>`));

  // 5. Quanto tens no total?
  const change = points.length ? points[points.length - 1].value - nw.start : 0;
  const pn = isNow ? peopleNet() : null;
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto tens no total">
      ${ask('Quanto tens no total?', `Tens ${change >= 0 ? 'mais' : 'menos'} ${formatKz(Math.abs(change))} do que no início de ${year}.`, `Contas e Futuro, no fim de cada mês.${pn && (pn.toMe || pn.byMe) ? ` Em Pessoas, devem-te ${formatKz(pn.toMe)} e deves ${formatKz(pn.byMe)}.` : ''}`)}
      ${lineChartHtml(points.map((p) => ({ label: label(p.key), value: p.value, current: p.key === cur, tip: `${tipName(p.key)}: ${formatKz(p.value)}` })), short)}
      ${isNow ? `
      <div class="mv-tiles an-tiles an-tiles--3">
        <div><span>Contas</span><b>${short(totalBalanceOn(today, all))}</b></div>
        <div><span>Futuro</span><b>${short(totalSavings(today))}</b></div>
        <div><span>Pessoas</span><b>${signed(pn.net)}</b></div>
      </div>` : ''}
    </section>`));

  // 6. Onde gastaste?
  const cats = yearCategories(year, today, all);
  if (cats.length) {
    const keep = cats.length > 5 ? cats.slice(0, 4) : cats;
    const rest = cats.slice(keep.length);
    const max = keep[0].value || 1;
    const mKey = isNow ? cur : `${year}-12`;
    const row = (name, v, perMonth, action) => `
      <${action ? `button type="button" data-action="bi-cat" data-cat="${escapeHtml(name)}" data-month="${mKey}"` : 'div'} class="an-ycat">
        <span class="an-ycat__top"><b>${escapeHtml(name)}</b><b class="an-ycat__v">${short(v)}</b></span>
        <span class="an-ycat__bot"><span class="an-meter an-meter--thin${name === 'Apoio a pessoas' ? ' is-sup' : ''}"><i style="width:${((v / max) * 100).toFixed(1)}%"></i></span><small>${short(perMonth)}/mês</small></span>
      </${action ? 'button' : 'div'}>`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Onde gastaste em ${year}">
        ${ask(`Onde gastaste em ${year}?`, `Mais em ${escapeHtml(cats[0].cat)}: ${formatKz(cats[0].value)}.`, 'O total do ano e, à direita, a média por mês.')}
        <div class="an-ycats">
          ${keep.map((c) => row(c.cat, c.value, c.perMonth, true)).join('')}
          ${rest.length ? row(`Outras ${rest.length}`, rest.reduce((s, c) => s + c.value, 0), rest.reduce((s, c) => s + c.perMonth, 0), false) : ''}
        </div>
      </section>`));
  }
}

/* ======================= Uma categoria ======================= */

function renderCategory(main) {
  const cat = UI.biCat;
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  if (UI.biProduct) { renderProduct(wrap, cat, mKey, today); return; }

  const now = categoryMonths(cat, mKey, 1, today, all)[0].value;
  const cmp = compareToNormal(mKey, today, all);
  const r = cmp && cmp.rows.find((x) => x.cat === cat);
  const limit = cat === ADJUST_CAT ? 0 : limitsFor(mKey)[cat] || 0;
  const planned = variableSpend(mKey)[cat] || 0;
  const yearTotal = categoryMonths(cat, mKey, Number(mKey.slice(5, 7)), today, all).reduce((s, x) => s + x.value, 0);
  const vsNormal = !r ? '' : !r.normal ? 'Não costumas gastar nesta categoria'
    : nearNormal(r) ? 'Estás no normal' : `Vais <b>${formatKz(Math.abs(round100(r.diff)))} ${r.diff > 0 ? 'acima' : 'abaixo'} do normal</b>${Math.abs(r.diff) <= r.normal ? ` (${Math.abs(Math.round((r.diff / r.normal) * 100))}%)` : ''}`;
  const vsPlan = !limit ? '' : planned > limit ? `foste <b>${formatKz(planned - limit)}</b> além do plano`
    : partial ? `dentro do plano: ainda tens ${formatKz(limit - planned)} para o resto do mês` : 'ficaste dentro do plano';
  const heroAns = [vsNormal, vsPlan].filter(Boolean).join(vsNormal && vsPlan ? (planned > limit ? ' e ' : ', mas ') : '');

  wrap.appendChild(el(`
    <section class="card" aria-label="${escapeHtml(cat)} em ${low(mKey)}">
      <p class="an-kicker">${monthName(mKey)}${partial ? `, até dia ${Number(today.slice(8, 10))}` : ''}</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(now)}</p>
      ${heroAns ? `<p class="card__b">${heroAns}.</p>` : ''}
      <div class="${r && limit ? 'mv-tiles an-tiles an-tiles--3' : 'mv-tiles an-tiles'}">
        ${r ? `<div><span>${partial ? 'Normal até hoje' : 'Normal'}</span><b>${formatNum(round100(r.normal))}</b></div>` : ''}
        ${limit ? `<div><span>No plano</span><b>${formatNum(limit)}</b></div>` : ''}
        <div><span>Em ${mKey.slice(0, 4)}</span><b>${formatNum(yearTotal)}</b></div>
      </div>
    </section>`));

  // 12 meses, com a média dos meses anteriores (com gasto) a tracejado.
  const hist = categoryMonths(cat, mKey, 12, today, all);
  const before = hist.slice(0, -1).filter((h) => h.value > 0);
  if (before.length) {
    const avg = before.reduce((s, h) => s + h.value, 0) / before.length;
    const top = before.reduce((m, h) => (h.value > m.value ? h : m), before[0]);
    const lowest = before.reduce((m, h) => (h.value < m.value ? h : m), before[0]);
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto gastas por mês">
        ${ask('Quanto gastas por mês?', `Em média ${formatKz(Math.round(avg / 100) * 100)}.`, before.length > 1 ? `O mais alto foi ${lowY(top.key)}, ${formatKz(top.value)}; o mais baixo, ${lowY(lowest.key)}, ${formatKz(lowest.value)}.` : '')}
        ${divergingColumnsHtml(hist.map((h) => ({ label: mon3(h.key), value: h.value, current: h.key === mKey, tip: `${monthName(h.key)}${h.key === cur ? ' (até hoje)' : ''}: ${formatKz(h.value)}` })), short, { ref: avg, spend: true })}
        <p class="an-ref"><span class="legend-ref"><i></i>média</span></p>
      </section>`));
  }

  // Em que parte? Só quando já há gasto com subcategoria; tocar numa abre esses movimentos.
  // Em Alimentação a subcategoria é o sítio onde compras (Praça, Supermercado…): "Onde compras?".
  const parts = categorySubs(cat, mKey, today, all);
  const shop = cat === SHOP_CAT;
  if (parts.some((p) => p.sub)) {
    const total = parts.reduce((s, p) => s + p.value, 0) || 1;
    const max = Math.max(...parts.map((p) => p.value)) || 1;
    const top = parts.find((p) => p.sub);
    const loose = parts.find((p) => !p.sub);
    const loosePct = loose ? pct(loose.value, total) : 0;
    wrap.appendChild(el(`
      <section class="card" aria-label="${shop ? 'Onde compras' : 'Em que parte'}">
        ${ask(shop ? 'Onde compras?' : `Em que parte de ${escapeHtml(cat)}?`, `Mais em ${escapeHtml(top.sub)}: ${pct(top.value, total)}%.`, loosePct >= 30 ? `${loosePct}% ainda não diz ${shop ? 'onde foi' : 'a subcategoria'}: escolhe-a ao registar e isto fica mais certo.` : 'Toca numa para ver os movimentos.')}
        <div class="an-list">
          ${parts.map((p) => `
            <button type="button" class="an-list__row an-list__row--btn" data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-sub="${escapeHtml(p.sub)}">
              ${p.sub ? catDotHtml(cat, 'expense', 'sm', p.sub) : ''}
              <span><b class="${p.sub ? '' : 'an-list__muted'}">${p.sub ? escapeHtml(p.sub) : 'Sem subcategoria'}</b><span class="an-meter an-meter--thin" style="--c:${p.sub ? colorVar(catColor(cat, 'expense')) : 'var(--line-strong)'}"><i style="width:${((p.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(p.value)}</b><small>${pct(p.value, total)}%</small></span>
            </button>`).join('')}
        </div>
      </section>`));
  }

  // No apoio não há produtos: há pessoas. As que conheces (tocar abre a página dela) e, à parte, as que não conheces.
  const whom = cat === SUPPORT_CAT ? supportByPerson(mKey, today) : [];
  if (whom.length) {
    const max = Math.max(...whom.map((w) => w.value)) || 1;
    const unk = whom.find((w) => w.unknown);
    const known = whom.filter((w) => !w.unknown);
    wrap.appendChild(el(`
      <section class="card" aria-label="A quem">
        ${ask(`A quem, em ${low(mKey)}?`, known.length ? `Mais a ${escapeHtml(shortName(known[0].name))}: ${formatKz(known[0].value)}.` : `A quem não conheces: ${formatKz(unk.value)}.`, known.length && unk ? `${formatKz(unk.value)} foi para pessoas que não conheces.` : '')}
        <div class="an-list">
          ${whom.map((w) => `
            <${w.unknown ? 'div' : 'button type="button"'} class="an-list__row${w.unknown ? '' : ' an-list__row--btn'}"${w.unknown ? '' : ` data-action="open-person" data-id="${w.id}"`}>
              <span><b class="${w.unknown ? 'an-list__muted' : ''}">${escapeHtml(w.name)}</b><span class="an-meter an-meter--thin" style="--c:${w.unknown ? 'var(--line-strong)' : colorVar(catColor(cat, 'expense'))}"><i style="width:${((w.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(w.value)}</b><small>${plural(w.count, 'vez', 'vezes')}</small></span>
            </${w.unknown ? 'div' : 'button'}>`).join('')}
        </div>
      </section>`));
  }

  // O que compras, este mês? Os produtos das compras (e as despesas simples, pela descrição); tocar abre o produto.
  const allWhat = cat === SUPPORT_CAT ? [] : categoryProducts(cat, mKey, today);
  const what = allWhat.slice(0, 6);
  if (what.length) {
    const max = what[0].value || 1;
    const rest = allWhat.length - what.length;
    const blank = unnamedSpend(cat, mKey, today);
    wrap.appendChild(el(`
      <section class="card" aria-label="O que compras">
        ${ask(shop ? 'O que compras?' : `Em quê, em ${low(mKey)}?`, `Mais em ${escapeHtml(what[0].name)}: ${formatKz(what[0].value)}.`, [rest > 0 ? `E mais ${plural(rest, 'produto', 'produtos')}.` : '', blank > 0 ? `${formatKz(blank)} sem nome.` : ''].filter(Boolean).join(' '))}
        <div class="an-list">
          ${what.map((w) => `
            <button type="button" class="an-list__row an-list__row--btn" data-action="bi-product" data-key="${escapeHtml(w.key)}">
              <span><b>${escapeHtml(w.name)}</b><span class="an-meter an-meter--thin" style="--c:${colorVar(catColor(cat, 'expense'))}"><i style="width:${((w.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(w.value)}</b><small>${plural(w.count, 'vez', 'vezes')}${w.channel ? ` · ${escapeHtml(w.channel)}` : ''}</small></span>
            </button>`).join('')}
        </div>
      </section>`));
  }

  wrap.appendChild(el(`
    <div class="stack an-acts">
      <button type="button" class="btn btn-accent btn-block" data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}">Ver os movimentos</button>
      ${cat === ADJUST_CAT ? '' : `<button type="button" class="btn btn-block" data-action="bi-cat-plan" data-cat="${escapeHtml(cat)}">Mudar o plano de ${escapeHtml(cat)}</button>`}
    </div>`));
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/* ----------------------- Um produto ----------------------- */
/* "Quanto gastei em pão?": o mês, quantas vezes e unidades, o preço de uma unidade, onde o compras (e quanto lá
   custa) e os 12 meses. As compras abrem em Movimentos (pesquisa pelo nome). */
function renderProduct(wrap, cat, mKey, today) {
  const p = productStats(UI.biProduct, mKey, today);
  const color = colorVar(catColor(cat, 'expense'));
  const name = escapeHtml(p.name);
  const lowName = escapeHtml(p.name.toLowerCase());
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto gastei em ${name}">
      <p class="an-kicker">${monthName(mKey)}${mKey === today.slice(0, 7) ? `, até dia ${Number(today.slice(8, 10))}` : ''}</p>
      <p class="card__q">Quanto gastei em ${lowName}?</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(p.month)}</p>
      <div class="mv-tiles an-tiles an-tiles--3">
        <div><span>Compras</span><b>${formatNum(p.count)}</b></div>
        <div><span>Unidades</span><b>${formatNum(p.qty)}</b></div>
        <div><span>Uma unidade</span><b>${formatNum(Math.round(p.unit))}</b></div>
      </div>
      <p class="card__b">Em ${mKey.slice(0, 4)}: ${formatKz(p.year)}.${p.unit ? ` Cada unidade custa-te em média ${formatKz(Math.round(p.unit))}.` : ''}</p>
    </section>`));
  if (p.channels.some((c) => c.sub)) {
    const max = Math.max(...p.channels.map((c) => c.value)) || 1;
    const named = p.channels.filter((c) => c.sub);
    const cheap = named.length > 1 ? [...named].sort((a, b) => a.unit - b.unit)[0] : null;
    wrap.appendChild(el(`
      <section class="card" aria-label="Onde compras ${name}">
        ${ask(`Onde compras ${lowName}?`, `Mais em ${escapeHtml(named[0].sub)}.`, cheap ? `Onde sai mais barato: ${escapeHtml(cheap.sub)}, ${formatKz(Math.round(cheap.unit))} por unidade.` : '')}
        <div class="an-list">
          ${p.channels.map((c) => `
            <div class="an-list__row">
              ${c.sub ? catDotHtml(cat, 'expense', 'sm', c.sub) : ''}
              <span><b class="${c.sub ? '' : 'an-list__muted'}">${c.sub ? escapeHtml(c.sub) : 'Sem sítio'}</b><span class="an-meter an-meter--thin" style="--c:${color}"><i style="width:${((c.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(c.value)}</b><small>${formatNum(Math.round(c.unit))} cada</small></span>
            </div>`).join('')}
        </div>
      </section>`));
  }
  const hist = p.months;
  if (hist.some((h) => h.value > 0)) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Mês a mês">
        ${ask('Mês a mês', `Ao todo, ${formatKz(p.total)} em ${plural(p.buys.length, 'compra', 'compras')}.`)}
        ${divergingColumnsHtml(hist.map((h) => ({ label: h.label, value: h.value, current: h.key === mKey, tip: `${monthName(h.key)}: ${formatKz(h.value)}` })), short, { spend: true })}
      </section>`));
  }
  const buys = p.buys.slice(0, 5);
  if (buys.length) {
    wrap.appendChild(el(`
      <section class="card" aria-label="As últimas compras">
        <p class="card__q">As últimas compras</p>
        <div class="an-list">
          ${buys.map((b) => `
            <button type="button" class="an-list__row an-list__row--btn" data-action="open-tx-sheet" data-id="${escapeHtml(b.id)}">
              <span><b>${b.qty ? `${formatNum(b.qty)} × ${formatNum(Math.round(b.amount / b.qty))}` : escapeHtml(p.name)}</b><small class="an-list__sub">${shortDay(b.date)}${b.sub ? ` · ${escapeHtml(b.sub)}` : ''}${b.with.length ? ` · com ${escapeHtml(listText(b.with.slice(0, 2)))}` : ''}</small></span>
              <span class="an-list__v"><b>${formatNum(b.amount)}</b></span>
            </button>`).join('')}
        </div>
      </section>`));
  }
  wrap.appendChild(el(`
    <div class="stack an-acts">
      <button type="button" class="btn btn-accent btn-block" data-action="tx-find" data-q="${escapeHtml(p.name)}">Ver todas as compras de ${name}</button>
    </div>`));
  qsa('[data-viz]', wrap).forEach(wireTips);
}
const shortDay = (iso) => `${Number(iso.slice(8, 10))} ${mon3(iso.slice(0, 7))}`;
