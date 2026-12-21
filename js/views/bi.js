/* =========================================================
   views/bi.js — Análises: perceber o teu dinheiro e decidir. Tudo conta só até hoje, como em Movimentos.
     Mês: para onde foi o que entrou? quanto podes gastar por dia (o plano)? o que está diferente do normal?
          onde gastaste? (no primeiro mês: o que já dá para ver e quando chega o resto).
     Ano: entrou, saiu e foi para o Futuro; quanto sobrou por mês; o custo de vida; quanto tens no total; onde gastaste.
     Categoria (tocar numa categoria): quanto gastaste face ao limite e ao normal, ao longo do ano, onde e em quê,
          o limite (o antigo Orçamento) e os últimos movimentos. Um produto abre a página dele.
   O rótulo de cada cartão é a pergunta; a frase a negrito é a resposta.
   ========================================================= */

import { ADJUST_CAT, SHOP_CAT, SUPPORT_CAT } from '../core/constants.js';
import { categoryProducts, itemsLabel, productStats, unnamedSpend } from '../core/products.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qsa } from '../core/dom.js';
import { accountById, catColor } from '../core/finance-selectors.js';
import { daysInMonth, formatKz, formatKzCompact, formatKzShort, formatNum, formatParts, formatPct, shiftMonth, todayISO } from '../core/format.js';
import { icon, iconAlert, iconCalendar, iconCheck, iconChevronLeft, iconChevronRight, iconOver } from '../core/icons.js';
import {
  categoryMonths, categorySubs, compareToNormal, costOfLiving, firstMonth, monthEntries, monthLine,
  peopleNet, totalBalanceOn, yearByMonth, yearCategories, yearNetWorth
} from '../core/analysis.js';
import { daysLeft, limitsFor, monthProgress, paceStatus, suggestedLimits, variableSpend } from '../core/budget.js';
import { billsDue, ledger } from '../core/ledger.js';
import { personById, shortName, supportByPerson } from '../core/people.js';
import { potById, totalSavings } from '../core/savings.js';
import { STATE, UI } from '../core/state.js';
import { divergingColumnsHtml, lineChartHtml, segmentBarHtml, stackedColumnsHtml, wireTips } from '../ui/viz.js';
import { catDotHtml } from '../ui/widgets.js';
import { openSheet } from '../ui/sheet.js';
import { plural, listText, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';
import { planCard } from './budget.js';

/** "março" ou "março de 2025" (quando não é deste ano). */
const lowY = (k) => `${low(k)}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` de ${k.slice(0, 4)}` : ''}`;
const signed = (v) => formatKzCompact(v, true).replace('Kz ', '');
/** A parte de a em b, em % (sem arredondar: para comparar); para mostrar, P() ou formatPct. */
const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
const P = (a, b) => formatPct(pct(a, b));
/** Valor de cartão sem "Kz": curto ("52,4 mil") ou por extenso, como a pessoa escolheu em Aparência. */
const kzs = (v, sign) => formatKzShort(v, sign).replace('Kz ', '');
/** Um montante que "Esconder valores" desfoca. */
const V = (s) => `<span class="v">${s}</span>`;
/** O normal é uma média: mostra-se arredondado a 100 Kz. */
const round100 = (v) => Math.round(v / 100) * 100;
/** O que está perto do normal (menos de 1.000 Kz ou 5 %) conta como igual. */
const nearNormal = (r) => Math.abs(r.diff) < Math.max(1000, r.normal * 0.05);
const iconUp = icon('<path d="M12 19V5M6 11l6-6 6 6"/>');
const iconDown = icon('<path d="M12 5v14M6 13l6 6 6-6"/>');
const iconTarget = icon('<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r="1" fill="currentColor"/>');
const LETTER = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];
const WEEK = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/** O rótulo de um cartão e, opcional, um número ou nota à direita. */
const top = (q, right = '') => `<div class="an-top"><p class="card__q">${q}</p>${right ? `<span class="an-top__r">${right}</span>` : ''}</div>`;

export function renderBI(main) {
  if (UI.biCat) { renderCategory(main); return; }
  const wrap = el('<div class="stack an"></div>');
  main.appendChild(wrap);
  if (UI.biSection === 'ano') renderYear(wrap); else renderMonth(wrap);
  qsa('[data-viz]', wrap).forEach(wireTips);
}

/** Mês | Ano à esquerda e as setas à direita; a seguinte fica desligada no período atual (o futuro ainda não aconteceu). */
function periodBar(year, label, aria, prev, next, canPrev, canNext) {
  const what = year ? 'Ano' : 'Mês';
  return `
    <div class="an-head">
      <div class="chip-group an-period" role="tablist" aria-label="Período">
        <button type="button" role="tab" aria-selected="${!year}" class="chip${year ? '' : ' active'}" data-action="bi-section" data-value="mes">Mês</button>
        <button type="button" role="tab" aria-selected="${year}" class="chip${year ? ' active' : ''}" data-action="bi-section" data-value="ano">Ano</button>
      </div>
      <div class="an-nav">
        <button type="button" class="icon-btn" data-action="${prev}" aria-label="${what} anterior"${canPrev ? '' : ' disabled'}>${iconChevronLeft}</button>
        <b class="an-nav__label">${label}<span class="sr-only">${aria}</span></b>
        <button type="button" class="icon-btn" data-action="${next}" aria-label="${what} seguinte"${canNext ? '' : ' disabled'}>${iconChevronRight}</button>
      </div>
    </div>`;
}

/** "Dezembro" (deste ano) ou "Set 2025". */
const monthLabel = (k, cur) => (k.slice(0, 4) === cur.slice(0, 4) ? monthName(k) : `${monthName(k).slice(0, 3)} ${k.slice(0, 4)}`);

/* ======================= O mês ======================= */

function renderMonth(wrap) {
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const first = firstMonth(all);
  wrap.appendChild(el(periodBar(false, monthLabel(mKey, cur), partial ? `, até dia ${Number(today.slice(8, 10))}` : ', o mês inteiro',
    'bi-month-prev', 'bi-month-next', !!first && mKey > first, !partial)));
  const flow = monthLine(mKey, today, all);
  if (!flow.count) {
    wrap.appendChild(el(all.length ? `<section class="card"><p class="card-note">Ainda não há movimentos em ${lowY(mKey)}.</p></section>`
      : '<section class="empty card" data-first-use><p class="display">Ainda sem análises</p><p>Aparecem aqui assim que registares movimentos.</p><button type="button" class="btn btn-accent" data-action="open-tx-sheet">Registar o primeiro</button></section>'));
    if (all.length) { const p = planCard(mKey, today); if (p) wrap.appendChild(p); }
    return;
  }
  const cmp = compareToNormal(mKey, today, all);
  wrap.appendChild(flowCard(mKey, flow, partial));
  const plan = planCard(mKey, today);
  if (plan) wrap.appendChild(plan);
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
  const a = over ? `Saiu e guardaste mais ${formatKz(-f.kept)} do que entrou.` : outPct >= 100 ? 'Saiu tudo o que entrou.' : outPct >= 80 ? `Saiu quase tudo o que entrou (${formatPct(outPct)}).` : `Saiu ${formatPct(outPct)} do que entrou.`;
  const long = over ? 'A diferença veio do que já tinhas.'
    : `Saíram <b>${formatKz(f.out.total)}</b>${f.out.people ? ` (${formatKz(f.out.people)} para pessoas)` : ''}.${rest.length ? ` Do resto, ${listText(rest)}.` : ''}`;
  return { segs, over, base, outPct, putAway, sub, a, long };
}

/** Linhas da legenda: cor, nome e valor curto. */
const legendHtml = (rows) => `<div class="an-legend">${rows.map(([c, n, v]) => `<div class="an-legend__row"><i style="background:${c}"></i><span>${n}</span><b>${V(v)}</b></div>`).join('')}</div>`;

function flowCard(mKey, f, partial) {
  const x = flowParts(mKey, f, partial);
  const kept = Math.max(0, f.kept);
  const parts = [['Saiu', f.out.total, 'var(--p-out)'], ['Futuro', x.putAway, 'var(--p-res)'], [partial ? 'Está nas contas' : 'Ficou nas contas', kept, 'var(--p-in)']].filter((p) => p[1] > 0);
  const total = parts.reduce((s, p) => s + p[1], 0) || 1;
  const a = x.over || x.outPct >= 80 ? x.a : `Saiu ${formatPct(x.outPct)}${x.putAway > 0 ? `, guardaste ${P(x.putAway, x.base)}` : ''}.`;
  return el(`
    <section class="card an-flow" aria-label="Para onde foi o que entrou">
      ${top('Para onde foi o que entrou', f.in.total ? `entrou ${V(kzs(f.in.total))}` : '')}
      <p class="card__a">${a}</p>
      ${segmentBarHtml(parts.map(([label, value, color]) => ({ label, value, color, pct: (value / total) * 100 })), (v) => formatKz(v))}
      ${legendHtml(parts.map(([n, v, c]) => [c, n, kzs(v)]))}
      ${more('Ver em que partes', `data-action="bi-flow" data-month="${mKey}"`)}
    </section>`);
}

/** As partes do mês (folha): a barra, cada parte com o seu valor e a frase longa. */
export function openFlowSheet(mKey) {
  const today = todayISO();
  const partial = mKey === today.slice(0, 7);
  const f = monthLine(mKey, today, ledger());
  const x = flowParts(mKey, f, partial);
  const shares = formatParts(x.segs.map((s) => s.v)); // as partes somam 100%
  openSheet('Para onde foi o que entrou?', el(`
    <div class="stack">
      <div><p class="card__a">${x.a}</p><p class="card__b">${x.sub} ${x.long}</p></div>
      <div>
        <div class="an-bar" role="img" aria-label="${x.segs.map((s, i) => `${s.name} ${shares[i]}`).join(', ')}">
          ${x.segs.map((s) => `<i class="an-seg ${s.k}" style="flex:${s.v} 1 0"></i>`).join('')}
        </div>
        ${!x.over && x.base ? `<div class="an-bar__key"><span>saiu ${formatParts([x.outPct, 100 - x.outPct])[0]}</span><span>guardado e nas contas ${formatParts([x.outPct, 100 - x.outPct])[1]}</span></div>` : ''}
      </div>
      <div class="an-lg">
        ${x.segs.map((s) => `
          <div class="an-lg__row">
            <i class="an-seg ${s.k}"></i>
            <span class="an-lg__name"><b>${s.name}</b>${s.note ? `<small>${escapeHtml(s.note)}</small>` : ''}</span>
            <b class="an-lg__v">${V(formatKz(s.v))}</b>
            <span class="an-lg__p">${shares[x.segs.indexOf(s)]}</span>
          </div>`).join('')}
      </div>
    </div>`));
}

/* ----------------------- O que está diferente do normal? ----------------------- */
/** "face a novembro", "face à média de out e nov", "face à média de set a nov". */
function normalText(months) {
  if (months.length === 1) return `a ${lowY(months[0])}`;
  return months.length === 2 ? `à média de ${mon3(months[0])} e ${mon3(months[1])}` : `à média de ${mon3(months[0])} a ${mon3(months[2])}`;
}

function diffCard(mKey, c) {
  const rows = c.rows.filter((r) => !nearNormal(r)).slice(0, 5);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.diff)));
  const a = Math.abs(c.diff) < Math.max(1000, c.normalTotal * 0.03) ? `Estás a gastar como é normal${c.partial ? ' até este dia' : ''}.`
    : `Gastaste ${formatKz(Math.abs(round100(c.diff)))} a ${c.diff > 0 ? 'mais' : 'menos'}.`;
  return el(`
    <section class="card an-diffc" aria-label="O que está diferente do normal">
      ${top('Diferente do normal')}
      <p class="card__a">${a}</p>
      ${rows.length ? `
      <div class="an-diff">
        ${rows.map((r) => {
          const w = `${((Math.abs(r.diff) / max) * 100).toFixed(1)}%`;
          const up = r.diff > 0;
          return `
          <button type="button" class="an-diff__row" data-action="bi-cat" data-cat="${escapeHtml(r.cat)}" data-month="${mKey}"
            aria-label="${escapeHtml(r.cat)}: ${formatKz(Math.abs(round100(r.diff)))} ${up ? 'a mais' : 'a menos'} do que o normal">
            <span class="an-diff__name">${escapeHtml(r.cat)}</span>
            <span class="an-diff__half an-diff__half--l" aria-hidden="true">${up ? '' : `<i style="width:${w}"></i>`}</span>
            <span class="an-diff__half an-diff__half--r" aria-hidden="true">${up ? `<i style="width:${w}"></i>` : ''}</span>
            <b class="an-diff__v">${V(signed(round100(r.diff)))}</b>
          </button>`;
        }).join('')}
        <div class="an-diff__key" aria-hidden="true"><span>← menos</span><span>mais →</span></div>
      </div>` : ''}
      <p class="card-note">${c.partial ? `Até dia ${c.day}, face ${normalText(c.months)} no mesmo dia.` : `O mês inteiro, face ${normalText(c.months)}.`}</p>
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
    [shiftMonth(firstFull, 1), 'O que está diferente do normal', 'Compara cada mês com os anteriores, categoria a categoria.'],
    [shiftMonth(firstFull, 6), 'O custo de vida está a subir?', 'Com 6 meses já se vê para onde vai.']
  ];
  return el(`
    <section class="card" aria-label="O que vem a seguir">
      ${top('E o resto?')}
      <p class="card__a">Aparece com o tempo.</p>
      <div class="an-soon__bar" role="img" aria-label="${left ? `Faltam ${plural(left, 'dia', 'dias')} para o fim do mês` : 'Último dia do mês'}">
        <span class="bar"><i style="--w:${done.toFixed(1)}%"></i></span>
        <span class="an-soon__axis"><span>${Number(startDate.slice(8, 10))} ${mon3(startDate)}</span><span>${left ? `faltam ${plural(left, 'dia', 'dias')}` : 'hoje acaba'}</span><span>${daysInMonth(today.slice(0, 7))} ${mon3(today)}</span></span>
      </div>
      <div class="an-soon">
        ${items.map(([k, q, s], i) => `<div class="an-soon__row"><span class="an-soon__when${i ? '' : ' is-next'}">${when(k)}</span><span><b>${q}</b><small>${s}</small></span></div>`).join('')}
      </div>
      <p class="card-note">Começaste a ${Number(startDate.slice(8, 10))} de ${lowY(startDate.slice(0, 7))}. Regista também os gastos pequenos: as análises ficam mais certas.</p>
    </section>`);
}

/* ----------------------- Onde gastaste? ----------------------- */
/** Linha dos últimos meses, na cor da categoria. */
function sparkHtml(values, color) {
  const max = Math.max(1, ...values);
  const w = 48, h = 22;
  const pts = values.map((v, i) => `${((i / Math.max(1, values.length - 1)) * (w - 4) + 2).toFixed(1)},${(h - 3 - (v / max) * (h - 6)).toFixed(1)}`).join(' ');
  return `<svg class="an-spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts}" style="stroke:${color}"/></svg>`;
}

/** Em palavras, o mês face ao normal. */
function normalWords(r, share) {
  if (!r) return `${formatPct(share)} dos gastos`;
  if (!r.normal) return 'não costumas ter';
  if (nearNormal(r)) return 'como sempre';
  const k = r.now / r.normal;
  if (k >= 2.5) return 'mais do dobro do normal';
  if (k >= 2) return 'o dobro do normal';
  if (k >= 1.8) return 'quase o dobro do normal';
  if (k >= 1.25) return 'mais do que o normal';
  if (k > 1) return 'um pouco mais';
  if (k <= 0.3) return 'muito menos do que o normal';
  if (k <= 0.5) return 'metade do normal, ou menos';
  if (k <= 0.8) return 'menos do que o normal';
  return 'um pouco menos';
}

/** Os gastos do mês por categoria, do maior para o menor: [[cat, valor]]. */
function spendByCat(mKey, today, all) {
  const by = {};
  monthEntries(mKey, today, all).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; });
  return Object.entries(by).sort((a, b) => b[1] - a[1]);
}

function catRowHtml(cat, v, note, mKey, today, all, inSheet) {
  const color = colorVar(catColor(cat, 'expense'));
  return `
    <button type="button" class="an-cat" data-action="bi-cat" data-cat="${escapeHtml(cat)}" data-month="${mKey}"${inSheet ? ' data-close-sheet' : ''}>
      ${catDotHtml(cat, 'expense')}
      <span class="an-cat__name"><b>${escapeHtml(cat)}</b><small>${note}</small></span>
      ${sparkHtml(categoryMonths(cat, mKey, 6, today, all).map((x) => x.value), color)}
      <b class="an-cat__v">${V(kzs(v))}</b>
    </button>`;
}

function whereCard(mKey, cmp, today, all) {
  const sorted = spendByCat(mKey, today, all);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  const keep = sorted.length > 5 ? sorted.slice(0, 4) : sorted;
  const rest = sorted.slice(keep.length);
  const note = (cat, v) => normalWords(cat === ADJUST_CAT ? null : cmp && cmp.rows.find((x) => x.cat === cat), pct(v, total));
  const outros = sorted.find(([c]) => c === 'Outros');
  const messy = outros && pct(outros[1], total) >= 25;
  return el(`
    <section class="card an-where" aria-label="Onde gastaste">
      ${top(`Onde gastaste em ${low(mKey)}`, sorted.length ? V(kzs(total)) : '')}
      ${!sorted.length ? '<p class="card__a">Ainda sem gastos.</p>' : `
      <div class="an-cats">${keep.map(([c, v]) => catRowHtml(c, v, note(c, v), mKey, today, all)).join('')}</div>
      ${messy ? `<p class="card-note">${P(outros[1], total)} ficou em Outros: toca em Outros e passa-os para a categoria certa.</p>` : ''}
      ${rest.length ? more(`Outras ${rest.length} categorias`, `data-action="bi-cats-more" data-month="${mKey}"`) : ''}`}
    </section>`);
}

/** As categorias que não cabem no cartão "Onde gastaste" (folha). */
export function openRestCatsSheet(mKey) {
  const today = todayISO();
  const all = ledger();
  const sorted = spendByCat(mKey, today, all);
  const total = sorted.reduce((s, [, v]) => s + v, 0);
  const cmp = compareToNormal(mKey, today, all);
  const rest = sorted.slice(4);
  const body = el(`<div class="an-cats">${rest.map(([c, v]) => catRowHtml(c, v, normalWords(c === ADJUST_CAT ? null : cmp && cmp.rows.find((x) => x.cat === c), pct(v, total)), mKey, today, all, true)).join('')}</div>`);
  openSheet(`Outras ${rest.length} categorias`, body);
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
  wrap.appendChild(el(periodBar(true, String(year), isNow ? `, até ${Number(today.slice(8, 10))} ${mon3(today)}` : ', o ano inteiro', 'bi-year-prev', 'bi-year-next', year > firstY, !isNow)));
  const months = yearByMonth(year, today, all).filter((m) => !first || m.key >= first);
  if (!months.some((m) => m.count)) {
    wrap.appendChild(el(`<section class="card"><p class="card-note">Ainda não há movimentos em ${year}.</p></section>`));
    return;
  }
  const cur = today.slice(0, 7);
  const tipName = (k) => `${monthName(k)}${k === cur ? ' (até hoje)' : ''}`;
  const sum = (f) => months.reduce((s, m) => s + f(m), 0);
  const inc = sum((m) => m.in), out = sum((m) => m.out), saved = sum((m) => m.saved);
  const nw = yearNetWorth(year, today, all);
  const points = nw.points.filter((p) => !first || p.key >= first);
  const tile = (cls, label, v, sub, sign) => {
    const s = kzs(v, sign);
    return `<div class="tile ${cls}"><span class="tile__label">${label}</span><b class="tile__value${s.length > 8 ? ' an-tile--long' : ''}">${V(s)}</b>${sub ? `<span class="tile__sub">${sub}</span>` : ''}</div>`;
  };

  // 1. Entrou, saiu e foi para o Futuro.
  wrap.appendChild(el(`
    <section class="tiles an-ytiles" aria-label="Resumo de ${year}">
      ${tile('tile--in', 'Entrou', inc, '')}
      ${tile('tile--out', 'Saiu', out, inc > 0 ? `${P(out, inc)} do que entrou` : '')}
      ${tile('tile--res', 'Futuro', saved, saved < 0 ? 'tiraste' : inc > 0 && saved ? `guardaste ${P(saved, inc)}` : '', true)}
    </section>`));

  // 2. Quanto sobrou por mês?
  const past = months.filter((m) => m.key !== cur && m.count);
  const neg = past.filter((m) => m.left < 0);
  const avgLeft = past.length ? Math.round(past.reduce((s, m) => s + m.left, 0) / past.length / 1000) * 1000 : null;
  const leftA = !past.length ? 'Ainda não há um mês completo.'
    : past.length === 1 ? (neg.length ? `Em ${low(past[0].key)} saiu mais do que entrou.` : `Em ${low(past[0].key)} sobrou dinheiro.`)
    : !neg.length ? `Sobrou em todos os ${past.length} meses.` : `Sobrou em ${past.length - neg.length} de ${past.length} meses.`;
  wrap.appendChild(el(`
    <section class="card an-left" aria-label="Quanto sobrou por mês">
      ${top('Quanto sobrou por mês', avgLeft !== null && past.length > 1 ? `média ${V(signed(avgLeft))}` : '')}
      <p class="card__a">${leftA}</p>
      ${divergingColumnsHtml(months.map((m) => ({
        label: LETTER[Number(m.key.slice(5, 7)) - 1], value: m.left, current: m.key === cur,
        tip: `${tipName(m.key)}: ${m.left >= 0 ? 'sobrou' : 'faltou'} ${formatKz(Math.abs(m.left))}`
      })), signed)}
    </section>`));

  // 3. O custo de vida está a subir?
  const cost = isNow ? costOfLiving(today, all) : null;
  const GROUP = { fixed: 'nas contas fixas', daily: 'no dia a dia', support: 'no apoio a pessoas' };
  let costA;
  if (cost && cost.trend) {
    const t = cost.trend;
    costA = Math.abs(t.pct) < 3 ? 'Não: está igual.'
      : t.pct > 0 ? `Subiu ${Math.abs(t.pct)}% nos últimos meses, sobretudo ${GROUP[t.group]}.` : `Não: desceu ${Math.abs(t.pct)}% nos últimos meses.`;
  } else if (cost) costA = 'Ainda é cedo para dizer.';
  else {
    const full = past.length ? Math.round(past.reduce((s, m) => s + m.spend, 0) / past.length / 1000) * 1000 : 0;
    costA = full ? `Em média ${formatKz(full)} por mês.` : 'Ainda não há um mês completo para calcular.';
  }
  wrap.appendChild(el(`
    <section class="card an-cost" aria-label="Custo de vida">
      ${top(isNow ? 'O custo de vida está a subir?' : `Quanto custou cada mês de ${year}`, cost ? `${V(short(cost.avg))} por mês` : '')}
      <p class="card__a">${costA}</p>
      ${stackedColumnsHtml(months.map((m) => ({
        label: LETTER[Number(m.key.slice(5, 7)) - 1], parts: [m.fixed, m.daily, m.support], current: m.key === cur,
        tip: `${tipName(m.key)}: ${formatKz(m.spend)} (fixas ${short(m.fixed)}, dia a dia ${short(m.daily)}, apoio ${short(m.support)})`
      })), ['Contas fixas', 'Dia a dia', 'Apoio'])}
    </section>`));

  // 4. Quanto tens no total?
  const last = points.length ? points[points.length - 1].value : nw.start;
  const change = last - nw.start;
  const pn = isNow ? peopleNet() : null;
  wrap.appendChild(el(`
    <section class="card an-worth" aria-label="Quanto tens no total">
      ${top('Quanto tens no total', V(kzs(last)))}
      <p class="card__a">${Math.abs(change) < 1000 ? `O mesmo que no início de ${year}.` : `Tens ${change > 0 ? 'mais' : 'menos'} ${formatKzShort(Math.abs(change))} do que no início de ${year}.`}</p>
      ${lineChartHtml(points.map((p) => ({ label: LETTER[Number(p.key.slice(5, 7)) - 1], value: p.value, current: p.key === cur, tip: `${tipName(p.key)}: ${formatKz(p.value)}` })), short)}
      ${isNow ? legendCols([['var(--p-in)', 'Contas', kzs(totalBalanceOn(today, all))], ['var(--p-res)', 'Futuro', kzs(totalSavings(today))], ['var(--p-out)', 'Pessoas', signed(pn.net)]]) : ''}
    </section>`));

  // 5. Onde gastaste?
  const cats = yearCategories(year, today, all);
  if (cats.length) {
    const keep = cats.length > 5 ? cats.slice(0, 4) : cats;
    const rest = cats.slice(keep.length);
    const mKey = isNow ? cur : `${year}-12`;
    wrap.appendChild(el(`
      <section class="card an-where" aria-label="Onde gastaste em ${year}">
        ${top(`Onde gastaste em ${year}`, 'por mês · ano')}
        <div class="an-cats">
          ${keep.map((c) => `
            <button type="button" class="an-cat" data-action="bi-cat" data-cat="${escapeHtml(c.cat)}" data-month="${mKey}">
              ${catDotHtml(c.cat, 'expense')}
              <span class="an-cat__name"><b>${escapeHtml(c.cat)}</b><small>${V(kzs(c.perMonth))} por mês</small></span>
              <b class="an-cat__v">${V(kzs(c.value))}</b>
            </button>`).join('')}
          ${rest.length ? `
            <div class="an-cat">
              <span class="cat-dot" aria-hidden="true">+${rest.length}</span>
              <span class="an-cat__name"><b>Outras ${rest.length}</b><small>${escapeHtml(rest.map((c) => c.cat).join(', '))}</small></span>
              <b class="an-cat__v">${V(kzs(rest.reduce((s, c) => s + c.value, 0)))}</b>
            </div>` : ''}
        </div>
      </section>`));
  }
}

/** Legenda em colunas: um traço na cor, o nome e o valor. */
const legendCols = (items) => `<div class="an-cols">${items.map(([c, n, v]) => `<div><i style="background:${c}"></i><span>${n}</span><b>${V(v)}</b></div>`).join('')}</div>`;

/* ======================= Uma categoria ======================= */

/** ‹ Dezembro · 14 movimentos › (muda o mês da página). */
function monthPick(mKey, cur, first, sub) {
  return `
    <div class="an-mpick">
      <button type="button" class="icon-btn" data-action="bi-month-prev" aria-label="Mês anterior"${!first || mKey > first ? '' : ' disabled'}>${iconChevronLeft}</button>
      <div class="an-mpick__label"><b>${monthLabel(mKey, cur)}</b><span>${sub}</span></div>
      <button type="button" class="icon-btn" data-action="bi-month-next" aria-label="Mês seguinte"${mKey < cur ? '' : ' disabled'}>${iconChevronRight}</button>
    </div>`;
}

/** Anel de percentagem (dentro do herói, a tinta escura). */
function ringHtml(p, label) {
  const size = 92, w = 10, r = (size - w) / 2, c = 2 * Math.PI * r;
  const shown = Math.min(100, Math.max(0, p));
  return `
    <div class="an-ring" role="img" aria-label="${label}">
      <svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="an-ring__track" stroke-width="${w}"/>
        <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="an-ring__fill" stroke-width="${w}" stroke-dasharray="${((c * shown) / 100).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
      </svg>
      <b>${formatPct(p)}</b>
    </div>`;
}

/** Barras de 12 meses na cor da categoria: o mês escolhido cheio, os outros esbatidos, e a média a tracejado. */
function yearBarsHtml(hist, mKey, avg, cur) {
  const max = Math.max(1, avg, ...hist.map((h) => h.value));
  const tip = (h) => `${monthName(h.key)}${h.key === cur ? ' (até hoje)' : ''}: ${formatKz(h.value)}`;
  return `
    <div class="an-ybars" data-viz>
      <div class="an-ybars__plot" role="img" aria-label="${hist.map(tip).join('; ')}">
        ${avg ? `<div class="an-ybars__avg" style="bottom:${((avg / max) * 100).toFixed(1)}%"><span>média ${V(short(avg))}</span></div>` : ''}
        ${hist.map((h) => `<div class="an-ybars__col${h.key === mKey ? ' is-now' : ''}" data-tip="${tip(h)}"><i style="height:${h.value ? Math.max(2, (h.value / max) * 100).toFixed(1) : 0}%"></i></div>`).join('')}
      </div>
      <div class="an-ybars__x" aria-hidden="true">${hist.map((h) => `<span${h.key === mKey ? ' class="is-now"' : ''}>${LETTER[Number(h.key.slice(5, 7)) - 1]}</span>`).join('')}</div>
    </div>`;
}

/** "hoje", "ontem", "sáb" (esta semana) ou "12 dez". */
function dayWord(iso, today) {
  const d = Math.round((new Date(today) - new Date(iso)) / 864e5);
  if (d === 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d > 1 && d < 7) return WEEK[new Date(`${iso}T12:00:00`).getDay()];
  return `${Number(iso.slice(8, 10))} ${mon3(iso)}`;
}

/** Uma linha de movimento (toca para abrir). */
function txRowHtml(t, cat, today) {
  const acc = accountById(t.accountId);
  const title = t.description || (t.items && t.items.length ? itemsLabel(t.items) : '') || t.sub || cat;
  const sub = [dayWord(t.date, today), t.description && t.sub ? t.sub : '', acc ? acc.name : ''].filter(Boolean).map(escapeHtml).join(' · ');
  return `
    <button type="button" class="list-item an-tx" data-action="open-tx-sheet" data-id="${t.id}">
      ${catDotHtml(cat, 'expense', '', t.sub || t.description)}
      <span class="list-item__body"><span class="list-item__title">${escapeHtml(title)}</span><span class="list-item__sub">${sub}</span></span>
      <b class="list-item__amount">${V(`−${formatNum(t.amount)}`)}</b>
    </button>`;
}

/** Um bloco do "Onde e o quê": a barra das partes e a lista. rows: [{ name, value, muted, sub, attrs }]. */
function rankHtml(rows, note) {
  const total = rows.reduce((s, r) => s + r.value, 0) || 1;
  const shown = rows.slice(0, 5);
  const tone = (i, r) => (r.muted ? 'var(--surface-3)' : `color-mix(in srgb, var(--cc) ${[100, 66, 42, 28, 18][Math.min(i, 4)]}%, var(--surface))`);
  const others = rows.length - shown.length;
  const shares = formatParts(rows.map((r) => r.value)); // as partes somam 100%
  return `
    ${segmentBarHtml(rows.map((r, i) => ({ label: r.name, value: r.value, color: tone(i, r), pct: (r.value / total) * 100 })), (v) => formatKz(v))}
    <div class="an-ranks">
      ${shown.map((r, i) => `
        <${r.attrs ? `button type="button" ${r.attrs}` : 'div'} class="an-rank">
          <span class="an-rank__top"><i class="an-rank__sw" style="background:${tone(i, r)}"></i><b class="an-rank__name${r.muted ? ' is-muted' : ''}">${escapeHtml(r.name)}</b><span class="an-rank__pct">${shares[i]}</span><b class="an-rank__v">${V(kzs(r.value))}</b></span>
          ${r.sub ? `<small class="an-rank__sub">${r.sub}</small>` : ''}
          <span class="bar an-rank__bar"><i style="--w:${((r.value / total) * 100).toFixed(1)}%;--tc:${r.muted ? 'var(--text-3)' : 'var(--cc)'}"></i></span>
        </${r.attrs ? 'button' : 'div'}>`).join('')}
    </div>
    ${others > 0 || note ? `<p class="card-note">${[others > 0 ? `E mais ${others}.` : '', note || ''].filter(Boolean).join(' ')}</p>` : ''}`;
}

function renderCategory(main) {
  const cat = UI.biCat;
  const today = todayISO();
  const cur = today.slice(0, 7);
  const mKey = UI.biMonth > cur ? cur : UI.biMonth;
  const partial = mKey === cur;
  const all = ledger();
  const first = firstMonth(all);
  const wrap = el('<div class="stack an an-catpage"></div>');
  wrap.style.setProperty('--cc', colorVar(catColor(cat, 'expense')));
  main.appendChild(wrap);
  if (UI.biProduct) { renderProduct(wrap, cat, mKey, today, first); qsa('[data-viz]', wrap).forEach(wireTips); return; }

  const entries = monthEntries(mKey, today, all).filter((e) => e.spend && e.rec.category === cat);
  const now = entries.reduce((s, e) => s + e.spend, 0);
  wrap.appendChild(el(monthPick(mKey, cur, first, entries.length ? plural(entries.length, 'movimento', 'movimentos') : 'sem movimentos')));

  // O herói: quanto gastaste, face ao limite (o anel) e ao normal.
  const cmp = compareToNormal(mKey, today, all);
  const r = cmp && cmp.rows.find((x) => x.cat === cat);
  const limit = cat === ADJUST_CAT ? 0 : limitsFor(mKey)[cat] || 0;
  const planned = variableSpend(mKey)[cat] || 0;
  const left = limit - planned;
  const status = paceStatus(planned, limit, monthProgress(mKey));
  const dl = daysLeft(mKey);
  const fixed = Math.round(now - planned);
  const chips = [];
  if (r && r.normal && cat !== ADJUST_CAT) {
    const n = V(kzs(round100(r.normal)));
    chips.push(nearNormal(r) ? `${iconCheck}como é normal (${n})`
      : `${r.diff > 0 ? iconUp : iconDown}${r.diff > 0 ? 'acima' : 'abaixo'} ${partial ? `do normal até hoje, ${n}` : `da média de ${n}`}`);
  } else if (r && !r.normal && cat !== ADJUST_CAT) chips.push('não costumas gastar aqui');
  if (status === 'over') chips.push(`${iconOver}além do limite`);
  else if (status === 'ahead') chips.push(`${iconAlert}acima do ritmo`);
  if (partial) chips.push(`${iconCalendar}${dl > 1 ? `faltam ${dl} dias` : 'último dia'}${limit && left > 0 ? ` · até ${V(kzs(Math.floor(left / Math.max(1, dl) / 100) * 100))} por dia` : ''}`);
  if (limit && fixed >= 1) chips.push(`${V(kzs(fixed))} em contas fixas, fora do limite`);
  wrap.appendChild(el(`
    <section class="an-hero" aria-label="${escapeHtml(cat)} em ${low(mKey)}">
      <div class="an-hero__main">
        <div class="an-hero__text">
          <span class="an-hero__k">Gastaste</span>
          <b class="an-hero__v">${V(kzs(now))}</b>
          ${limit ? `<span class="an-hero__sub">de ${V(kzs(limit))} · ${left >= 0 ? `${partial ? 'restam' : 'sobraram'} ${V(kzs(left))}` : `passou ${V(kzs(-left))}`}</span>` : ''}
        </div>
        ${limit ? ringHtml((planned / limit) * 100, `${formatPct((planned / limit) * 100)} do limite`) : `<span class="an-hero__ico" aria-hidden="true">${catDotHtml(cat, 'expense')}</span>`}
      </div>
      ${chips.length ? `<div class="an-hero__chips">${chips.map((c) => `<span class="an-hero__chip">${c.replace(/^(<svg[\s\S]*?<\/svg>)?([\s\S]*)$/, (m, i = '', t) => `${i}<span>${t}</span>`)}</span>`).join('')}</div>` : ''}
    </section>`));

  // Ao longo do ano: 12 meses, com a média dos meses anteriores (com gasto).
  const hist = categoryMonths(cat, mKey, 12, today, all);
  const before = hist.slice(0, -1).filter((h) => h.value > 0);
  if (before.length) {
    const avg = before.reduce((s, h) => s + h.value, 0) / before.length;
    const hi = hist.reduce((m, h) => (h.value > m.value ? h : m), hist[0]);
    const yearTotal = hist.filter((h) => h.key.slice(0, 4) === mKey.slice(0, 4)).reduce((s, h) => s + h.value, 0);
    const days = partial ? Number(today.slice(8, 10)) : daysInMonth(mKey);
    const sameYear = hist[0].key.slice(0, 4) === mKey.slice(0, 4);
    wrap.appendChild(el(`
      <section class="card an-year" aria-label="Ao longo do ano">
        ${top('Ao longo do ano', sameYear ? mKey.slice(0, 4) : '12 meses')}
        ${yearBarsHtml(hist, mKey, avg, cur)}
        <div class="an-stats">
          <div><span>Por dia</span><b>${V(kzs(now / days))}</b></div>
          <div><span>Em ${mKey.slice(0, 4)}</span><b>${V(kzs(yearTotal))}</b></div>
          <div><span>Mais alto · ${mon3(hi.key)}</span><b>${V(short(hi.value))}</b></div>
        </div>
      </section>`));
  }

  // Onde e o quê: os sítios (subcategorias), os produtos e, no apoio, as pessoas.
  const shop = cat === SHOP_CAT;
  const parts = categorySubs(cat, mKey, today, all);
  const tabs = [];
  if (parts.some((p) => p.sub)) {
    const loose = parts.find((p) => !p.sub);
    const loosePct = loose ? pct(loose.value, parts.reduce((s, p) => s + p.value, 0)) : 0;
    tabs.push({
      name: shop ? 'Lojas' : 'Partes', title: shop ? 'Onde compras' : `Em que parte`,
      html: rankHtml(parts.map((p) => ({ name: p.sub || 'Sem subcategoria', value: p.value, muted: !p.sub, attrs: `data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-sub="${escapeHtml(p.sub)}"` })),
        loosePct >= 30 ? `${formatPct(loosePct)} ainda não diz ${shop ? 'onde foi' : 'a subcategoria'}: escolhe-a ao registar.` : '')
    });
  }
  const whom = cat === SUPPORT_CAT ? supportByPerson(mKey, today) : [];
  if (whom.length) {
    tabs.push({
      name: 'Pessoas', title: 'A quem',
      html: rankHtml(whom.map((w) => ({ name: w.name, value: w.value, muted: !!w.unknown, sub: plural(w.count, 'vez', 'vezes'), attrs: w.unknown ? '' : `data-action="open-person" data-id="${w.id}"` })))
    });
  }
  const prods = cat === SUPPORT_CAT ? [] : categoryProducts(cat, mKey, today);
  if (prods.length) {
    const blank = unnamedSpend(cat, mKey, today);
    tabs.push({
      name: 'Produtos', title: shop ? 'O que compras' : 'Em quê',
      html: rankHtml(prods.map((w) => ({ name: w.name, value: w.value, sub: `${plural(w.count, 'vez', 'vezes')}${w.channel ? ` · ${escapeHtml(w.channel)}` : ''}`, attrs: `data-action="bi-product" data-key="${escapeHtml(w.key)}"` })),
        blank > 0 ? `${V(formatKz(blank))} sem nome.` : '')
    });
  }
  if (tabs.length) {
    const card = el(`
      <section class="card an-what" aria-label="${tabs.length > 1 ? 'Onde e o quê' : tabs[0].title}">
        ${top(tabs.length > 1 ? 'Onde e o quê' : tabs[0].title)}
        ${tabs.length > 1 ? `<div class="segmented" role="tablist" aria-label="Ver">${tabs.map((t, i) => `<button type="button" role="tab" class="${i ? '' : 'active'}" aria-selected="${!i}" data-panel="${i}">${t.name}</button>`).join('')}</div>` : ''}
        ${tabs.map((t, i) => `<div class="an-what__panel" data-panel-body="${i}" role="${tabs.length > 1 ? 'tabpanel' : 'group'}"${i ? ' hidden' : ''}>${t.html}</div>`).join('')}
      </section>`);
    qsa('[data-panel]', card).forEach((b) => b.addEventListener('click', () => {
      qsa('[data-panel]', card).forEach((x) => { const on = x === b; x.classList.toggle('active', on); x.setAttribute('aria-selected', String(on)); });
      qsa('[data-panel-body]', card).forEach((p) => { p.hidden = p.dataset.panelBody !== b.dataset.panel; });
      qsa('[data-viz]', card).forEach((v) => { if (!v.dataset.wired) { v.dataset.wired = '1'; wireTips(v); } });
    }));
    wrap.appendChild(card);
  }

  // O limite (o que era o Orçamento): uma linha; "Mudar" abre a folha do limite.
  if (cat !== ADJUST_CAT) {
    const avg = suggestedLimits(cur)[cat] || 0;
    wrap.appendChild(el(`
      <section class="an-limit" aria-label="Limite de ${escapeHtml(cat)}">
        <span class="an-limit__ico" aria-hidden="true">${iconTarget}</span>
        <span class="an-limit__body">
          <b>${limit ? `Limite: ${V(kzs(limit))}` : 'Sem limite'}</b>
          <small>${limit ? 'por mês' : 'só o dia a dia conta'}${avg ? ` · a tua média é ${V(kzs(avg))}` : ''}</small>
        </span>
        <button type="button" class="btn-soft an-limit__btn" data-action="bi-cat-plan" data-cat="${escapeHtml(cat)}">${limit ? 'Mudar' : 'Pôr limite'}</button>
      </section>`));
  }

  // Últimos movimentos.
  const txs = entries.filter((e) => e.src === 'tx').map((e) => e.rec).sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id));
  wrap.appendChild(el(`
    <section class="card an-txs" aria-label="Últimos movimentos">
      ${top('Últimos movimentos')}
      ${txs.length ? `<div class="an-txs__list">${txs.slice(0, 3).map((t) => txRowHtml(t, cat, today)).join('')}</div>` : `<p class="card-note">Nenhum gasto em ${lowY(mKey)}.</p>`}
      ${more(entries.length > 1 ? `Ver os ${entries.length} movimentos` : 'Ver em Movimentos', `data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}"`)}
    </section>`));
  qsa('[data-viz]', wrap).forEach((v) => { if (!v.closest('[hidden]')) { v.dataset.wired = '1'; wireTips(v); } });
}

/** O ⋮ da página da categoria: editar a categoria, mudar o limite, ver os movimentos. */
export function openCatMenu(cat) {
  const rec = STATE.categories.find((c) => c.type === 'expense' && c.name === cat);
  const mKey = UI.biMonth;
  const body = el(`
    <div class="more-menu" role="menu">
      ${rec ? `<button type="button" role="menuitem" class="more-menu__item" data-action="open-category-sheet" data-id="${rec.id}" data-from="page">${iconPencil}Editar categoria</button>` : ''}
      ${cat !== ADJUST_CAT ? `<button type="button" role="menuitem" class="more-menu__item" data-action="bi-cat-plan" data-cat="${escapeHtml(cat)}">${iconTarget}Mudar o limite</button>` : ''}
      <button type="button" role="menuitem" class="more-menu__item" data-action="bi-cat-tx" data-cat="${escapeHtml(cat)}" data-month="${mKey}" data-close-sheet>${iconList}Ver os movimentos</button>
    </div>`);
  openSheet(escapeHtml(cat), body);
}
const iconPencil = icon('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>');
const iconList = icon('<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>');

/* ----------------------- Um produto ----------------------- */
/* "Quanto gastei em pão?": o mês, quantas vezes e unidades, o preço de uma unidade, onde o compras (e quanto lá
   custa) e os 12 meses. As compras abrem em Movimentos (pesquisa pelo nome). */
function renderProduct(wrap, cat, mKey, today, first) {
  const cur = today.slice(0, 7);
  const p = productStats(UI.biProduct, mKey, today);
  const name = escapeHtml(p.name);
  const lowName = escapeHtml(p.name.toLowerCase());
  wrap.appendChild(el(monthPick(mKey, cur, first, p.count ? plural(p.count, 'compra', 'compras') : 'sem compras')));
  const chips = [
    p.qty ? plural(p.qty, 'unidade', 'unidades') : '',
    p.unit ? `${V(kzs(Math.round(p.unit)))} cada` : '',
    `em ${mKey.slice(0, 4)}: ${V(kzs(p.year))}`
  ].filter(Boolean);
  wrap.appendChild(el(`
    <section class="an-hero" aria-label="Quanto gastei em ${name}">
      <div class="an-hero__main">
        <div class="an-hero__text">
          <span class="an-hero__k">Gastaste em ${lowName}</span>
          <b class="an-hero__v">${V(kzs(p.month))}</b>
        </div>
        <span class="an-hero__ico" aria-hidden="true">${catDotHtml(cat, 'expense', '', p.name)}</span>
      </div>
      <div class="an-hero__chips">${chips.map((c) => `<span class="an-hero__chip">${c.replace(/^(<svg[\s\S]*?<\/svg>)?([\s\S]*)$/, (m, i = '', t) => `${i}<span>${t}</span>`)}</span>`).join('')}</div>
    </section>`));
  if (p.channels.some((c) => c.sub)) {
    const named = p.channels.filter((c) => c.sub);
    const cheap = named.length > 1 ? [...named].sort((a, b) => a.unit - b.unit)[0] : null;
    wrap.appendChild(el(`
      <section class="card an-what" aria-label="Onde compras ${name}">
        ${top(`Onde compras ${lowName}`, `em ${mKey.slice(0, 4)}`)}
        ${rankHtml(p.channels.map((c) => ({ name: c.sub || 'Sem sítio', value: c.value, muted: !c.sub, sub: `${V(formatNum(Math.round(c.unit)))} cada` })),
          cheap ? `Sai mais barato em ${escapeHtml(cheap.sub)}: ${V(formatKz(Math.round(cheap.unit)))} por unidade.` : '')}
      </section>`));
  }
  const hist = p.months;
  if (hist.some((h) => h.value > 0)) {
    wrap.appendChild(el(`
      <section class="card an-year" aria-label="Mês a mês">
        ${top('Mês a mês', `ao todo ${V(kzs(p.total))}`)}
        ${yearBarsHtml(hist, mKey, 0, cur)}
      </section>`));
  }
  const buys = p.buys.slice(0, 5);
  if (buys.length) {
    wrap.appendChild(el(`
      <section class="card an-txs" aria-label="As últimas compras">
        ${top('As últimas compras', plural(p.buys.length, 'compra', 'compras'))}
        <div class="an-txs__list">
          ${buys.map((b) => `
            <button type="button" class="list-item an-tx" data-action="open-tx-sheet" data-id="${escapeHtml(b.id)}">
              ${catDotHtml(cat, 'expense', '', b.sub || p.name)}
              <span class="list-item__body"><span class="list-item__title">${b.qty ? `${formatNum(b.qty)} × ${V(formatNum(Math.round(b.amount / b.qty)))}` : name}</span><span class="list-item__sub">${dayWord(b.date, today)}${b.sub ? ` · ${escapeHtml(b.sub)}` : ''}${b.with.length ? ` · com ${escapeHtml(listText(b.with.slice(0, 2)))}` : ''}</span></span>
              <b class="list-item__amount">${V(formatNum(b.amount))}</b>
            </button>`).join('')}
        </div>
        ${more(`Ver todas as compras de ${lowName}`, `data-action="tx-find" data-q="${escapeHtml(p.name)}"`)}
      </section>`));
  }
}
