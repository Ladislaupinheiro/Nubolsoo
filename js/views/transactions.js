/* =========================================================
   views/transactions.js — Movimentos: o extrato de todo o teu dinheiro (identidade "Noite elétrica").
   Todas as contas: resumo do mês (entrou / gastaste / sobra, gasto por dia, comparação com o mês anterior
     no mesmo dia), o que falta pagar, filtros numa linha e a lista por dia.
   Uma conta: o saldo agora, como andou no mês, "Conferir com o banco" e, em cada movimento, com quanto ficou.
   Pesquisa: responde "quanto gasto em…?" (total, média por mês, barras por mês) e lista por mês.
     Sem texto, mostra os teus habituais.
   Transferências, poupanças, kilapes e acertos aparecem a cinzento: mexem nas contas, mas não são gasto nem receita.
   ========================================================= */

import { catIconSvg } from '../core/cat-icons.js';
import { tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountBalance, accountById, catList, catSubs } from '../core/finance-selectors.js';
import { currentMonthKey, daysInMonth, formatKz, formatKzCompact, formatKzShort, formatNum, localISO, todayISO } from '../core/format.js';
import { iconCheck, iconChevronLeft, iconChevronRight, iconFilter, iconSwap } from '../core/icons.js';
import {
  ENTRY_TYPES, accountSeries, balanceOn, barScale, dailySpend, filterCount, habits, inMonth, ledger, matchFilter, norm,
  paceVsLastMonth, periodRange, searchLedger, searchSummary, subKey, totals, withBalance
} from '../core/ledger.js';
import { personById, shortName } from '../core/people.js';
import { potById } from '../core/savings.js';
import { STATE, UI, emptyFilter } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { catDotHtml, emptyArtHtml, subIconHtml } from '../ui/widgets.js';
import { monthLineSvg, wireTips } from '../ui/viz.js';
import { accountDotHtml } from './accounts.js';
import { personAvatarHtml } from './people.js';
import { catOrder, limitChips } from './form-parts.js';
import { plural, more, monthName, mon3, monthAnswer, monthEmptyText } from '../ui/text.js';

const short = (iso) => `${Number(iso.slice(8, 10))} ${mon3(iso)}`;
const pad = (n) => String(n).padStart(2, '0');
const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];

function dayLabel(iso) {
  const today = todayISO();
  if (iso === today) return 'Hoje';
  if (iso === localISO(new Date(Date.now() - 864e5))) return 'Ontem';
  const [y, m, d] = iso.split('-').map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${mon3(iso)}${String(y) !== today.slice(0, 4) ? ` ${y}` : ''}`;
}
/** Um montante que "Esconder valores" desfoca. */
const money = (html) => `<span class="v">${html}</span>`;
/** "785 mil" (ou "785.000", conforme a preferência), sem o "Kz": para os números do resumo. */
const kzShort = (n) => formatKzShort(n).replace('Kz ', '');
const monthHead = (k) =>`${monthName(k)}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}`;
/** "março" ou "março de 2025" (quando não é deste ano). */
const monthSince = (k) => `${monthName(k).toLowerCase()}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` de ${k.slice(0, 4)}` : ''}`;

/* ----------------------- Uma linha do extrato ----------------------- */
/** O que fica a cinzento por baixo do valor: porque é que não é gasto nem receita. */
const NEUTRAL_NOTE = { transfer: 'entre contas', save: 'guardado', withdraw: 'retirado', lend: 'vai voltar', borrow: 'a devolver', receive: 'devolvido', pay: 'devolveste' };

/** Ícone, título, detalhe e ação de uma entrada (texto simples: escapa-se ao desenhar). */
function entryView(e, accountId) {
  const r = e.rec;
  const multi = !accountId && STATE.accounts.length > 1;
  const accName = (id) => (accountById(id) || {}).name || 'Conta';
  if (e.src === 'tx') {
    const who = r.personId ? personById(r.personId) : null;
    const adjust = e.kind === 'adjust';
    // Sem descrição, o título é a subcategoria (ou a categoria); com descrição, a linha diz "Categoria › Sub".
    const where = r.description ? (r.sub ? `${r.category} › ${r.sub}` : r.category) : r.sub ? r.category : '';
    return {
      icon: catDotHtml(r.category, r.type, '', r.sub),
      title: adjust ? 'Acerto de saldo' : r.description || r.sub || r.category,
      sub: [adjust ? '' : where, who ? `${r.type === 'income' ? 'de' : 'para'} ${shortName(who.name)}` : '', r.note,
        r.offBook ? 'antes do app' : multi && r.accountId ? accName(r.accountId) : '', STATE.recurring.some((x) => x.id === r.recurringId) ? '↻ repete-se' : ''],
      action: 'open-tx-sheet'
    };
  }
  if (e.src === 'transfer') {
    // Com nota, a nota é o título ("Levantamento no ATM") e o caminho passa para baixo.
    const path = !accountId ? `${accName(r.fromId)} → ${accName(r.toId)}` : e.cash > 0 ? `De ${accName(r.fromId)}` : `Para ${accName(r.toId)}`;
    return {
      icon: `<div class="cat-dot mv-ic" aria-hidden="true">${iconSwap}</div>`,
      title: r.note || path,
      sub: [r.note ? path : ''],
      action: 'open-transfer'
    };
  }
  if (e.src === 'move') {
    const pot = potById(r.potId);
    const name = pot ? pot.name : 'uma aplicação';
    return {
      icon: `<div class="cat-dot" style="${tintStyle(pot && pot.color)}">${catIconSvg('piggy')}</div>`,
      title: r.kind === 'value' ? (r.amount >= 0 ? `Rendeu em ${name}` : `${name} perdeu valor`) : e.kind === 'save' ? `Guardaste em ${name}` : `Tiraste de ${name}`,
      sub: ['Futuro', r.note, multi ? accName(r.accountId) : ''],
      action: 'edit-pot-move'
    };
  }
  const p = personById(r.personId);
  const n = p ? shortName(p.name) : 'alguém';
  const titles = { lend: `Emprestaste a ${n}`, borrow: `${n} emprestou-te`, receive: `${n} pagou-te`, pay: `Pagaste a ${n}` };
  return {
    icon: p ? personAvatarHtml(p) : `<div class="cat-dot mv-ic">${catIconSvg('users')}</div>`,
    title: titles[e.kind],
    sub: ['Kilape', r.note, multi ? accName(r.accountId) : ''],
    action: 'edit-kilape-entry'
  };
}

/** Escapa o texto e marca as palavras da pesquisa, sem ligar a acentos nem a maiúsculas ("taxi" marca "Táxi"). */
function markHtml(text, q) {
  const chars = [...String(text)];
  const words = q ? norm(q).split(/\s+/).filter(Boolean) : [];
  if (!words.length) return escapeHtml(chars.join(''));
  // Texto normalizado, letra a letra, com a posição de cada letra no original.
  let flat = '';
  const at = [];
  chars.forEach((ch, i) => { for (const n of norm(ch)) { flat += n; at.push(i); } });
  const on = chars.map(() => false);
  words.forEach((w) => {
    for (let k = flat.indexOf(w); k >= 0; k = flat.indexOf(w, k + w.length)) for (let j = k; j < k + w.length; j++) on[at[j]] = true;
  });
  let html = '';
  let run = '';
  chars.forEach((ch, i) => {
    run += ch;
    if (i === chars.length - 1 || on[i + 1] !== on[i]) { html += on[i] ? `<mark>${escapeHtml(run)}</mark>` : escapeHtml(run); run = ''; }
  });
  return html;
}

/** `withDate`: na lista por mês (pesquisa) cada linha diz o dia. `q`: as palavras pesquisadas ficam marcadas.
    O valor fica sozinho à direita; o que explica um valor a cinzento ("entre contas", "fica 152.300") vai para a linha de baixo. */
function entryRow(e, accountId, withDate = false, q = '') {
  const v = entryView(e, accountId);
  const amt = (text, cls = '') => `<span class="list-item__amount mv-amt${cls}">${money(text)}</span>`;
  let amount, tail = '';
  if (accountId) {
    // Numa conta: o efeito no saldo e com quanto a conta ficou (para comparar com o extrato). ✓ = dia já conferido.
    const acc = accountById(accountId);
    const ok = acc && acc.checkedAt && e.date <= acc.checkedAt ? `<i class="mv-ok" aria-label="conferido">${iconCheck}</i>` : '';
    if (e.cash === 0) { amount = amt(formatNum(e.amount), ' mv-amt--muted'); tail = 'não mexeu no saldo'; }
    else { amount = amt(`${e.cash > 0 ? '+' : '−'}${formatNum(Math.abs(e.cash))}`, e.cash > 0 ? ' pos' : ''); tail = `${ok}fica ${money(formatNum(e.after))}`; }
  } else if (e.kind === 'adjust') {
    // Um acerto mexe no saldo, mas não é gasto nem receita: fica a cinzento, como as transferências.
    amount = amt(`${e.cash > 0 ? '+' : '−'}${formatNum(e.amount)}`, ' mv-amt--muted');
    tail = 'acerto do saldo';
  } else if (e.src === 'tx' && !e.pillar) {
    // O apoio de antes do app e o kilape perdoado: ficam à vista, mas não saiu nada das contas.
    amount = amt(formatNum(e.amount), ' mv-amt--muted');
    tail = 'não mexeu no saldo';
  } else if (e.src === 'tx') {
    amount = amt(`${e.income ? '+' : '−'}${formatNum(e.amount)}`, e.income ? ' pos' : '');
  } else {
    amount = amt(formatNum(e.amount), ' mv-amt--muted');
    tail = NEUTRAL_NOTE[e.kind];
  }
  const sub = [...[withDate ? short(e.date) : '', ...v.sub].filter(Boolean).map((s) => markHtml(s, q)), tail].filter(Boolean).join(' · ');
  return `
    <div class="list-item" role="button" tabindex="0" data-action="${v.action}" data-id="${e.id}">
      ${v.icon}
      <div class="list-item__body">
        <div class="list-item__title">${markHtml(v.title, q)}</div>
        ${sub ? `<div class="list-item__sub">${sub}</div>` : ''}
      </div>
      ${amount}
    </div>`;
}


/** O saldo de um dia: o que entrou menos o que saiu ("−6.300"); o que só muda de sítio não conta. */
const dayNet = (items) => {
  const t = totals(items);
  if (!t.in && !t.out) return '';
  const net = t.in - t.out;
  return money(`${net > 0 ? '+' : net < 0 ? '−' : ''}${formatNum(Math.abs(net))}`);
};
/** Na pesquisa (por mês): quantas vezes, o que entrou e o que saiu. */
const monthTotals = (items) => {
  const t = totals(items);
  return [String(items.length), t.in ? `+${money(formatNum(t.in))}` : '', t.out ? `saiu ${money(formatNum(t.out))}` : ''].filter(Boolean).join(' · ');
};

/** Lista agrupada por dia (ou por mês, na pesquisa). As entradas já vêm da mais recente para a mais antiga. */
function groupsHtml(entries, accountId, byMonth = false, q = '') {
  const groups = [];
  entries.forEach((e) => {
    const k = byMonth ? e.date.slice(0, 7) : e.date;
    const g = groups[groups.length - 1];
    if (g && g.k === k) g.items.push(e); else groups.push({ k, items: [e] });
  });
  return groups.map((g) => {
    const right = accountId ? `fim do dia ${money(formatNum(g.items[0].after))}` : byMonth ? monthTotals(g.items) : dayNet(g.items);
    const later = !byMonth && g.k > todayISO() ? ' · agendado' : '';
    return `<section class="mv-day"${byMonth ? '' : ` data-day="${g.k}"`}><div class="day-head"><span>${byMonth ? monthHead(g.k) : dayLabel(g.k)}${later}</span><span>${right}</span></div>
      <div class="card day-group">${g.items.map((e) => entryRow(e, accountId, byMonth, q)).join('')}</div></section>`;
  }).join('');
}

function moreButton(total) {
  const rest = total - UI.txLimit;
  return rest > 0 ? `<button type="button" class="btn btn-block mv-more" data-action="tx-more">Ver mais ${Math.min(80, rest)}</button>` : '';
}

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
function paceText(entries, mKey) {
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

/* ----------------------- Quanto gastaste por dia (folha) ----------------------- */
const WD_SHORT = ['S', 'T', 'Q', 'Q', 'S', 'S', 'D']; // a semana começa à segunda
/** O valor dentro do quadrado do dia, para caber em ~40 px: 800 · 1,5 mil · 19 mil · 233 mil · 1,2 M (o exato vem no detalhe). */
function valueShort(v) {
  const k = v / 1000;
  if (k < 1) return String(Math.round(v));
  const r = k < 10 ? Math.round(k * 10) / 10 : Math.round(k);
  if (r < 1000) return String(r).replace('.', ',') + ' mil';
  return formatKzCompact(v).replace('Kz ', '');
}

/** O nível de cor de um dia (0 = nada; 4 = o mais alto, ou acima da escala, como a renda). */
const dayLevel = (v, cap) => (v <= 0 ? 0 : v > cap ? 4 : Math.max(1, Math.min(4, Math.ceil((v / cap) * 4))));

/** O mês num calendário: cada dia é um quadrado para tocar, com o valor escrito e a cor do quanto gastaste. */
function dailyCalendar(days, mKey, sel) {
  const { cap } = barScale(days);
  const today = todayISO();
  const lead = (new Date(Number(mKey.slice(0, 4)), Number(mKey.slice(5, 7)) - 1, 1).getDay() + 6) % 7;
  const cells = days.map((v, i) => {
    const iso = `${mKey}-${pad(i + 1)}`;
    const future = iso > today;
    const isToday = iso === today;
    const label = `${i + 1} ${monthName(mKey).toLowerCase()}: ${future ? 'ainda não chegou' : v ? `gastaste ${formatKz(v)}` : 'nada gasto'}`;
    return `<button type="button" class="dd-day${isToday ? ' is-today' : ''}${future ? ' is-future' : ''}" data-dd="${i + 1}" data-lvl="${future ? 0 : dayLevel(v, cap)}"
      aria-pressed="${sel === i + 1}" aria-label="${label}"${future ? ' disabled' : ''}>
      <span class="dd-day__n">${isToday ? 'hoje' : i + 1}</span>${!future && v ? `<span class="dd-day__v v">${valueShort(v)}</span>` : ''}
    </button>`;
  }).join('');
  return `
    <div class="dd-cal" role="group" aria-label="Gasto de cada dia de ${monthName(mKey).toLowerCase()}">
      ${WD_SHORT.map((d) => `<span class="dd-wd" aria-hidden="true">${d}</span>`).join('')}
      ${'<span aria-hidden="true"></span>'.repeat(lead)}${cells}
    </div>`;
}

/** O que gastaste num dia: o total e cada gasto, com "Ver este dia na lista". */
function dayDetail(entries, mKey, d, days) {
  const iso = `${mKey}-${pad(d)}`;
  const spends = entries.filter((e) => e.date === iso && e.spend).sort((a, b) => b.spend - a.spend);
  const name = iso === todayISO() ? 'Hoje' : `${WEEKDAYS[new Date(`${iso}T12:00:00`).getDay()]}, ${d} ${mon3(mKey)}`;
  const shown = spends.slice(0, 5);
  return `
    <div class="dd-detail__head"><b>${name}</b><b class="v">${formatKz(days[d - 1] || 0)}</b></div>
    ${spends.length ? shown.map((e) => {
    const r = e.rec;
    const title = r.description || r.sub || r.category;
    return `<div class="dd-row">${catDotHtml(r.category, r.type, 'sm', r.sub)}<span class="dd-row__body"><b>${escapeHtml(title)}</b><span>${escapeHtml(r.description ? r.category : r.sub ? r.category : '')}</span></span><b class="v">${formatNum(e.spend)}</b></div>`;
  }).join('') + (spends.length > shown.length ? `<p class="dd-more">e mais ${plural(spends.length - shown.length, 'gasto', 'gastos')}</p>` : '')
    + `<button type="button" class="dd-go" data-dd-go="${iso}">Ver este dia na lista${iconChevronRight}</button>`
    : '<p class="dd-none">Não gastaste nada neste dia.</p>'}`;
}

/** O gasto por dia (folha): o total e a média, a comparação com o mês anterior, o calendário e o dia escolhido. */
export function openDailySheet() {
  const mKey = UI.txMonth;
  const all = ledger();
  const days = dailySpend(all, mKey);
  const cur = mKey === currentMonthKey();
  const upto = cur ? Number(todayISO().slice(8, 10)) : days.length;
  const total = days.slice(0, upto).reduce((s, v) => s + v, 0);
  const avg = upto ? total / upto : 0;
  // Começa no dia de hoje; num mês passado, no dia em que mais gastaste.
  const maxV = Math.max(...days);
  let sel = cur ? upto : days.indexOf(maxV) + 1;
  const { broken } = barScale(days);
  const cut = broken.map((i) => {
    const iso = `${mKey}-${pad(i + 1)}`;
    const big = all.filter((e) => e.date === iso && e.spend).sort((a, b) => b.spend - a.spend)[0];
    const what = big ? big.rec.description || big.rec.sub || big.rec.category : '';
    return `dia ${i + 1}${what ? `, ${escapeHtml(what.toLowerCase())}` : ''} (${money(formatKz(days[i]))})`;
  });
  const pace = paceText(all, mKey);
  const body = el(`
    <div class="stack dd">
      <div class="dd-sum">
        <b class="dd-sum__total v"><small>Kz</small> ${formatKzShort(total).replace('Kz ', '')}</b>
        <span class="dd-sum__avg">${cur ? `em ${plural(upto, 'dia', 'dias')}` : `em ${monthName(mKey).toLowerCase()}`} · <b class="v">${kzShort(avg)} por dia</b>, em média</span>
        ${pace ? `<span class="dd-sum__pace">${pace}</span>` : ''}
      </div>
      ${dailyCalendar(days, mKey, sel)}
      <div class="dd-legend"><span class="dd-legend__scale" aria-hidden="true">Menos<i data-lvl="0"></i><i data-lvl="1"></i><i data-lvl="2"></i><i data-lvl="3"></i><i data-lvl="4"></i>Mais</span></div>
      ${cut.length ? `<p class="dd-cut">Acima da escala: ${cut.join('; ')}.</p>` : ''}
      <section class="dd-detail" aria-live="polite">${dayDetail(all, mKey, sel, days)}</section>
    </div>`);
  openSheet('Quanto gastaste por dia?', body);
  const detail = qs('.dd-detail', body);
  body.addEventListener('click', (e) => {
    const day = e.target.closest('[data-dd]');
    if (day && !day.disabled) {
      sel = Number(day.dataset.dd);
      qsa('[data-dd]', body).forEach((b) => b.setAttribute('aria-pressed', String(b === day)));
      detail.innerHTML = dayDetail(all, mKey, sel, days);
      return;
    }
    const go = e.target.closest('[data-dd-go]');
    if (go) showDayInList(go.dataset.ddGo);
  });
}

/** Fecha a folha e leva a lista até esse dia (mostra mais movimentos se for preciso). */
function showDayInList(iso) {
  closeSheet();
  const find = () => qs(`.mv-day[data-day="${iso}"]`);
  if (!find()) { UI.txLimit = Math.max(UI.txLimit, 2000); render(); }
  const sec = find();
  if (!sec) return;
  sec.scrollIntoView({ block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  sec.classList.add('is-flash');
  setTimeout(() => sec.classList.remove('is-flash'), 1600);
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
      <div class="mv-acc__top">${accountDotHtml(acc, 'sm')}<span class="mv-acc__name">${escapeHtml(acc.name)} · saldo hoje</span>${acc.checkedAt ? `<span class="badge mv-badge">${iconCheck}conferido a ${short(acc.checkedAt)}</span>` : ''}</div>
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
  if (f.period === 'custom' && f.from && f.to) { const r = periodRange(f, mKey); return `${short(r.from)} a ${short(r.to)}`; }
  return monthHead(mKey);
}

/** Os totais de uma lista até hoje (o que está registado para depois ainda não saiu); se for toda de depois, os de lá. */
function totalsSoFar(list) {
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

/* ----------------------- Pesquisa: quanto gasto em…? ----------------------- */
const SEARCH_FROM = [['all', 'Sempre'], ['year', 'Este ano'], ['month', 'Este mês']];

function answerCard(q, s) {
  const Q = escapeHtml(q);
  const cur = currentMonthKey();
  const title = s.measure === 'spend' ? `Quanto gastas em “${Q}”?` : `Quanto recebes de “${Q}”?`;
  const avg = s.months > 1 ? ` · em média <b>${money(formatKz(s.perMonth))}</b> por mês` : '';
  let chart = '';
  if (s.bars.length >= 2) {
    const max = Math.max(...s.bars.map((b) => b.value)) || 1;
    const now = s.bars.find((b) => b.key === cur);
    const aria = `${s.measure === 'spend' ? 'Gasto' : 'Recebido'} por mês. O mês mais alto foi ${monthName(s.top.key).toLowerCase()}, com ${formatKz(s.top.value)}.`;
    chart = `
      <div class="viz mv-mbars" data-viz role="img" aria-label="${aria}">
        ${s.bars.map((b) => `<i class="mv-mbar${b.key === s.top.key ? ' is-top' : ''}${b.key === cur ? ' is-now' : ''}" style="height:${Math.max(3, Math.round((b.value / max) * 64))}px" data-tip="${monthHead(b.key)}: ${formatKz(b.value)}"></i>`).join('')}
      </div>
      <div class="mv-mlabels">${s.bars.map((b) => `<span${b.key === cur ? ' class="is-now"' : ''}>${mon3(b.key)}</span>`).join('')}</div>
      <p class="mv-note"><span>${s.top.key === cur ? `Este mês é o mais alto, com <b>${money(formatKz(s.top.value))}</b>.`
        : `O mês mais alto foi ${monthName(s.top.key).toLowerCase()}, com <b>${money(formatKz(s.top.value))}</b>.${now ? ` ${monthName(cur)} vai em <b>${money(formatKz(now.value))}</b>.` : ''}`}</span></p>`;
  }
  return `
    <section class="card mv-ans" aria-label="Resumo da pesquisa">
      <h2 class="mv-ans__q">${title}</h2>
      <p class="mv-ans__total"><span class="cur">Kz</span>${money(formatNum(s.total))}</p>
      <p class="mv-ans__sub">${plural(s.count, 'vez', 'vezes')} desde ${monthSince(s.first.slice(0, 7))}${avg}</p>
      ${chart}
    </section>`;
}

function suggestionsHtml() {
  const tips = [...new Set(habits('expense').map((h) => h.description))].slice(0, 6);
  return `
    <div class="mv-hint">
      <p>Procura pela descrição, produto, categoria, subcategoria, nota, pessoa, conta ou valor, em todos os meses.</p>
      ${tips.length ? `<h3 class="mv-hint__h">Os teus habituais</h3><div class="chip-group">${tips.map((d) => `<button type="button" class="chip" data-q="${escapeHtml(d)}">${escapeHtml(d)}</button>`).join('')}</div>` : ''}
    </div>`;
}

function renderSearch(main) {
  const wrap = el(`
    <div class="stack mv">
      <div class="searchbar"><input type="search" id="txSearch" class="input" placeholder="Táxi, pão, renda, o nome de alguém…" value="${escapeHtml(UI.txQuery)}" autocomplete="off" enterkeyhint="search" aria-label="Pesquisar movimentos"></div>
      <div class="chip-group" id="mvFrom">${SEARCH_FROM.map(([k, l]) => `<button type="button" class="chip${UI.txSearchFrom === k ? ' active' : ''}" data-from="${k}" aria-pressed="${UI.txSearchFrom === k}">${l}</button>`).join('')}</div>
      <div class="stack" id="mvOut"></div>
    </div>`);
  const out = qs('#mvOut', wrap);
  const input = qs('#txSearch', wrap);
  // Só os resultados são refeitos ao escrever: o campo mantém o foco e o teclado aberto.
  const fill = () => {
    const today = todayISO();
    const from = UI.txSearchFrom === 'year' ? `${today.slice(0, 4)}-01-01` : UI.txSearchFrom === 'month' ? `${today.slice(0, 7)}-01` : '';
    const q = UI.txQuery.trim();
    if (!q) { out.innerHTML = suggestionsHtml(); return; }
    const res = searchLedger(q, from);
    if (!res.length) {
      out.innerHTML = `<div class="empty card">${emptyArtHtml('search')}<p class="display">Nada encontrado</p><p>Nenhum movimento com “${escapeHtml(q)}”${from ? ' neste período' : ''}.</p></div>`;
      return;
    }
    const s = searchSummary(res);
    out.innerHTML = (s ? answerCard(q, s) : '') + groupsHtml(res.slice(0, UI.txLimit), null, true, q) + moreButton(res.length);
    qsa('[data-viz]', out).forEach(wireTips);
  };
  input.addEventListener('input', () => { UI.txQuery = input.value; UI.txLimit = 80; fill(); });
  qsa('#mvFrom .chip', wrap).forEach((c) => c.addEventListener('click', () => {
    UI.txSearchFrom = c.dataset.from;
    qsa('#mvFrom .chip', wrap).forEach((x) => { x.classList.toggle('active', x === c); x.setAttribute('aria-pressed', x === c); });
    fill();
  }));
  out.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    input.value = b.dataset.q;
    UI.txQuery = b.dataset.q;
    fill();
  });
  main.appendChild(wrap);
  fill();
  if (!UI.txQuery) setTimeout(() => input.focus(), 60);
}

/* ----------------------- Folha de filtros ----------------------- */
const PERIODS = [['month', null], ['3m', 'Últimos 3 meses'], ['year', 'Este ano'], ['custom', 'Escolher datas']];

export function openFilterSheet() {
  const d = { ...UI.txFilter, types: [...UI.txFilter.types], cats: [...UI.txFilter.cats], subs: [...(UI.txFilter.subs || [])] };
  let acc = UI.txAccount || '';
  const multi = STATE.accounts.length > 1;
  const today = todayISO();
  // Categorias de despesa e de receita, sem repetir nomes ("Outros" existe nas duas).
  const seen = new Set();
  const cats = [...catList('expense'), ...catList('income')].filter((c) => !seen.has(c.name) && seen.add(c.name));
  const types = Object.entries(ENTRY_TYPES).filter(([k]) => k !== 'transfer' || multi);
  const toggle = (on) => `${on ? ' active' : ''}" aria-pressed="${on}`;
  const body = el(`
    <div class="stack mv-fs">
      <div class="field">
        <label>Período</label>
        <div class="chip-group" id="fsPeriod">${PERIODS.map(([k, l]) => `<button type="button" class="chip${toggle(d.period === k)}" data-p="${k}">${l || monthHead(UI.txMonth)}</button>`).join('')}</div>
        <div class="mv-fs__dates${d.period === 'custom' ? '' : ' hidden'}" id="fsDates">
          <input class="input" type="date" name="from" value="${d.from || `${today.slice(0, 7)}-01`}" aria-label="De">
          <span>a</span>
          <input class="input" type="date" name="to" value="${d.to || today}" aria-label="Até">
        </div>
      </div>
      <div class="field"><label>Tipo</label>
        <div class="chip-group" id="fsTypes">${types.map(([k, l]) => `<button type="button" class="chip${toggle(d.types.includes(k))}" data-t="${k}">${l}</button>`).join('')}</div>
      </div>
      <div class="field"><label>Categoria <span class="opt" id="fsCatN"></span></label>
        <div class="chip-group mv-cats" id="fsCats">${catOrder(cats, null, d.cats).map((c) => `<button type="button" class="chip${toggle(d.cats.includes(c.name))}" data-c="${escapeHtml(c.name)}">${catDotHtml(c.name, c.type)}${escapeHtml(c.name)}</button>`).join('')}</div>
        <div class="stack mv-fs__subs" id="fsSubs"></div>
      </div>

      ${multi ? `<div class="field"><label>Conta</label>
        <div class="chip-group" id="fsAcc"><button type="button" class="chip${toggle(!acc)}" data-a="">Todas</button>${STATE.accounts.map((a) => `<button type="button" class="chip${toggle(acc === a.id)}" data-a="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div>
      </div>` : ''}
      <div class="mv-fs__vals">
        <div class="field"><label for="fsMin">Mais de</label><span class="mv-fs__val"><i aria-hidden="true">Kz</i><input id="fsMin" type="number" inputmode="decimal" min="0" name="min" value="${d.min || ''}" aria-label="Valor mínimo, em kwanzas"></span></div>
        <div class="field"><label for="fsMax">Menos de</label><span class="mv-fs__val"><i aria-hidden="true">Kz</i><input id="fsMax" type="number" inputmode="decimal" min="0" name="max" value="${d.max || ''}" aria-label="Valor máximo, em kwanzas"></span></div>
      </div>
      <p class="sr-only" id="fsCount" aria-live="polite"></p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-accent btn-block" id="fsApply">Ver</button>
        <button type="button" class="btn btn-block mv-fs__clear" id="fsClear">Limpar filtros</button>
      </div>
    </div>`);
  limitChips(qs('#fsTypes', body));
  limitChips(qs('#fsCats', body));

  const field = (n) => qs(`[name="${n}"]`, body);
  const press = (b, on) => { b.classList.toggle('active', on); b.setAttribute('aria-pressed', on); };
  const update = () => {
    d.from = field('from').value; d.to = field('to').value;
    d.min = parseFloat(field('min').value) || 0; d.max = parseFloat(field('max').value) || 0;
    const r = periodRange(d, UI.txMonth);
    const list = (acc ? ledger(acc) : ledger()).filter((e) => e.date >= r.from && e.date <= r.to && matchFilter(e, d));
    const t = totalsSoFar(list);
    const what = `${plural(list.length, 'movimento', 'movimentos')}${t.out ? ` · saiu ${kzShort(t.out)}` : ''}`;
    qs('#fsCount', body).textContent = what;
    qs('#fsApply', body).textContent = list.length ? `Ver ${what}` : 'Nenhum movimento';
    qs('#fsCatN', body).textContent = d.cats.length ? `· ${plural(d.cats.length, 'escolhida', 'escolhidas')}` : '';
  };
  qsa('#fsPeriod .chip', body).forEach((b) => b.addEventListener('click', () => {
    d.period = b.dataset.p;
    qsa('#fsPeriod .chip', body).forEach((x) => press(x, x === b));
    qs('#fsDates', body).classList.toggle('hidden', d.period !== 'custom');
    update();
  }));
  const multiPick = (sel, key, list) => qsa(sel, body).forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset[key];
    const i = list.indexOf(v);
    if (i >= 0) list.splice(i, 1); else list.push(v);
    press(b, i < 0);
    update();
  }));
  // Subcategorias das categorias escolhidas (com "Sem subcategoria"); tirar a categoria tira as suas.
  const drawSubs = () => {
    const html = d.cats.map((name) => {
      const c = cats.find((x) => x.name === name);
      const subs = c ? catSubs(c.name, c.type) : [];
      if (!subs.length) return '';
      const chip = (s, l) => `<button type="button" class="chip chip--sub${toggle(d.subs.includes(subKey(name, s)))}" data-s="${escapeHtml(subKey(name, s))}">${s ? subIconHtml(name, c.type, s) : ''}${escapeHtml(l)}</button>`;
      return `<div><p class="mv-fs__subh">${escapeHtml(name)}</p><div class="chip-group">${subs.map((s) => chip(s, s)).join('')}${chip('', 'Sem subcategoria')}</div></div>`;
    }).join('');
    qs('#fsSubs', body).innerHTML = html;
  };
  qs('#fsSubs', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-s]');
    if (!b) return;
    const i = d.subs.indexOf(b.dataset.s);
    if (i >= 0) d.subs.splice(i, 1); else d.subs.push(b.dataset.s);
    press(b, i < 0);
    update();
  });
  multiPick('#fsTypes .chip', 't', d.types);

  qsa('#fsCats .chip', body).forEach((b) => b.addEventListener('click', () => {
    const v = b.dataset.c;
    const i = d.cats.indexOf(v);
    if (i >= 0) { d.cats.splice(i, 1); d.subs = d.subs.filter((k) => !k.startsWith(v + '›')); } else d.cats.push(v);
    press(b, i < 0);
    drawSubs();
    update();
  }));
  drawSubs();
  qsa('#fsAcc .chip', body).forEach((b) => b.addEventListener('click', () => {
    acc = b.dataset.a;
    qsa('#fsAcc .chip', body).forEach((x) => press(x, x === b));
    update();
  }));
  ['from', 'to', 'min', 'max'].forEach((n) => field(n).addEventListener('input', update));
  qs('#fsApply', body).addEventListener('click', () => {
    update();
    UI.txFilter = d;
    UI.txAccount = acc || null;
    UI.txLimit = 80;
    closeSheet();
    render();
  });
  qs('#fsClear', body).addEventListener('click', () => {
    UI.txFilter = emptyFilter();
    UI.txLimit = 80;
    closeSheet();
    render();
  });
  openSheet('Filtros', body);
  update();
}
