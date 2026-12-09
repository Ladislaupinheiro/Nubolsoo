/* =========================================================
   views/recurring.js — Formulário de conta fixa / recorrente (renda, internet, salário, assinaturas).
   A listagem vive no ecrã "Contas" (views/bills.js).
   ========================================================= */

import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { todayISO } from '../core/format.js';
import { FREQUENCY_LABELS, firstIndexAfter, isAuto, processRecurring } from '../core/recurring.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';

export function openRecurringFormSheet(existing, forcedType, draft) {
  const type = forcedType || (existing ? existing.type : 'expense');
  const cats = catList(type);
  const d = draft || {};
  const freq = d.frequency || (existing ? existing.frequency : 'monthly');
  const accId = d.accountId || (existing ? existing.accountId : STATE.accounts[0].id);
  // Por omissão: despesas pedem confirmação (contas a pagar), receitas são automáticas (salário).
  const auto = d.auto !== undefined ? d.auto : (existing ? isAuto(existing) : type === 'income');
  const activeCat = d.category && cats.some((c) => c.name === d.category) ? d.category
    : (existing && existing.type === type ? existing.category : cats[0] && cats[0].name);

  const body = el(`
    <form class="stack" id="recForm" style="gap:16px">
      <div class="segmented" id="recTypeSeg">
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Receita</button>
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Despesa</button>
      </div>
      <div class="amount-field ${type}">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${d.amount !== undefined ? d.amount : (existing ? existing.amount : '')}" required aria-label="Valor em kwanzas">
      </div>
      <div class="field"><label>Nome</label><input class="glass-input" type="text" name="description" placeholder="Ex: Renda, Internet, Salário, Netflix" value="${escapeHtml(d.description !== undefined ? d.description : (existing ? existing.description || '' : ''))}" required></div>
      <div class="field">
        <label>Categoria</label>
        <div class="cat-scroll" id="recCatChips">
          ${cats.map((c) => `<button type="button" class="chip ${c.name === activeCat ? 'active' : ''}" data-cat="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Como registar</label>
        <div class="segmented" id="recModeSeg">
          <button type="button" class="${!auto ? 'active neutral' : ''}" data-auto="0">${type === 'income' ? 'Eu confirmo' : 'Eu pago'}</button>
          <button type="button" class="${auto ? 'active neutral' : ''}" data-auto="1">Automático</button>
        </div>
        <p id="recModeHint" style="margin:2px 2px 0;font-size:13px;color:var(--text-dim)"></p>
      </div>
      <div class="field">
        <label>Repete</label>
        <div class="chip-group" id="recFreqChips">
          ${Object.entries(FREQUENCY_LABELS).map(([k, v]) => `<button type="button" class="chip ${k === freq ? 'active' : ''}" data-freq="${k}">${v}</button>`).join('')}
        </div>
      </div>
      ${STATE.accounts.length > 1 ? `<div class="field"><label>Conta</label><select class="glass-input" name="account">${STATE.accounts.map((a) => `<option value="${a.id}" ${a.id === accId ? 'selected' : ''}>${escapeHtml(a.name)}</option>`).join('')}</select></div>` : ''}
      <div class="field"><label>Primeira data <span style="font-weight:400;color:var(--text-dim)">(define o dia)</span></label><input class="glass-input" type="date" name="start" value="${d.start || (existing ? existing.startDate : todayISO())}" required></div>
      <div class="field"><label>Termina em <span style="font-weight:400;color:var(--text-dim)">(opcional)</span></label><input class="glass-input" type="date" name="end" value="${d.end !== undefined ? d.end : (existing && existing.endDate ? existing.endDate : '')}"></div>
      ${existing ? `<label class="row" style="justify-content:flex-start;gap:10px;font-size:16px;min-height:44px"><input type="checkbox" name="active" style="width:22px;height:22px" ${existing.active !== false ? 'checked' : ''}> Ativa</label>` : ''}
      <div class="sheet-actions stack" style="gap:8px">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar'}</button>
        ${existing ? `<button type="button" class="btn btn-block btn-danger" data-action="delete-recurring" data-id="${existing.id}">Eliminar</button>` : ''}
      </div>
    </form>
  `);

  const form = body;
  const hint = () => {
    const isAutoNow = qs('#recModeSeg button.active', body).dataset.auto === '1';
    const income = type === 'income';
    qs('#recModeHint', body).textContent = isAutoNow
      ? `O movimento é criado sozinho na data${income ? ' (ideal para o salário)' : ' (ideal para assinaturas e débitos diretos)'}.`
      : `Aparece em Contas como “por ${income ? 'receber' : 'pagar'}” e só entra nos movimentos quando tocares em ${income ? 'Receber' : 'Pagar'}.`;
  };
  hint();

  const fit = () => { form.amount.style.width = Math.max(3, String(form.amount.value).length + 1) + 'ch'; };
  fit();
  form.amount.addEventListener('input', fit);

  ['#recModeSeg button', '#recCatChips .chip', '#recFreqChips .chip'].forEach((sel) => {
    qsa(sel, body).forEach((item) => item.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active', 'neutral'));
      item.classList.add('active');
      if (sel.startsWith('#recMode')) { item.classList.add('neutral'); hint(); }
    }));
  });

  const collect = () => ({
    amount: form.amount.value, description: form.description.value, start: form.start.value, end: form.end.value,
    auto: qs('#recModeSeg button.active', body).dataset.auto === '1',
    frequency: qs('#recFreqChips .chip.active', body).dataset.freq,
    accountId: form.account ? form.account.value : accId
  });
  qsa('#recTypeSeg button', body).forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.type === type) return;
    const draftNow = collect();
    delete draftNow.auto; // o modo recomendado muda com o tipo
    closeSheet();
    openRecurringFormSheet(existing, btn.dataset.type, draftNow);
  }));

  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const amount = parseFloat(f.amount.value);
    if (!amount || amount <= 0) { showToast('Informe um valor válido'); return; }
    if (f.end.value && f.end.value < f.start.value) { showToast('A data final é anterior ao início'); return; }
    const chip = qs('#recCatChips .chip.active', body);
    const c = collect();
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      type,
      category: chip ? chip.dataset.cat : (cats[0] ? cats[0].name : 'Outros'),
      amount,
      description: f.description.value.trim(),
      frequency: c.frequency,
      accountId: c.accountId,
      startDate: f.start.value,
      endDate: f.end.value || null,
      active: existing ? f.active.checked : true,
      autoPost: c.auto,
      nextIndex: existing ? existing.nextIndex || 0 : 0
    };
    // Mudar início/frequência recalcula as datas; o que já foi lançado não se duplica.
    if (existing && (existing.startDate !== record.startDate || existing.frequency !== record.frequency)) {
      const done = STATE.transactions.filter((t) => t.recurringId === existing.id).map((t) => t.recurringDate).sort().pop();
      record.nextIndex = done ? firstIndexAfter(record, done) : 0;
    }
    await DB.put('recurring', record);
    await loadState();
    const created = await processRecurring();
    closeSheet();
    render();
    showToast(created ? `${created} movimento(s) criado(s)` : (existing ? 'Atualizado' : 'Adicionado'));
  });

  openSheet(existing ? 'Editar conta fixa' : 'Nova conta fixa', body);
}
