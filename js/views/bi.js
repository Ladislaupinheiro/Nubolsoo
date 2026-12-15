/* =========================================================
   views/bi.js — Análises: perceber o teu dinheiro e decidir. Tudo conta só até hoje, como em Movimentos.
     Mês: para onde foi o que entrou? como vais acabar o mês? o que está diferente do normal? onde gastaste?
          os pequenos gastos somam quanto? (no primeiro mês: o que já dá para ver e quando chega o resto)
     Ano: como está a correr? quanto sobrou por mês? o custo de vida está a subir? quanto tempo aguentas
          sem receitas? quanto tens no total? onde gastaste?
     Categoria (tocar numa categoria): este mês face ao normal e ao plano, 12 meses e em quê.
   Cada título é a pergunta que o cartão responde; a frase no fim de cada cartão é a resposta.
   ========================================================= */

import { ADJUST_CAT, MONTH_NAMES } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qsa } from '../core/dom.js';
import { catColor } from '../core/finance-selectors.js';
import { daysInMonth, formatKz, formatKzCompact, formatNum, shiftMonth, todayISO } from '../core/format.js';
import { iconChevronLeft, iconChevronRight, iconOver } from '../core/icons.js';
import {
  SMALL_SPEND, categoryMonths, categorySubs, categoryWhat, compareToNormal, costOfLiving, firstMonth, monthEntries, monthLine,
  monthForecast, peopleNet, runway, smallSpends, totalBalanceOn, yearByMonth, yearCategories, yearNetWorth
} from '../core/analysis.js';
import { limitsFor, variableSpend } from '../core/budget.js';
import { billsDue, ledger } from '../core/ledger.js';
import { personById, shortName } from '../core/people.js';
import { maturityDays, potById, totalSavings } from '../core/savings.js';
import { STATE, UI } from '../core/state.js';
import { divergingColumnsHtml, lineChartHtml, stackedColumnsHtml, waterfallHtml, wireTips } from '../ui/viz.js';

const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const low = (k) => monthName(k).toLowerCase();
const mon3 = (k) => low(k).slice(0, 3);
/** "março" ou "março de 2025" (quando não é deste ano). */
const lowY = (k) => `${low(k)}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` de ${k.slice(0, 4)}` : ''}`;
const short = (v) => formatKzCompact(v).replace('Kz ', '');
const signed = (v) => formatKzCompact(v, true).replace('Kz ', '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
/** "A e B", "A, B e C". */
const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const answer = (html, bad = false) => `<p class="flow__answer${bad ? ' flow__answer--bad' : ''}">${bad ? iconOver : ''}<span>${html}</span></p>`;
const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;

export function renderBI(main) {
  if (UI.biCat) { renderCategory(main); return; }
  const year = UI.biSection === 'ano';
  const wrap = el(`
    <div class="stack an">
      <div class="segmented" role="tablist" aria-label="Período">
        <button type="button" role="tab" aria-selected="${!year}" class="${year ? '' : 'active neutral'}" data-action="bi-section" data-value="mes">Mês</button>
        <button type="button" role="tab" aria-selected="${year}" class="${year ? 'active neutral' : ''}" data-action="bi-section" data-value="ano">Ano</button>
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
    wrap.appendChild(el(`<section class="card"><p class="card-note">Ainda não há movimentos em ${lowY(mKey)}.</p></section>`));
    return;
  }
  const cmp = compareToNormal(mKey, today, all);
  wrap.appendChild(flowCard(mKey, flow, partial));
  if (partial) wrap.appendChild(forecastCard(mKey, today, all));
  if (cmp) wrap.appendChild(diffCard(mKey, cmp));
  else if (partial) wrap.appendChild(soonCard(first, all, today));
  wrap.appendChild(whereCard(mKey, cmp, today, all));
  const small = smallSpends(mKey, today, all);
  if (small.items.length) wrap.appendChild(smallCard(mKey, small, partial));
}

/* ----------------------- Para onde foi o que entrou? ----------------------- */
/* A linha do mês (monthLine): entrou → saiu (contas fixas, dia a dia, apoio, pessoas) → reserva, poupança e
   investimento → ficou nas contas. Tirar de um pilar não é entrada: aparece no texto como "tiraste de". */
const names = (ids, f) => ids.map(f).filter(Boolean);
const PILLAR_TO = { reserve: 'para a Reserva', saving: 'para a Poupança', invest: 'para o Investimento' };
const PILLAR_FROM = { reserve: 'da Reserva', saving: 'da Poupança', invest: 'do Investimento' };
function flowCard(mKey, f, partial) {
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
    ? `Entraram <b class="pos">${formatKz(f.in.total)}</b> ${partial ? 'até hoje' : `em ${low(mKey)}`}${from.length ? `, ${listText(from)}` : ''}${tookTxt.length ? `; e ${listText(tookTxt)}` : ''}`
    : `Ainda não entrou dinheiro em ${low(mKey)}${tookTxt.length ? `; ${listText(tookTxt)}` : ''}`;
  const outPct = pct(f.out.total, base);
  // "foram Kz 40.000 para a Reserva, Kz 50.000 para o Investimento e ficam Kz 258.800 nas contas"
  const toPillars = ['reserve', 'saving', 'invest'].filter((k) => f.saved[k] > 0).map((k) => `<b>${formatKz(f.saved[k])}</b> ${PILLAR_TO[k]}`);
  const rest = [
    toPillars.length ? `foram ${toPillars.join(', ')}` : '',
    f.kept > 0 ? `${partial ? 'ficam' : 'ficaram'} <b>${formatKz(f.kept)}</b> nas contas` : ''
  ].filter(Boolean);
  const ans = over
    ? answer(`Saiu e guardaste mais <b>${formatKz(-f.kept)}</b> do que entrou: veio do que já tinhas.`, true)
    : answer(`Saíram <b>${formatKz(f.out.total)}</b>, ${outPct}% do que entrou${f.out.people ? ` (${formatKz(f.out.people)} para pessoas)` : ''}.${rest.length ? ` Do resto, ${listText(rest)}.` : ''}`);
  return el(`
    <section class="card" aria-label="Para onde foi o que entrou">
      ${head('Para onde foi o que entrou?', sub)}
      <div class="an-bar" role="img" aria-label="${segs.map((x) => `${x.name} ${pct(x.v, base)}%`).join(', ')}">
        ${segs.map((x) => `<i class="an-seg ${x.k}" style="flex:${x.v} 1 0"></i>`).join('')}
      </div>
      ${!over && base ? `<div class="an-bar__key"><span>saiu ${outPct}%</span><span>guardado e nas contas ${100 - outPct}%</span></div>` : ''}
      <div class="an-lg">
        ${segs.map((x) => `
          <div class="an-lg__row">
            <i class="an-seg ${x.k}"></i>
            <span class="an-lg__name"><b>${x.name}</b>${x.note ? `<small>${escapeHtml(x.note)}</small>` : ''}</span>
            <b class="an-lg__v">${formatKz(x.v)}</b>
            <span class="an-lg__p">${pct(x.v, base)}%</span>
          </div>`).join('')}
      </div>
      ${ans}
    </section>`);
}

/* ----------------------- Como vais acabar o mês? ----------------------- */
function forecastCard(mKey, today, all) {
  const f = monthForecast(today, all);
  const steps = [{ label: 'Tens agora', value: f.balance, kind: 'start' }];
  if (f.later) steps.push({ label: 'Já registado para depois de hoje', value: f.later });
  if (f.pendingIn > 0) steps.push({ label: 'Receitas fixas por receber', value: f.pendingIn });
  if (f.pendingOut > 0) steps.push({ label: 'Contas fixas por pagar', value: -f.pendingOut });
  if (f.remaining > 0 && f.projVar > 0) steps.push({ label: `Dia a dia · próximos ${plural(f.remaining, 'dia', 'dias')}`, value: -f.projVar });
  steps.push({ label: `No fim de ${low(mKey)}`, value: f.forecast, kind: 'end' });
  const end = Math.round(f.forecast / 1000) * 1000;
  const diff = f.forecast - f.balance;
  const vsToday = Math.abs(diff) < Math.max(1000, Math.abs(f.balance) * 0.02) ? ', quase o mesmo que tens hoje'
    : diff > 0 ? `, mais ${formatKz(Math.round(diff / 1000) * 1000)} do que hoje` : `, menos ${formatKz(Math.round(-diff / 1000) * 1000)} do que hoje`;
  return el(`
    <section class="card" aria-label="Como vais acabar o mês">
      ${head('Como vais acabar o mês?', 'Ao ritmo de agora, nas tuas contas')}
      ${waterfallHtml(steps, formatKz)}
      ${f.forecast >= 0
        ? answer(`Acabas ${low(mKey)} com cerca de <b>${formatKz(end)}</b>${vsToday}.`)
        : answer(`Ao ritmo de agora, o dinheiro <b>não chega</b>: faltam cerca de ${formatKz(-end)}.`, true)}
    </section>`);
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
  let ans;
  if (Math.abs(c.diff) < Math.max(1000, c.normalTotal * 0.03)) ans = answer(`Estás a gastar como é normal${c.partial ? ' até este dia' : ''}.`);
  else {
    const more = c.diff > 0;
    const drivers = c.rows.filter((r) => (more ? r.diff > 0 : r.diff < 0));
    const [a, b] = drivers;
    const why = a && b && Math.abs(a.diff + b.diff) >= Math.abs(c.diff) * 0.7 ? ` <b>${escapeHtml(a.cat)}</b> e <b>${escapeHtml(b.cat)}</b> explicam quase tudo.`
      : a && Math.abs(a.diff) >= Math.abs(c.diff) * 0.5 ? ` Sobretudo em <b>${escapeHtml(a.cat)}</b>.` : '';
    ans = answer(`Gastaste <b>${formatKz(Math.abs(round100(c.diff)))} a ${more ? 'mais' : 'menos'}</b> do que é normal${c.partial ? ' até este dia' : ''}.${why}`);
  }
  return el(`
    <section class="card" aria-label="O que está diferente do normal">
      ${head('O que está diferente do normal?', sub)}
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
      ${ans}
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
    [shiftMonth(today.slice(0, 7), 1), 'O que está diferente do normal?', 'Compara cada mês com os anteriores, categoria a categoria.'],
    [shiftMonth(firstFull, 1), 'Quanto tempo aguentas sem receitas?', 'Precisa de saber quanto custa um mês teu.'],
    [shiftMonth(firstFull, 6), 'O teu custo de vida está a subir?', 'Com 6 meses já se vê para onde vai.']
  ];
  return el(`
    <section class="card" aria-label="O que vem a seguir">
      ${head('O resto aparece com o tempo', `Para comparar, a app precisa de meses completos. Começaste a ${Number(startDate.slice(8, 10))} de ${lowY(startDate.slice(0, 7))}.`)}
      <div class="an-soon__bar" role="img" aria-label="${left ? `Faltam ${plural(left, 'dia', 'dias')} para o fim do mês` : 'Último dia do mês'}">
        <span class="an-meter"><i style="width:${done.toFixed(1)}%"></i></span>
        <span class="an-soon__axis"><span>${Number(startDate.slice(8, 10))} ${mon3(startDate)}</span><span>${left ? `faltam ${plural(left, 'dia', 'dias')}` : 'hoje acaba'}</span><span>${daysInMonth(today.slice(0, 7))} ${mon3(today)}</span></span>
      </div>
      <div class="an-soon">
        ${items.map(([k, q, s], i) => `<div class="an-soon__row"><span class="an-soon__when${i ? '' : ' is-next'}">${when(k)}</span><span><b>${q}</b><small>${s}</small></span></div>`).join('')}
      </div>
      <p class="card-note">As análises valem o que valem os registos: regista também os gastos pequenos.</p>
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
  const keep = sorted.length > 6 ? sorted.slice(0, 5) : sorted;
  const rest = sorted.slice(keep.length);
  const note = (cat, v) => {
    const r = cmp && cmp.rows.find((x) => x.cat === cat);
    if (!r || cat === ADJUST_CAT) return `${pct(v, total)}% das despesas`;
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
      ${head(`Onde gastaste em ${low(mKey)}?`, `<b>${formatKz(total)}</b> em despesas`)}
      <div class="an-cats">
        ${keep.map(([c, v]) => row(c, v)).join('')}
        ${rest.length ? `
        <div class="an-cat">
          <i class="an-cat__sw" style="background:var(--c0)"></i>
          <span class="an-cat__name"><b>Outras ${rest.length}</b><small>${escapeHtml(rest.map(([c]) => c).join(', '))}</small></span>
          <b class="an-cat__v">${formatNum(rest.reduce((s, [, v]) => s + v, 0))}</b>
        </div>` : ''}
      </div>
      <p class="card-note">As barras são os últimos 6 meses; ${low(mKey)} com contorno. Toca numa categoria para ver mais.</p>
    </section>`);
}

/* ----------------------- Os pequenos gastos somam quanto? ----------------------- */
function smallCard(mKey, s, partial) {
  const top = s.items.slice(0, 4);
  const each = (g) => (g.same ? `${g.count} vezes · ${formatNum(g.same)} cada` : `${g.count} vezes · cerca de ${formatNum(Math.round(g.value / g.count / 100) * 100)}`);
  const proj = s.perMonth == null ? ''
    : partial ? ` Ao ritmo de ${low(mKey)} são cerca de <b>${formatKz(s.perMonth)} por mês</b>, ${formatKz(s.perMonth * 12)} num ano.`
      : ` Num ano seriam cerca de ${formatKz(Math.round((s.perMonth * 12) / 1000) * 1000)}.`;
  return el(`
    <section class="card" aria-label="Pequenos gastos">
      ${head('Os pequenos gastos somam quanto?', `O que repetes muitas vezes, até ${formatKz(SMALL_SPEND)} de cada vez`)}
      <div class="an-list">
        ${top.map((g) => `<div class="an-list__row"><span><b>${escapeHtml(g.name)}</b><small>${each(g)}</small></span><b>${formatNum(g.value)}</b></div>`).join('')}
      </div>
      ${answer(`${partial ? 'Até hoje' : `Em ${low(mKey)}`} <b>${formatKz(s.total)}</b>.${proj}`)}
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
  const inc = sum((m) => m.in), out = sum((m) => m.out), saved = sum((m) => m.saved), support = sum((m) => m.support);
  const nw = yearNetWorth(year, today, all);
  const points = nw.points.filter((p) => !first || p.key >= first);

  // 1. Como está a correr?
  wrap.appendChild(el(`
    <section class="card" aria-label="Resumo do ano">
      ${head(isNow ? `Como está a correr ${year}?` : `Como correu ${year}?`)}
      <div class="mv-tiles an-tiles">
        <div><span>Entrou</span><b class="pos">${short(inc)}</b></div>
        <div><span>Saiu</span><b>${short(out)}</b></div>
        <div><span>${saved >= 0 ? 'Guardaste' : 'Tiraste do Futuro'}</span><b>${short(Math.abs(saved))}</b></div>
        <div><span>Apoiaste pessoas</span><b class="an-sup">${short(support)}</b></div>
      </div>
      ${inc > 0 ? answer(`Saiu <b>${pct(out, inc)}%</b> do que entrou${saved > 0 ? ` e guardaste ${pct(saved, inc)}%` : ''}.`) : ''}
    </section>`));

  // 2. Quanto sobrou por mês?
  const past = months.filter((m) => m.key !== cur && m.count);
  const neg = past.filter((m) => m.left < 0);
  const avgLeft = past.length ? Math.round(past.reduce((s, m) => s + m.left, 0) / past.length / 1000) * 1000 : null;
  const negText = !past.length ? '' : !neg.length ? ' Em todos os meses sobrou dinheiro.'
    : neg.length <= 3 ? ` Só em ${listText(neg.map((m) => low(m.key)))} saiu mais do que entrou.` : ` Em ${neg.length} meses saiu mais do que entrou.`;
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto sobrou por mês">
      ${head('Quanto sobrou por mês?', 'O que entrou menos o que saiu. Toca num mês para ver o valor.')}
      ${divergingColumnsHtml(months.map((m) => ({
        label: label(m.key), value: m.left, current: m.key === cur,
        tip: `${tipName(m.key)}: ${m.left >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(m.left))}`
      })), signed)}
      ${avgLeft !== null ? answer(`Em média ${avgLeft >= 0 ? 'sobraram' : 'faltaram'} <b>${formatKz(Math.abs(avgLeft))} por mês</b>.${negText}`) : ''}
    </section>`));

  // 3. O custo de vida está a subir?
  const cost = isNow ? costOfLiving(today, all) : null;
  const GROUP = { fixed: 'nas contas fixas', daily: 'no dia a dia', support: 'no apoio a pessoas' };
  let costAns;
  if (cost && cost.trend) {
    const t = cost.trend;
    const range = (ks) => `de ${low(ks[0])} a ${low(ks[ks.length - 1])}`;
    costAns = Math.abs(t.pct) < 3
      ? `O teu mês custa em média <b>${formatKz(cost.avg)}</b>, o mesmo que nos 3 meses anteriores.`
      : `O teu mês custa em média <b>${formatKz(cost.avg)}</b>. ${range(t.to).replace(/^d/, 'D')} foi <b>${Math.abs(t.pct)}% ${t.pct > 0 ? 'mais' : 'menos'}</b> do que ${range(t.from)}, sobretudo ${GROUP[t.group]}.`;
  } else if (cost) costAns = `O teu mês custa em média <b>${formatKz(cost.avg)}</b>${cost.months.length < 3 ? '' : ', nos últimos 3 meses completos'}.`;
  else {
    const full = past.length ? Math.round(past.reduce((s, m) => s + m.spend, 0) / past.length / 1000) * 1000 : 0;
    costAns = full ? `Em ${year} gastaste em média <b>${formatKz(full)}</b> por mês.` : 'Ainda não há um mês completo para calcular.';
  }
  wrap.appendChild(el(`
    <section class="card" aria-label="Custo de vida">
      ${head(isNow ? 'O teu custo de vida está a subir?' : `Quanto custou cada mês de ${year}?`, 'Quanto gastaste em cada mês, por tipo de gasto')}
      ${stackedColumnsHtml(months.map((m) => ({
        label: label(m.key), parts: [m.fixed, m.daily, m.support], current: m.key === cur,
        tip: `${tipName(m.key)}: ${formatKz(m.spend)} (fixas ${short(m.fixed)}, dia a dia ${short(m.daily)}, apoio ${short(m.support)})`
      })), ['Contas fixas', 'Dia a dia', 'Apoio a pessoas'])}
      ${answer(costAns)}
    </section>`));

  // 4. Quanto tempo aguentas sem receitas?
  const run = isNow ? runway(today, all) : null;
  if (run) {
    const m = run.months;
    const scale = m > 12 ? 24 : 12;
    const whole = Math.floor(m);
    const big = m < 1 ? 'menos de 1' : m > 24 ? 'mais de 24' : String(whole);
    const tone = m >= 6 ? 'is-ok' : m >= 1 ? 'is-warn' : 'is-bad';
    const locked = STATE.savings.some((p) => (maturityDays(p) || 0) > 0);
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto tempo aguentas">
        ${head('Quanto tempo aguentas sem receitas?', 'O que tens, a dividir pelo que custa o teu mês')}
        <p class="an-big">${big} <span>${whole === 1 && m < 2 ? 'mês' : 'meses'}</span></p>
        <div class="an-run" role="img" aria-label="${big} meses, numa escala até ${scale}; o recomendado são 6 meses">
          <span class="an-meter ${tone}"><i style="width:${Math.min(100, (m / scale) * 100).toFixed(1)}%"></i></span>
          <i class="an-run__mark" style="left:${((6 / scale) * 100).toFixed(1)}%"></i>
          <span class="an-run__label" style="left:${((6 / scale) * 100).toFixed(1)}%">6 meses · o recomendado</span>
        </div>
        ${answer(`Com <b>${formatKz(run.have)}</b> (contas e Futuro) e um mês a custar ${formatKz(run.cost)}.${locked ? ' Parte do Futuro está a prazo: não o podes tirar todo de uma vez.' : ''}`, m < 1)}
      </section>`));
  }

  // 5. Quanto tens no total?
  const change = points.length ? points[points.length - 1].value - nw.start : 0;
  const pn = isNow ? peopleNet() : null;
  wrap.appendChild(el(`
    <section class="card" aria-label="Quanto tens no total">
      ${head('Quanto tens no total?', 'Contas e Futuro, no fim de cada mês')}
      ${lineChartHtml(points.map((p) => ({ label: label(p.key), value: p.value, current: p.key === cur, tip: `${tipName(p.key)}: ${formatKz(p.value)}` })), short)}
      ${isNow ? `
      <div class="mv-tiles an-tiles an-tiles--3">
        <div><span>Contas</span><b>${short(totalBalanceOn(today, all))}</b></div>
        <div><span>Futuro</span><b>${short(totalSavings(today))}</b></div>
        <div><span>Pessoas</span><b>${signed(pn.net)}</b></div>
      </div>` : ''}
      ${answer(`Tens ${change >= 0 ? 'mais' : 'menos'} <b>${formatKz(Math.abs(change))}</b> do que no início de ${year}.${pn && (pn.toMe || pn.byMe) ? ` Em Pessoas, devem-te ${formatKz(pn.toMe)} e deves ${formatKz(pn.byMe)}.` : ''}`)}
    </section>`));

  // 6. Onde gastaste?
  const cats = yearCategories(year, today, all);
  if (cats.length) {
    const keep = cats.length > 6 ? cats.slice(0, 5) : cats;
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
        ${head(`Onde gastaste em ${year}?`, 'Total do ano e média por mês')}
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

  const now = categoryMonths(cat, mKey, 1, today, all)[0].value;
  const cmp = compareToNormal(mKey, today, all);
  const r = cmp && cmp.rows.find((x) => x.cat === cat);
  const limit = cat === ADJUST_CAT ? 0 : limitsFor(mKey)[cat] || 0;
  const planned = variableSpend(mKey)[cat] || 0;
  const yearTotal = categoryMonths(cat, mKey, Number(mKey.slice(5, 7)), today, all).reduce((s, x) => s + x.value, 0);
  const vsNormal = !r ? '' : !r.normal ? 'Não costumas gastar nesta categoria'
    : nearNormal(r) ? 'Estás no normal' : `Vais <b>${formatKz(Math.abs(round100(r.diff)))} ${r.diff > 0 ? 'acima' : 'abaixo'} do normal</b>${Math.abs(r.diff) <= r.normal ? ` (${Math.abs(Math.round((r.diff / r.normal) * 100))}%)` : ''}`;
  const vsPlan = !limit ? '' : planned > limit ? `já passaste o plano em <b>${formatKz(planned - limit)}</b>`
    : partial ? `dentro do plano: ainda tens ${formatKz(limit - planned)} para o resto do mês` : 'ficaste dentro do plano';
  const heroAns = [vsNormal, vsPlan].filter(Boolean).join(vsNormal && vsPlan ? (planned > limit ? ' e ' : ', mas ') : '');

  wrap.appendChild(el(`
    <section class="card" aria-label="${escapeHtml(cat)} em ${low(mKey)}">
      <p class="an-kicker">${monthName(mKey)}${partial ? `, até dia ${Number(today.slice(8, 10))}` : ''}</p>
      <p class="an-big an-big--kz"><span>Kz</span> ${formatNum(now)}</p>
      <div class="${r && limit ? 'mv-tiles an-tiles an-tiles--3' : 'mv-tiles an-tiles'}">
        ${r ? `<div><span>${partial ? 'Normal até hoje' : 'Normal'}</span><b>${formatNum(round100(r.normal))}</b></div>` : ''}
        ${limit ? `<div><span>No plano</span><b>${formatNum(limit)}</b></div>` : ''}
        <div><span>Em ${mKey.slice(0, 4)}</span><b>${formatNum(yearTotal)}</b></div>
      </div>
      ${heroAns ? answer(`${heroAns}.`, planned > limit && limit > 0) : ''}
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
        <div class="card-head"><h2>Quanto gastas por mês?</h2><span class="legend-ref"><i></i>média</span></div>
        ${divergingColumnsHtml(hist.map((h) => ({ label: mon3(h.key), value: h.value, current: h.key === mKey, tip: `${monthName(h.key)}${h.key === cur ? ' (até hoje)' : ''}: ${formatKz(h.value)}` })), short, { ref: avg, spend: true })}
        ${answer(`Em média <b>${formatKz(Math.round(avg / 100) * 100)} por mês</b>. ${before.length > 1 ? `O mais alto foi ${lowY(top.key)}, ${formatKz(top.value)}; o mais baixo, ${lowY(lowest.key)}, ${formatKz(lowest.value)}.` : ''}`)}
      </section>`));
  }

  // Em que parte? Só quando já há gasto com subcategoria; tocar numa abre esses movimentos.
  const parts = categorySubs(cat, mKey, today, all);
  if (parts.some((p) => p.sub)) {
    const total = parts.reduce((s, p) => s + p.value, 0) || 1;
    const max = Math.max(...parts.map((p) => p.value)) || 1;
    const top = parts.find((p) => p.sub);
    const loose = parts.find((p) => !p.sub);
    const loosePct = loose ? pct(loose.value, total) : 0;
    wrap.appendChild(el(`
      <section class="card" aria-label="Em que parte">
        ${head(`Em que parte de ${escapeHtml(cat)}?`, 'Por subcategoria · toca para ver os movimentos')}
        <div class="an-list">
          ${parts.map((p) => `
            <button type="button" class="an-list__row an-list__row--btn" data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-sub="${escapeHtml(p.sub)}">
              <span><b class="${p.sub ? '' : 'an-list__muted'}">${p.sub ? escapeHtml(p.sub) : 'Sem subcategoria'}</b><span class="an-meter an-meter--thin" style="--c:${p.sub ? colorVar(catColor(cat, 'expense')) : 'var(--line-strong)'}"><i style="width:${((p.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(p.value)}</b><small>${pct(p.value, total)}%</small></span>
            </button>`).join('')}
        </div>
        ${answer(`<b>${escapeHtml(top.sub)}</b> leva ${pct(top.value, total)}% do que gastaste em ${escapeHtml(cat)} em ${low(mKey)}.${loosePct >= 30 ? ` ${loosePct}% ainda não tem subcategoria: escolhe-a ao registar e este retrato fica mais certo.` : ''}`)}
      </section>`));
  }

  // Em quê, este mês?
  const what = categoryWhat(cat, mKey, today, all).slice(0, 6);
  if (what.length) {
    const max = what[0].value || 1;
    wrap.appendChild(el(`
      <section class="card" aria-label="Em quê">
        ${head(`Em quê, em ${low(mKey)}?`, 'Junto pela descrição')}
        <div class="an-list">
          ${what.map((w) => `
            <div class="an-list__row">
              <span><b>${escapeHtml(w.name)}</b><span class="an-meter an-meter--thin" style="--c:${colorVar(catColor(cat, 'expense'))}"><i style="width:${((w.value / max) * 100).toFixed(1)}%"></i></span></span>
              <span class="an-list__v"><b>${formatNum(w.value)}</b><small>${plural(w.count, 'vez', 'vezes')}</small></span>
            </div>`).join('')}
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
