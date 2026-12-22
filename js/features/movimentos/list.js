/* =========================================================
   features/movimentos/list.js — Movimentos: o extrato de todo o teu dinheiro (identidade "Noite elétrica").
   Todas as contas: resumo do mês (entrou / gastaste / sobra, gasto por dia, comparação com o mês anterior
     no mesmo dia), o que falta pagar, filtros numa linha e a lista por dia.
   Uma conta: o saldo agora, como andou no mês, "Conferir com o banco" e, em cada movimento, com quanto ficou.
   Pesquisa: responde "quanto gasto em…?" (total, média por mês, barras por mês) e lista por mês.
     Sem texto, mostra os teus habituais.
   Transferências, poupanças, kilapes e acertos aparecem a cinzento: mexem nas contas, mas não são gasto nem receita.
   ========================================================= */

import { accountBalance, accountById } from '../../core/balances.js';
import { currentMonthKey, dayMon, daysInMonth, mon3, monthName, todayISO } from '../../core/dates.js';
import { formatKz, formatKzShort, formatNum, kzShort } from '../../core/format.js';
import {
  accountSeries, balanceOn, ENTRY_TYPES, filterCount, inMonth, ledger, matchFilter, paceVsLastMonth, periodRange, totals, withBalance
} from '../../core/ledger.js';
import { STATE, UI } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { iconCheck, iconChevronLeft, iconChevronRight, iconFilter } from '../../shared/icons.js';
import { accountDotHtml } from '../../shared/marks.js';
import { money, monthAnswer, monthEmptyText, more, plural } from '../../shared/text.js';
import { monthLineSvg, wireTips } from '../../shared/viz.js';
import { emptyArtHtml } from '../../shared/widgets.js';
import { groupsHtml, monthHead, moreButton } from './entries.js';
import { renderSearch } from './search.js';

/* ----------------------- Cabeçalho do mês ----------------------- */
/** ‹ Dezembro › com uma linha por baixo (a resposta do mês, ou o que entrou e saiu numa conta). */
function monthNav(mKey, sub) {
  return `
    <div class="mv-nav">
      <button type="button" class="icon-btn" data-action="tx-month-prev" aria-label="Mês anterior">${iconChevronLeft}</button>
      <div class="mv-nav__label"><b>${monthHead(mKey)}</b>${sub ? `<span>${sub}</span>` : ''}</div>
      <button type="button" class="icon-btn" data-action="tx-month-next" aria-label="Mês seguinte">${iconChevronRight}</button>
    </div>`;
}

/* ----------------------- Todas as contas: resumo do mês ----------------------- */
/** "Até dia 16 gastaste Kz 106.700 mais do que em novembro no mesmo dia." ('' se não há com que comparar) */
export function paceText(entries, mKey) {
  const p = paceVsLastMonth(entries, mKey);
  if (!p || (!p.now && !p.prev)) return '';
  const prev = monthName(p.prevKey).toLowerCase();
  const lead = p.partial ? `Até dia ${p.day} gastaste` : `Em ${monthName(mKey).toLowerCase()} gastaste`;
  const same = p.partial ? ' no mesmo dia' : '';
  return Math.abs(p.diff) < 1
    ? `${lead} o mesmo que em ${prev}${same}.`
    : `${lead} <b>${formatKz(Math.abs(p.diff))} ${p.diff < 0 ? 'menos' : 'mais'}</b> do que em ${prev}${same}.`;
}

/** Totais do mês até hoje (no mês atual) e, à parte, o que já está registado para depois de hoje. */
function monthSplit(entries, mKey) {
  const month = inMonth(entries, mKey);
  if (mKey !== currentMonthKey()) return { t: totals(month), later: null };
  const today = todayISO();
  const later = totals(month.filter((e) => e.date > today));
  return { t: totals(month.filter((e) => e.date <= today)), later: later.count ? later : null };
}

function laterText(later, cash) {
  if (!later) return '';
  const inn = cash ? later.cashIn : later.in, out = cash ? later.cashOut : later.out;
  const bits = [inn ? `entra <b>${money(formatKz(inn))}</b>` : '', out ? `sai <b>${money(formatKz(out))}</b>` : ''].filter(Boolean);
  return bits.length ? `Depois de hoje, já registado: ${bits.join(' e ')}.` : '';
}

/** Uma barra do resumo: "Entrou ███████ 785 mil". `max` é o maior dos dois, para se compararem à vista. */
const flowBar = (label, value, max, color) => `
  <div class="mv-flow">
    <span>${label}</span>
    <div class="bar" aria-hidden="true"><i style="--w:${max ? Math.round((value / max) * 100) : 0}%;--tc:var(${color})"></i></div>
    <b>${money(kzShort(value))}</b>
  </div>`;

/** O mês numa faixa: ‹ Dezembro › com a resposta ("Sobram Kz 304 mil."), o que entrou e saiu em barras, e o gasto por dia num toque. */
function summaryCard(entries, mKey) {
  const { t, later } = monthSplit(entries, mKey);
  const cur = mKey === currentMonthKey(), future = mKey > currentMonthKey();
  const net = t.in - t.out;
  const when = future ? 'future' : cur ? 'now' : 'past';
  const any = t.in || t.out;
  const a = !any ? monthEmptyText(when) : monthAnswer(net, `<b>${money(formatKzShort(Math.abs(net)))}</b>`, when);
  const max = Math.max(t.in, t.out);
  const note = laterText(later, false);
  return `
    <section class="card mv-month" aria-label="Resumo do mês">
      ${monthNav(mKey, a)}
      ${any ? `<div class="mv-flows"${cur ? ' title="Até hoje"' : ''}>${flowBar('Entrou', t.in, max, '--p-in')}${flowBar('Saiu', t.out, max, '--p-out')}</div>` : ''}
      ${note ? `<p class="mv-later">${note}</p>` : ''}
      ${t.spend > 0 ? more('Quanto gastaste por dia?', 'data-action="tx-daily"') : ''}
    </section>`;
}

/* ----------------------- Uma conta ----------------------- */
const CHECK_LABEL = { bank: 'Conferir com o banco', wallet: 'Conferir com a carteira digital', cash: 'Contar e conferir' };

/** A conta escolhida: o saldo de hoje em grande, como andou no mês (linha), e "Conferir". */
function accountCard(acc, entries, mKey, showMonth) {
  const today = todayISO();
  const bal = balanceOn(acc.id, today, entries);
  const ahead = entries.filter((e) => e.date > today);
  let month = '';
  if (showMonth) {
    const { t } = monthSplit(entries, mKey);
    const cur = mKey === currentMonthKey();
    const line = mKey <= currentMonthKey()
      ? monthLineSvg(accountSeries(acc.id, mKey), daysInMonth(mKey), null, { height: 64, ink: 'var(--accent-line)', ring: 'var(--surface)', label: `Saldo de ${escapeHtml(acc.name)} ao longo de ${monthName(mKey).toLowerCase()}` })
      : null;
    const flow = `entrou <b>${money(`+${formatNum(t.cashIn)}`)}</b> · saiu <b>${money(`${t.cashOut ? '−' : ''}${formatNum(t.cashOut)}`)}</b>`;
    const end = cur ? 'hoje' : `${daysInMonth(mKey)} ${mon3(mKey)}`;
    const endAt = cur && line ? Math.min(100, Math.max(12, line.todayPct)) : 100;
    month = `
      ${monthNav(mKey, flow)}
      ${line ? `<div class="mv-line">${line.svg}</div>
        <div class="mv-axis"><span>1 ${mon3(mKey)}</span><span class="mv-axis__end" style="--at:${endAt}%">${end}</span></div>` : ''}`;
  }
  return `
    <section class="card mv-acc" aria-label="${escapeHtml(acc.name)}">
      <div class="mv-acc__top">${accountDotHtml(acc, 'sm')}<span class="mv-acc__name">${escapeHtml(acc.name)} · saldo hoje</span>${acc.checkedAt ? `<span class="badge mv-badge">${iconCheck}conferido a ${dayMon(acc.checkedAt)}</span>` : ''}</div>
      <p class="mv-acc__bal${bal < 0 ? ' neg' : ''}"><span class="cur">Kz</span>${money(`${bal < 0 ? '−' : ''}${formatNum(Math.abs(bal))}`)}</p>
      ${ahead.length ? `<p class="mv-later">Com o que já registaste para depois de hoje, fica com <b>${money(formatKz(accountBalance(acc.id)))}</b>.</p>` : ''}
      ${month}
      <button type="button" class="btn btn-block mv-acc__check" data-action="tx-check" data-id="${acc.id}">${iconCheck}${CHECK_LABEL[acc.type] || CHECK_LABEL.bank}</button>
    </section>`;
}

/* ----------------------- Contas e filtros ----------------------- */
function accountChips() {
  if (STATE.accounts.length < 2) return '';
  const chip = (id, label, dot) => `<button type="button" class="chip${(UI.txAccount || '') === id ? ' active' : ''}" data-action="tx-account" data-id="${id}" aria-pressed="${(UI.txAccount || '') === id}">${dot}${label}</button>`;
  return `<div class="hscroll mv-chips" role="toolbar" aria-label="Contas">${chip('', 'Todas', '')}${STATE.accounts.map((a) => chip(a.id, escapeHtml(a.name), accountDotHtml(a))).join('')}</div>`;
}

const QUICK_TYPES = ['expense', 'income', 'transfer', 'people'];

function filterRow(f) {
  const n = filterCount(f);
  const quick = QUICK_TYPES.filter((k) => k !== 'transfer' || STATE.accounts.length > 1);
  return `
    <div class="hscroll mv-chips" role="toolbar" aria-label="Filtros">
      <button type="button" class="chip${n ? ' active' : ''}" data-action="tx-filters">${iconFilter}Filtros${n ? ` · ${n}` : ''}</button>
      ${quick.map((k) => `<button type="button" class="chip${f.types.includes(k) ? ' active' : ''}" data-action="tx-quick" data-type="${k}" aria-pressed="${f.types.includes(k)}">${ENTRY_TYPES[k]}</button>`).join('')}
    </div>`;
}

function periodLabel(f, mKey) {
  if (f.period === '3m') return 'Últimos 3 meses';
  if (f.period === 'year') return 'Este ano';
  if (f.period === 'custom' && f.from && f.to) { const r = periodRange(f, mKey); return `${dayMon(r.from)} a ${dayMon(r.to)}`; }
  return monthHead(mKey);
}

/** Os totais de uma lista até hoje (o que está registado para depois ainda não saiu); se for toda de depois, os de lá. */
export function totalsSoFar(list) {
  const now = list.filter((e) => e.date <= todayISO());
  return { ...totals(now.length ? now : list), count: list.length };
}

function resultsBar(list, f, mKey) {
  const t = totalsSoFar(list);
  const bits = [plural(t.count, 'movimento', 'movimentos'), t.out ? `saiu <b>${money(formatKz(t.out))}</b>` : '', t.in ? `entrou <b>${money(formatKz(t.in))}</b>` : ''].filter(Boolean);
  return `
    <div class="mv-res" aria-live="polite">
      <p><b>${periodLabel(f, mKey)}</b> · ${bits.join(' · ')}</p>
      <button type="button" class="mv-res__clear" data-action="tx-clear-filters">Limpar</button>
    </div>`;
}

/* ----------------------- Ecrã ----------------------- */
export function renderTransactions(main) {
  if (UI.txSearch) { renderSearch(main); return; }
  if (UI.txAccount && !accountById(UI.txAccount)) UI.txAccount = null;
  const accId = UI.txAccount;
  const f = UI.txFilter;
  const mKey = UI.txMonth;
  const all = accId ? withBalance(ledger(accId), accId) : ledger();
  const wrap = el('<div class="stack mv"></div>');
  main.appendChild(wrap);

  if (!STATE.transactions.length && !all.length) {
    wrap.innerHTML = `<div class="empty card" data-first-use>${emptyArtHtml('receipt')}<p class="display">Ainda sem movimentos</p><p>Regista o que gastas e o que recebes; o resto o app faz.</p><button type="button" class="btn btn-accent" data-action="open-tx-sheet">Registar o primeiro</button></div>`;
    return;
  }

  const range = periodRange(f, mKey);
  const list = all.filter((e) => e.date >= range.from && e.date <= range.to && matchFilter(e, f));
  const filtered = filterCount(f) > 0;
  let html = accountChips();
  if (accId) html += accountCard(accountById(accId), all, mKey, f.period === 'month');
  else if (f.period === 'month') html += summaryCard(all, mKey);
  html += filterRow(f);
  if (filtered) html += resultsBar(list, f, mKey);

  if (!list.length) {
    html += `<div class="empty card">${emptyArtHtml(filtered ? 'search' : 'receipt')}<p class="display">Nada por aqui</p><p>${filtered
      ? 'Nenhum movimento com estes filtros.'
      : `Ainda não há movimentos em ${monthName(mKey).toLowerCase()}${accId ? ' nesta conta' : ''}.`}</p></div>`;
  } else {
    const shown = list.slice(0, UI.txLimit);
    html += groupsHtml(shown, accId) + moreButton(list.length);
    if (accId) html += '<p class="mv-foot">O <b>fica</b> é o saldo depois de cada movimento. Compara-o com o extrato: a primeira linha diferente mostra onde está a diferença.</p>';
    else if (shown.some((e) => e.src !== 'tx')) html += '<p class="mv-foot">Os valores a cinzento mexem nas contas mas não são gastos: dinheiro entre contas, guardado ou emprestado.</p>';
  }
  wrap.innerHTML = html;
  qsa('[data-viz]', wrap).forEach(wireTips);
}
