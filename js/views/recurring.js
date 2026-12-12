/* =========================================================
   views/recurring.js — Formulário de recorrente (renda, internet, salário, assinaturas).
   A listagem vive no ecrã "Contas" (views/bills.js).
   ========================================================= */

import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { catList } from '../core/finance-selectors.js';
import { todayISO } from '../core/format.js';
import { FREQUENCY_LABELS, firstIndexAfter, isAuto, processRecurring, settleOccurrence } from '../core/recurring.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { fitAmountInput } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';

export function openRecurringFormSheet(existing, forcedType, draft) {
  const type = forcedType || (existing ? existing.type : 'expense');
  const cats = catList(type);
  const d = draft || {};
  const freq = d.frequency || (existing ? existing.frequency : 'monthly');
  const accId = d.accountId || (existing ? existing.accountId : STATE.accounts[0].id);
  // Por omissão pede-se confirmação nos dois tipos: marcas "Paguei" / "Entrou" quando acontece (o valor real pode variar).
  const auto = d.auto !== undefined ? d.auto : (existing ? isAuto(existing) : false);
  const activeCat = d.category && cats.some((c) => c.name === d.category) ? d.category
    : (existing && existing.type === type ? existing.category : cats[0] && cats[0].name);

  const body = el(`
    <form class="stack" id="recForm">
      <div class="segmented" id="recTypeSeg">
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Receita</button>
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Despesa</button>
      </div>
      <div class="amount-field ${type}">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${d.amount !== undefined ? d.amount : (existing ? existing.amount : '')}" required aria-label="Valor em kwanzas">
      </div>
      <div class="field"><label>Nome</label><input class="input" type="text" name="description" placeholder="Ex: Renda, Internet, Salário, Netflix" value="${escapeHtml(d.description !== undefined ? d.description : (existing ? existing.description || '' : ''))}" required></div>
      <div class="field">
        <label>Categoria</label>
        <div class="cat-scroll" id="recCatChips">
          ${cats.map((c) => `<button type="button" class="chip ${c.name === activeCat ? 'active' : ''}" data-cat="${escapeHtml(c.name)}">${escapeHtml(c.name)}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>Como registar</label>
        <div class="segmented" id="recModeSeg">
          <button type="button" class="${!auto ? 'active neutral' : ''}" data-auto="0">${type === 'income' ? 'Marco quando entrar' : 'Marco quando pagar'}</button>
          <button type="button" class="${auto ? 'active neutral' : ''}" data-auto="1">Automático</button>
        </div>
        <p class="t-foot" id="recModeHint"></p>
        <label class="check-row"><input type="checkbox" name="variable" ${(d.variable !== undefined ? d.variable : existing && existing.variable) ? 'checked' : ''}> O valor varia <span class="opt">(confirmo o valor ao marcar)</span></label>
      </div>
      <div class="field">
        <label>Repete</label>
        <div class="chip-group" id="recFreqChips">
          ${Object.entries(FREQUENCY_LABELS).map(([k, v]) => `<button type="button" class="chip ${k === freq ? 'active' : ''}" data-freq="${k}">${v}</button>`).join('')}
        </div>
      </div>
      ${STATE.accounts.length > 1 ? `<div class="field"><label>Conta</label><div class="hscroll" id="recAccChips">${STATE.accounts.map((a) => `<button type="button" class="chip${a.id === accId ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}</div></div>` : ''}
      <div class="field"><label>Primeira data <span class="opt">(define o dia)</span></label><input class="input" type="date" name="start" value="${d.start || (existing ? existing.startDate : todayISO())}" required></div>
      <div class="field"><label>Termina em <span class="opt">(opcional)</span></label><input class="input" type="date" name="end" value="${d.end !== undefined ? d.end : (existing && existing.endDate ? existing.endDate : '')}"></div>
      ${existing ? `<label class="check-row"><input type="checkbox" name="active" ${existing.active !== false ? 'checked' : ''}> Ativa</label>` : ''}
      <div class="sheet-actions">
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
      : `Aparece em Recorrentes como “por ${income ? 'receber' : 'pagar'}” e só vira movimento quando tocares em ${income ? 'Recebi' : 'Paguei'}. Sem digitar nada.`;
  };
  hint();

  fitAmountInput(form.amount);

  ['#recModeSeg button', '#recCatChips .chip', '#recFreqChips .chip', '#recAccChips .chip'].forEach((sel) => {
    qsa(sel, body).forEach((item) => item.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active', 'neutral'));
      item.classList.add('active');
      if (sel.startsWith('#recMode')) { item.classList.add('neutral'); hint(); }
    }));
  });

  const collect = () => ({
    amount: form.amount.value, description: form.description.value, start: form.start.value, end: form.end.value,
    auto: qs('#recModeSeg button.active', body).dataset.auto === '1',
    variable: form.variable.checked,
    frequency: qs('#recFreqChips .chip.active', body).dataset.freq,
    accountId: qs('#recAccChips .chip.active', body) ? qs('#recAccChips .chip.active', body).dataset.acc : accId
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
    if (!amount || amount <= 0) { showToast('Indica um valor válido', 'warn'); return; }
    if (f.end.value && f.end.value < f.start.value) { showToast('A data final é anterior ao início', 'warn'); return; }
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
      variable: f.variable.checked,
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

  openSheet(existing ? 'Editar recorrente' : 'Nova recorrente', body);
}

/** Confirma o valor real de uma ocorrência variável antes de a marcar como recebida/paga. */
export function openSettleOccurrenceSheet(rule, date) {
  const income = rule.type === 'income';
  const body = el(`
    <form class="stack">
      <div class="field">
        <label>${income ? 'Valor recebido' : 'Valor pago'} <span class="opt">(${escapeHtml(rule.description || rule.category)})</span></label>
        <input class="input amount-input" name="amount" type="number" inputmode="decimal" step="0.01" min="0" value="${rule.amount}" required>
      </div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${income ? 'Recebi' : 'Paguei'}</button>
      </div>
    </form>
  `);
  fitAmountInput(body.amount);
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(body.amount.value);
    if (!amount || amount <= 0) { showToast('Indica um valor válido', 'warn'); return; }
    await settleOccurrence(rule.id, date, amount);
    closeSheet();
    render();
    showToast(income ? 'Entrou — receita registada' : 'Pago — despesa registada');
  });
  openSheet(income ? 'Quanto recebeste?' : 'Quanto pagaste?', body);
  setTimeout(() => { body.amount.focus(); body.amount.select(); }, 60);
}
