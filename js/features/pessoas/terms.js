/* =========================================================
   features/pessoas/terms.js — O prazo de um empréstimo: de uma vez, em prestações ou sem prazo.
   ========================================================= */

import { addDays, addMonths, localISO, shortDate, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { planSchedule } from '../../core/kilapes.js';
import { r2 } from '../../core/num.js';
import { dayMonth, longDate, planRhythm } from '../../core/people.js';
import { STATE } from '../../core/state.js';
import { setTerms } from '../../data/people.js';
import { el, escapeHtml, qs } from '../../shared/dom.js';
import { singleChoice } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { plural } from '../../shared/text.js';
import { showToast } from '../../shared/toast.js';

const DUE_QUICK = [['7d', '1 semana'], ['eom', 'Fim do mês'], ['pick', 'Escolher…']];
function endOfMonth() {
  const now = new Date();
  const end = localISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  return end === todayISO() ? localISO(new Date(now.getFullYear(), now.getMonth() + 2, 0)) : end;
}

/** Bloco "Como vai devolver?": de uma vez (data) · em prestações · sem prazo. */
export function termsHtml(entry, label) {
  const mode = entry && entry.plan ? 'plan' : entry && entry.due ? 'once' : 'none';
  const first = entry && entry.plan ? entry.plan.first : addDays(todayISO(), 7);
  const every = entry && entry.plan ? entry.plan.every : 'week';
  return `
    <div class="field">
      <label class="pp-terms-label">${label}</label>
      <div class="chip-group" id="ppTerms">
        <button type="button" class="chip${mode === 'once' ? ' active' : ''}" data-terms="once">De uma vez</button>
        <button type="button" class="chip${mode === 'plan' ? ' active' : ''}" data-terms="plan">Em prestações</button>
        <button type="button" class="chip${mode === 'none' ? ' active' : ''}" data-terms="none">Sem prazo</button>
      </div>
    </div>
    <div class="pp-box${mode === 'once' ? '' : ' hidden'}" id="ppOnce">
      <div class="chip-group" id="ppDue">
        ${entry && entry.due ? `<button type="button" class="chip active" data-due="keep">${shortDate(entry.due)}</button>` : ''}
        ${DUE_QUICK.map(([v, l], i) => `<button type="button" class="chip${!(entry && entry.due) && i === 0 ? ' active' : ''}" data-due="${v}">${l}</button>`).join('')}
      </div>
      <input class="input hidden" type="date" name="due" min="${todayISO()}" aria-label="Data do prazo">
      <p class="pp-box__txt" id="ppOnceTxt"></p>
    </div>
    <div class="pp-box${mode === 'plan' ? '' : ' hidden'}" id="ppPlan">
      <div class="grid-2">
        <div class="field"><label>Cada prestação</label><input class="input" type="number" inputmode="decimal" min="0" name="inst" value="${entry && entry.plan ? entry.plan.amount : ''}" placeholder="Kz"></div>
        <div class="field"><label>A primeira</label><input class="input" type="date" name="first" value="${first}"></div>
      </div>
      <div class="chip-group" id="ppEvery">
        <button type="button" class="chip${every === 'week' ? ' active' : ''}" data-every="week">Todas as semanas</button>
        <button type="button" class="chip${every === 'month' ? ' active' : ''}" data-every="month">Todos os meses</button>
      </div>
      <div class="pp-blocks pp-blocks--sm" id="ppBlocks"></div>
      <p class="pp-box__txt" id="ppPlanTxt"></p>
    </div>`;
}

/** Liga o bloco de prazo; devolve () => { due, plan } ou { error }. */
export function wireTerms(form, getAmount, entry, onChange = () => {}) {
  const getMode = singleChoice(form, '#ppTerms .chip', 'terms', (v) => {
    qs('#ppOnce', form).classList.toggle('hidden', v !== 'once');
    qs('#ppPlan', form).classList.toggle('hidden', v !== 'plan');
    update();
  });
  const getDue = singleChoice(form, '#ppDue .chip', 'due', (v) => {
    form.due.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.due.focus();
    update();
  });
  const getEvery = singleChoice(form, '#ppEvery .chip', 'every', (v) => {
    if (!form.first.dataset.touched) form.first.value = v === 'month' ? addMonths(todayISO(), 1) : addDays(todayISO(), 7);
    update();
  });
  const dueDate = () => {
    const c = getDue();
    if (c === 'keep') return entry.due;
    if (c === '7d') return addDays(todayISO(), 7);
    if (c === 'eom') return endOfMonth();
    return form.due.value || null;
  };
  const plan = () => ({ amount: parseFloat(form.inst.value) || 0, every: getEvery() || 'week', first: form.first.value });
  function update() {
    const amount = getAmount();
    const mode = getMode();
    if (mode === 'once') {
      const d = dueDate();
      qs('#ppOnceTxt', form).innerHTML = d ? `Até <b>${longDate(d)}</b>. Aparece no Início quando estiver perto.` : '';
    }
    if (mode === 'plan') {
      const p = plan();
      const sched = amount > 0 && p.amount > 0 && p.first ? planSchedule(amount, p) : [];
      const n = sched.length;
      qs('#ppBlocks', form).innerHTML = n && n <= 24 ? Array.from({ length: n }, () => '<i></i>').join('') : '';
      qs('#ppBlocks', form).style.gridTemplateColumns = `repeat(${Math.max(1, Math.min(n, 24))},minmax(0,1fr))`;
      qs('#ppPlanTxt', form).innerHTML = n
        ? `<b>${plural(n, 'prestação', 'prestações')}</b>, ${planRhythm(p)}. A última é a <b>${dayMonth(sched[n - 1])}</b>.${amount % p.amount > 0.005 && n > 1 ? ` A última é de ${formatKz(r2(amount - p.amount * (n - 1)))}.` : ''} Aparece no Início quando estiver perto.`
        : 'Indica o valor e o valor de cada prestação.';
    }
    onChange();
  }
  form.inst.addEventListener('input', update);
  form.first.addEventListener('input', () => { form.first.dataset.touched = '1'; update(); });
  form.due.addEventListener('input', update);
  update();
  return {
    update,
    read() {
      const mode = getMode();
      if (mode === 'once') {
        const d = dueDate();
        return d ? { due: d, plan: null } : { error: 'Escolhe a data do prazo' };
      }
      if (mode === 'plan') {
        const p = plan();
        if (!(p.amount > 0)) return { error: 'Indica o valor de cada prestação' };
        if (p.amount > getAmount()) return { error: 'A prestação é maior do que o valor' };
        if (!p.first) return { error: 'Escolhe a data da primeira prestação' };
        return { due: null, plan: p };
      }
      return { due: null, plan: null };
    },
    summary() {
      const mode = getMode();
      if (mode === 'once') { const d = dueDate(); return d ? `até ${shortDate(d)}` : ''; }
      if (mode === 'plan') { const p = plan(); return p.amount > 0 ? `prestações de ${formatKz(p.amount)}` : ''; }
      return 'sem prazo';
    }
  };
}

/** Prazo de um empréstimo (de uma vez, em prestações ou sem prazo). */
export function openLoanTermsSheet(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const body = el(`
    <form class="stack" id="ppTermsForm">
      <p class="t-sub">${k.kind === 'lend' ? 'Emprestaste' : 'Pediste'} <b>${formatKz(k.amount)}</b> a ${shortDate(k.date)}${k.note ? ` · ${escapeHtml(k.note)}` : ''}.</p>
      ${termsHtml(k, k.kind === 'lend' ? 'Como vai devolver?' : 'Como vais devolver?')}
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar prazo</button></div>
    </form>`);
  const form = body;
  const terms = wireTerms(form, () => k.amount, k);
  onSubmit(form, async () => {
    const t = terms.read();
    if (t.error) { showToast(t.error, 'warn'); return; }
    await setTerms(k, t);
    closeSheet();
    render();
    showToast(t.due ? `Prazo: ${shortDate(t.due)}` : t.plan ? 'Prestações combinadas' : 'Sem prazo');
  });
  openSheet('Prazo', body);
}
