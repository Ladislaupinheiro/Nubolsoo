/* =========================================================
   views/accounts.js — Contas/carteiras: listagem com saldos, formulário de conta e transferências entre contas.
   ========================================================= */

import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { ADJUST_CAT, CATEGORY_PALETTE, MONTH_NAMES } from '../core/constants.js';
import { colorVar, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountById, isAdjust } from '../core/finance-selectors.js';
import { totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import { formatKz } from '../core/format.js';
import { iconCheck, iconOver, iconPlus, iconSwap } from '../core/icons.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { foldParts, pctLabel, segmentBarHtml, wireTips } from '../ui/viz.js';

const ACCOUNT_TYPES = { cash: 'Dinheiro', bank: 'Banco', wallet: 'Carteira digital' };

export function accountDotHtml(acc, size) {
  const color = acc.color || CATEGORY_PALETTE[0];
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="${tintStyle(color)}">${catIconSvg(accountIconKey(acc.type))}</div>`;
}

const shortDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

function accountRow(acc, share) {
  const bal = balanceOn(acc.id);
  const sub = [ACCOUNT_TYPES[acc.type] || 'Conta', share !== null ? pctLabel(share) : ''].filter(Boolean).join(' · ');
  return `
    <div class="list-item" data-action="open-account-sheet" data-id="${acc.id}" role="button" tabindex="0">
      ${accountDotHtml(acc)}
      <div class="list-item__body">
        <div class="list-item__title">${escapeHtml(acc.name)}</div>
        <div class="list-item__sub">${sub}</div>
      </div>
      <div class="list-item__amount${bal < 0 ? ' is-bad' : ''}">${formatKz(bal)}</div>
    </div>`;
}

export function openAccountsSheet() {
  const total = totalBalanceOn();
  const bals = STATE.accounts.map((a) => ({ a, bal: balanceOn(a.id) }));
  const positive = bals.filter((x) => x.bal > 0);
  const sumPos = positive.reduce((s, x) => s + x.bal, 0);
  const parts = foldParts(positive.map((x) => ({ key: x.a.id, label: escapeHtml(x.a.name), value: x.bal, color: colorVar(x.a.color || CATEGORY_PALETTE[0]) })));
  const negatives = bals.filter((x) => x.bal < 0);
  const warn = negatives.length
    ? `<p class="acc-warn">${iconOver}<span>${negatives.length === 1
      ? `<b>${escapeHtml(negatives[0].a.name)}</b> está abaixo de zero (${formatKz(negatives[0].bal)}).`
      : negatives.length === 2
        ? `<b>${escapeHtml(negatives[0].a.name)}</b> e <b>${escapeHtml(negatives[1].a.name)}</b> estão abaixo de zero.`
        : `${negatives.length} contas estão abaixo de zero.`} Se não bate com a realidade, toca na conta e usa <b>Conferir saldo</b>.</span></p>`
    : '';

  const body = el(`
    <div class="stack">
      <section class="acc-sum">
        <p class="acc-sum__q">Onde está o teu dinheiro?</p>
        <p class="acc-sum__total"><b>${formatKz(total)}</b> no total</p>
        ${parts.length > 1 ? segmentBarHtml(parts, formatKz) : ''}
        ${warn}
      </section>
      <div class="acc-list">
        ${bals.map((x) => accountRow(x.a, x.bal > 0 && sumPos > 0 && positive.length > 1 ? (x.bal / sumPos) * 100 : null)).join('')}
      </div>
      <div class="acc-actions">
        ${STATE.accounts.length > 1 ? `<button type="button" class="btn" data-action="open-transfer" data-from="accounts">${iconSwap}Transferir</button>` : ''}
        <button type="button" class="btn" data-action="open-account-sheet">${iconPlus}Nova conta</button>
      </div>
      <div id="trfBlock"></div>
    </div>
  `);
  const viz = qs('[data-viz]', body);
  if (viz) wireTips(viz);

  const adjusts = STATE.transactions.filter(isAdjust);
  if (STATE.transfers.length || adjusts.length) {
    const block = qs('#trfBlock', body);
    const recent = [...STATE.transfers, ...adjusts].sort((a, b) => (b.date + b.id).localeCompare(a.date + a.id)).slice(0, 6);
    block.appendChild(el(`<p class="acc-sec">${adjusts.length ? (STATE.transfers.length ? 'Transferências e acertos' : 'Acertos') : 'Últimas transferências'}</p>`));
    block.appendChild(el(`
      <div class="acc-list">
        ${recent.map((tr) => {
          if (isAdjust(tr)) {
            const acc = accountById(tr.accountId);
            return `
          <div class="list-item">
            <div class="cat-dot cat-dot--sm acc-trf__ic">${iconCheck}</div>
            <div class="list-item__body">
              <div class="list-item__title">Acerto · ${escapeHtml(acc ? acc.name : '?')}</div>
              <div class="list-item__sub">${shortDate(tr.date)}</div>
            </div>
            <div class="list-item__amount">${tr.type === 'income' ? '+' : '−'}${formatKz(tr.amount)}</div>
            <button type="button" class="icon-btn" data-action="delete-tx" data-from="accounts" data-id="${tr.id}" aria-label="Eliminar acerto">×</button>
          </div>`;
          }
          const from = accountById(tr.fromId), to = accountById(tr.toId);
          return `
          <div class="list-item">
            <div class="cat-dot cat-dot--sm acc-trf__ic">${iconSwap}</div>
            <div class="list-item__body">
              <div class="list-item__title">${escapeHtml(from ? from.name : '?')} → ${escapeHtml(to ? to.name : '?')}</div>
              <div class="list-item__sub">${shortDate(tr.date)}${tr.note ? ' · ' + escapeHtml(tr.note) : ''}</div>
            </div>
            <div class="list-item__amount">${formatKz(tr.amount)}</div>
            <button type="button" class="icon-btn" data-action="delete-transfer" data-from="accounts" data-id="${tr.id}" aria-label="Eliminar transferência">×</button>
          </div>`;
        }).join('')}
      </div>`));
  }
  openSheet('Contas & carteiras', body);
}

export function openAccountSheet(existing) {
  const type = existing ? existing.type : 'bank';
  const body = el(`
    <form class="stack" id="accountForm">
      ${existing ? `
      <div class="acc-today">
        <div><span>Saldo hoje</span><b class="${balanceOn(existing.id) < 0 ? 'is-bad' : ''}">${formatKz(balanceOn(existing.id))}</b></div>
        <button type="button" class="btn btn-sm" data-action="tx-check" data-from="accounts" data-id="${existing.id}">Conferir saldo</button>
      </div>` : ''}
      <div class="field">
        <label>Nome da conta</label>
        <input class="input" type="text" name="name" placeholder="Ex: Banco BAI, Multicaixa Express, Dinheiro" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="28" required autofocus>
      </div>
      <div class="field">
        <label>Tipo</label>
        <div class="chip-group" id="accTypeChips">
          ${Object.entries(ACCOUNT_TYPES).map(([k, v]) => `<button type="button" class="chip ${k === type ? 'active' : ''}" data-type="${k}">${v}</button>`).join('')}
        </div>
      </div>
      <div class="field">
        <label>${existing ? 'Saldo inicial (Kz)' : 'Saldo atual (Kz)'}</label>
        <input class="input" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="${existing ? existing.openingBalance || 0 : ''}">
        ${existing ? '<span>Mudar isto altera o passado. Para corrigir o saldo de hoje, usa <b>Conferir saldo</b>.</span>' : ''}
      </div>
      <div class="field">
        <label>Cor</label>
        <div class="chip-group" id="accColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${(existing ? existing.color : CATEGORY_PALETTE[0]) === c ? 'active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="Cor ${c.slice(1)}"></button>`).join('')}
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
    if (!name) { showToast('Indica um nome', 'warn'); return; }
    if (STATE.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase() && (!existing || a.id !== existing.id))) {
      showToast('Já existe uma conta com este nome', 'warn'); return;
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

/** Um acerto aberto a partir de Movimentos: mostra o que foi e deixa eliminar (não se edita como um movimento). */
export function openAdjustInfoSheet(tx) {
  const acc = accountById(tx.accountId);
  const up = tx.type === 'income';
  const body = el(`
    <div class="stack">
      <p class="adj-info__amount">${up ? '+' : '−'}${formatKz(tx.amount)}</p>
      <p class="adj-now">${escapeHtml(acc ? acc.name : 'Conta')} · ${shortDate(tx.date)}</p>
      <p class="t-foot">Corrigiu o saldo para o valor que tinhas de facto. Conta como ${up ? 'receita' : 'despesa'} “${ADJUST_CAT}” nas análises e no orçamento.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-block btn-danger" data-action="delete-tx" data-id="${tx.id}">Eliminar acerto</button>
      </div>
    </div>
  `);
  openSheet('Acerto de saldo', body);
}
