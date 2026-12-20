/* =========================================================
   views/accounts.js — Contas/carteiras: listagem com saldos, formulário de conta e transferências entre contas.
   Editar uma conta mostra o saldo de hoje e "Acertar saldo" (a folha Conferir, em tx-form.js: o único sítio
   onde se acerta). Um acerto aberto em Movimentos edita-se: valor, dia, ou "afinal foi um gasto/receita".
   ========================================================= */

import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { CATEGORY_PALETTE, MONTH_NAMES, UNRECORDED, adjustTx } from '../core/constants.js';
import { COLOR_NAMES, colorVar, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountById, catList, holdingPot, isAdjust } from '../core/finance-selectors.js';
import { BANKS, bankOf } from '../core/banks.js';
import { totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import { formatKz } from '../core/format.js';
import { iconCheck, iconOver, iconPlus, iconSwap } from '../core/icons.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { foldParts, pctLabel, segmentBarHtml, wireTips } from '../ui/viz.js';
import { catDotHtml, fitAmountInput } from '../ui/widgets.js';
import { catOps, confirmReconciled, dateFieldHtml, reconciledHits, reconciledNote, wireDate } from './form-parts.js';

const ACCOUNT_TYPES = { cash: 'Dinheiro', bank: 'Banco', wallet: 'Carteira digital' };

export function accountDotHtml(acc, size) {
  const bank = bankOf(acc);
  if (bank) return `<div class="cat-dot cat-dot--logo${size === 'sm' ? ' cat-dot--sm' : ''}"><img src="${bank.logo}" alt="" width="40" height="40" decoding="async"></div>`;
  const color = acc.color || CATEGORY_PALETTE[0];
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="${tintStyle(color)}">${catIconSvg(accountIconKey(acc.type))}</div>`;
}

const shortDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

function accountRow(acc, share) {
  const bal = balanceOn(acc.id);
  const pot = holdingPot(acc.id);
  const sub = pot ? `Guarda ${escapeHtml(pot.name)} · fora do disponível` : [ACCOUNT_TYPES[acc.type] || 'Conta', share !== null ? pctLabel(share) : ''].filter(Boolean).join(' · ');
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
  // As contas que guardam uma aplicação (ex.: a Reserva no Bic) ficam à parte: não são dinheiro disponível.
  const held = STATE.accounts.filter((a) => holdingPot(a.id));
  const bals = STATE.accounts.filter((a) => !holdingPot(a.id)).map((a) => ({ a, bal: balanceOn(a.id) }));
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
        <p class="acc-sum__total"><b>${formatKz(total)}</b> ${held.length ? 'disponível' : 'no total'}</p>
        ${parts.length > 1 ? segmentBarHtml(parts, formatKz) : ''}
        ${warn}
      </section>
      <div class="acc-list">
        ${bals.map((x) => accountRow(x.a, x.bal > 0 && sumPos > 0 && positive.length > 1 ? (x.bal / sumPos) * 100 : null)).join('')}
      </div>
      ${held.length ? `<p class="acc-sec">Guardado</p><div class="acc-list">${held.map((a) => accountRow(a, null)).join('')}</div>` : ''}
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
            <button type="button" class="icon-btn" data-action="delete-tx" data-from="accounts" data-id="${tr.id}" aria-label="Apagar acerto">×</button>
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
            <button type="button" class="icon-btn" data-action="delete-transfer" data-from="accounts" data-id="${tr.id}" aria-label="Apagar transferência">×</button>
          </div>`;
        }).join('')}
      </div>`));
  }
  openSheet('Contas & carteiras', body);
}

export function openAccountSheet(existing) {
  const type = existing ? existing.type : 'bank';
  const bal = existing ? balanceOn(existing.id) : 0;
  let bank = bankOf(existing);
  const pot = existing ? holdingPot(existing.id) : null;
  const body = el(`
    <form class="stack" id="accountForm">
      ${existing ? `
      <div class="acc-bal">
        <div class="acc-bal__txt"><span>Saldo hoje</span><b>${formatKz(bal)}</b>
          <small${bal < 0 ? ' class="is-warn"' : ''}>${bal < 0 ? `${iconOver}Abaixo de zero: falta registar algo?` : existing.checkedAt ? `${iconCheck}Conferido até ${shortDate(existing.checkedAt)}` : 'Ainda não conferido'}</small></div>
        <button type="button" class="btn btn-sm acc-bal__btn" data-action="tx-check" data-from="accounts" data-id="${existing.id}">Acertar saldo</button>
      </div>
      ${pot ? `<p class="pp-note"><span>Aqui está <b>${escapeHtml(pot.name)}</b>: o saldo desta conta é o valor dela e não conta no dinheiro disponível. Muda isto na aplicação, em Futuro.</span></p>` : ''}` : ''}
      <div class="field" id="accBankF">
        <label>Banco <span class="opt">(opcional)</span></label>
        <div class="chip-group" id="accBankChips">
          ${BANKS.map((b) => `<button type="button" class="chip${bank && bank.key === b.key ? ' active' : ''}" data-bank="${b.key}" aria-pressed="${!!bank && bank.key === b.key}"><span class="cat-dot cat-dot--logo cat-dot--sm"><img src="${b.logo}" alt="" width="30" height="30"></span>${b.name}</button>`).join('')}
          <button type="button" class="chip${bank ? '' : ' active'}" data-bank="" aria-pressed="${!bank}">Outro</button>
        </div>
      </div>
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
      ${existing ? `
      <details class="kp-more">
        <summary>Saldo inicial<span class="rec-sum">${formatKz(existing.openingBalance || 0)}</span></summary>
        <div class="field">
          <input class="input" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="${existing.openingBalance || 0}" aria-label="Saldo inicial">
          <span>O que tinhas quando começaste a usar o app. Mudar isto muda o saldo de todos os dias para trás; para acertar o de hoje, usa <b>Acertar saldo</b>.</span>
        </div>
      </details>` : `
      <div class="field">
        <label>Saldo atual (Kz)</label>
        <input class="input" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="">
      </div>`}
      <details class="kp-more">
        <summary>Cor</summary>
        <div class="chip-group" id="accColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${(existing ? existing.color : CATEGORY_PALETTE[0]) === c ? 'active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}
        </div>
      </details>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar conta'}</button>
        ${existing ? `<button type="button" class="btn btn-danger btn-block" data-action="delete-account" data-id="${existing.id}">Apagar conta</button>` : ''}
      </div>
    </form>
  `);
  // Escolher o banco: o logótipo passa a ser o da conta; numa conta nova, o nome e o tipo ficam logo preenchidos.
  qsa('#accBankChips .chip', body).forEach((c) => c.addEventListener('click', () => {
    bank = BANKS.find((b) => b.key === c.dataset.bank) || null;
    qsa('#accBankChips .chip', body).forEach((x) => { x.classList.toggle('active', x === c); x.setAttribute('aria-pressed', x === c); });
    if (bank && !existing && !body.name.value.trim()) body.name.value = bank.name;
    if (bank) qsa('#accTypeChips .chip', body).forEach((x) => x.classList.toggle('active', x.dataset.type === 'bank'));
  }));
  const syncBankField = () => { const t = qs('#accTypeChips .chip.active', body); qs('#accBankF', body).classList.toggle('hidden', !!t && t.dataset.type !== 'bank'); };
  qsa('#accTypeChips .chip', body).forEach((c) => c.addEventListener('click', () => setTimeout(syncBankField)));
  syncBankField();
  ['#accTypeChips .chip', '#accColorChips .color-swatch'].forEach((sel) => {
    qsa(sel, body).forEach((item) => item.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active'));
      item.classList.add('active');
    }));
  });
  onSubmit(body, async () => {
    const name = body.name.value.trim();
    if (!name) { showToast('Indica um nome', 'warn'); return; }
    if (STATE.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase() && (!existing || a.id !== existing.id))) {
      showToast('Já existe uma conta com este nome', 'warn'); return;
    }
    const opening = parseFloat(body.opening.value);
    const openingBalance = Number.isFinite(opening) ? opening : 0;
    // O saldo inicial mexe em todos os dias: se a conta estava conferida, deixa de bater.
    let checked = existing ? existing.checkedAt : undefined;
    if (existing && openingBalance !== (existing.openingBalance || 0) && checked) {
      const hit = reconciledHits([{ accountId: existing.id, date: checked }]);
      if (!(await askConfirm('Mudar o saldo inicial?', 'Mudar', false, `Muda o saldo de todos os dias para trás.${reconciledNote(hit)}`))) return;
      checked = undefined;
    }
    const rec = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      name,
      type: qs('#accTypeChips .chip.active', body).dataset.type,
      openingBalance,
      color: qs('#accColorChips .color-swatch.active', body).dataset.color
    };
    // O banco escolhido; "Outro" numa conta cujo nome parece de um banco guarda-se como "nenhum".
    const kind = rec.type === 'bank' ? (bank ? bank.key : '') : '';
    const guess = bankOf({ name });
    if (kind || guess) rec.bank = kind; else delete rec.bank;
    if (checked) rec.checkedAt = checked; else delete rec.checkedAt;
    await DB.put('accounts', rec);
    await loadState();
    closeSheet();
    openAccountsSheet();
    render();
    showToast(existing ? 'Conta atualizada' : 'Conta adicionada');
  });
  openSheet(existing ? 'Editar conta' : 'Nova conta', body);
}

/**
 * Um acerto aberto a partir de Movimentos. Edita-se o valor (com sinal: + sobrou, − faltou) e o dia, ou diz-se
 * "afinal foi um gasto/receita": passa a movimento normal (conta nas análises), na categoria escolhida.
 */
export function openAdjustInfoSheet(tx) {
  const acc = accountById(tx.accountId);
  const signed = tx.type === 'income' ? tx.amount : -tx.amount;
  let mode = 'fix';
  const body = el(`
    <form class="stack" id="adjForm">
      <p class="t-sub center"><label for="adjAmt">Quanto mudou o saldo de ${escapeHtml(acc ? acc.name : 'conta')}?</label></p>
      <div class="amount-field"><span class="cur">Kz</span><input id="adjAmt" type="number" inputmode="decimal" step="0.01" name="amount" value="${signed}" aria-label="Valor do acerto, com sinal"></div>
      <p class="t-foot center">Com − quando faltava dinheiro, sem sinal quando sobrava.</p>
      ${dateFieldHtml(tx.date)}
      <div class="field">
        <label>O que foi?</label>
        <div class="ck-opts" id="adjMode">
          <button type="button" class="ck-opt is-on" data-m="fix" aria-pressed="true"><b>Só uma correção do saldo</b><span>Não conta como entrada nem saída.</span></button>
          <button type="button" class="ck-opt" data-m="real" aria-pressed="false"><b id="adjRealT"></b><span>Passa a contar nas análises e no orçamento.</span></button>
        </div>
      </div>
      <div class="field hidden" id="adjCatF"><label>Em que categoria?</label><div class="hscroll" id="adjCats"></div></div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        <button type="button" class="btn btn-block btn-danger" data-action="delete-tx" data-id="${tx.id}">Apagar acerto</button>
      </div>
    </form>
  `);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const value = () => { const v = parseFloat(form.amount.value); return Number.isFinite(v) ? Math.round(v * 100) / 100 : 0; };
  const kind = () => (value() > 0 ? 'income' : 'expense');
  const drawCats = () => {
    const k = kind();
    const cats = catList(k);
    const names = cats.some((c) => c.name === 'Outros') ? cats.map((c) => c.name) : ['Outros', ...cats.map((c) => c.name)];
    qs('#adjCats', body).innerHTML = names.map((n) => `<button type="button" class="chip${n === 'Outros' ? ' active' : ''}" data-cat="${escapeHtml(n)}">${n === 'Outros' && !cats.some((c) => c.name === n) ? '' : catDotHtml(n, k)}${escapeHtml(n)}</button>`).join('');
    qs('#adjRealT', body).textContent = k === 'income' ? 'Afinal foi uma entrada' : 'Afinal foi um gasto';
  };
  drawCats();
  form.amount.addEventListener('input', drawCats);
  qs('#adjMode', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    mode = b.dataset.m;
    qsa('#adjMode .ck-opt', body).forEach((x) => { x.classList.toggle('is-on', x === b); x.setAttribute('aria-pressed', x === b); });
    qs('#adjCatF', body).classList.toggle('hidden', mode !== 'real');
  });
  qs('#adjCats', body).addEventListener('click', (e) => {
    const c = e.target.closest('.chip');
    if (c) qsa('#adjCats .chip', body).forEach((x) => x.classList.toggle('active', x === c));
  });
  onSubmit(form, async () => {
    const v = value();
    if (!v) { showToast('Indica o valor (com − se faltava)', 'warn'); return; }
    const date = form.date.value || tx.date;
    // Converter não mexe no saldo; mudar o valor ou o dia sim (avisa se o dia já estava conferido).
    const ops = v !== signed || date !== tx.date ? await confirmReconciled([{ accountId: tx.accountId, date: tx.date }, { accountId: tx.accountId, date }]) : [];
    if (!ops) return;
    if (mode === 'real') {
      const k = kind(), picked = qs('#adjCats .chip.active', body);
      const category = picked ? picked.dataset.cat : 'Outros';
      ops.push(...catOps(category, k), ['put', 'transactions', { id: tx.id, type: k, amount: Math.abs(v), category, description: UNRECORDED[k], date, accountId: tx.accountId }]);
    } else {
      ops.push(['put', 'transactions', adjustTx(tx.id, tx.accountId, v, date)]);
    }
    await DB.batch(ops);
    await loadState();
    closeSheet();
    render();
    showToast(mode === 'real' ? (kind() === 'income' ? 'Agora é uma entrada' : 'Agora é um gasto') : 'Acerto atualizado');
  });
  openSheet('Acerto de saldo', body);
}
