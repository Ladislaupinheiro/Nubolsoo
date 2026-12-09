/* =========================================================
   views/accounts.js — Contas/carteiras: listagem com saldos, formulário de conta e transferências entre contas.
   ========================================================= */

import { CATEGORY_PALETTE } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountBalance, accountById, totalBalance } from '../core/finance-selectors.js';
import { formatKz, todayISO } from '../core/format.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';

export const ACCOUNT_TYPES = { cash: 'Dinheiro', bank: 'Banco', wallet: 'Carteira digital' };

export function accountDotHtml(acc) {
  const color = acc.color || CATEGORY_PALETTE[0];
  return `<div class="cat-dot" style="background:${color}22;color:${color}">${escapeHtml((acc.name || '?').charAt(0).toUpperCase())}</div>`;
}

export function accountRow(acc, attrs) {
  const bal = accountBalance(acc.id);
  return el(`
    <div class="list-item" ${attrs || ''} style="cursor:pointer">
      ${accountDotHtml(acc)}
      <div class="list-item__body">
        <div class="list-item__title">${escapeHtml(acc.name)}</div>
        <div class="list-item__sub">${ACCOUNT_TYPES[acc.type] || 'Conta'}</div>
      </div>
      <div class="list-item__amount ${bal >= 0 ? 'pos' : 'neg'}">${formatKz(bal)}</div>
    </div>
  `);
}

export function openAccountsSheet() {
  const body = el(`
    <div class="stack">
      <div class="stat glass-stat"><div class="label">Saldo total</div><div class="value ${totalBalance() >= 0 ? 'pos' : 'neg'}">${formatKz(totalBalance())}</div></div>
      <div class="row-between">
        <p class="section-title" style="margin:0">Contas</p>
        <div class="row" style="gap:6px">
          ${STATE.accounts.length > 1 ? `<button type="button" class="btn btn-sm btn-ghost" data-action="open-transfer-sheet">Transferir</button>` : ''}
          <button type="button" class="btn btn-sm btn-ghost" data-action="open-account-sheet">+ Nova</button>
        </div>
      </div>
      <div class="stack" id="accList"></div>
      <div id="trfBlock"></div>
    </div>
  `);
  const holder = qs('#accList', body);
  STATE.accounts.forEach((a) => holder.appendChild(accountRow(a, `data-action="open-account-sheet" data-id="${a.id}"`)));

  if (STATE.transfers.length) {
    const block = qs('#trfBlock', body);
    block.appendChild(el(`<p class="section-title">Últimas transferências</p>`));
    STATE.transfers.slice(0, 5).forEach((tr) => {
      const from = accountById(tr.fromId), to = accountById(tr.toId);
      block.appendChild(el(`
        <div class="list-item">
          <div class="list-item__body">
            <div class="list-item__title">${escapeHtml(from ? from.name : '?')} → ${escapeHtml(to ? to.name : '?')}</div>
            <div class="list-item__sub">${tr.date.split('-').reverse().join('/')}${tr.note ? ' · ' + escapeHtml(tr.note) : ''}</div>
          </div>
          <div class="list-item__amount">${formatKz(tr.amount)}</div>
          <button type="button" class="icon-btn" data-action="delete-transfer" data-id="${tr.id}" title="Eliminar">×</button>
        </div>
      `));
    });
  }
  openSheet('Contas & carteiras', body);
}

export function openAccountSheet(existing) {
  const type = existing ? existing.type : 'bank';
  const body = el(`
    <form class="stack" id="accountForm">
      <div class="field">
        <label>Nome da conta</label>
        <input class="glass-input" type="text" name="name" placeholder="Ex: Banco BAI, Multicaixa Express, Dinheiro" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="28" required autofocus>
      </div>
      <div class="field">
        <label>Tipo</label>
        <div class="chip-group" id="accTypeChips">
          ${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<button type="button" class="chip glass-chip ${k === type ? 'active' : ''}" data-type="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>${existing ? 'Saldo inicial (Kz)' : 'Saldo atual (Kz)'}</label>
        <input class="glass-input" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="${existing ? existing.openingBalance || 0 : ''}">
      </div>
      <div class="field">
        <label>Cor</label>
        <div class="chip-group" id="accColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${(existing ? existing.color : CATEGORY_PALETTE[0]) === c ? 'active' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}
        </div>
      </div>
      <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar conta'}</button>
      ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-account" data-id="${existing.id}">Eliminar conta</button>` : ''}
    </form>
  `);
  ['#accTypeChips .chip', '#accColorChips .color-swatch'].forEach((sel) => {
    qsa(sel, body).forEach((item) => item.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active'));
      item.classList.add('active');
    }));
  });
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    if (!name) { showToast('Informe um nome'); return; }
    if (STATE.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase() && (!existing || a.id !== existing.id))) {
      showToast('Já existe uma conta com este nome'); return;
    }
    const opening = parseFloat(e.target.opening.value);
    await DB.put('accounts', {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      name,
      type: qs('#accTypeChips .chip.active', body).dataset.type,
      openingBalance: Number.isFinite(opening) ? opening : 0,
      color: qs('#accColorChips .color-swatch.active', body).dataset.color
    });
    await loadState();
    closeSheet();
    openAccountsSheet();
    render();
    showToast(existing ? 'Conta atualizada' : 'Conta adicionada');
  });
  openSheet(existing ? 'Editar conta' : 'Nova conta', body);
}

export function openTransferSheet() {
  if (STATE.accounts.length < 2) { showToast('Crie pelo menos duas contas'); return; }
  const opts = (sel) => STATE.accounts.map((a, i) => `<option value="${a.id}" ${i === sel ? 'selected' : ''}>${escapeHtml(a.name)} (${formatKz(accountBalance(a.id))})</option>`).join('');
  const body = el(`
    <form class="stack" id="transferForm">
      <div class="field"><label>De</label><select class="glass-input" name="from">${opts(0)}</select></div>
      <div class="field"><label>Para</label><select class="glass-input" name="to">${opts(1)}</select></div>
      <div class="field"><label>Valor (Kz)</label><input class="glass-input" type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0,00" required></div>
      <div class="field"><label>Nota (opcional)</label><input class="glass-input" type="text" name="note" placeholder="Ex: Levantamento ATM"></div>
      <div class="field"><label>Data</label><input class="glass-input" type="date" name="date" value="${todayISO()}" required></div>
      <button type="submit" class="btn btn-accent btn-block">Transferir</button>
    </form>
  `);
  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const amount = parseFloat(f.amount.value);
    if (f.from.value === f.to.value) { showToast('Escolha contas diferentes'); return; }
    if (!amount || amount <= 0) { showToast('Informe um valor válido'); return; }
    await DB.put('transfers', { id: DB.uid(), fromId: f.from.value, toId: f.to.value, amount, date: f.date.value, note: f.note.value.trim() });
    await loadState();
    closeSheet();
    openAccountsSheet();
    render();
    showToast('Transferência registada');
  });
  openSheet('Transferir entre contas', body);
}
