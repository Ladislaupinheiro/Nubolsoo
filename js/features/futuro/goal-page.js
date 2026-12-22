/* =========================================================
   features/futuro/goal-page.js — A página de uma meta.
   ========================================================= */

import { currentMonthKey, mon3, monthLow, monthName, monthsBack, monthYear, shiftMonth, shortDate, todayISO } from '../../core/dates.js';
import { dec, formatKz, formatPct } from '../../core/format.js';
import {
  emergencyCover, goalChangeInMonth, goalForecast, goalInfo, goalMoves, goalReachedMoveId, goalValueAt, goalWarnings
} from '../../core/goals.js';
import { potsOfGoal } from '../../core/savings.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { iconAlert, iconCheck, iconPlus } from '../../shared/icons.js';
import { bigNum, compact, more } from '../../shared/text.js';
import { divergingColumnsHtml, goalPathHtml, wireTips } from '../../shared/viz.js';
import { goalBadge, goalBarHtml, goalPil, moneyKz, moveRowHtml, potRowHtml, shortMonth } from './parts.js';

export function renderGoal(main, goal) {
  const g = goalInfo(goal);
  const pk = goalPil(goal);
  const pots = potsOfGoal(goal.id);
  const wrap = el('<div class="stack sv"></div>');
  main.appendChild(wrap);
  const cur = currentMonthKey();
  const f = goalForecast(goal);
  const c = goal.emergency ? emergencyCover(goal) : null;

  // Quanto já tens: cartão cheio na cor do pilar, com a barra, os números que contam e Guardar.
  const kicker = goal.emergency ? 'Reserva' : goal.deadline ? `Meta · até ${monthYear(goal.deadline.slice(0, 7))}` : 'Meta · sem prazo';
  const left = goal.deadline && g.daysLeft != null && g.daysLeft >= 0 ? Math.max(1, Math.round(g.daysLeft / 30.4)) : 0;
  const tiles = [];
  if (g.status !== 'done') tiles.push(`<div><span>Faltam</span><b class="v">${compact(g.remaining)}</b></div>`);
  if (c) tiles.push(`<div><span>Cobre</span><b>${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}</b></div>`);
  if (g.monthly) tiles.push(`<div><span>Por mês</span><b class="v">${compact(g.monthly)}</b></div>`);
  if (left) tiles.push(`<div><span>Tempo</span><b>${left} ${left === 1 ? 'mês' : 'meses'}</b></div>`);
  wrap.appendChild(el(`
    <section class="hero sv-hero sv-hero--${pk}" aria-label="Quanto já tens">
      <div class="sv-hero__top"><span>${kicker}</span><span>${g.status === 'done' ? `${iconCheck} ${goal.emergency ? 'completo' : 'conseguiste'}` : formatPct(g.pct)}</span></div>
      <p class="sv-hero__val">${bigNum(g.value)}<small>de <span class="v">${compact(g.target)}</span></small></p>
      ${goalBarHtml(goal, g, ' sv-bar--hero')}
      ${tiles.length ? `<div class="sv-mini">${tiles.slice(0, 3).join('')}</div>` : ''}
      <button type="button" class="btn btn-block sv-fill__btn" data-action="goal-save" data-id="${goal.id}">${iconPlus} Guardar</button>
    </section>`));

  // Vais chegar a tempo? O caminho mês a mês e para onde vai ao ritmo de agora.
  if (g.status !== 'done' && goal.target > 0) wrap.appendChild(goalPathCard(goal, g, f, c, pk));

  // Onde está o dinheiro? Cada aplicação, com o aviso junto dela.
  const warns = goalWarnings(goal);
  const advice = goal.emergency ? 'Para imprevistos, o dinheiro deve estar seguro e à mão.' : goal.deadline && g.daysLeft != null && g.daysLeft <= 365 ? 'Para menos de 1 ano, o dinheiro deve estar seguro e à mão.' : '';
  wrap.appendChild(el(`
    <section class="card" aria-label="Onde está o dinheiro desta meta">
      <p class="card__q">Onde está o dinheiro</p>
      ${advice && pots.length ? `<p class="card__b">${advice}</p>` : ''}
      <div class="sv-list">
        ${pots.length ? pots.map((p) => potRowHtml(p) + warns.filter((w) => w.potId === p.id).map((w) => `<p class="sv-inline-warn">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`).join('')).join('')
          : '<p class="card__b sv-where-empty">Ao tocares em <b>Guardar</b>, o valor fica como dinheiro guardado desta meta. Não precisas de mais nada.</p>'}
      </div>
      ${more('Está noutro sítio?', `data-action="goal-link-pot" data-id="${goal.id}"`)}
    </section>`));

  // Como foste guardando? As variações de cada mês e os movimentos.
  const moves = goalMoves(goal);
  if (moves.length) {
    const start = (goal.createdAt || moves[moves.length - 1].date).slice(0, 7);
    const span = Math.min(6, Math.max(2, monthsDiff(start, cur) + 1));
    const rows = monthsBack(span, cur).map((k) => {
      const v = goalChangeInMonth(goal, k);
      return { label: mon3(k), value: v, current: k === cur, tip: `${monthName(k)}: ${v >= 0 ? '+' : '−'}${formatKz(Math.abs(v))}` };
    });
    const withIn = rows.filter((r) => r.value > 0 && !r.current).length;
    const past = rows.filter((r) => !r.current).length;
    const reached = goalReachedMoveId(goal);
    const all = UI.goalMovesAll || moves.length <= 3;
    const list = (all ? moves : moves.slice(0, 3)).map((m) => (m.id === reached ? `<div class="sv-mark">${iconCheck} Meta atingida · ${shortDate(m.date)}</div>` : '') + moveRowHtml(m, pots.length > 1, pk)).join('');
    const a = g.status !== 'done' && past >= 2 ? (withIn === past ? `Guardaste em todos os ${past} meses.` : `Guardaste em ${withIn} dos ${past} meses.`) : `${moves.length} ${moves.length === 1 ? 'movimento' : 'movimentos'} até hoje.`;
    wrap.appendChild(el(`
      <section class="card" aria-label="Como foste guardando">
        <p class="card__q">Como foste guardando</p>
        <p class="card__a">${a}</p>
        ${g.status !== 'done' && past >= 2 && withIn < past ? '<p class="card__b">Um valor fixo por mês, logo depois do salário, torna a meta certa.</p>' : ''}
        <div class="sv-cols sv-cols--${pk}">${divergingColumnsHtml(rows, compact)}</div>
        <div class="sv-moves">${list}</div>
        ${all ? '' : more(`Ver os ${moves.length} movimentos`, 'data-action="goal-moves-all"')}
      </section>`));
  }
  qsa('[data-viz]', wrap).forEach(wireTips);
}

const monthsDiff = (a, b) => (Number(b.slice(0, 4)) - Number(a.slice(0, 4))) * 12 + Number(b.slice(5, 7)) - Number(a.slice(5, 7));
/** "Vais chegar a tempo?" (ou, sem prazo, "Quando chegas lá?") — o caminho e a resposta ao ritmo de agora. */
function goalPathCard(goal, g, f, c, pk) {
  const cur = currentMonthKey();
  const start = (goal.createdAt || todayISO()).slice(0, 7);
  const first = monthsDiff(start, cur) > 0 ? start : shiftMonth(cur, -1);
  const dlKey = goal.deadline ? goal.deadline.slice(0, 7) : null;
  const reach = f && f.reach ? f.reach : null;
  // O eixo vai até ao prazo (ou até onde chega ao ritmo de agora, se for depois), no máximo 3 anos à frente.
  let endKey = dlKey || reach || shiftMonth(cur, 12);
  if (reach && reach > endKey) endKey = reach;
  if (monthsDiff(cur, endKey) > 36) endKey = shiftMonth(cur, 36);
  if (endKey <= cur) endKey = shiftMonth(cur, 1);
  const n = monthsDiff(first, endKey) + 1;
  const curIdx = monthsDiff(first, cur);
  const keys = Array.from({ length: curIdx + 1 }, (_, i) => shiftMonth(first, i));
  const values = keys.map((k) => (k === cur ? g.value : goalValueAt(goal, `${k}-31`)));
  const d = {
    values, n, cur: curIdx, target: goal.target, rate: f ? f.rate : 0,
    deadline: dlKey && dlKey >= first ? monthsDiff(first, dlKey) : null,
    tips: keys.map((k, i) => `${monthName(k)}${k === cur ? ' (hoje)' : ''}: ${formatKz(values[i])}`),
    start: mon3(first), end: shortMonth(endKey)
  };
  const rate = f && f.rate > 0 ? moneyKz(Math.round(f.rate / 100) * 100) : '';
  const paceWord = f && f.months === 1 ? 'No último mês juntaste' : `Nos últimos ${f ? f.months : 3} meses juntaste`;
  let a, b;
  let pill = goalBadge(g, goal);
  if (g.status === 'late') {
    a = 'O prazo passou.';
    b = `Faltam ${moneyKz(g.remaining)}.${rate ? ` Ao ritmo de agora (${rate} por mês) chegas em ${monthYear(reach)}.` : ''} Muda o prazo para teres um plano novo.`;
  } else if (!goal.deadline) {
    a = rate ? `Em ${monthYear(reach)}.` : 'Ainda sem ritmo.';
    b = rate ? `${paceWord} ${rate} por mês.` : 'Guarda um valor fixo por mês e o app diz quando chegas lá.';
    if (c && c.months < 3) b += ' O ideal é cobrir 3 a 6 meses de gastos.';
  } else if (!rate) {
    a = `Se guardares ${moneyKz(g.monthly)} por mês, sim.`;
    b = `Até ${monthYear(dlKey)}.`;
  } else if (f.late > 0) {
    a = g.status === 'ontrack' ? 'Hoje sim, mas ao ritmo de agora não.' : 'Ao ritmo de agora, não.';
    b = `${paceWord} ${rate} por mês: chegas em ${monthYear(reach)}, ${f.late} ${f.late === 1 ? 'mês' : 'meses'} depois. Com <b>${moneyKz(g.monthly)} por mês</b> chegas em ${monthLow(dlKey)}.`;
    pill = `<b class="badge badge--warn">${iconAlert}precisa de <span class="v">${compact(g.monthly)}</span>/mês</b>`;
  } else {
    a = `Sim, em ${monthYear(reach)}.`;
    b = `${paceWord} ${rate} por mês${f.late < 0 ? `: ${-f.late} ${f.late === -1 ? 'mês' : 'meses'} antes do prazo` : ', mesmo a tempo'}.`;
  }
  const legend = `
    <div class="sv-legend">
      <span><i class="sv-key"></i><em>Guardado</em><b class="v">${compact(g.value)}</b></span>
      ${d.deadline != null ? `<span><i class="sv-key sv-key--pace"></i><em>O caminho certo</em><b class="v">${compact(goal.target)}</b></span>` : ''}
      ${d.rate > 0 ? '<span><i class="sv-key sv-key--proj"></i><em>A este ritmo</em><b></b></span>' : ''}
    </div>`;
  const title = goal.deadline ? 'Vais chegar a tempo?' : 'Quando chegas lá?';
  return el(`
    <section class="card" aria-label="${title}">
      <div class="card-head sv-head"><p class="card__q">${title}</p>${pill}</div>
      <p class="card__a">${a}</p>
      <p class="card__b">${b}</p>
      <div class="sv-path sv-path--${pk}">${goalPathHtml(d, compact, { aria: `${formatKz(g.value)} de ${formatKz(goal.target)}` })}</div>
      ${legend}
    </section>`);
}
