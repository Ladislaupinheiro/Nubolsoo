/* =========================================================
   features/futuro/links.js — Ligar uma aplicação a uma meta.
   ========================================================= */

import { formatKz } from '../../core/format.js';
import { goalInfo, potStats } from '../../core/goals.js';
import { goalById, goalOfPot, investType, potById } from '../../core/savings.js';
import { STATE } from '../../core/state.js';
import { linkPot } from '../../data/savings.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { onTap } from '../../shared/form.js';
import { iconCheck, iconPlus } from '../../shared/icons.js';
import { tileHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { compact } from '../../shared/text.js';
import { showToast } from '../../shared/toast.js';
import { openGoalSheet } from './goal-form.js';
import { toastIfWarned } from './parts.js';
import { openPotSheet } from './pot-form.js';

/** Na meta: escolher uma aplicação para lhe ligar (ou criar uma nova já ligada). */
export function openLinkPotSheet(goalId) {
  const goal = goalById(goalId);
  if (!goal) return;
  const others = STATE.savings.filter((p) => p.goalId !== goal.id)
    .sort((a, b) => Number(!!goalOfPot(a)) - Number(!!goalOfPot(b)) || potStats(b.id).value - potStats(a.id).value);
  if (!others.length) { openPotSheet(null, goal.id); return; }
  const body = el(`
    <div class="stack">
      ${others.length ? `<div class="sv-list sv-pick">${others.map((p) => {
        const g = goalOfPot(p);
        return `
        <button type="button" class="sv-row" data-pick="${p.id}">
          ${tileHtml(p)}
          <span class="sv-row__body"><span class="sv-row__name">${escapeHtml(p.name)}</span>
            <span class="sv-row__sub">${investType(p.invest).label}${g ? ` · <span class="t-warn">sai de ${escapeHtml(g.name)}</span>` : ''}</span></span>
          <span class="sv-row__end"><b class="v">${compact(potStats(p.id).value)}</b></span>
        </button>`;
      }).join('')}</div>
      <p class="t-foot">Cada aplicação serve uma meta. Se precisares de dividir, cria duas aplicações.</p>` : ''}
      <button type="button" class="btn btn-block" id="svNewLinked">${iconPlus} Noutro sítio</button>
    </div>`);
  qsa('[data-pick]', body).forEach((b) => onTap(b, async () => {
    const p = potById(b.dataset.pick);
    await linkPot(p, goal.id);
    closeSheet();
    render();
    showToast(`${p.name} ligada a ${goal.name}`);
    toastIfWarned(p);
  }));
  qs('#svNewLinked', body).addEventListener('click', () => { closeSheet(); setTimeout(() => openPotSheet(null, goal.id), 280); });
  openSheet(`Onde está o dinheiro de ${escapeHtml(goal.name)}?`, body);
}

/** Na aplicação: escolher a meta que ela serve. */
export function openPotGoalSheet(potId) {
  const p = potById(potId);
  if (!p) return;
  const body = el(`
    <div class="stack">
      <div class="menu-list">
        ${STATE.goals.map((g) => `
          <button type="button" class="menu-row${g.id === p.goalId ? ' active-row' : ''}" data-goal="${g.id}">
            <span class="menu-row__label">${escapeHtml(g.name)}<span>${formatKz(goalInfo(g).value)} de ${formatKz(g.target)}</span></span>${g.id === p.goalId ? iconCheck : ''}
          </button>`).join('')}
        ${p.goalId ? '<button type="button" class="menu-row" data-goal=""><span class="menu-row__label">Sem meta</span></button>' : ''}
      </div>
      <button type="button" class="btn btn-block" id="svNewGoal">${iconPlus} Nova meta</button>
    </div>`);
  qsa('[data-goal]', body).forEach((b) => onTap(b, async () => {
    await linkPot(p, b.dataset.goal || null);
    closeSheet();
    render();
    showToast(b.dataset.goal ? 'Ligada à meta' : 'Sem meta');
    if (b.dataset.goal) toastIfWarned(p);
  }));
  qs('#svNewGoal', body).addEventListener('click', () => openGoalSheet(null, { potId: p.id }));
  openSheet('Para que meta?', body);
}

/** Liga uma aplicação a uma meta num toque (ex.: um depósito que venceu passa para o fundo de emergência). */
export async function setPotGoal(potId, goalId) {
  const p = potById(potId);
  const goal = goalById(goalId);
  if (!p || !goal) return;
  await linkPot(p, goal.id);
  render();
  showToast(`${p.name} agora conta para ${goal.name}`);
}
