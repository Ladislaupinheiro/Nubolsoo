/* =========================================================
   views/bills.js — Recorrentes (em Movimentos): o equilíbrio entre o que entra e o que sai todos os meses.
   Entradas e saídas pesam o mesmo: cada uma na cor do seu pilar (entradas lima, saídas violeta).
   O mês: "O que falta este mês" (quantas já marcaste, Recebi/Paguei; o atraso a vermelho, com ícone e palavra)
   → "Todos os meses, quanto fica livre" (uma barra: o que sai e o que fica) → "O que vem aí" (6 meses, entra e sai
   lado a lado) → "Parece repetir-se" → Pausadas. Se o dinheiro chega é no Início.
   Uma recorrente (UI.recRule): um cartão cheio na cor do pilar com Recebi/Paguei, os números do ano, "a tempo?",
   os valores e, numa entrada, quanto dela já tem destino. Sem recorrentes: uma só ação (e as ideias atrás de um toque).
   Os cálculos vivem em core/rec-insights.js.
   ========================================================= */

import { MONTH_NAMES, SUPPORT_CAT } from '../core/constants.js';
import { catIconSvg } from '../core/cat-icons.js';
import { el, escapeHtml } from '../core/dom.js';
import { accountById } from '../core/finance-selectors.js';
import { formatKz, formatKzShort, formatNum, formatPct, shiftMonth, todayISO } from '../core/format.js';
import { iconCheck, iconChevronLeft, iconChevronRight, iconOver, iconPlus } from '../core/icons.js';
import {
  isIncome, isLive, monthBalance, monthlyValue, nextMonths, openItems, recItems, recurringSplit, ruleHistory, ruleName, ruleYearTotal, suggestions, usualAmount, valueChanges
} from '../core/rec-insights.js';
import { isAuto, ruleRhythm } from '../core/recurring.js';
import { STATE, UI } from '../core/state.js';
import { openSheet } from '../ui/sheet.js';
import { catDotHtml, emptyArtHtml } from '../ui/widgets.js';
import { divergingColumnsHtml, inOutColumnsHtml, wireTips } from '../ui/viz.js';
import { plural, listText, answer, ask, more, monthName, monthLow as low, mon3, compact as short } from '../ui/text.js';

const day = (iso) => Number(iso.slice(8, 10));
const dateText = (iso) => `${day(iso)} de ${low(iso.slice(0, 7))}`;
/** A parte de a em b, em % (sem arredondar: para comparar); para mostrar, P(). */
const pct = (a, b) => (b > 0 ? (a / b) * 100 : 0);
const P = (a, b) => formatPct(pct(a, b));
const signedKz = (v, income) => `${income ? '+' : '−'}${formatNum(v)}`;
const nameHtml = (rule) => escapeHtml(ruleName(rule));
/** Um número grande (cartão, herói): curto ou por extenso, conforme a preferência; sem o "Kz". */
const bigNum = (v, sign) => `<span class="v">${formatKzShort(v, sign).replace('Kz ', '')}</span>`;
const sumOf = (l) => l.reduce((s, i) => s + i.amount, 0);

/** "dia 25", "às sextas", "a 15 de março" — quando cai, numa linha curta. */
function whenShort(rule) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados'][new Date(y, m - 1, d).getDay()];
  if (rule.frequency === 'yearly') return `a ${d} de ${MONTH_NAMES[m - 1].toLowerCase()}`;
  return `dia ${d}`;
}

/** Como pesa num mês normal, numa linha: "10.000 por semana", "120.000 por ano, em março", "média de 3 vezes"… */
function weightNote(rule, today) {
  const bits = [];
  if (rule.frequency === 'weekly') bits.push(`${formatNum(usualAmount(rule))} por semana`);
  else if (rule.frequency === 'yearly') bits.push(`${formatNum(usualAmount(rule))} por ano, em ${low(rule.startDate.slice(0, 7))}`);
  else bits.push(rule.variable ? 'o valor varia · pela média' : whenShort(rule));
  if (rule.endDate && rule.endDate.slice(0, 7) <= shiftMonth(today.slice(0, 7), 12)) bits.push(`até ${low(rule.endDate.slice(0, 7))}`);
  return bits.join(' · ');
}

const navHtml = (mKey, today) => `
  <div class="mv-nav">
    <button type="button" class="icon-btn" data-action="bills-month-prev" aria-label="Mês anterior">${iconChevronLeft}</button>
    <div class="mv-nav__label"><b>${monthName(mKey)}${mKey.slice(0, 4) !== today.slice(0, 4) ? ` ${mKey.slice(0, 4)}` : ''}</b><span>${mKey === today.slice(0, 7) ? `hoje é dia ${day(today)}` : mKey < today.slice(0, 7) ? 'já passou' : 'ainda não chegou'}</span></div>
    <button type="button" class="icon-btn" data-action="bills-month-next" aria-label="Mês seguinte">${iconChevronRight}</button>
  </div>`;

/** Legenda em linhas: quadrado da cor, nome e valor (duas colunas). items: [[classe, nome, valor]]. */
const legend2 = (items) => `<div class="rc-legend2">${items.map(([c, n, v]) => `<span><i class="${c}"></i><em>${n}</em><b class="v">${v}</b></span>`).join('')}</div>`;

/* ======================= Entra mais do que sai? (folha) ======================= */

function balanceCard(mKey, items, today) {
  const cur = today.slice(0, 7);
  const past = mKey < cur, future = mKey > cur;
  const b = monthBalance(items);
  const max = Math.max(b.inTotal, b.outTotal) || 1;
  const late = items.filter((i) => i.late);
  const title = balanceTitle(mKey, today);

  // Barras na mesma escala: o comprimento compara o que entra com o que sai.
  const bar = (list, total, kind) => {
    const done = list.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const lateV = list.filter((i) => i.late).reduce((s, i) => s + i.amount, 0);
    const rest = Math.max(0, total - done - lateV);
    const parts = [
      done ? `<i class="rc-seg rc-c-${kind}" style="flex:${done} 1 0"></i>` : '',
      lateV ? `<i class="rc-seg rc-c-late" style="flex:${lateV} 1 0"></i>` : '',
      rest ? `<i class="rc-seg rc-c-${kind}-rest" style="flex:${rest} 1 0"></i>` : ''
    ].join('');
    return `<span class="rc-bar" style="width:${((total / max) * 100).toFixed(1)}%">${parts}</span>`;
  };
  const ins = items.filter((i) => i.income), outs = items.filter((i) => !i.income);
  const row = (label, list, total, doneV, kind) => `
    <div class="rc-bal__row">
      <div class="rc-bal__top"><b>${label}</b><span><b class="v">${formatNum(doneV)}</b> de <span class="v">${formatNum(total)}</span></span></div>
      <div class="rc-bal__track" role="img" aria-label="${label}: ${formatKz(doneV)} de ${formatKz(total)}">
        ${total ? bar(list, total, kind) : '<span class="rc-bal__none">nenhuma</span>'}
        ${kind === 'out' && b.net > 0 && b.outTotal / max < 0.75 ? `<span class="rc-bal__left">sobra <span class="v">${formatNum(b.net)}</span></span>` : ''}
      </div>
    </div>`;

  // A resposta: sim/não e quanto sobra; depois, o que falta receber e pagar, e o que está atrasado.
  const kz = `<span class="v">${formatKz(Math.abs(b.net))}</span>`;
  let a; const more = [];
  if (!b.inTotal) {
    a = 'Ainda não tens entradas recorrentes.';
    more.push('Junta o salário (ou o que recebes todos os meses) para veres quanto sobra.');
  } else {
    const yes = b.net >= 0;
    a = future ? (yes ? `Vão sobrar ${kz}.` : `Vão faltar ${kz}.`)
      : past ? (yes ? `Sim, sobrou ${kz}.` : `Não: faltou ${kz}.`)
      : (yes ? `Sim, sobram ${kz}.` : `Não: faltam ${kz}.`);
    const K = (v) => `<span class="v">${formatKz(v)}</span>`;
    more.push(past ? `Entrou ${K(b.inTotal)} e saiu ${K(b.outTotal)}.` : `Entram ${K(b.inTotal)} e saem ${K(b.outTotal)}.`);
    const inLeft = ins.filter((i) => !i.paid), outLeft = outs.filter((i) => !i.paid);
    if (!past && !future && (inLeft.length || outLeft.length)) {
      const bits = [];
      if (inLeft.length) bits.push(`receber ${K(sumOf(inLeft))}`);
      if (outLeft.length) bits.push(`pagar ${K(sumOf(outLeft))}`);
      more.push(`Ainda falta ${bits.join(' e ')}.`);
    } else if (!past && !future) more.push('Está tudo recebido e pago.');
    if (late.length) {
      more.push(late.length === 1
        ? `${nameHtml(late[0].rule)} ${past ? 'ficou por marcar' : late[0].income ? 'ainda não entrou' : 'está em atraso'}.`
        : `${late.length} ${past ? 'ficaram por marcar' : 'estão em atraso'}.`);
    }
  }

  return el(`
    <section class="card rc-bal" aria-label="${title}">
      ${ask(`Só com as recorrentes de ${low(mKey)}`, a, more.join(' '))}
      ${row('Entra', ins, b.inTotal, b.inDone, 'in')}
      ${row('Sai', outs, b.outTotal, b.outDone, 'out')}
      <div class="rc-legend">
        <span><i class="rc-key rc-c-in"></i>${past || !future ? 'recebido' : 'entra'}</span>
        <span><i class="rc-key rc-c-out"></i>pago</span>
        ${late.length ? `<span><i class="rc-key rc-c-late"></i>em atraso</span>` : ''}
        ${future || items.some((i) => !i.paid && !i.late) ? '<span><i class="rc-key rc-c-out-rest"></i>ainda não</span>' : ''}
      </div>
    </section>`);
}

/** A pergunta do equilíbrio, conforme o mês já passou, é este ou ainda vem. */
const balanceTitle = (mKey, today) => (mKey > today.slice(0, 7) ? `O que entra e sai em ${low(mKey)}?` : mKey < today.slice(0, 7) ? 'Entrou mais do que saiu?' : 'Entra mais do que sai?');

/** O equilíbrio do mês (folha): o que entra e o que sai, com o que já foi marcado. */
export function openBalanceSheet() {
  const today = todayISO();
  const mKey = UI.billsMonth;
  const items = recItems(mKey, today);
  if (!items.length) return;
  const card = balanceCard(mKey, items, today);
  card.classList.add('card--flat');
  const body = el('<div class="stack"></div>');
  body.appendChild(card);
  openSheet(balanceTitle(mKey, today), body);
}

/* ======================= Uma linha para marcar ======================= */

/** O dia em que o movimento ligado a uma ocorrência marcada foi registado (pode ser depois de hoje: ainda não aconteceu). */
const settledOn = (i) => { const t = STATE.transactions.find((x) => x.recurringId === i.rule.id && x.recurringDate === i.date); return t ? t.date : i.date; };
const notYet = (i) => i.paid && settledOn(i) > todayISO();

function itemRow(i) {
  const { rule, date, paid, auto, income } = i;
  let when = `${rule.frequency === 'weekly' ? `${whenShort(rule).replace(/^(às|aos) /, '').replace(/s$/, '')}, ` : ''}dia ${day(date)}`;
  if (!paid && i.late) when = `<span class="rc-late">${iconOver}${income ? 'não entrou' : 'em atraso'} · dia&nbsp;${day(date)}</span>`;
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
  const inLeft = sumOf(open.filter((i) => i.income));
  const outLeft = sumOf(open.filter((i) => !i.income));
  const late = open.filter((i) => i.late).length;
  const title = past ? (mKey === UI.billsMonth ? 'O que ficou por marcar' : `O que ficou por marcar em ${low(mKey)}`) : future ? `O que vem em ${low(mKey)}` : 'O que falta este mês';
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
        ? `Tudo marcado. No dia ${day(d)} ${first.income ? 'entra' : 'sai'}: ${nameHtml(first.rule)}, <span class="v">${formatKz(first.amount)}</span>.`
        : `Tudo marcado. Ainda chegam ${later.length} datas: a próxima é ${nameHtml(first.rule)}, no dia ${day(d)}.`;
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
  const doneIn = sumOf(done.filter((i) => i.income && !notYet(i)));
  const doneOut = sumOf(done.filter((i) => !i.income && !notYet(i)));
  const laterV = sumOf(done.filter(notYet));
  const doneRow = done.length ? `
    <button type="button" class="rc-done" data-action="rec-done-toggle" aria-expanded="${UI.recDoneOpen}">
      <span class="rc-done__ico">${iconCheck}</span>
      <span class="rc-done__name">${plural(done.length, 'já marcada', 'já marcadas')}</span>
      <span class="rc-done__sum v">${[doneIn ? `+${short(doneIn)}` : '', doneOut ? `−${short(doneOut)}` : '', laterV ? `${short(laterV)} agendado` : ''].filter(Boolean).join(' · ')}</span>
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
    items = [['rc-c-out', nOut, short(sp.outTotal)]];
    foot = 'Ainda não há entradas recorrentes.';
  } else if (sp.free >= 0) {
    big = sp.free; unit = 'livres por mês';
    parts = [[sp.outTotal, 'rc-c-out'], [sp.free, 'rc-c-in']];
    items = [['rc-c-out', nOut, short(sp.outTotal)], ['rc-c-in', 'Livre', short(sp.free)]];
    foot = `Entram ${short(sp.inTotal)} em ${plural(sp.ins.length, 'recorrente', 'recorrentes')}.`;
  } else {
    big = -sp.free; unit = 'faltam por mês';
    parts = [[sp.inTotal, 'rc-c-out'], [-sp.free, 'rc-c-short']];
    items = [['rc-c-out', nOut, short(sp.outTotal)], ['rc-c-short', 'Faltam', short(-sp.free)]];
    foot = `Entram só ${short(sp.inTotal)} em ${plural(sp.ins.length, 'recorrente', 'recorrentes')}.`;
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
    text = `Do que entra todos os meses, <b>${P(sp.outTotal, sp.inTotal)} já tem destino</b>. Ficam livres <b class="v">${formatKz(sp.free)}</b>: é com isso que contas para o dia a dia e para guardar.`;
    if (top && pct(top.value, sp.inTotal) >= 30) text += ` ${nameHtml(top.rule)} sozinha leva ${P(top.value, sp.inTotal)}.`;
  }
  openSheet('Um mês normal', el(`
    <div class="stack">
      <p class="t-foot">As semanais vezes 4,3; as anuais a dividir por 12.</p>
      <div class="rc-split" role="img" aria-label="Entram ${formatKz(sp.inTotal)} por mês; saem ${formatKz(sp.outTotal)}${sp.free > 0 ? `; ficam livres ${formatKz(sp.free)}` : ''}">
        <span class="rc-split__lab">Entra</span><span class="rc-bar" style="width:${((sp.inTotal / max) * 100).toFixed(1)}%">${inBar || ''}</span>
        <span class="rc-split__lab">Sai</span><span class="rc-bar" style="width:${(((sp.outTotal + Math.max(0, sp.free)) / max) * 100).toFixed(1)}%">${outBar}</span>
      </div>
      ${sp.ins.length && sp.outs.length ? `<div class="rc-split__foot"><span>${P(sp.outTotal, sp.inTotal)} já tem destino</span>${sp.free > 0 ? `<span class="rc-pos">livre <span class="v">${formatNum(sp.free)}</span></span>` : `<span>faltam <span class="v">${formatNum(-sp.free)}</span></span>`}</div>` : ''}
      <div class="rc-wlist">
        ${sp.ins.length ? `<p class="rc-group">Entra · <span class="v">${formatNum(sp.inTotal)}</span></p>${sp.ins.map((x) => row(x, true)).join('')}` : ''}
        ${sp.outs.length ? `<p class="rc-group">Sai · <span class="v">${formatNum(sp.outTotal)}</span></p>${sp.outs.map((x) => row(x, false)).join('')}` : ''}
      </div>
      ${answer(text, sp.free < 0 ? 'warn' : '')}
    </div>`));
}

/* ======================= O que vem aí ======================= */

/** Os próximos 6 meses: o mês mais apertado, o que acaba e quanto guardar para a maior anual. null se nada. */
function nextParts(today) {
  const nx = nextMonths(6, today);
  if (!nx.months.some((m) => m.in || m.out)) return null;
  const t = nx.tight;
  const rows = nx.months.map((m) => ({
    label: mon3(m.key), in: m.in, out: m.out, yearly: m.yearly, net: m.net, current: m === t && (m.yearly > 0 || nx.months.some((x) => x.net !== m.net)),
    tip: `${monthName(m.key)}: entram ${formatKz(m.in)}, saem ${formatKz(m.out)}${m.yearly ? ` (${m.yearlyItems.map((y) => nameHtml(y.rule)).join(', ')})` : ''}; sobram ${formatKz(m.net)}`
  }));
  const bits = [];
  const yi = t.yearlyItems.length ? t.yearlyItems.reduce((a, b) => (b.amount > a.amount ? b : a)) : null;
  if (yi) bits.push(`${monthName(t.key)} é o mais apertado: sai ${nameHtml(yi.rule)} (<span class="v">${formatKz(yi.amount)}</span>) e ${t.net >= 0 ? `sobram <span class="v">${formatKz(t.net)}</span>` : `faltam <span class="v">${formatKz(-t.net)}</span>`}.`);
  else if (t.net < 0) bits.push(`Em ${low(t.key)} sai mais do que entra: faltam <span class="v">${formatKz(-t.net)}</span>.`);
  nx.ends.forEach((e) => bits.push(`Em ${low(e.from)} acaba ${nameHtml(e.rule)}: passam a entrar menos <span class="v">${formatKz(e.value)}</span> por mês.`));
  // Guardar para a maior anual que vem: um tanto por mês até lá.
  const big = nx.months.flatMap((m) => m.yearlyItems).sort((a, b) => b.amount - a.amount)[0];
  let tip = '', goal = '';
  if (big) {
    const n = Math.max(1, (Number(big.date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(big.date.slice(5, 7)) - Number(today.slice(5, 7)));
    const per = Math.ceil(big.amount / n / 1000) * 1000;
    tip = `Guardando <span class="v">${formatKz(per)}</span> por mês até lá, ${low(big.date.slice(0, 7))} fica igual aos outros.`;
    goal = `data-action="rec-goal" data-name="${nameHtml(big.rule)}" data-amount="${big.amount}" data-date="${big.date}" data-close-sheet`;
  }
  if (!bits.length) {
    const now = monthBalance(recItems(today.slice(0, 7), today));
    const first = nx.months[0], same = nx.months.every((m) => m.in === first.in && m.out === first.out);
    const lo = Math.min(...nx.months.map((m) => m.net)), hi = Math.max(...nx.months.map((m) => m.net));
    bits.push(same && first.in === now.inTotal && first.out === now.outTotal ? 'Os próximos meses são iguais a este.'
      : lo === hi ? `Em cada um dos próximos meses sobram <span class="v">${formatKz(lo)}</span>.` : `Conforme o mês, sobram entre <span class="v">${formatKz(lo)}</span> e <span class="v">${formatKz(hi)}</span>.`);
  }
  return { nx, rows, answerText: bits[0], more: bits.slice(1).join(' '), tip, goal };
}

/** 6 meses lado a lado: o que entra (lima) e o que sai (violeta), na mesma escala. Tocar abre o detalhe. */
function nextColsHtml(x) {
  const max = Math.max(1, ...x.rows.map((r) => Math.max(r.in, r.out)));
  const h = (v) => (v > 0 ? Math.max(3, pct(v, max)) : 0);
  return `
    <button type="button" class="rc-cols" data-action="rec-next" aria-label="Ver os próximos 6 meses. ${x.rows.map((r) => r.tip).join('; ')}">
      ${x.rows.map((r) => `<span class="rc-cols__m${r.current ? ' is-now' : ''}"><span class="rc-cols__bars"><i class="rc-c-in" style="height:${h(r.in)}%"></i><i class="rc-c-out" style="height:${h(r.out)}%"></i></span><small>${r.label}</small></span>`).join('')}
    </button>`;
}

function nextCard(today) {
  const x = nextParts(today);
  if (!x) return null;
  const sub = [x.more, x.tip].filter(Boolean).join(' ');
  return el(`
    <section class="card rc-next" aria-label="O que vem aí">
      <p class="card__q">O que vem aí</p>
      <p class="card__a">${x.answerText}</p>
      ${sub ? `<p class="card__b">${sub}</p>` : ''}
      ${nextColsHtml(x)}
      ${x.goal ? more('Criar uma meta para isso', x.goal) : more('Ver os próximos 6 meses', 'data-action="rec-next"')}
    </section>`);
}

/** Os próximos 6 meses (folha): entra por cima, sai por baixo, e o que sobra em cada mês. */
export function openNextSheet() {
  const x = nextParts(todayISO());
  if (!x) return;
  const body = el(`
    <div class="stack">
      <div><p class="card__a">${x.answerText}</p>${x.more || x.tip ? `<p class="card__b">${[x.more, x.tip].filter(Boolean).join(' ')}</p>` : ''}</div>
      <div class="rc-inout">
        ${inOutColumnsHtml(x.rows, short)}
        <div class="rc-legend">
          <span><i class="rc-key rc-c-in"></i>entra</span>
          <span><i class="rc-key rc-c-out"></i>sai</span>
          ${x.nx.months.some((m) => m.yearly) ? '<span><i class="rc-key rc-c-yr"></i>anual</span>' : ''}
          <span>número: o que sobra</span>
        </div>
      </div>
      ${x.goal ? `<button type="button" class="btn btn-block rc-soft" ${x.goal}>Criar uma meta para isso</button>` : ''}
    </div>`);
  openSheet('Os próximos 6 meses', body);
  wireTips(body.querySelector('[data-viz]'));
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
            <span class="rc-row__sub"><span class="v">${signedKz(r.amount, isIncome(r))}</span> · ${r.endDate && r.endDate < today ? `terminou em ${low(r.endDate.slice(0, 7))}` : 'pausada'}</span>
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
  else wrap.appendChild(el(`<section class="card">${ask(`O que vem em ${low(mKey)}`, 'Nenhuma recorrente cai neste mês.')}</section>`));
  const free = freeCard(today);
  if (free) wrap.appendChild(free);
  if (mKey === cur) {
    [nextCard(today), suggestCard(today)].forEach((c) => c && wrap.appendChild(c));
  }
  const paused = pausedSection(today);
  if (paused) wrap.appendChild(paused);
}

/* ======================= Uma recorrente ======================= */

function renderRule(main, rule, today) {
  const wrap = el('<div class="stack rc"></div>');
  main.appendChild(wrap);
  const income = isIncome(rule);
  const live = isLive(rule, today);
  const cur = today.slice(0, 7);
  const hist = ruleHistory(rule, today);
  const acc = rule.accountId ? accountById(rule.accountId) : null;
  const rhythm = ruleRhythm(rule);
  const kicker = [rhythm.charAt(0).toUpperCase() + rhythm.slice(1), acc ? escapeHtml(acc.name) : '', isAuto(rule) ? 'regista-se sozinha' : ''].filter(Boolean).join(' · ');

  // Estado: primeiro a vez deste mês (atrasada ou por chegar), depois a mais recente que ficou por marcar.
  const open = hist.filter((h) => !h.tx);
  const pending = open.find((h) => h.date.slice(0, 7) === cur) || open[open.length - 1];
  let status = '', late = false;
  if (!live) status = rule.endDate && rule.endDate < today ? `Terminou a ${dateText(rule.endDate)}` : 'Pausada: não aparece nos meses';
  else if (pending && pending.state === 'missed') { late = true; status = income ? `Ainda não entrou: era dia ${day(pending.date)}` : `Em atraso desde ${dateText(pending.date)}`; }
  else if (pending) {
    const n = Math.round((Date.parse(pending.date) - Date.parse(today)) / 864e5);
    status = n === 0 ? `${income ? 'Entra' : 'Paga-se'} hoje` : `${income ? 'Entra' : 'Paga-se'} daqui a ${plural(n, 'dia', 'dias')}, a ${dateText(pending.date)}`;
  }
  // Uma automática regista-se sozinha; só pede um toque se apagaste o movimento que ela criou.
  const canMark = live && pending && (pending.state === 'missed' || !isAuto(rule));
  const off = live ? (rule.skipped || []).filter((d) => d.slice(0, 7) === cur && !hist.some((h) => h.date === d)).sort().pop() : '';
  const markLabel = pending && pending.date > today ? (income ? 'Já entrou: Recebi' : 'Já paguei') : `${income ? 'Recebi' : 'Paguei'} <span class="v">${formatNum(usualAmount(rule))}</span>`;

  const sp = recurringSplit(today);
  const mv = monthlyValue(rule);
  const tiles = [`<div class="tile tile--plain"><span class="tile__label">Em ${cur.slice(0, 4)}</span><span class="tile__value v">${short(ruleYearTotal(rule, cur.slice(0, 4)))}</span></div>`];
  if (income && sp.outTotal > 0) tiles.push(`<div class="tile tile--plain"><span class="tile__label">Paga o que sai</span><span class="tile__value">${(Math.floor((mv / sp.outTotal) * 10) / 10).toLocaleString('pt-PT')}×</span></div>`);
  else if (!income && sp.inTotal > 0) tiles.push(`<div class="tile tile--plain"><span class="tile__label">Do que entra</span><span class="tile__value">${P(mv, sp.inTotal)}</span></div>`);
  tiles.push(`<div class="tile tile--plain"><span class="tile__label">Desde</span><span class="tile__value">${mon3(rule.startDate.slice(0, 7))}${rule.startDate.slice(0, 4) !== cur.slice(0, 4) ? ` ${rule.startDate.slice(2, 4)}` : ''}</span></div>`);

  // O cartão cheio, na cor do pilar (entradas lima, saídas violeta): quanto, quando e o botão de marcar.
  wrap.appendChild(el(`
    <section class="hero rc-hero rc-hero--${income ? 'in' : 'out'}${live ? '' : ' is-off'}" aria-label="${nameHtml(rule)}">
      <p class="rc-hero__top">${kicker}</p>
      <p class="hero__value"><span class="cur">Kz</span>${bigNum(usualAmount(rule))}${rule.variable ? '<small class="rc-approx"> em média</small>' : ''}</p>
      ${status ? `<p class="rc-hero__status">${late ? iconOver : ''}${status}</p>` : ''}
      ${canMark ? `<button type="button" class="btn btn-block rc-hero__pay" data-action="pay-occurrence" data-id="${rule.id}" data-date="${pending.date}">${markLabel}</button>
      <button type="button" class="rc-hero__link" data-action="rec-skip" data-id="${rule.id}" data-date="${pending.date}">Esta vez não ${income ? 'entra' : 'pago'}</button>` : ''}
      ${off ? `<p class="rc-hero__status">A vez de ${dateText(off)} não conta.</p>
      <button type="button" class="rc-hero__link" data-action="rec-skip" data-undo="1" data-id="${rule.id}" data-date="${off}">Afinal conta</button>` : ''}
    </section>`));
  wrap.appendChild(el(`<div class="tiles rc-tiles${tiles.length === 3 ? ' rc-tiles--3' : ''}">${tiles.join('')}</div>`));

  // A tempo? — cada vez, com os dias de diferença.
  const seen = hist.filter((h) => h.state !== 'open');
  if (seen.length >= 2) {
    const label = (h) => (rule.frequency === 'monthly' ? mon3(h.date.slice(0, 7)) : rule.frequency === 'yearly' ? h.date.slice(0, 4) : `${day(h.date)}/${Number(h.date.slice(5, 7))}`);
    const cells = hist.map((h) => {
      const mark = h.state === 'ok' ? iconCheck : h.state === 'late' ? `+${h.delay} d` : h.state === 'missed' ? iconOver : '';
      const tip = `${label(h)}: ${h.state === 'ok' ? (income ? 'entrou no dia' : 'paga no dia') : h.state === 'late' ? `${plural(h.delay, 'dia', 'dias')} depois` : h.state === 'missed' ? 'em atraso, por marcar' : 'ainda não chegou'}`;
      return `<span class="rc-cellw" title="${tip}" aria-label="${tip}"><span class="rc-cell rc-cell--${h.state}">${mark}</span><small>${label(h)}</small></span>`;
    }).join('');
    const paid = seen.filter((h) => h.tx);
    const lateL = paid.filter((h) => h.delay > 0);
    const missed = seen.filter((h) => h.state === 'missed');
    let text = `${income ? 'Entrou' : 'Pagaste'} <b>${plural(paid.length, 'vez', 'vezes')}</b> de ${seen.length}`;
    text += lateL.length ? `; ${lateL.length === 1 ? '1 vez' : `${lateL.length} vezes`} ${lateL.length === 1 ? `${plural(lateL[0].delay, 'dia', 'dias')}` : `até ${plural(Math.max(...lateL.map((h) => h.delay)), 'dia', 'dias')}`} depois.` : ', sempre no dia.';
    if (!paid.length) text = `Nenhuma das <b>${seen.length} vezes</b> está marcada.`;
    else if (missed.length) text += ` ${plural(missed.length, 'vez ficou', 'vezes ficaram')} por marcar.`;
    if (rule.frequency === 'monthly' && lateL.length >= 3) {
      const typical = Math.round(lateL.reduce((s, h) => s + day(h.tx.date), 0) / lateL.length);
      if (income) {
        const outsBefore = STATE.recurring.filter((r) => isLive(r, today) && !isIncome(r) && r.frequency === 'monthly' && day(r.startDate) >= day(rule.startDate) && day(r.startDate) < typical);
        text += outsBefore.length ? ` Nesses meses, ${escapeHtml(listText(outsBefore.map(ruleName)))} sai antes de ${nameHtml(rule)} entrar.` : ` Conta com ele perto do dia ${typical}.`;
      } else text += ` Costumas pagar perto do dia ${typical}: podes mudar a data para não aparecer como atrasada.`;
    }
    wrap.appendChild(el(`
      <section class="card" aria-label="${income ? 'Entra a tempo' : 'Pagas a tempo'}">
        <p class="card__q">${income ? 'Entra a tempo?' : 'Pagas a tempo?'} <span class="opt">· as últimas ${hist.length} vezes</span></p>
        <p class="card__a">${text}</p>
        <div class="rc-cells" style="grid-template-columns:repeat(${Math.max(4, hist.length)},minmax(0,1fr))">${cells}</div>
      </section>`));
  }

  // Quanto entrou / pagaste — o valor de cada vez.
  const paidH = hist.filter((h) => h.tx);
  if (paidH.length >= 2) {
    const ch = valueChanges(today).find((c) => c.rule.id === rule.id);
    const lbl = (h) => (rule.frequency === 'weekly' ? `${day(h.date)}/${Number(h.date.slice(5, 7))}` : rule.frequency === 'yearly' ? h.date.slice(0, 4) : mon3(h.date.slice(0, 7)));
    const chart = divergingColumnsHtml(hist.map((h) => ({ label: lbl(h), value: h.amount || 0, current: h === paidH[paidH.length - 1], tip: `${lbl(h)}: ${h.tx ? formatKz(h.amount) : 'ainda não'}` })), short, income ? {} : { spend: true });
    let text;
    if (ch && ch.kind === 'change') text = `${ch.to > ch.from ? 'Subiu' : 'Desceu'} de <b class="v">${formatKz(ch.from)} para ${formatKz(ch.to)}</b> em ${low(ch.since)}${ch.pct != null ? ` (${ch.pct > 0 ? '+' : '−'}${formatPct(Math.abs(ch.pct))})` : ''}: ${ch.to > ch.from ? 'mais' : 'menos'} <span class="v">${formatKz(Math.abs(ch.perYear))}</span> por ano.`;
    else if (ch && ch.kind === 'range') text = `Varia entre <b class="v">${formatKz(ch.min)} e ${formatKz(ch.max)}</b>; em média <span class="v">${formatKz(ch.avg)}</span>.${rule.variable ? '' : ' Muda quase sempre: em Editar, liga “O valor varia” e as contas passam a usar a média.'}`;
    else text = `Sempre <b class="v">${formatKz(paidH[paidH.length - 1].amount)}</b>.`;
    const stale = ch && ch.stale;
    const card = el(`
      <section class="card" aria-label="${income ? 'Quanto entrou' : 'Quanto pagaste'}">
        <p class="card__q">${income ? 'Quanto entrou' : 'Quanto pagaste'}</p>
        <p class="card__a">${text}</p>
        <div class="rc-vals rc-vals--${income ? 'in' : 'out'}">${chart}</div>
        ${stale ? `<button type="button" class="btn btn-block rc-soft" data-action="rec-use-amount" data-id="${rule.id}" data-amount="${ch.to}">Usar <span class="v">${formatKz(ch.to)}</span> daqui para a frente</button>` : ''}
      </section>`);
    wireTips(card.querySelector('[data-viz]'));
    wrap.appendChild(card);
  }

  // Numa entrada: quanto dela já tem destino (as recorrentes que saem).
  if (income && live && sp.outs.length) {
    const top = sp.outs.slice(0, 3);
    const restV = sp.outs.slice(3).reduce((s, x) => s + x.value, 0);
    const free = mv - sp.outTotal;
    const tone = (x, k) => (x.rule.category === SUPPORT_CAT ? 'rc-c-sup' : `rc-c-out${k ? k + 1 : ''}`);
    const segs = top.map((x, k) => `<i class="rc-seg ${tone(x, k)}" style="flex:${x.value} 1 0"></i>`).join('')
      + (restV ? `<i class="rc-seg rc-c-out4" style="flex:${restV} 1 0"></i>` : '')
      + (free > 0 ? `<i class="rc-seg rc-c-free" style="flex:${free} 1 0"></i>` : '');
    const legend = top.map((x, k) => `<span><i class="rc-key ${tone(x, k)}"></i>${nameHtml(x.rule)} <span class="v">${short(x.value)}</span></span>`).join('')
      + (restV ? `<span><i class="rc-key rc-c-out4"></i>outras <span class="v">${short(restV)}</span></span>` : '')
      + (free > 0 ? `<span><i class="rc-key rc-c-free"></i>livre</span>` : '');
    const others = sp.ins.filter((x) => x.rule.id !== rule.id).map((x) => ruleName(x.rule));
    const text = free >= 0
      ? `As recorrentes que saem levam <b>${P(sp.outTotal, mv)} de ${nameHtml(rule)}</b>. Ficam <b class="v">${formatKz(free)}</b>${others.length ? `, mais o que entra de ${escapeHtml(listText(others))}` : ''}.`
      : `As recorrentes que saem são mais do que ${nameHtml(rule)}: faltam <b class="v">${formatKz(-free)}</b>${others.length ? `, que vêm de ${escapeHtml(listText(others))}` : ''}.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto já tem destino">
        <p class="card__q">Quanto dele já tem destino</p>
        <p class="card__a">${text}</p>
        <div class="rc-bar rc-bar--tall" role="img" aria-label="${escapeHtml(text.replace(/<[^>]+>/g, ''))}">${segs}</div>
        <div class="rc-legend">${legend}</div>
      </section>`));
  }

  wrap.appendChild(el(`
    <div class="stack-sm rc-acts">
      <div class="rc-acts2">
        <button type="button" class="btn btn-block" data-action="open-recurring-form" data-id="${rule.id}">${catIconSvg('pencil')}Editar</button>
        <button type="button" class="btn btn-block" data-action="rec-toggle" data-id="${rule.id}">${rule.active === false ? 'Retomar' : 'Pausar'}</button>
      </div>
      <button type="button" class="btn btn-ghost btn-block" data-action="tx-find" data-q="${escapeHtml(rule.description || rule.category)}">Ver os movimentos</button>
    </div>`));
}
