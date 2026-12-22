/* =========================================================
   features/futuro/pot-page.js — A página de uma aplicação.
   ========================================================= */

import { shortDate } from '../../core/dates.js';
import { formatPct } from '../../core/format.js';
import { goalInfo, monthlyYield, potStats, potWarnings } from '../../core/goals.js';
import { goalOfPot, inDaysText, investType, maturityDays, movesFor, potAvailability, potPillar, potYields } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { el, escapeHtml } from '../../shared/dom.js';
import { iconAlert, iconArrowOut, iconChevronRight, iconDownload, iconPlus, iconRepeat, iconShield } from '../../shared/icons.js';
import { ask, bigNum, compact } from '../../shared/text.js';
import { AVAIL_WORD, changeText, ICON_POU, moneyKz, moveRowHtml, PIL, rateText } from './parts.js';

export function renderPot(main, p) {
  const s = potStats(p.id);
  const t = investType(p.invest);
  const yields = potYields(p);
  const goal = goalOfPot(p);
  const mDays = maturityDays(p);
  const pk = PIL[potPillar(p)] || 'inv';
  const wrap = el('<div class="stack sv"></div>');
  main.appendChild(wrap);

  // Quanto vale e quanto rendeu: cartão cheio na cor do pilar.
  const yieldM = monthlyYield(p);
  const kicker = [t.label, p.rate > 0 && yields ? `${rateText(p.rate)}` : '', AVAIL_WORD[potAvailability(p)]].filter(Boolean).join(' · ');
  const tiles = [];
  if (yields) {
    tiles.push(`<div><span>Puseste</span><b class="v">${compact(s.contributed)}</b></div>`);
    tiles.push(`<div><span>Rendeu</span><b class="v">${s.gain > 0 ? '+' : s.gain < 0 ? '−' : ''}${compact(Math.abs(s.gain))}</b></div>`);
    if (p.maturity) tiles.push(`<div><span>${mDays !== null && mDays < 0 ? 'Venceu' : 'Vence'}</span><b>${shortDate(p.maturity)}</b></div>`);
    else if (yieldM) tiles.push(`<div><span>Por mês</span><b class="v">≈ ${compact(yieldM)}</b></div>`);
  }
  const firstMove = movesFor(p.id).slice(-1)[0];
  let text;
  if (yields && s.gain !== 0 && s.gainPct !== null) text = `${s.gain > 0 ? 'Rendeu' : 'Perdeu'} ${changeText(s.gainPct).replace('+', '').replace('−', '')}${firstMove ? ` desde ${shortDate(firstMove.date)}` : ''}${yieldM ? `, cerca de <span class="v">${compact(yieldM)}</span> por mês (bruto)` : ''}.`;
  else if (yields) text = 'Ainda sem rendimento registado. Quando o banco te disser quanto vale, toca em Valor.';
  else text = 'Dinheiro posto de parte, sem rendimento: podes usá-lo quando precisares.';
  wrap.appendChild(el(`
    <section class="hero sv-hero sv-hero--${pk}" aria-label="Quanto vale">
      <div class="sv-hero__top"><span>${kicker}</span></div>
      <p class="sv-hero__val"><span class="cur">Kz</span>${bigNum(s.value)}</p>
      <p class="sv-hero__txt">${text}</p>
      ${tiles.length ? `<div class="sv-mini">${tiles.join('')}</div>` : ''}
    </section>`));

  // Vence em breve (ou já venceu): o que fazer com o dinheiro.
  const due = mDays !== null && mDays <= 30 && s.value > 0;
  if (due) wrap.appendChild(maturityCard(p, s, mDays, goal));

  // Para que é este dinheiro? (Sem meta e a vencer, a escolha já está no cartão de cima.)
  if (goal || !due) wrap.appendChild(el(goal ? `
    <div class="menu-list">
      <button type="button" class="menu-row" data-action="open-goal" data-id="${goal.id}">
        <span class="menu-row__label">Serve a meta<span>${escapeHtml(goal.name)} · ${formatPct(goalInfo(goal).pct)} de ${moneyKz(goal.target)}</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="pot-goal" data-id="${p.id}">
        <span class="menu-row__label">Mudar de meta</span>${iconChevronRight}
      </button>
    </div>` : `
    <section class="card" aria-label="Para que é este dinheiro">
      ${ask('Para que é este dinheiro?', 'Ainda sem meta.', 'Com uma meta, sabes se chega para alguma coisa.')}
      <button type="button" class="btn btn-block sv-soft" data-action="pot-goal" data-id="${p.id}">Ligar a uma meta</button>
    </section>`));

  potWarnings(p).forEach((w) => wrap.appendChild(el(`<p class="flow__answer flow__answer--warn sv-warn-card">${iconAlert}<span>${escapeHtml(w.text)}</span></p>`)));

  // O que se faz com a aplicação: guardar mais, retirar e (se rende) atualizar o valor.
  const acts = [
    `<button type="button" class="btn" data-action="pot-move" data-kind="in" data-id="${p.id}">${iconPlus}Guardar</button>`,
    s.value > 0 ? `<button type="button" class="btn" data-action="pot-move" data-kind="out" data-id="${p.id}">${iconArrowOut}Retirar</button>` : '',
    yields ? `<button type="button" class="btn" data-action="pot-move" data-kind="value" data-id="${p.id}" aria-label="Atualizar valor">${catIconSvg('pencil')}Valor</button>` : ''
  ].filter(Boolean);
  wrap.appendChild(el(`<div class="sv-acts sv-acts--${acts.length}">${acts.join('')}</div>`));

  const moves = movesFor(p.id);
  wrap.appendChild(el(`
    <section class="card" aria-label="O que aconteceu">
      <p class="card__q">O que aconteceu</p>
      <div class="sv-moves">${moves.length ? moves.map((m) => moveRowHtml(m, false, pk)).join('') : '<p class="card__b">Ainda sem movimentos. Toca em Guardar para começar.</p>'}</div>
    </section>`));
}

/** Vence em breve (ou já venceu): renovar, juntar a uma meta ou levantar. */
function maturityCard(p, s, days, goal) {
  const em = STATE.goals.find((x) => x.emergency && goalInfo(x).status !== 'done');
  const when = days < 0 ? `Venceu a ${shortDate(p.maturity)}` : days === 0 ? 'Vence hoje' : `Vence ${inDaysText(days)}`;
  const opts = [];
  if (!goal && em) opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-set-goal" data-id="${p.id}" data-goal="${em.id}">${iconShield}Juntar à reserva</button>`);
  else if (!goal) opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-goal" data-id="${p.id}">${ICON_POU}Ligar a uma meta</button>`);
  opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="edit-pot" data-id="${p.id}">${iconRepeat}Renovar</button>`);
  opts.push(`<button type="button" class="btn btn-block sv-opt" data-action="pot-move" data-kind="out" data-id="${p.id}">${iconDownload}Levantar para uma conta</button>`);
  let text = goal ? `Serve ${escapeHtml(goal.name)}. Se renovares (muda o vencimento), continua a contar para a meta.` : 'Este dinheiro não tem meta.';
  if (!goal && em) {
    const gi = goalInfo(em);
    text += ` A tua reserva está a <b>${formatPct(gi.pct)}</b>: com este dinheiro ${s.value >= gi.remaining ? 'fica completa' : 'fica mais perto'}.`;
  }
  return el(`
    <section class="card sv-due-card" aria-label="${when}">
      <div class="card-head sv-head"><p class="card__q">${when} · o que fazer?</p><b class="badge badge--warn">${iconAlert}por decidir</b></div>
      <p class="card__a">${moneyKz(s.value)} ${days < 0 ? 'estão' : 'ficam'} livres.</p>
      <p class="card__b">${text}</p>
      <div class="sv-opts">${opts.join('')}</div>
    </section>`);
}
