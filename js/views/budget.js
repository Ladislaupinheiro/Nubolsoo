/* =========================================================
   views/budget.js — Orçamento: limite total do mês (o que importa) + limites opcionais por categoria.
   O total é guardado na store 'budgets' com a chave especial TOTAL_KEY.
   ========================================================= */

import { el, escapeHtml, qs } from '../core/dom.js';
import { catList, txForMonth } from '../core/finance-selectors.js';
import { formatKz, monthLabel, shiftMonth } from '../core/format.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, monthNavHtml } from '../ui/widgets.js';

export const TOTAL_KEY = '__total__';

/** Quanto se gastou, em média, por categoria nos 3 meses anteriores ao mês dado. */
function averageSpendPerCategory(mKey) {
  const months = [1, 2, 3].map((i) => shiftMonth(mKey, -i));
  const sums = {};
  months.forEach((k) => txForMonth(k).filter((t) => t.type === 'expense').forEach((t) => { sums[t.category] = (sums[t.category] || 0) + t.amount; }));
  Object.keys(sums).forEach((c) => { sums[c] /= 3; });
  return sums;
}

/** Define limites (média + 5 %, arredondada a 1.000 Kz) nas categorias que ainda não têm, e devolve quantas definiu. */
export async function suggestBudgets() {
  const avg = averageSpendPerCategory(UI.budgetMonth);
  const todo = catList('expense').filter((c) => !(STATE.budgets[c.name] > 0) && avg[c.name] > 0);
  if (!todo.length) { showToast('Sem histórico suficiente para sugerir'); return 0; }
  const ok = await askConfirm(`Definir limites em <b>${todo.length}</b> categorias, com base na média dos últimos 3 meses (+5%)?`, 'Definir', false);
  if (!ok) return 0;
  for (const c of todo) await DB.put('budgets', { category: c.name, limit: Math.ceil((avg[c.name] * 1.05) / 1000) * 1000 });
  await loadState();
  render();
  showToast(`${todo.length} limites definidos`);
  return todo.length;
}

function heroHtml(totalLimit, spentAll, catLimit, catSpent) {
  const monthName = monthLabel(UI.budgetMonth).split(' ')[0].toLowerCase();
  const limit = totalLimit > 0 ? totalLimit : catLimit;
  const spent = totalLimit > 0 ? spentAll : catSpent;
  if (limit <= 0) {
    return `
      <section class="budget-hero">
        <div class="hero__label">Gasto em ${monthName}</div>
        <div class="budget-hero__big">${formatKz(spentAll)}</div>
        <div class="budget-hero__sub" style="margin:8px 0 14px">Define quanto queres gastar por mês e acompanha quanto ainda podes gastar.</div>
        <button type="button" class="btn btn-accent btn-block" data-action="edit-budget" data-cat="${TOTAL_KEY}">Definir orçamento do mês</button>
      </section>`;
  }
  const pct = Math.min(100, Math.round((spent / limit) * 100));
  const left = limit - spent;
  const over = left < 0;
  return `
    <section class="budget-hero">
      <div class="hero__label">${over ? 'Orçamento excedido em' : `Ainda podes gastar em ${monthName}`}</div>
      <div class="budget-hero__big" style="${over ? 'color:var(--rust)' : ''}">${formatKz(Math.abs(left))}</div>
      <div class="progress"><div class="progress__fill" style="width:${pct}%;background:${over ? 'var(--rust)' : pct >= 80 ? 'var(--accent)' : 'var(--emerald)'}"></div></div>
      <div class="budget-hero__sub">${formatKz(spent)} de ${formatKz(limit)} (${pct}%)${totalLimit > 0 ? '' : ' · soma dos limites por categoria'}</div>
      <div class="row" style="justify-content:flex-start;gap:8px;margin-top:12px">
        <button type="button" class="btn btn-sm" data-action="edit-budget" data-cat="${TOTAL_KEY}">${totalLimit > 0 ? 'Editar total' : 'Definir total'}</button>
      </div>
    </section>`;
}

export function renderBudget(main) {
  const wrap = el(`<div class="stack"></div>`);
  wrap.appendChild(el(monthNavHtml('budget-month-prev', 'budget-month-next', monthLabel(UI.budgetMonth))));

  const monthTx = txForMonth(UI.budgetMonth).filter((t) => t.type === 'expense');
  const rows = catList('expense').map((cat) => ({
    cat, spent: monthTx.filter((t) => t.category === cat.name).reduce((s, t) => s + t.amount, 0), limit: STATE.budgets[cat.name] || 0
  }));
  const spentAll = monthTx.reduce((s, t) => s + t.amount, 0);
  const catLimit = rows.reduce((s, r) => s + r.limit, 0);
  const catSpent = rows.filter((r) => r.limit > 0).reduce((s, r) => s + r.spent, 0);
  wrap.appendChild(el(heroHtml(STATE.budgets[TOTAL_KEY] || 0, spentAll, catLimit, catSpent)));

  // Com limite primeiro (mais perto de estourar no topo); depois as que só têm gasto. As vazias ficam recolhidas.
  const rank = (r) => (r.limit > 0 ? 0 : 1);
  const active = rows.filter((r) => r.limit > 0 || r.spent > 0)
    .sort((a, b) => rank(a) - rank(b) || (b.limit > 0 ? b.spent / b.limit : b.spent) - (a.limit > 0 ? a.spent / a.limit : a.spent));
  const idle = rows.filter((r) => !(r.limit > 0 || r.spent > 0));
  const shown = UI.budgetShowAll ? [...active, ...idle] : active;

  const listCard = el(`<div class="card"><p class="section-title">Por categoria <span>opcional</span></p><div id="budgetList"></div></div>`);
  const holder = qs('#budgetList', listCard);
  shown.forEach(({ cat, spent, limit }) => {
    const pct = limit > 0 ? Math.min(100, Math.round((spent / limit) * 100)) : 0;
    const over = limit > 0 && spent > limit;
    const warn = limit > 0 && !over && pct >= 80;
    const status = limit <= 0 ? ['none', 'Definir limite']
      : over ? ['over', `excedeu ${formatKz(spent - limit)}`]
      : [warn ? 'warn' : 'ok', `restam ${formatKz(limit - spent)}`];
    holder.appendChild(el(`
      <button type="button" class="budget-row" data-action="edit-budget" data-cat="${escapeHtml(cat.name)}">
        <div class="budget-row__top">
          ${catDotHtml(cat.name, 'expense')}
          <span class="budget-row__name">${escapeHtml(cat.name)}</span>
          <span class="budget-row__left ${status[0]}">${status[1]}</span>
        </div>
        ${limit > 0 ? `<div class="progress budget-row__bar"><div class="progress__fill" style="width:${pct}%;background:${over ? 'var(--rust)' : warn ? 'var(--accent)' : cat.color}"></div></div>` : ''}
        ${spent > 0 || limit > 0 ? `<div class="budget-row__meta">${formatKz(spent)}${limit > 0 ? ` de ${formatKz(limit)}` : ' gastos'}</div>` : ''}
      </button>
    `));
  });
  if (!shown.length) holder.appendChild(el(`<p style="margin:4px 0;font-size:14px;color:var(--text-dim)">Ainda sem gastos neste mês.</p>`));

  const foot = el(`<div class="row" style="justify-content:flex-start;gap:8px;margin-top:10px;flex-wrap:wrap"></div>`);
  if (idle.length) foot.appendChild(el(`<button type="button" class="btn btn-sm" data-action="budget-toggle-all">${UI.budgetShowAll ? 'Mostrar menos' : `Mais ${idle.length} categorias`}</button>`));
  if (rows.some((r) => !(r.limit > 0) && averageSpendPerCategory(UI.budgetMonth)[r.cat.name] > 0)) {
    foot.appendChild(el(`<button type="button" class="btn btn-sm" data-action="budget-suggest">Sugerir limites</button>`));
  }
  if (foot.children.length) listCard.appendChild(foot);
  wrap.appendChild(listCard);
  main.appendChild(wrap);
}

export function openBudgetEditSheet(category) {
  const isTotal = category === TOTAL_KEY;
  const current = STATE.budgets[category] || '';
  const body = el(`
    <form class="stack" id="budgetForm" style="gap:16px">
      <p style="margin:0;font-size:14px;color:var(--text-muted)">${isTotal ? 'Quanto queres gastar, no máximo, em cada mês.' : `Limite mensal para <b>${escapeHtml(category)}</b>.`}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="1" min="0" name="limit" value="${current}" placeholder="0" aria-label="Limite em kwanzas"></div>
      <div class="sheet-actions stack" style="gap:8px">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        ${current ? `<button type="button" class="btn btn-block btn-danger" id="clearLimit">Remover limite</button>` : ''}
      </div>
    </form>
  `);
  const fit = () => { body.limit.style.width = Math.max(3, String(body.limit.value).length + 1) + 'ch'; };
  fit();
  body.limit.addEventListener('input', fit);
  const save = async (val) => {
    if (val > 0) await DB.put('budgets', { category, limit: val }); else await DB.delete('budgets', category);
    await loadState();
    closeSheet();
    render();
    showToast(val > 0 ? 'Orçamento atualizado' : 'Limite removido');
  };
  body.addEventListener('submit', (e) => { e.preventDefault(); save(parseFloat(body.limit.value) || 0); });
  const clear = qs('#clearLimit', body);
  if (clear) clear.addEventListener('click', () => save(0));
  openSheet(isTotal ? 'Orçamento do mês' : 'Definir limite', body);
  setTimeout(() => body.limit.focus(), 120);
}
