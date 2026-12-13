/* =========================================================
   views/bills.js — Recorrentes: o equilíbrio entre o que entra e o que sai todos os meses.
   O mês: "Entra mais do que sai?" → Para marcar (Recebi/Paguei) → "Chega até o salário entrar?" →
   "Quanto entra e quanto sai por mês?" → "O que vem aí?" → "O que mudou de valor?" → "Isto parece recorrente" → Pausadas.
   Uma recorrente (UI.recRule): estado e Recebi/Paguei, "entra/pagas a tempo?", os valores e, numa entrada,
   quanto dela já tem destino. Sem recorrentes: o que encontrei nos movimentos e ideias para começar.
   Os cálculos vivem em core/rec-insights.js.
   ========================================================= */

import { MONTH_NAMES, SUPPORT_CAT } from '../core/constants.js';
import { el, escapeHtml } from '../core/dom.js';
import { accountById } from '../core/finance-selectors.js';
import { formatKz, formatKzCompact, formatNum, shiftMonth, todayISO } from '../core/format.js';
import { iconCheck, iconChevronLeft, iconChevronRight, iconOver } from '../core/icons.js';
import {
  cashPlan, isIncome, isLive, monthBalance, monthlyValue, nextMonths, recItems, recurringSplit, ruleHistory, ruleName,
  ruleYearTotal, suggestions, usualAmount, valueChanges
} from '../core/rec-insights.js';
import { isAuto, ruleRhythm } from '../core/recurring.js';
import { STATE, UI } from '../core/state.js';
import { catDotHtml } from '../ui/widgets.js';
import { divergingColumnsHtml, inOutColumnsHtml, stepLineHtml, wireTips } from '../ui/viz.js';

const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const low = (k) => monthName(k).toLowerCase();
const mon3 = (k) => low(k).slice(0, 3);
const day = (iso) => Number(iso.slice(8, 10));
const dateText = (iso) => `${day(iso)} de ${low(iso.slice(0, 7))}`;
const short = (v) => formatKzCompact(v).replace('Kz ', '');
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const pct = (a, b) => (b > 0 ? Math.round((a / b) * 100) : 0);
const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);
const signedKz = (v, income) => `${income ? '+' : '−'}${formatNum(v)}`;
const answer = (html, bad = false) => `<p class="flow__answer${bad ? ' flow__answer--bad' : ''}">${bad ? iconOver : ''}<span>${html}</span></p>`;
const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;
const nameHtml = (rule) => escapeHtml(ruleName(rule));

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

/* ======================= Entra mais do que sai? ======================= */

function balanceCard(mKey, items, today) {
  const cur = today.slice(0, 7);
  const past = mKey < cur, future = mKey > cur;
  const b = monthBalance(items);
  const max = Math.max(b.inTotal, b.outTotal) || 1;
  const late = items.filter((i) => i.late);
  const title = future ? `O que entra e sai em ${low(mKey)}?` : past ? 'Entrou mais do que saiu?' : 'Entra mais do que sai?';
  const kicker = future ? 'Vai sobrar, só com as recorrentes' : past ? 'Sobrou, só com as recorrentes' : 'Sobram este mês, só com as recorrentes';

  // Barras na mesma escala: o comprimento compara o que entra com o que sai.
  const bar = (list, total, kind) => {
    const done = list.filter((i) => i.paid).reduce((s, i) => s + i.amount, 0);
    const lateV = list.filter((i) => i.late).reduce((s, i) => s + i.amount, 0);
    const rest = Math.max(0, total - done - lateV);
    const parts = [
      done ? `<i class="${kind === 'in' ? 'rc-seg rc-seg--in' : 'rc-seg rc-seg--out'}" style="flex:${done} 1 0"></i>` : '',
      lateV ? `<i class="rc-seg rc-seg--late" style="flex:${lateV} 1 0"></i>` : '',
      rest ? `<i class="${kind === 'in' ? 'rc-seg rc-seg--in-rest' : 'rc-seg rc-seg--out-rest'}" style="flex:${rest} 1 0"></i>` : ''
    ].join('');
    return `<span class="rc-bar" style="width:${((total / max) * 100).toFixed(1)}%">${parts}</span>`;
  };
  const ins = items.filter((i) => i.income), outs = items.filter((i) => !i.income);
  const row = (label, list, total, doneV, kind) => `
    <div class="rc-bal__row">
      <div class="rc-bal__top"><b>${label}</b><span><b>${formatNum(doneV)}</b> de ${formatNum(total)}</span></div>
      <div class="rc-bal__track" role="img" aria-label="${label}: ${formatKz(doneV)} de ${formatKz(total)}">
        ${total ? bar(list, total, kind) : '<span class="rc-bal__none">nenhuma</span>'}
        ${kind === 'out' && b.net > 0 && b.outTotal / max < 0.75 ? `<span class="rc-bal__left">sobra ${formatNum(b.net)}</span>` : ''}
      </div>
    </div>`;

  // A resposta: sim/não, o que falta receber e pagar, e o que está atrasado.
  let text;
  if (!b.inTotal) {
    text = `Ainda não tens entradas recorrentes. Junta o salário (ou o que recebes todos os meses) para veres quanto sobra.`;
  } else if (future) {
    text = `Vão entrar <b>${formatKz(b.inTotal)}</b> e sair <b>${formatKz(b.outTotal)}</b>.`;
  } else {
    const yes = b.net >= 0;
    text = past
      ? `<b class="${yes ? 'rc-yes' : ''}">${yes ? 'Sim.' : 'Não.'}</b> Entrou ${formatKz(b.inTotal)} e saiu ${formatKz(b.outTotal)}.`
      : `<b class="${yes ? 'rc-yes' : ''}">${yes ? 'Sim.' : 'Não.'}</b> Entram ${formatKz(b.inTotal)} e saem ${formatKz(b.outTotal)}${yes ? '' : `: faltam ${formatKz(-b.net)}`}.`;
    const inLeft = ins.filter((i) => !i.paid), outLeft = outs.filter((i) => !i.paid);
    if (!past && (inLeft.length || outLeft.length)) {
      const bigIn = inLeft.length ? inLeft.reduce((a, x) => (x.amount > a.amount ? x : a)) : null;
      const bits = [];
      if (inLeft.length) bits.push(`receber <b>${formatKz(inLeft.reduce((s, i) => s + i.amount, 0))}</b>${bigIn.amount >= 0.6 * inLeft.reduce((s, i) => s + i.amount, 0) ? ` (${nameHtml(bigIn.rule)}, dia ${day(bigIn.date)})` : ''}`);
      if (outLeft.length) bits.push(`pagar <b>${formatKz(outLeft.reduce((s, i) => s + i.amount, 0))}</b>`);
      text += ` Ainda falta ${bits.join(' e ')}.`;
    } else if (!past) text += ' Está tudo recebido e pago.';
    if (late.length) {
      text += late.length === 1
        ? ` ${nameHtml(late[0].rule)} ${past ? 'ficou por marcar' : late[0].income ? 'ainda não entrou' : 'está atrasada'}.`
        : ` ${late.length} ${past ? 'ficaram por marcar' : 'estão atrasadas'}.`;
    }
  }

  return el(`
    <section class="card rc-bal" aria-label="${title}">
      ${head(title)}
      <p class="an-kicker">${kicker}</p>
      <p class="an-big ${b.net >= 0 ? 'rc-pos' : 'rc-neg'}"><span>${b.net >= 0 ? '+Kz' : '−Kz'}</span> ${formatNum(Math.abs(b.net))}</p>
      ${row('Entra', ins, b.inTotal, b.inDone, 'in')}
      ${row('Sai', outs, b.outTotal, b.outDone, 'out')}
      <div class="rc-legend">
        <span><i class="rc-key rc-seg--in"></i>${past || !future ? 'recebido' : 'entra'}</span>
        <span><i class="rc-key rc-seg--out"></i>pago</span>
        ${late.length ? '<span><i class="rc-key rc-seg--late"></i>atrasado</span>' : ''}
        ${future || items.some((i) => !i.paid && !i.late) ? '<span><i class="rc-key rc-seg--out-rest"></i>ainda não</span>' : ''}
      </div>
      ${answer(text, !past && !future && b.net < 0)}
      ${!b.inTotal ? '<button type="button" class="btn btn-block rc-soft" data-action="rec-idea" data-name="Salário" data-type="income">Juntar o salário</button>' : ''}
    </section>`);
}

/* ======================= Para marcar / Feitas ======================= */

function itemRow(i) {
  const { rule, date, paid, auto, income } = i;
  let when = `${rule.frequency === 'weekly' ? `${whenShort(rule).replace(/^(às|aos) /, '').replace(/s$/, '')}, ` : ''}dia ${day(date)}`;
  if (!paid && i.late) when = `<span class="rc-late">${iconOver}${income ? 'ainda não entrou' : 'atrasada'} · dia ${day(date)}</span>`;
  else if (!paid && i.isToday) when = '<span class="rc-today">hoje</span>';
  const acc = STATE.accounts.length > 1 && rule.accountId ? accountById(rule.accountId) : null;
  if (acc && !paid && !i.late) when += ` · ${escapeHtml(acc.name)}`;
  if (rule.variable && !paid) when += ' · o valor varia';
  let action;
  if (paid) action = `<button type="button" class="paid-tag" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}" aria-label="Desfazer: ${nameHtml(rule)}">${iconCheck}${income ? 'entrou' : 'paga'}</button>`;
  else if (auto) action = '<span class="rc-auto">automática</span>';
  else action = `<button type="button" class="${income ? 'pay-btn' : 'pay-btn pay-btn--out'}" data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}">${income ? 'Recebi' : 'Paguei'}</button>`;
  return `
    <div class="rc-row${paid ? ' is-done' : ''}">
      <button type="button" class="rc-row__main" data-action="rec-open" data-id="${rule.id}">
        ${catDotHtml(rule.category || 'Outros', rule.type, '', rule.description)}
        <span class="rc-row__body">
          <span class="rc-row__name">${nameHtml(rule)}</span>
          <span class="rc-row__sub"><b class="${income ? 'pos' : ''}">${rule.variable && !paid ? '≈ ' : ''}${signedKz(i.amount, income)}</b> · ${when}</span>
        </span>
      </button>
      ${action}
    </div>`;
}

function todoSection(items) {
  const frag = document.createDocumentFragment();
  const open = items.filter((i) => !i.paid).sort((a, b) => (b.late - a.late) || a.date.localeCompare(b.date));
  const done = items.filter((i) => i.paid);
  const inLeft = open.filter((i) => i.income).reduce((s, i) => s + i.amount, 0);
  const outLeft = open.filter((i) => !i.income).reduce((s, i) => s + i.amount, 0);
  if (open.length) {
    const sub = [inLeft ? `+${formatNum(inLeft)}` : '', outLeft ? `−${formatNum(outLeft)}` : ''].filter(Boolean).join(' · ');
    frag.appendChild(el(`<div class="section-head"><h2>Para marcar <span class="section-head__n">${open.length}</span></h2><span class="section-head__sub">${sub}</span></div>`));
  }
  const doneIn = done.filter((i) => i.income).reduce((s, i) => s + i.amount, 0);
  const doneOut = done.filter((i) => !i.income).reduce((s, i) => s + i.amount, 0);
  const doneRow = done.length ? `
    <button type="button" class="rc-row rc-done" data-action="rec-done-toggle" aria-expanded="${UI.recDoneOpen}">
      <span class="rc-done__ico">${iconCheck}</span>
      <span class="rc-row__body">
        <span class="rc-row__name">Feitas ${done.length}</span>
        <span class="rc-row__sub">${[doneIn ? `entrou ${formatNum(doneIn)}` : '', doneOut ? `saiu ${formatNum(doneOut)}` : ''].filter(Boolean).join(' · ')}</span>
      </span>
      <span class="rc-done__chev${UI.recDoneOpen ? ' is-open' : ''}">${iconChevronRight}</span>
    </button>
    ${UI.recDoneOpen ? done.map(itemRow).join('') : ''}` : '';
  frag.appendChild(el(`<div class="card rc-list">${open.map(itemRow).join('')}${doneRow}</div>`));
  return frag;
}

/* ======================= Chega até o salário entrar? ======================= */

function cashCard(today) {
  const plan = cashPlan(today);
  if (!plan) return null;
  const a = plan.anchor;
  const title = a ? `Chega até ${a.name.length <= 18 ? escapeHtml(a.name) : 'a próxima entrada'} entrar?` : 'Chega até ao fim do mês?';
  const marks = plan.marks.map((m) => ({ ...m, tip: `Dia ${m.day}: ${escapeHtml(m.names.join(', '))}` }));
  const chart = stepLineHtml(plan.days, marks, short, {
    today: plan.tDay, low: plan.low,
    anchor: a ? { day: a.day, label: escapeHtml(a.name.length <= 10 ? a.name.toLowerCase() : 'entrada') } : null,
    aria: `Total nas contas em ${low(plan.mKey)}: ${formatKz(plan.days[plan.tDay - 1].value)} hoje, ${formatKz(plan.low.value)} no dia ${plan.low.day} e ${formatKz(plan.end)} no fim do mês`
  });
  const accRows = plan.accounts.map((x) => {
    const sub = x.short && x.culprit
      ? `tens ${formatNum(x.start)}${x.ins ? ` + ${formatNum(x.ins)} a entrar` : ''} · ${nameHtml(x.culprit.rule)} ${formatNum(x.culprit.amount)} no dia ${x.minDay}`
      : `no mínimo ${formatNum(x.min)}${x.minDay > plan.tDay ? `, a dia ${x.minDay}` : ', hoje'}`;
    return `
      <div class="rc-acc">
        <span><b>${escapeHtml(x.name)}</b><small>${sub}</small></span>
        <span class="${x.short ? 'rc-acc__bad' : 'rc-acc__ok'}">${x.short ? `faltam ${formatNum(x.short)}` : 'chega'}</span>
      </div>`;
  }).join('');
  const shortAcc = plan.accounts.find((x) => x.short);
  // De onde pode vir: a conta que, mesmo depois do que lhe sai, ainda tem o que falta.
  const from = shortAcc ? plan.accounts.filter((x) => x !== shortAcc && x.min >= shortAcc.short).sort((p, q) => q.min - p.min)[0]
    || STATE.accounts.filter((x) => x.id !== shortAcc.id && !plan.accounts.some((p) => p.id === x.id)).map((x) => ({ id: x.id, name: x.name })).find(Boolean) : null;

  let text;
  const before = a ? `Até ${escapeHtml(a.name)} entrar (dia ${a.day}) saem <b>${formatKz(a.outBefore)}</b>${a.inBefore ? ` e entram ${formatKz(a.inBefore)}` : ''}.` : `Até ao fim do mês saem <b>${formatKz(plan.outLeft)}</b>.`;
  if (plan.low.value < 0) text = `${before} <b>No total não chega:</b> no dia ${plan.low.day} faltam ${formatKz(-plan.low.value)}.`;
  else if (shortAcc) text = `${before} No total chega, mas no <b>${escapeHtml(shortAcc.name)} faltam ${formatKz(shortAcc.short)}</b>${shortAcc.culprit ? ` para ${nameHtml(shortAcc.culprit.rule)}, no dia ${shortAcc.minDay}` : ''}.`;
  else text = `${before} Chega: o total mais baixo nas contas é <b>${formatKz(plan.low.value)}</b>, no dia ${plan.low.day}.`;

  const card = el(`
    <section class="card" aria-label="Chega o dinheiro">
      ${head(title, 'O que tens nas contas, dia a dia, com o que entra e sai')}
      ${chart}
      <div class="rc-legend">
        <span><i class="rc-key rc-key--dot rc-seg--in"></i>entra</span>
        <span><i class="rc-key rc-key--dot rc-key--out"></i>sai</span>
        <span><i class="rc-key rc-key--dash"></i>o que vem</span>
      </div>
      ${accRows ? `<div class="rc-accs">${accRows}</div>` : ''}
      ${answer(text, plan.low.value < 0 || !!shortAcc)}
      ${shortAcc && from ? `<button type="button" class="btn btn-block rc-soft" data-action="rec-transfer" data-from="${from.id}" data-to="${shortAcc.id}" data-amount="${Math.ceil(shortAcc.short / 100) * 100}">Passar ${formatNum(Math.ceil(shortAcc.short / 100) * 100)} do ${escapeHtml(from.name)} para o ${escapeHtml(shortAcc.name)}</button>` : ''}
    </section>`);
  wireTips(card.querySelector('[data-viz]'));
  return card;
}

/* ======================= Quanto entra e quanto sai por mês? ======================= */

function splitCard(today) {
  const sp = recurringSplit(today);
  if (!sp.ins.length && !sp.outs.length) return null;
  const max = Math.max(sp.inTotal, sp.outTotal) || 1;
  const inBar = sp.ins.map((x) => `<i class="rc-seg rc-seg--in" style="flex:${x.value} 1 0"></i>`).join('');
  const outBar = `<i class="rc-seg rc-seg--out" style="flex:${sp.outTotal} 1 0"></i>${sp.free > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${sp.free} 1 0"></i>` : ''}`;
  const row = (x, income) => `
    <button type="button" class="an-list__row rc-wrow" data-action="rec-open" data-id="${x.rule.id}">
      <span><b>${nameHtml(x.rule)}</b><small>${weightNote(x.rule, today)}</small></span>
      <b class="${income ? 'pos' : ''}">${signedKz(x.value, income)}</b>
    </button>`;
  const cut = sp.outs.length > 7 ? 6 : 7, keep = sp.outs.slice(0, cut), rest = sp.outs.slice(cut);
  let text;
  if (!sp.ins.length) text = `Saem <b>${formatKz(sp.outTotal)}</b> por mês e ainda não tens entradas recorrentes. Junta o salário para veres quanto fica livre.`;
  else if (sp.free < 0) text = `O que sai todos os meses é mais do que o que entra: <b>faltam ${formatKz(-sp.free)} por mês</b>.`;
  else {
    const top = sp.outs[0];
    text = `Do que entra todos os meses, <b>${sp.share}% já tem destino</b>. Ficam livres <b>${formatKz(sp.free)}</b>: é com isso que contas para o dia a dia e para guardar.`;
    if (top && pct(top.value, sp.inTotal) >= 30) text += ` ${nameHtml(top.rule)} sozinha leva ${pct(top.value, sp.inTotal)}%.`;
  }
  return el(`
    <section class="card" aria-label="Quanto entra e quanto sai por mês">
      ${head('Quanto entra e quanto sai por mês?', 'Um mês normal: as semanais vezes 4,3; as anuais a dividir por 12')}
      <div class="rc-split" role="img" aria-label="Entram ${formatKz(sp.inTotal)} por mês; saem ${formatKz(sp.outTotal)}${sp.free > 0 ? `; ficam livres ${formatKz(sp.free)}` : ''}">
        <span class="rc-split__lab">Entra</span><span class="rc-bar" style="width:${((sp.inTotal / max) * 100).toFixed(1)}%">${inBar || ''}</span>
        <span class="rc-split__lab">Sai</span><span class="rc-bar" style="width:${(((sp.outTotal + Math.max(0, sp.free)) / max) * 100).toFixed(1)}%">${outBar}</span>
      </div>
      ${sp.ins.length && sp.outs.length ? `<div class="rc-split__foot"><span>${sp.share}% já tem destino</span>${sp.free > 0 ? `<span class="rc-pos">livre ${formatNum(sp.free)}</span>` : `<span class="rc-neg">faltam ${formatNum(-sp.free)}</span>`}</div>` : ''}
      <div class="an-list">
        ${sp.ins.length ? `<p class="rc-group">Entra · ${formatNum(sp.inTotal)}</p>${sp.ins.map((x) => row(x, true)).join('')}` : ''}
        ${sp.outs.length ? `<p class="rc-group">Sai · ${formatNum(sp.outTotal)}</p>${keep.map((x) => row(x, false)).join('')}` : ''}
        ${rest.length ? `<div class="an-list__row"><span><b>Outras ${rest.length}</b><small>${escapeHtml(listText(rest.map((x) => ruleName(x.rule))))}</small></span><b>−${formatNum(rest.reduce((s, x) => s + x.value, 0))}</b></div>` : ''}
      </div>
      ${answer(text, sp.free < 0)}
    </section>`);
}

/* ======================= O que vem aí? ======================= */

function nextCard(today) {
  const nx = nextMonths(6, today);
  if (!nx.months.some((m) => m.in || m.out)) return null;
  const t = nx.tight;
  const rows = nx.months.map((m) => ({
    label: mon3(m.key), in: m.in, out: m.out, yearly: m.yearly, net: m.net, current: m === t && (m.yearly > 0 || nx.months.some((x) => x.net !== m.net)),
    tip: `${monthName(m.key)}: entram ${formatKz(m.in)}, saem ${formatKz(m.out)}${m.yearly ? ` (${m.yearlyItems.map((y) => ruleName(y.rule)).join(', ')})` : ''}; sobram ${formatKz(m.net)}`
  }));
  const bits = [];
  const yi = t.yearlyItems.length ? t.yearlyItems.reduce((a, b) => (b.amount > a.amount ? b : a)) : null;
  if (yi) bits.push(`<b>${monthName(t.key)}</b> é o mais apertado: sai ${nameHtml(yi.rule)} (${formatKz(yi.amount)}) e ${t.net >= 0 ? `sobram ${formatKz(t.net)}` : `faltam ${formatKz(-t.net)}`}.`);
  else if (t.net < 0) bits.push(`Em <b>${low(t.key)}</b> sai mais do que entra: faltam ${formatKz(-t.net)}.`);
  nx.ends.forEach((e) => bits.push(`Em <b>${low(e.from)} acaba ${nameHtml(e.rule)}</b>: passam a entrar menos ${formatKz(e.value)} por mês.`));
  if (!bits.length) bits.push('Os próximos meses são iguais a este: nada fora do normal.');
  // Guardar para a maior anual que vem: um tanto por mês até lá.
  const big = nx.months.flatMap((m) => m.yearlyItems).sort((a, b) => b.amount - a.amount)[0];
  let save = '';
  if (big) {
    const n = Math.max(1, (Number(big.date.slice(0, 4)) - Number(today.slice(0, 4))) * 12 + Number(big.date.slice(5, 7)) - Number(today.slice(5, 7)));
    const per = Math.ceil(big.amount / n / 1000) * 1000;
    bits.push(`Guarda ${formatKz(per)} por mês até lá e ${low(big.date.slice(0, 7))} fica igual aos outros.`);
    save = `<button type="button" class="btn btn-block rc-soft" data-action="rec-goal" data-name="${nameHtml(big.rule)}" data-amount="${big.amount}" data-date="${big.date}">Criar objetivo no Futuro</button>`;
  }
  const card = el(`
    <section class="card" aria-label="O que vem aí">
      ${head('O que vem aí?', 'Os próximos 6 meses: entra por cima, sai por baixo')}
      ${inOutColumnsHtml(rows, short)}
      <div class="rc-legend">
        <span><i class="rc-key rc-seg--in"></i>entra</span>
        <span><i class="rc-key rc-key--out"></i>sai</span>
        ${nx.months.some((m) => m.yearly) ? '<span><i class="rc-key rc-key--yr"></i>anual</span>' : ''}
        <span>número: o que sobra</span>
      </div>
      ${answer(bits.join(' '), nx.months.some((m) => m.net < 0))}
      ${save}
    </section>`);
  wireTips(card.querySelector('[data-viz]'));
  return card;
}

/* ======================= O que mudou de valor? ======================= */

function changesCard(today) {
  const list = valueChanges(today).filter((c) => c.kind !== 'stale').slice(0, 5);
  if (!list.length) return null;
  const rows = list.map((c) => {
    const income = isIncome(c.rule);
    if (c.kind === 'range') {
      return `
        <button type="button" class="an-list__row rc-wrow" data-action="rec-open" data-id="${c.rule.id}">
          <span><b>${nameHtml(c.rule)}</b><small>o valor varia · últimas ${c.n} vezes</small></span>
          <b>${formatNum(c.min)} a ${formatNum(c.max)}</b>
        </button>`;
    }
    return `
      <div class="an-list__row rc-wrow">
        <button type="button" class="rc-chg" data-action="rec-open" data-id="${c.rule.id}">
          <span><b>${nameHtml(c.rule)}</b><small>${formatNum(c.from)} → <b class="${income && c.to > c.from ? 'pos' : ''}">${formatNum(c.to)}</b>${c.pct != null ? ` · ${c.pct > 0 ? '+' : '−'}${Math.abs(c.pct)}%` : ''} · desde ${low(c.since)}</small></span>
          ${c.stale ? '' : `<b class="rc-chg__v${income && c.to > c.from ? ' pos' : ''}">${formatNum(c.to)}</b>`}
        </button>
        ${c.stale ? `<button type="button" class="rc-use" data-action="rec-use-amount" data-id="${c.rule.id}" data-amount="${c.to}">Usar ${formatNum(c.to)}</button>` : ''}
      </div>`;
  }).join('');
  const ch = list.filter((c) => c.kind === 'change');
  const inUp = ch.filter((c) => isIncome(c.rule)).reduce((s, c) => s + c.perMonth, 0);
  const outUp = ch.filter((c) => !isIncome(c.rule)).reduce((s, c) => s + c.perMonth, 0);
  let text;
  if (!ch.length) text = 'Nada mudou de valor; só estas variam de mês para mês.';
  else {
    const parts = [];
    if (inUp) parts.push(`o que entra ${inUp > 0 ? 'subiu' : 'desceu'} <b>${formatKz(Math.abs(inUp))} por mês</b>`);
    if (outUp) parts.push(`o que sai ${outUp > 0 ? 'subiu' : 'desceu'} <b>${formatKz(Math.abs(outUp))}</b>`);
    const net = inUp - outUp;
    text = `${parts.join('; ').replace(/^o/, 'O')}. ${net >= 0 ? `Ficam mais ${formatKz(net)} livres por mês.` : `Ficam menos ${formatKz(-net)} livres por mês.`}`;
  }
  return el(`
    <section class="card" aria-label="O que mudou de valor">
      ${head('O que mudou de valor?', 'Pelo que entrou e saiu de facto nos últimos meses')}
      <div class="an-list">${rows}</div>
      ${answer(text)}
    </section>`);
}

/* ======================= Isto parece recorrente ======================= */

function suggestRows(list) {
  return list.map((s) => {
    const income = s.type === 'income';
    const months = s.months.slice(-3).map(mon3);
    return `
      <div class="an-list__row rc-sug">
        <span class="rc-sug__ico ${income ? 'rc-pos' : ''}">${income ? '↑' : '↓'}</span>
        <span><b>${escapeHtml(s.name)}</b><small><b class="${income ? 'pos' : ''}">${signedKz(s.amount, income)}</b> · ${s.months.length > 3 ? `${s.months.length} meses seguidos` : listText(months)}, perto do dia ${s.day}</small></span>
        <button type="button" class="rc-use" data-action="rec-suggest-add" data-key="${escapeHtml(s.key)}">Juntar</button>
        <button type="button" class="rc-x" data-action="rec-suggest-no" data-key="${escapeHtml(s.key)}" aria-label="Não é recorrente: ${escapeHtml(s.name)}">×</button>
      </div>`;
  }).join('');
}

function suggestCard(today) {
  const list = suggestions(today);
  if (!list.length) return null;
  return el(`
    <section class="card" aria-label="Isto parece recorrente">
      ${head('Isto parece recorrente', 'Repete-se todos os meses e ainda não está aqui')}
      <div class="an-list">${suggestRows(list)}</div>
      <p class="rc-foot">“Juntar” abre a recorrente já preenchida. Se não for, toca em × e não volta a aparecer.</p>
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
            <span class="rc-row__sub">${signedKz(r.amount, isIncome(r))} · ${r.endDate && r.endDate < today ? `terminou em ${low(r.endDate.slice(0, 7))}` : 'pausada'}</span>
          </span>
          ${iconChevronRight}
        </button>`).join('')}
    </div>`));
  return frag;
}

/* ======================= Sem recorrentes ======================= */

const IDEAS = [
  ['Salário', 'income', 'Salário'], ['Renda que recebes', 'income', 'Renda'], ['Explicações, biscates', 'income', 'Explicações'],
  ['Renda', 'expense', 'Renda'], ['Luz (ENDE)', 'expense', 'Luz'], ['Água (EPAL)', 'expense', 'Água'], ['Internet', 'expense', 'Internet'],
  ['TV (ZAP, DStv)', 'expense', 'TV'], ['Saldo Unitel', 'expense', 'Saldo Unitel'], ['Propinas', 'expense', 'Propinas'], ['Apoio a alguém', 'expense', '']
];

function renderEmpty(wrap, today) {
  wrap.appendChild(el(`
    <section class="card rc-intro">
      <h2>O que entra e sai todos os meses?</h2>
      <p>Regista o salário, a renda, as propinas… uma vez. Depois, cada mês é só tocar em “Recebi” ou “Paguei”, e vês quanto sobra e se o dinheiro chega até o salário entrar.</p>
    </section>`));
  const found = suggestions(today);
  if (found.length) {
    wrap.appendChild(el(`
      <section class="card" aria-label="Encontrei nos teus movimentos">
        ${head('Encontrei nos teus movimentos', 'Repete-se todos os meses')}
        <div class="an-list">${suggestRows(found)}</div>
      </section>`));
  }
  wrap.appendChild(el(`
    <section class="card" aria-label="Ideias para começar">
      ${head(found.length ? 'Ou começa por uma destas' : 'Começa por uma destas', 'Abre já com o nome e a categoria')}
      <div class="rc-ideas">
        ${IDEAS.map(([label, type, name]) => `<button type="button" class="chip" data-action="rec-idea" data-name="${name}" data-type="${type}"${label === 'Apoio a alguém' ? ` data-cat="${SUPPORT_CAT}"` : ''}><i class="${type === 'income' ? 'rc-idea-dot rc-idea-dot--in' : 'rc-idea-dot'}"></i>${label}</button>`).join('')}
      </div>
    </section>`));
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
  const items = recItems(mKey, today);
  if (items.length) {
    wrap.appendChild(balanceCard(mKey, items, today));
    wrap.appendChild(todoSection(items));
  } else {
    wrap.appendChild(el(`<div class="card rc-intro"><h2>Nada em ${low(mKey)}</h2><p>Nenhuma recorrente cai neste mês.</p></div>`));
  }
  if (mKey === cur) {
    [cashCard(today), splitCard(today), nextCard(today), changesCard(today), suggestCard(today)].forEach((c) => c && wrap.appendChild(c));
  }
  const paused = pausedSection(today);
  if (paused) wrap.appendChild(paused);
}

/* ======================= Uma recorrente ======================= */

function renderRule(main, rule, today) {
  const wrap = el('<div class="stack rc an"></div>');
  main.appendChild(wrap);
  const income = isIncome(rule);
  const live = isLive(rule, today);
  const cur = today.slice(0, 7);
  const hist = ruleHistory(rule, today);
  const acc = rule.accountId ? accountById(rule.accountId) : null;
  const rhythm = ruleRhythm(rule);
  const kicker = [rhythm.charAt(0).toUpperCase() + rhythm.slice(1), acc ? `${income ? 'para o' : 'do'} ${escapeHtml(acc.name)}` : '', isAuto(rule) ? 'regista-se sozinha' : income ? 'marcas quando entra' : 'marcas quando pagas'].filter(Boolean).join(' · ');

  // Estado: a vez por marcar mais antiga (atrasada) ou a próxima.
  const pending = hist.find((h) => h.state === 'missed') || hist.find((h) => h.state === 'open');
  let status = '', bad = false;
  if (!live) status = rule.endDate && rule.endDate < today ? `Terminou a ${dateText(rule.endDate)}` : 'Pausada: não aparece nos meses';
  else if (pending && pending.state === 'missed') { bad = !income; status = income ? `Ainda não entrou (era dia ${day(pending.date)})` : `Atrasada desde ${dateText(pending.date)}`; }
  else if (pending) {
    const n = Math.round((Date.parse(pending.date) - Date.parse(today)) / 864e5);
    status = n === 0 ? `${income ? 'Entra' : 'Paga-se'} hoje` : `${income ? 'Entra' : 'Paga-se'} daqui a ${plural(n, 'dia', 'dias')}, a ${dateText(pending.date)}`;
  }
  const canMark = live && pending && !isAuto(rule) && (pending.state === 'missed' || pending.date.slice(0, 7) === cur);
  const markLabel = pending && pending.date > today ? (income ? `Já entrou: Recebi` : `Já paguei`) : `${income ? 'Recebi' : 'Paguei'} ${formatKz(usualAmount(rule))}`;

  const sp = recurringSplit(today);
  const mv = monthlyValue(rule);
  const tile2 = income
    ? (sp.outTotal > 0 ? `<div><span>Paga o que sai</span><b>${(Math.round((mv / sp.outTotal) * 10) / 10).toLocaleString('pt-PT')} vezes</b></div>` : '')
    : (sp.inTotal > 0 ? `<div><span>Do que entra</span><b>${pct(mv, sp.inTotal)}%</b></div>` : '');
  wrap.appendChild(el(`
    <section class="card" aria-label="${nameHtml(rule)}">
      <p class="an-kicker">${kicker}</p>
      <p class="an-big ${income ? 'rc-pos' : ''}"><span>${income ? '+Kz' : 'Kz'}</span> ${formatNum(usualAmount(rule))}${rule.variable ? '<small class="rc-approx"> em média</small>' : ''}</p>
      ${status ? `<p class="rc-status${bad ? ' is-bad' : ''}">${bad ? iconOver : ''}${status}</p>` : ''}
      ${canMark ? `<button type="button" class="btn btn-accent btn-block" data-action="pay-occurrence" data-id="${rule.id}" data-date="${pending.date}">${markLabel}</button>` : ''}
      <div class="mv-tiles an-tiles${tile2 ? ' an-tiles--3' : ''}">
        <div><span>Em ${cur.slice(0, 4)}</span><b>${short(ruleYearTotal(rule, cur.slice(0, 4)))}</b></div>
        ${tile2}
        <div><span>Desde</span><b>${mon3(rule.startDate.slice(0, 7))} ${rule.startDate.slice(0, 4)}</b></div>
      </div>
    </section>`));

  // A tempo? — cada vez, com os dias de diferença.
  const seen = hist.filter((h) => h.state !== 'open');
  if (seen.length >= 2) {
    const label = (h) => (rule.frequency === 'monthly' ? mon3(h.date.slice(0, 7)) : rule.frequency === 'yearly' ? h.date.slice(0, 4) : `${day(h.date)}/${Number(h.date.slice(5, 7))}`);
    const cells = hist.map((h) => {
      const mark = h.state === 'ok' ? iconCheck : h.state === 'late' ? `+${h.delay}` : h.state === 'missed' ? '!' : day(h.date);
      const cls = h.state === 'ok' ? 'rc-cell rc-cell--ok' : h.state === 'late' ? 'rc-cell rc-cell--late' : h.state === 'missed' ? 'rc-cell rc-cell--missed' : 'rc-cell';
      const tip = `${label(h)}: ${h.state === 'ok' ? (income ? 'entrou no dia' : 'paga no dia') : h.state === 'late' ? `${plural(h.delay, 'dia', 'dias')} depois` : h.state === 'missed' ? 'não foi marcada' : 'ainda não chegou'}`;
      return `<span class="${cls}" title="${tip}" aria-label="${tip}"><small>${label(h)}</small><b>${mark}</b></span>`;
    }).join('');
    const paid = seen.filter((h) => h.tx);
    const lateL = paid.filter((h) => h.delay > 0);
    const missed = seen.filter((h) => h.state === 'missed');
    let text = `${income ? 'Entrou' : 'Pagaste'} <b>${plural(paid.length, 'vez', 'vezes')}</b> de ${seen.length}`;
    text += lateL.length ? `; ${lateL.length === 1 ? '1 vez' : `${lateL.length} vezes`} ${lateL.length === 1 ? `${plural(lateL[0].delay, 'dia', 'dias')}` : `até ${plural(Math.max(...lateL.map((h) => h.delay)), 'dia', 'dias')}`} depois.` : ', sempre no dia.';
    if (missed.length) text += ` ${plural(missed.length, 'vez ficou', 'vezes ficaram')} por marcar.`;
    if (rule.frequency === 'monthly' && lateL.length >= 3) {
      const typical = Math.round(lateL.reduce((s, h) => s + day(h.tx.date), 0) / lateL.length);
      if (income) {
        const outsBefore = STATE.recurring.filter((r) => isLive(r, today) && !isIncome(r) && r.frequency === 'monthly' && day(r.startDate) >= day(rule.startDate) && day(r.startDate) < typical);
        text += outsBefore.length ? ` Nesses meses, ${escapeHtml(listText(outsBefore.map(ruleName)))} sai antes de ${nameHtml(rule)} entrar.` : ` Conta com ele perto do dia ${typical}.`;
      } else text += ` Costumas pagar perto do dia ${typical}: podes mudar a data para não aparecer como atrasada.`;
    }
    wrap.appendChild(el(`
      <section class="card" aria-label="${income ? 'Entra a tempo' : 'Pagas a tempo'}">
        ${head(income ? 'Entra a tempo?' : 'Pagas a tempo?', `As últimas ${hist.length} vezes, pelo dia em que marcaste`)}
        <div class="rc-cells">${cells}</div>
        <div class="rc-legend">
          <span><i class="rc-key rc-cell--ok"></i>no dia</span>
          <span><i class="rc-key rc-cell--late"></i>dias depois</span>
          ${missed.length ? '<span><i class="rc-key rc-key--missed"></i>por marcar</span>' : ''}
        </div>
        ${answer(text, missed.length > 0 && !income)}
      </section>`));
  }

  // Quanto entrou / pagaste — o valor de cada vez.
  const paidH = hist.filter((h) => h.tx);
  if (paidH.length >= 2) {
    const ch = valueChanges(today).find((c) => c.rule.id === rule.id);
    const lbl = (h) => (rule.frequency === 'weekly' ? `${day(h.date)}/${Number(h.date.slice(5, 7))}` : rule.frequency === 'yearly' ? h.date.slice(0, 4) : mon3(h.date.slice(0, 7)));
    const chart = divergingColumnsHtml(hist.map((h) => ({ label: lbl(h), value: h.amount || 0, current: h === paidH[paidH.length - 1], tip: `${lbl(h)}: ${h.tx ? formatKz(h.amount) : 'ainda não'}` })), short, income ? {} : { spend: true });
    let text;
    if (ch && ch.kind === 'change') text = `${ch.to > ch.from ? 'Subiu' : 'Desceu'} de <b>${formatKz(ch.from)} para ${formatKz(ch.to)}</b> em ${low(ch.since)}${ch.pct != null ? ` (${ch.pct > 0 ? '+' : '−'}${Math.abs(ch.pct)}%)` : ''}: ${ch.to > ch.from ? 'mais' : 'menos'} ${formatKz(Math.abs(ch.perMonth) * 12)} por ano.`;
    else if (ch && ch.kind === 'range') text = `Varia entre <b>${formatKz(ch.min)} e ${formatKz(ch.max)}</b>; em média ${formatKz(usualAmount(rule))}.`;
    else text = `Sempre <b>${formatKz(paidH[paidH.length - 1].amount)}</b>.`;
    const stale = ch && ch.stale;
    const card = el(`
      <section class="card" aria-label="${income ? 'Quanto entrou' : 'Quanto pagaste'}">
        ${head(income ? 'Quanto entrou?' : 'Quanto pagaste?', 'O valor de cada vez')}
        ${chart}
        ${answer(text)}
        ${stale ? `<button type="button" class="btn btn-block rc-soft" data-action="rec-use-amount" data-id="${rule.id}" data-amount="${ch.to}">Usar ${formatKz(ch.to)} daqui para a frente</button>` : ''}
      </section>`);
    wireTips(card.querySelector('[data-viz]'));
    wrap.appendChild(card);
  }

  // Numa entrada: quanto dela já tem destino (as recorrentes que saem).
  if (income && live && sp.outs.length) {
    const top = sp.outs.slice(0, 3);
    const restV = sp.outs.slice(3).reduce((s, x) => s + x.value, 0);
    const free = mv - sp.outTotal;
    const tones = ['rc-seg rc-seg--out', 'rc-seg rc-seg--out2', 'rc-seg rc-seg--out3'];
    const segs = top.map((x, k) => `<i class="${x.rule.category === SUPPORT_CAT ? 'rc-seg rc-seg--sup' : tones[k]}" style="flex:${x.value} 1 0"></i>`).join('')
      + (restV ? `<i class="rc-seg rc-seg--out4" style="flex:${restV} 1 0"></i>` : '')
      + (free > 0 ? `<i class="rc-seg rc-seg--free" style="flex:${free} 1 0"></i>` : '');
    const legend = top.map((x, k) => `<span><i class="rc-key ${x.rule.category === SUPPORT_CAT ? 'rc-seg--sup' : ['rc-seg--out', 'rc-seg--out2', 'rc-seg--out3'][k]}"></i>${nameHtml(x.rule)} ${formatNum(x.value)}</span>`).join('')
      + (restV ? `<span><i class="rc-key rc-seg--out4"></i>outras ${formatNum(restV)}</span>` : '');
    const others = sp.ins.filter((x) => x.rule.id !== rule.id).map((x) => ruleName(x.rule));
    const text = free >= 0
      ? `As recorrentes que saem levam <b>${pct(sp.outTotal, mv)}% de ${nameHtml(rule)}</b>. Ficam <b>${formatKz(free)}</b>${others.length ? `, mais o que entra de ${escapeHtml(listText(others))}` : ''}.`
      : `As recorrentes que saem são mais do que ${nameHtml(rule)}: faltam <b>${formatKz(-free)}</b>${others.length ? `, que vêm de ${escapeHtml(listText(others))}` : ''}.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Quanto já tem destino">
        ${head('Quanto dele já tem destino?', 'As recorrentes que saem, num mês normal')}
        <div class="rc-bar rc-bar--tall" role="img" aria-label="${escapeHtml(text.replace(/<[^>]+>/g, ''))}">${segs}</div>
        <div class="rc-legend">${legend}</div>
        ${answer(text, free < 0)}
      </section>`));
  }

  wrap.appendChild(el(`
    <div class="stack an-acts">
      <button type="button" class="btn btn-block" data-action="tx-find" data-q="${escapeHtml(rule.description || rule.category)}">Ver os movimentos</button>
      <div class="rc-acts2">
        <button type="button" class="btn btn-block" data-action="open-recurring-form" data-id="${rule.id}">Editar</button>
        <button type="button" class="btn btn-block" data-action="rec-toggle" data-id="${rule.id}">${rule.active === false ? 'Retomar' : 'Pausar'}</button>
      </div>
    </div>`));
}
