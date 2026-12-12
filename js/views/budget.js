/* =========================================================
   views/budget.js — Orçamento: o plano do mês para os gastos variáveis.
   Herói: quanto podes gastar por dia e o ritmo (barra com a marca de "hoje").
   Depois: categorias (uma linha cada), contas fixas à parte, folha "Planear o mês"
   e detalhe da categoria (gastos, últimos meses, limite).
   ========================================================= */

import { budgetOverview, categoryHistory, fixedOverview, limitsFor, planFor, planTotal, savePlan, suggestedLimits } from '../core/budget.js';
import { MONTH_NAMES } from '../core/constants.js';
import { colorVar } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList, txForMonth } from '../core/finance-selectors.js';
import { currentMonthKey, formatKz, monthLabel, monthShortLabel } from '../core/format.js';
import { iconCheck } from '../core/icons.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, monthNavHtml } from '../ui/widgets.js';
import { transactionRow } from './transactions.js';

const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
const pct = (a, b) => (b > 0 ? Math.max(0, Math.min(100, (a / b) * 100)) : 0);
const STATUS_COLOR = { over: 'var(--neg)', ahead: 'var(--warn)' };

/** Barra de ritmo: preenchimento = gasto/limite; a marca = onde o mês vai. */
export function paceBarHtml(spent, limit, progress, status, big) {
  const showMark = progress > 0 && progress < 1;
  return `
    <div class="pace${big ? ' pace--lg' : ''}">
      <div class="pace__track"><div class="pace__fill" style="width:${pct(spent, limit)}%;background:${STATUS_COLOR[status] || 'var(--accent-line)'}"></div></div>
      ${showMark ? `<div class="pace__mark" style="left:${(progress * 100).toFixed(1)}%">${big ? '<span>hoje</span>' : ''}</div>` : ''}
    </div>`;
}

/* ======================= Herói ======================= */

function heroHtml(o, mKey) {
  const cur = currentMonthKey();
  const name = monthName(mKey).toLowerCase();

  if (!o.hasPlan || o.total <= 0) {
    if (mKey < cur) {
      return `<section class="hero"><div class="hero__label">Gasto variável em ${name}</div><div class="hero__value"><span class="cur">Kz</span>${formatKz(o.spentAll).replace('Kz ', '')}</div><div class="hero__sub">Sem plano neste mês.</div></section>`;
    }
    return `
      <section class="hero bd-hero">
        <div class="hero__label">Planeia ${mKey === cur ? 'o teu mês' : name}</div>
        <p class="bd-hero__pitch">Decide quanto queres gastar em cada categoria. A app diz-te quanto podes gastar por dia e avisa-te quando estiveres a gastar depressa demais.</p>
        ${o.spentAll ? `<div class="hero__foot"><span>Gasto variável até agora</span><b>${formatKz(o.spentAll)}</b></div>` : ''}
      </section>`;
  }

  const foot = `<div class="hero__foot"><span>${formatKz(o.spentAll)} de ${formatKz(o.total)}</span>${statusHtml(o)}</div>`;
  if (mKey < cur) {
    const ok = o.left >= 0;
    return `
      <section class="hero bd-hero">
        <div class="hero__label">${monthName(mKey)} fechou com</div>
        <div class="hero__value ${ok ? 'pos' : 'neg'}"><span class="cur">Kz</span>${formatKz(Math.abs(o.left)).replace('Kz ', '')}</div>
        <div class="hero__sub">${ok ? 'de sobra no plano 🎉' : 'acima do plano'}</div>
        ${paceBarHtml(o.spentAll, o.total, 1, o.status, null, true)}
        <div class="hero__foot"><span>Gastaste ${formatKz(o.spentAll)} de ${formatKz(o.total)}</span></div>
      </section>`;
  }
  if (mKey > cur) {
    return `
      <section class="hero bd-hero">
        <div class="hero__label">Plano de ${name}</div>
        <div class="hero__value"><span class="cur">Kz</span>${formatKz(o.total).replace('Kz ', '')}</div>
        <div class="hero__sub">${planFor(mKey).month === mKey ? `Começa a contar a 1 de ${name}.` : 'Igual ao plano atual. Podes ajustá-lo só para este mês.'}</div>
      </section>`;
  }
  if (o.left < 0) {
    return `
      <section class="hero bd-hero">
        <div class="hero__label">Passaste o plano em</div>
        <div class="hero__value neg"><span class="cur">Kz</span>${formatKz(-o.left).replace('Kz ', '')}</div>
        <div class="hero__sub">Faltam ${o.daysLeft} ${o.daysLeft === 1 ? 'dia' : 'dias'} para o fim do mês.</div>
        ${paceBarHtml(o.spentAll, o.total, o.progress, 'over', null, true)}
        ${foot}
      </section>`;
  }
  return `
    <section class="hero bd-hero">
      <div class="hero__label">Podes gastar por dia</div>
      <div class="hero__value"><span class="cur">Kz</span><span data-perday>${formatKz(o.perDay).replace('Kz ', '')}</span></div>
      <div class="hero__sub">Restam ${formatKz(o.left)} para ${o.daysLeft} ${o.daysLeft === 1 ? 'dia' : 'dias'}</div>
      ${paceBarHtml(o.spentAll, o.total, o.progress, o.status, null, true)}
      ${foot}
    </section>`;
}

function statusHtml(o) {
  if (o.status === 'over') return '<b class="t-neg">Acima do plano</b>';
  if (o.status === 'ahead') return '<b class="t-warn">Acima do ritmo</b>';
  return '<b class="t-pos">Dentro do ritmo</b>';
}

/* ======================= Ecrã ======================= */

export function renderBudget(main) {
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);
  wrap.appendChild(el(monthNavHtml('budget-month-prev', 'budget-month-next', monthLabel(mKey))));
  wrap.appendChild(el(heroHtml(o, mKey)));

  // Categorias com limite: as que pedem atenção primeiro.
  const order = { over: 0, ahead: 1, ok: 2 };
  const planned = o.rows.filter((r) => r.limit > 0).sort((a, b) => order[a.status] - order[b.status] || b.pct - a.pct);
  const outside = o.rows.filter((r) => !r.limit && r.spent > 0).sort((a, b) => b.spent - a.spent);
  if (planned.length || outside.length) {
    const card = el(`<div class="card"><p class="section-title">${planned.length ? 'Plano por categoria' : 'Gastos do mês'} <span class="t-foot">variáveis</span></p></div>`);
    planned.forEach((r) => card.appendChild(el(rowHtml(r, o.progress))));
    if (outside.length) {
      if (planned.length) card.appendChild(el(`<p class="bd-sub">Fora do plano <span>${formatKz(o.outside)}</span></p>`));
      outside.forEach((r) => card.appendChild(el(rowHtml(r, o.progress))));
    }
    wrap.appendChild(card);
  }

  // Contas fixas à parte (já reservadas).
  const f = fixedOverview(mKey);
  if (f.items.length) {
    const card = el(`
      <div class="card">
        <p class="section-title">Contas fixas <a href="#" data-action="nav-more" data-tab="contas">Ver</a></p>
        <p class="bd-fixed-sum">${formatKz(f.total)}${f.pendingCount ? ` · <span class="t-warn">${formatKz(f.pending)} por pagar</span>` : ' · <span class="t-pos">tudo pago</span>'}</p>
      </div>`);
    f.items.forEach((i) => card.appendChild(el(`
      <div class="bd-fixed">
        ${catDotHtml(i.rule.category || 'Outros', 'expense', 'sm', i.rule.description)}
        <span class="bd-fixed__name">${escapeHtml(i.rule.description || i.rule.category)}<small>dia ${Number(i.date.slice(8, 10))}</small></span>
        <span class="bd-fixed__amount${i.paid ? ' is-paid' : i.overdue ? ' t-neg' : ''}">${i.paid ? iconCheck : ''}${formatKz(i.amount)}</span>
      </div>`)));
    wrap.appendChild(card);
  }

  if (!planned.length && !outside.length && !f.items.length && o.hasPlan) {
    wrap.appendChild(el('<div class="card"><p class="t-sub">Ainda sem gastos neste mês.</p></div>'));
  }
}

function rowHtml(r, progress) {
  const cat = STATE.categories.find((c) => c.type === 'expense' && c.name === r.name);
  const meta = !r.limit ? `<span class="bd-row__meta">${formatKz(r.spent)}</span>`
    : r.status === 'over' ? `<span class="bd-row__meta t-neg">excedeu ${formatKz(-r.left)}</span>`
    : `<span class="bd-row__meta${r.status === 'ahead' ? ' t-warn' : ''}">restam ${formatKz(r.left)}</span>`;
  return `
    <button type="button" class="bd-row" data-action="budget-cat" data-cat="${escapeHtml(r.name)}">
      ${catDotHtml(r.name, 'expense', 'sm')}
      <span class="bd-row__body">
        <span class="bd-row__top"><span class="bd-row__name">${escapeHtml(r.name)}</span>${meta}</span>
        ${r.limit ? paceBarHtml(r.spent, r.limit, progress, r.status) : ''}
      </span>
    </button>`;
}

/* ======================= Planear o mês ======================= */

export function openBudgetPlanSheet() {
  const mKey = UI.budgetMonth;
  const cur = currentMonthKey();
  if (mKey < cur) { showToast('Os meses passados ficam como estavam', 'warn'); return; }
  const has = planFor(mKey);
  const limits = limitsFor(mKey);
  const sugg = suggestedLimits(mKey);
  const fill = has ? limits : sugg;
  const cats = catList('expense');
  const names = [...cats.map((c) => c.name), ...Object.keys(limits).filter((n) => !cats.some((c) => c.name === n))];
  const avgTotal = planTotal(sugg);

  const body = el(`
    <form class="stack" id="bdPlan">
      <div class="bd-plan-total">
        <span>Total para gastos variáveis</span>
        <b id="bdTotal"></b>
        ${avgTotal ? `<small>Gastaste em média ${formatKz(avgTotal)} por mês</small>` : ''}
      </div>
      ${Object.keys(sugg).length ? `<button type="button" class="btn btn-sm btn-block" id="bdSuggest">Preencher com a média dos últimos meses</button>` : ''}
      <div class="bd-plan-list">
        ${names.map((n) => `
          <label class="bd-plan-row">
            ${catDotHtml(n, 'expense', 'sm')}
            <span class="bd-plan-row__name">${escapeHtml(n)}${sugg[n] ? `<small>média ${formatKz(sugg[n])}</small>` : ''}</span>
            <span class="bd-plan-row__field"><input class="input" type="number" inputmode="decimal" min="0" step="1000" data-cat="${escapeHtml(n)}" value="${fill[n] || ''}" placeholder="—" aria-label="Limite para ${escapeHtml(n)}"></span>
          </label>`).join('')}
      </div>
      <p class="t-foot">Deixa em branco o que não queres controlar. As contas fixas (renda, internet…) ficam de fora: já estão contadas à parte.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar plano</button></div>
    </form>`);
  const form = body;
  const inputs = qsa('[data-cat]', form);
  const total = qs('#bdTotal', form);
  const sync = () => { total.textContent = formatKz(inputs.reduce((s, i) => s + (parseFloat(i.value) || 0), 0)); };
  inputs.forEach((i) => i.addEventListener('input', sync));
  const sBtn = qs('#bdSuggest', form);
  if (sBtn) sBtn.addEventListener('click', () => { inputs.forEach((i) => { i.value = sugg[i.dataset.cat] || ''; }); sync(); });
  sync();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const next = {};
    inputs.forEach((i) => { const v = parseFloat(i.value); if (v > 0) next[i.dataset.cat] = v; });
    await savePlan(mKey, next);
    await loadState();
    closeSheet();
    render();
    showToast(Object.keys(next).length ? `Plano guardado: ${formatKz(planTotal(next))}` : 'Plano sem limites');
  });
  openSheet(`Plano de ${monthName(mKey).toLowerCase()}`, body);
}

/* ======================= Detalhe da categoria ======================= */

export function openBudgetCategorySheet(name) {
  const mKey = UI.budgetMonth;
  const o = budgetOverview(mKey);
  const r = o.rows.find((x) => x.name === name) || { name, limit: 0, spent: 0, left: 0, status: 'none' };
  const cat = STATE.categories.find((c) => c.type === 'expense' && c.name === name);
  const hist = categoryHistory(name, mKey);
  const max = Math.max(1, ...hist.map((h) => Math.max(h.spent, h.limit)));
  const past = hist.slice(0, -1).filter((h) => h.spent > 0);
  const avg = past.length ? past.reduce((s, h) => s + h.spent, 0) / past.length : 0;
  const editable = mKey >= currentMonthKey();
  const txs = txForMonth(mKey).filter((t) => t.type === 'expense' && !t.recurringId && t.category === name);
  const color = cat ? colorVar(cat.color) : 'var(--accent-line)';

  const body = el(`
    <div class="stack">
      <div class="bd-cat-head">
        ${catDotHtml(name, 'expense')}
        <div>
          <div class="bd-cat-head__amount">${formatKz(r.spent)}</div>
          <div class="t-sub">${r.limit ? (r.status === 'over' ? `<span class="t-neg">excedeu ${formatKz(-r.left)}</span> · limite ${formatKz(r.limit)}` : `de ${formatKz(r.limit)} · restam ${formatKz(r.left)}`) : 'sem limite neste mês'}</div>
        </div>
      </div>
      ${r.limit ? paceBarHtml(r.spent, r.limit, o.progress, r.status, true) : ''}
      ${r.status === 'ahead' ? `<p class="t-foot t-warn">A gastar mais depressa do que o mês avança. Para chegar ao fim do mês, gasta até ${formatKz(Math.floor(r.left / Math.max(1, o.daysLeft) / 100) * 100)} por dia.</p>` : ''}

      ${editable ? `
      <form class="bd-limit" id="bdLimit">
        <label for="bdLimitInput">Limite mensal</label>
        <input class="input" id="bdLimitInput" type="number" inputmode="decimal" min="0" step="1000" name="limit" value="${r.limit || ''}" placeholder="Sem limite">
        <button type="submit" class="btn btn-sm btn-accent">Guardar</button>
      </form>` : ''}

      <div class="card bd-hist-card">
        <p class="section-title">Últimos 6 meses ${avg ? `<span class="t-foot">média ${formatKz(avg)}</span>` : ''}</p>
        <div class="bd-hist">
          ${hist.map((h) => `
            <div class="bd-hist__col${h.month === mKey ? ' is-current' : ''}">
              <div class="bd-hist__bar">
                ${h.limit ? `<i class="bd-hist__limit" style="bottom:${pct(h.limit, max)}%"></i>` : ''}
                <div style="height:${Math.max(h.spent ? 3 : 0, pct(h.spent, max))}%;background:${h.limit && h.spent > h.limit ? 'var(--neg)' : color}"></div>
              </div>
              <span>${monthShortLabel(h.month)}</span>
            </div>`).join('')}
        </div>
      </div>

      <div class="card">
        <p class="section-title">Gastos em ${monthName(mKey).toLowerCase()} <span class="t-foot">${txs.length}</span></p>
        <div id="bdTxs"></div>
      </div>
    </div>`);
  const list = qs('#bdTxs', body);
  if (!txs.length) list.appendChild(el('<p class="t-foot">Nenhum gasto nesta categoria.</p>'));
  txs.forEach((t) => list.appendChild(transactionRow(t)));

  const form = qs('#bdLimit', body);
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = parseFloat(form.limit.value) || 0;
      const next = { ...limitsFor(mKey) };
      if (v > 0) next[name] = v; else delete next[name];
      await savePlan(mKey, next);
      await loadState();
      closeSheet();
      render();
      showToast(v > 0 ? `${name}: limite de ${formatKz(v)}` : `${name}: sem limite`);
    });
  }
  openSheet(escapeHtml(name), body);
}
