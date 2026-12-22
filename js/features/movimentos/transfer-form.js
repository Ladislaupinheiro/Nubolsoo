/* =========================================================
   features/movimentos/transfer-form.js — Passar dinheiro entre contas tuas.
   ========================================================= */

import { accountBalance, accountById, holdingPot } from '../../core/balances.js';
import { todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { balanceOn } from '../../core/ledger.js';
import { STATE, UI } from '../../core/state.js';
import { saveTransfer } from '../../data/accounts.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { dateFieldHtml, detailsHtml, noteFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { iconAlert, iconSwap, iconTrash } from '../../shared/icons.js';
import { moreHeadHtml, moreItemHtml, wireMoreMenu } from '../../shared/more-menu.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { fitAmountInput } from '../../shared/widgets.js';
import { openAccountsSheet } from '../ajustes/index.js';
import { accountChip, moreSummary, sheetTitle, switchForm, typeTabsHtml } from './form-parts.js';

/** Transferir (ou editar uma transferência). `opts.from === 'accounts'`: volta à folha das contas no fim. */
export function openTransferSheet(existing = null, opts = {}) {
  if (STATE.accounts.length < 2) { showToast('Cria pelo menos duas contas', 'warn'); return; }
  const d = opts.draft || {};
  // Por omissão: da conta escolhida em Movimentos (ou da que tem mais dinheiro) para a seguinte.
  const sorted = [...STATE.accounts].sort((a, b) => accountBalance(b.id) - accountBalance(a.id));
  const fromId = existing ? existing.fromId : d.fromId || (UI.tab === 'transacoes' && UI.txAccount) || sorted[0].id;
  const toId = existing ? existing.toId : d.toId || (sorted.find((a) => a.id !== fromId) || sorted[1]).id;
  const chips = (sel) => STATE.accounts.map((a) => accountChip(a, a.id === sel)).join('');
  const body = el(`
    <form class="stack mv-form" id="transferForm">
      ${existing ? '' : typeTabsHtml('transfer', true)}
      <div class="mv-amount">
        <div class="amount-field">
          <span class="cur">Kz</span>
          <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${existing ? existing.amount : d.amount || ''}" required aria-label="Valor em kwanzas">
        </div>
      </div>
      <div class="field">
        <label>Sai de</label>
        <div class="hscroll mv-accts" id="trFrom">${chips(fromId)}</div>
        <p class="trf-hint" id="trHint"></p>
      </div>
      <div class="mv-arrow" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M6 13l6 6 6-6"/></svg></div>
      <div class="field">
        <label>Entra em</label>
        <div class="hscroll mv-accts" id="trTo">${chips(toId)}</div>
      </div>
      ${detailsHtml('trMoreSum', '', dateFieldHtml(existing ? existing.date : d.date || todayISO()) + noteFieldHtml(existing ? existing.note || '' : '', 'Ex: Levantamento no ATM'))}
      <p class="t-foot center" id="trFoot">Não conta como gasto: o dinheiro só muda de sítio.</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Transferir'}</button>
      </div>
    </form>
  `);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const trSum = qs('#trMoreSum', body);
  const syncSum = () => { trSum.textContent = moreSummary(form); };
  form.date.addEventListener('input', syncSum);
  form.note.addEventListener('input', syncSum);
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', syncSum));
  syncSum();
  const hint = qs('#trHint', body);
  const foot = qs('#trFoot', body);
  let getFrom = () => fromId, getTo = () => toId;
  const update = () => {
    // Para (ou de) uma conta que guarda uma aplicação: é guardar (ou retirar), não um gasto.
    const into = holdingPot(getTo()), outOf = holdingPot(getFrom());
    foot.textContent = into && !outOf ? `Conta como guardar em ${into.name}: sai do dinheiro disponível, não é gasto.`
      : outOf && !into ? `Conta como retirar de ${outOf.name}: volta ao dinheiro disponível, não é entrada.`
        : 'Não conta como gasto: o dinheiro só muda de sítio.';
    const from = accountById(getFrom());
    if (!from) { hint.textContent = ''; return; }
    // Ao editar, o saldo de agora já tem esta transferência: tira-se antes de mostrar.
    const bal = balanceOn(from.id) + (existing && existing.fromId === from.id && existing.date <= todayISO() ? existing.amount : 0);
    const after = bal - (parseFloat(form.amount.value) || 0);
    hint.classList.toggle('is-warn', after < 0);
    hint.innerHTML = after < 0
      ? `${iconAlert}<span>${escapeHtml(from.name)} fica com <b class="v">${formatKz(after)}</b>.</span>`
      : `<span>${escapeHtml(from.name)} tem <b class="v">${formatKz(bal)}</b>${form.amount.value ? `; fica com <span class="v">${formatKz(after)}</span>` : ''}.</span>`;
  };
  // Escolher a mesma conta nos dois lados troca a outra, para nunca ficarem iguais.
  const pick = (other, id) => {
    const o = qs(`${other} .chip.active`, body);
    if (o && o.dataset.acc === id) {
      const alt = qsa(`${other} .chip`, body).find((c) => c.dataset.acc !== id);
      qsa(`${other} .chip`, body).forEach((c) => c.classList.toggle('active', c === alt));
    }
    update();
  };
  getFrom = singleChoice(body, '#trFrom .chip', 'acc', (id) => pick('#trTo', id));
  getTo = singleChoice(body, '#trTo .chip', 'acc', (id) => pick('#trFrom', id));
  form.amount.addEventListener('input', update);
  update();
  qsa('#txTypeSeg button', body).forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.type === 'transfer') return;
    switchForm(btn.dataset.type, { amount: form.amount.value, date: form.date.value, accountId: getFrom() });
  }));

  onSubmit(body, async () => {
    const amount = parseFloat(form.amount.value);
    const from = getFrom(), to = getTo();
    if (!from || !to || from === to) { showToast('Escolhe duas contas diferentes', 'warn'); return; }
    if (!amount || amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const date = form.date.value || todayISO();
    const moved = !existing || existing.amount !== amount || existing.fromId !== from || existing.toId !== to || existing.date !== date;
    const touched = [from, to].map((id) => ({ accountId: id, date, fresh: !existing }));
    if (existing) [existing.fromId, existing.toId].forEach((id) => touched.push({ accountId: id, date: existing.date }));
    const ops = moved ? await confirmReconciled(touched) : [];
    if (!ops) return;
    await saveTransfer({ from, to, amount, date, note: form.note.value.trim() }, existing, ops);
    closeSheet();
    if (opts.from === 'accounts') openAccountsSheet();
    render();
    showToast(existing ? 'Transferência atualizada' : 'Transferência registada');
  });
  if (existing) {
    openSheet(sheetTitle(`<div class="cat-dot mv-ic">${iconSwap}</div>`, existing.note || 'Entre contas'), body, { head: moreHeadHtml() });
    wireMoreMenu(moreItemHtml(iconTrash, 'Apagar transferência', `data-action="delete-transfer" data-id="${existing.id}"${opts.from ? ` data-from="${opts.from}"` : ''}`));
  } else openSheet('Novo movimento', body);
  // A conta escolhida fica sempre à vista, mesmo quando está no fim da fila.
  qsa('#trFrom .chip.active, #trTo .chip.active', body).forEach((c) => {
    const p = c.parentElement, cr = c.getBoundingClientRect(), pr = p.getBoundingClientRect();
    if (cr.right > pr.right) p.scrollLeft += cr.left - pr.left - 16;
  });
  if (!existing && !d.amount) setTimeout(() => form.amount.focus(), 120);
}
