/* =========================================================
   features/recorrentes/list.js — Recorrentes (em Movimentos): o equilíbrio entre o que entra e o que sai todos os meses.
   Entradas e saídas pesam o mesmo: cada uma na cor do seu pilar (entradas lima, saídas violeta).
   O mês: "O que falta este mês" (quantas já marcaste, Recebi/Paguei; o atraso a vermelho, com ícone e palavra)
   → "Todos os meses, quanto fica livre" (uma barra: o que sai e o que fica) → "O que vem aí" (6 meses, entra e sai
   lado a lado) → "Parece repetir-se" → Pausadas. Se o dinheiro chega é no Início.
   Uma recorrente (UI.recRule): um cartão cheio na cor do pilar com Recebi/Paguei, os números do ano, "a tempo?",
   os valores e, numa entrada, quanto dela já tem destino. Sem recorrentes: uma só ação (e as ideias atrás de um toque).
   Os cálculos vivem em core/rec-insights.js.
   ========================================================= */

import { accountById } from '../../core/balances.js';
import { dayOf, mon3, monthLow, shiftMonth, todayISO } from '../../core/dates.js';
import { formatKz, formatNum, pctText, shareOf } from '../../core/format.js';
import { recurringSplit, suggestions } from '../../core/rec-insights.js';
import { isIncome, isLive, openItems, recItems } from '../../core/recurring.js';
import { STATE, UI } from '../../core/state.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconCheck, iconChevronRight, iconOver, iconPlus } from '../../shared/icons.js';
import { openSheet } from '../../shared/sheet.js';
import { answer, ask, bigNum, compact, listText, more, plural } from '../../shared/text.js';
import { catDotHtml, emptyArtHtml } from '../../shared/widgets.js';
import { balanceTitle } from './balance.js';
import { nextCard } from './next.js';
import { legend2, nameHtml, navHtml, signedKz, sumAmounts, weightNote, whenShort } from './parts.js';
import { renderRule } from './rule-page.js';

/* ======================= Uma linha para marcar ======================= */

/** O dia em que o movimento ligado a uma ocorrência marcada foi registado (pode ser depois de hoje: ainda não aconteceu). */
const settledOn = (i) => { const t = STATE.transactions.find((x) => x.recurringId === i.rule.id && x.recurringDate === i.date); return t ? t.date : i.date; };
const notYet = (i) => i.paid && settledOn(i) > todayISO();

function itemRow(i) {
  const { rule, date, paid, auto, income } = i;
  let when = `${rule.frequency === 'weekly' ? `${whenShort(rule).replace(/^(às|aos) /, '').replace(/s$/, '')}, ` : ''}dia ${dayOf(date)}`;
  if (!paid && i.late) when = `<span class="rc-late">${iconOver}${income ? 'não entrou' : 'em atraso'} · dia&nbsp;${dayOf(date)}</span>`;
  else if (!paid && i.isToday) when = '<span class="rc-today">hoje</span>';
  const acc = STATE.accounts.length > 1 && rule.accountId ? accountById(rule.accountId) : null;
  if (acc && !paid && !i.late) when += ` · ${escapeHtml(acc.name)}`;
  if (rule.variable && !paid) when += ' · o valor varia';
  let action;
  if (paid) action = `<button type="button" class="paid-tag" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" aria-label="Desfazer: ${nameHtml(rule)}">${iconCheck}${notYet(i) ? 'agendada' : income ? 'entrou' : 'paga'}</button>`;
  else if (auto && !i.late) action = '<span class="rc-auto">automática</span>';
  else action = `<button type="button" class="pay-btn" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`;
  return `
    <div class="rc-row${paid ? ' is-done' : ''}">
      <button type="button" class="rc-row__main" data-action="rec-open" data-id="${rule.id}">
        ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
        <span class="rc-row__body">
          <span class="rc-row__name">${nameHtml(rule)}</span>
          <span class="rc-row__sub">${when}</span>
        </span>
        <span class="rc-row__amt${income ? ' is-in' : ''}"><span class="v">${rule.variable && !paid ? '≈ ' : ''}${signedKz(i.amount, income)}</span></span>
      </button>
      ${action}
    </div>`;
}

/* ======================= O que falta este mês ======================= */

function todoCard(mKey, items, today) {
  const cur = today.slice(0, 7);
  const past = mKey < cur, future = mKey > cur;
  const open = items.filter((i) => !i.paid).sort((a, b) => (b.late - a.late) || a.date.localeCompare(b.date));
  const done = items.filter((i) => i.paid);
  const inLeft = sumAmounts(open.filter((i) => i.income));
  const outLeft = sumAmounts(open.filter((i) => !i.income));
  const late = open.filter((i) => i.late).length;
  const title = past ? (mKey === UI.billsMonth ? 'O que ficou por marcar' : `O que ficou por marcar em ${monthLow(mKey)}`) : future ? `O que vem em ${monthLow(mKey)}` : 'O que falta este mês';
  const money = [inLeft ? `receber <span class="v">${formatKz(inLeft)}</span>` : '', outLeft ? `pagar <span class="v">${formatKz(outLeft)}</span>` : ''].filter(Boolean).join(' e ');
  let text;
  if (future) text = `${plural(items.length, 'recorrente', 'recorrentes')}: ${money}.`;
  else if (!open.length) {
    // A frase acompanha o estado: o que ainda vai acontecer (marcado para mais tarde) diz-se; senão, só o que há (entradas, saídas ou ambas).
    const later = done.filter(notYet).sort((a, b) => settledOn(a).localeCompare(settledOn(b)));
    const hasIn = done.some((i) => i.income), hasOut = done.some((i) => !i.income);
    const all = hasIn && hasOut ? 'recebido e pago' : hasIn ? 'recebido' : 'pago';
    if (past) text = 'Ficou tudo marcado.';
    else if (!later.length) text = `Está tudo ${all}.`;
    else {
      const first = later[0], d = settledOn(first);
      text = later.length === 1
        ? `Tudo marcado. No dia ${dayOf(d)} ${first.income ? 'entra' : 'sai'}: ${nameHtml(first.rule)}, <span class="v">${formatKz(first.amount)}</span>.`
        : `Tudo marcado. Ainda chegam ${later.length} datas: a próxima é ${nameHtml(first.rule)}, no dia ${dayOf(d)}.`;
    }
  } else text = `${past ? `Ficaram ${open.length}` : `Faltam ${open.length}`}: ${money}.`;
  // Atraso: vermelho, com ícone e palavra (no topo do cartão).
  const pill = late && !future ? `<span class="badge badge--bad">${iconOver}${late} ${past ? 'por marcar' : 'em atraso'}</span>` : '';
  // Quantas já estão marcadas: a barra enche na cor das entradas.
  const prog = future ? '' : `
    <div class="rc-prog">
      <div class="segbar rc-prog__bar" role="img" aria-label="${done.length} de ${items.length} marcadas">${done.length ? `<span class="rc-c-in" style="flex:${done.length} 1 0"></span>` : ''}${open.length ? `<span class="rc-c-rest" style="flex:${open.length} 1 0"></span>` : ''}</div>
      <span class="rc-prog__n">${done.length} de ${items.length} feitas</span>
    </div>`;
  // O que já aconteceu (registado até hoje) conta como entrou/saiu; o registado para mais tarde fica à parte, como agendado.
  const doneIn = sumAmounts(done.filter((i) => i.income && !notYet(i)));
  const doneOut = sumAmounts(done.filter((i) => !i.income && !notYet(i)));
  const laterV = sumAmounts(done.filter(notYet));
  const doneRow = done.length ? `
    <button type="button" class="rc-done" data-action="rec-done-toggle" aria-expanded="${UI.recDoneOpen}">
      <span class="rc-done__ico">${iconCheck}</span>
      <span class="rc-done__name">${plural(done.length, 'já marcada', 'já marcadas')}</span>
      <span class="rc-done__sum v">${[doneIn ? `+${compact(doneIn)}` : '', doneOut ? `−${compact(doneOut)}` : '', laterV ? `${compact(laterV)} agendado` : ''].filter(Boolean).join(' · ')}</span>
      <span class="rc-done__chev${UI.recDoneOpen ? ' is-open' : ''}">${iconChevronRight}</span>
    </button>
    ${UI.recDoneOpen ? `<div class="rc-list">${done.map(itemRow).join('')}</div>` : ''}` : '';
  return el(`
    <section class="card rc-todo" aria-label="${title}">
      <div class="card-head"><p class="card__q">${title}</p>${pill}</div>
      <p class="card__a">${text}</p>
      ${prog}
      ${open.length ? `<div class="rc-list">${open.map(itemRow).join('')}</div>` : ''}
      ${doneRow}
      ${future || mKey !== UI.billsMonth ? '' : more(balanceTitle(mKey, today), 'data-action="rec-balance"')}
    </section>`);
}

/* ======================= Todos os meses, quanto fica livre ======================= */

function freeCard(today) {
  const sp = recurringSplit(today);
  if (!sp.ins.length && !sp.outs.length) return null;
  const nOut = `Saem · ${sp.outs.length}`;
  let big, unit, parts, items, foot;
  if (!sp.ins.length) {
    big = sp.outTotal; unit = 'saem por mês';
    parts = [[sp.outTotal, 'rc-c-out']];
    items = [['rc-c-out', nOut, compact(sp.outTotal)]];
    foot = 'Ainda não há entradas recorrentes.';
  } else if (sp.free >= 0) {
    big = sp.free; unit = 'livres por mês';
    parts = [[sp.outTotal, 'rc-c-out'], [sp.free, 'rc-c-in']];
    items = [['rc-c-out', nOut, compact(sp.outTotal)], ['rc-c-in', 'Livre', compact(sp.free)]];
    foot = `Entram ${compact(sp.inTotal)} em ${plural(sp.ins.length, 'recorrente', 'recorrentes')}.`;
  } else {
    big = -sp.free; unit = 'faltam por mês';
    parts = [[sp.inTotal, 'rc-c-out'], [-sp.free, 'rc-c-short']];
    items = [['rc-c-out', nOut, compact(sp.outTotal)], ['rc-c-short', 'Faltam', compact(-sp.free)]];
    foot = `Entram só ${compact(sp.inTotal)} em ${plural(sp.ins.length, 'recorrente', 'recorrentes')}.`;
  }
  const aria = !sp.ins.length ? `Saem ${formatKz(sp.outTotal)} por mês e ainda não há entradas.`
    : sp.free >= 0 ? `Ficam ${formatKz(sp.free)} livres depois das recorrentes.` : `Faltam ${formatKz(-sp.free)} por mês.`;
  return el(`
    <section class="card rc-free" aria-label="Todos os meses, quanto fica livre">
      <p class="card__q">Todos os meses, quanto fica livre</p>
      <p class="rc-big">${bigNum(big)}<small>${unit}</small></p>
      <div class="segbar rc-free__bar" role="img" aria-label="${aria}">${parts.map(([v, c]) => `<span class="${c}" style="flex:${v} 1 0"></span>`).join('')}</div>
      ${legend2(items)}
      <button type="button" class="rc-foot" data-action="rec-all"><span class="v">${foot}</span>${iconChevronRight}</button>
      ${!sp.ins.length ? '<button type="button" class="btn btn-block rc-soft" data-action="rec-idea" data-name="Salário" data-type="income">Juntar o salário</button>' : ''}
    </section>`);
}

/* ======================= Todas as recorrentes (um mês normal) ======================= */

/** Folha com todas as recorrentes ativas e quanto pesa cada uma num mês normal. */
export function openAllRulesSheet() {
  const today = todayISO();
  const sp = recurringSplit(today);
  if (!sp.ins.length && !sp.outs.length) return;
  const max = Math.max(sp.inTotal, sp.outTotal) || 1;
  const inBar = sp.ins.map((x) => `<i class="rc-seg rc-c-in" style="flex:${x.value} 1 0"></i>`).join('');
  const outBar = `<i class="rc-seg rc-c-out" style="flex:${sp.outTotal} 1 0"></i>${sp.free > 0 ? `<i class="rc-seg rc-c-free" style="flex:${sp.free} 1 0"></i>` : ''}`;
  const row = (x, income) => `
    <button type="button" class="rc-wrow" data-action="rec-open" data-id="${x.rule.id}" data-close-sheet>
      <span><b>${nameHtml(x.rule)}</b><small>${weightNote(x.rule, today)}</small></span>
      <b class="v${income ? ' rc-pos' : ''}">${signedKz(x.value, income)}</b>
    </button>`;
  let text;
  if (!sp.ins.length) text = `Saem <b class="v">${formatKz(sp.outTotal)}</b> por mês e ainda não tens entradas recorrentes. Junta o salário para veres quanto fica livre.`;
  else if (sp.free < 0) text = `O que sai todos os meses é mais do que o que entra: <b>faltam <span class="v">${formatKz(-sp.free)}</span> por mês</b>.`;
  else {
    const top = sp.outs[0];
    text = `Do que entra todos os meses, <b>${pctText(sp.outTotal, sp.inTotal)} já tem destino</b>. Ficam livres <b class="v">${formatKz(sp.free)}</b>: é com isso que contas para o dia a dia e para guardar.`;
    if (top && shareOf(top.value, sp.inTotal) >= 30) text += ` ${nameHtml(top.rule)} sozinha leva ${pctText(top.value, sp.inTotal)}.`;
  }
  openSheet('Um mês normal', el(`
    <div class="stack">
      <p class="t-foot">As semanais vezes 4,3; as anuais a dividir por 12.</p>
      <div class="rc-split" role="img" aria-label="Entram ${formatKz(sp.inTotal)} por mês; saem ${formatKz(sp.outTotal)}${sp.free > 0 ? `; ficam livres ${formatKz(sp.free)}` : ''}">
        <span class="rc-split__lab">Entra</span><span class="rc-bar" style="width:${((sp.inTotal / max) * 100).toFixed(1)}%">${inBar || ''}</span>
        <span class="rc-split__lab">Sai</span><span class="rc-bar" style="width:${(((sp.outTotal + Math.max(0, sp.free)) / max) * 100).toFixed(1)}%">${outBar}</span>
      </div>
      ${sp.ins.length && sp.outs.length ? `<div class="rc-split__foot"><span>${pctText(sp.outTotal, sp.inTotal)} já tem destino</span>${sp.free > 0 ? `<span class="rc-pos">livre <span class="v">${formatNum(sp.free)}</span></span>` : `<span>faltam <span class="v">${formatNum(-sp.free)}</span></span>`}</div>` : ''}
      <div class="rc-wlist">
        ${sp.ins.length ? `<p class="rc-group">Entra · <span class="v">${formatNum(sp.inTotal)}</span></p>${sp.ins.map((x) => row(x, true)).join('')}` : ''}
        ${sp.outs.length ? `<p class="rc-group">Sai · <span class="v">${formatNum(sp.outTotal)}</span></p>${sp.outs.map((x) => row(x, false)).join('')}` : ''}
      </div>
      ${answer(text, sp.free < 0 ? 'warn' : '')}
    </div>`));
}

/* ======================= Parece repetir-se ======================= */

function suggestRows(list) {
  return list.map((s) => {
    const income = s.type === 'income';
    const months = s.months.slice(-3).map(mon3);
    return `
      <div class="rc-row rc-sug">
        ${catDotHtml(s.category || 'Outros', s.type)}
        <span class="rc-row__body">
          <span class="rc-row__name">${escapeHtml(s.name)} · <span class="v${income ? ' rc-pos' : ''}">${signedKz(s.amount, income)}</span></span>
          <span class="rc-row__sub">${s.months.length > 3 ? `há ${s.months.length} meses` : listText(months)}, dia ${s.day}</span>
        </span>
        <button type="button" class="rc-use" data-action="rec-suggest-add" data-key="${escapeHtml(s.key)}">Juntar</button>
        <button type="button" class="rc-x" data-action="rec-suggest-no" data-key="${escapeHtml(s.key)}" aria-label="Não é recorrente: ${escapeHtml(s.name)}">×</button>
      </div>`;
  }).join('');
}

function suggestCard(today) {
  const list = suggestions(today);
  if (!list.length) return null;
  return el(`
    <section class="card" aria-label="Parece repetir-se">
      <p class="card__q">Parece repetir-se${list.length > 1 ? ` · ${list.length}` : ''}</p>
      <div class="rc-list">${suggestRows(list.slice(0, 3))}</div>
    </section>`);
}

/* ======================= Pausadas ======================= */

function pausedSection(today) {
  const list = STATE.recurring.filter((r) => !isLive(r, today));
  if (!list.length) return null;
  const frag = document.createDocumentFragment();
  frag.appendChild(el(`<div class="section-head"><h2>Pausadas <span class="section-head__n">${list.length}</span></h2></div>`));
  frag.appendChild(el(`
    <div class="card rc-list">
      ${list.map((r) => `
        <button type="button" class="rc-row is-paused" data-action="rec-open" data-id="${r.id}">
          ${catDotHtml(r.category, r.type, '', r.description)}
          <span class="rc-row__body">
            <span class="rc-row__name">${nameHtml(r)}</span>
            <span class="rc-row__sub"><span class="v">${signedKz(r.amount, isIncome(r))}</span> · ${r.endDate && r.endDate < today ? `terminou em ${monthLow(r.endDate.slice(0, 7))}` : 'pausada'}</span>
          </span>
          ${iconChevronRight}
        </button>`).join('')}
    </div>`));
  return frag;
}

/* ======================= Sem recorrentes ======================= */

/** As 5 mais comuns; o resto começa em "Outra". */
const IDEAS = [['Salário', 'income'], ['Renda', 'expense'], ['Luz', 'expense'], ['Internet', 'expense'], ['Propinas', 'expense']];

function renderEmpty(wrap, today) {
  const found = suggestions(today);
  // Uma só ação à vista; as ideias (atalhos para o mesmo formulário) ficam atrás de um toque.
  wrap.appendChild(el(`
    <section class="card rc-intro" data-first-use>
      <div class="empty">
        ${emptyArtHtml('calendar')}
        <p class="display">O que entra e sai todos os meses?</p>
        <p>Junta uma vez. Depois, cada mês, é só tocar em “Recebi” ou “Paguei”.</p>
        <button type="button" class="btn btn-accent btn-block" data-action="open-recurring-form">${iconPlus} Nova recorrente</button>
      </div>
      <details class="rc-ideas-more">
        <summary>Ou começa por uma ideia</summary>
        <div class="rc-ideas">
          ${IDEAS.map(([name, type]) => `<button type="button" class="chip" data-action="rec-idea" data-name="${name}" data-type="${type}"><i class="rc-idea-dot${type === 'income' ? ' rc-idea-dot--in' : ''}"></i>${name}</button>`).join('')}
        </div>
      </details>
    </section>`));
  if (found.length) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Encontrei nos teus movimentos">
        ${ask('Encontrei nos teus movimentos', found.length === 1 ? 'Isto aparece todos os meses.' : `${found.length} coisas aparecem todos os meses.`)}
        <div class="rc-list">${suggestRows(found.slice(0, 5))}</div>
      </section>`));
  }
}

/* ======================= O ecrã ======================= */

export function renderBills(main) {
  const today = todayISO();
  if (UI.recRule) {
    const rule = STATE.recurring.find((r) => r.id === UI.recRule);
    if (rule) { renderRule(main, rule, today); return; }
    UI.recRule = null;
  }
  const wrap = el('<div class="stack rc"></div>');
  main.appendChild(wrap);
  if (!STATE.recurring.length) { renderEmpty(wrap, today); return; }

  const cur = today.slice(0, 7);
  const mKey = UI.billsMonth;
  wrap.appendChild(el(navHtml(mKey, today)));
  // Primeiro o que pede ação (marcar); depois quanto fica livre num mês normal e o que vem aí.
  const items = recItems(mKey, today);
  // No mês atual, também o que ficou por marcar no mês passado: continua por pagar (o Início e a previsão contam-no).
  const before = mKey === cur ? openItems(today).filter((i) => i.date.slice(0, 7) < cur) : [];
  if (before.length) wrap.appendChild(todoCard(shiftMonth(cur, -1), before, today));
  if (items.length) wrap.appendChild(todoCard(mKey, items, today));
  else wrap.appendChild(el(`<section class="card">${ask(`O que vem em ${monthLow(mKey)}`, 'Nenhuma recorrente cai neste mês.')}</section>`));
  const free = freeCard(today);
  if (free) wrap.appendChild(free);
  if (mKey === cur) {
    [nextCard(today), suggestCard(today)].forEach((c) => c && wrap.appendChild(c));
  }
  const paused = pausedSection(today);
  if (paused) wrap.appendChild(paused);
}
