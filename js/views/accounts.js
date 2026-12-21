/* =========================================================
   views/accounts.js — Contas/carteiras: onde está o dinheiro (lista com saldos), o formulário de uma conta
   e as últimas transferências e acertos. Editar uma conta mostra o saldo de hoje e "Conferir" (a folha
   Conferir, em tx-form.js: o único sítio onde se acerta). Apagar fica no ⋮ e pede o nome da conta escrito
   e o dedo no botão. Um acerto aberto em Movimentos edita-se: valor, dia, ou "afinal foi um gasto/receita".
   ========================================================= */

import { accountIconKey, catIconSvg } from '../core/cat-icons.js';
import { CATEGORY_PALETTE, MONTH_NAMES, UNRECORDED, adjustTx } from '../core/constants.js';
import { COLOR_NAMES, colorVar, tintStyle } from '../core/colors.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountById, catList, holdingPot, isAdjust, openingOf } from '../core/finance-selectors.js';
import { newAnchor, pastOn } from '../core/past.js';
import { BANKS, bankOf } from '../core/banks.js';
import { totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import { formatKz, formatKzShort } from '../core/format.js';
import { iconCheck, iconMoreDots, iconOver, iconPlus, iconSwap, iconTrash } from '../core/icons.js';
import { STATE, loadState } from '../core/state.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { askConfirm, askTypedConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { foldParts, pctLabel, segmentBarHtml, wireTips } from '../ui/viz.js';
import { catDotHtml, fitAmountInput } from '../ui/widgets.js';
import { catOps, confirmReconciled, dateFieldHtml, reconciledHits, reconciledNote, wireDate } from './form-parts.js';

const ACCOUNT_TYPES = { cash: 'Dinheiro', bank: 'Banco', wallet: 'Carteira digital' };
/* No formulário, os nomes curtos cabem lado a lado. */
const TYPE_SHORT = { cash: 'Dinheiro', bank: 'Banco', wallet: 'Digital' };

export function accountDotHtml(acc, size) {
  const bank = bankOf(acc);
  if (bank) return `<div class="cat-dot cat-dot--logo${size === 'sm' ? ' cat-dot--sm' : ''}"><img src="${bank.logo}" alt="" width="40" height="40" decoding="async"></div>`;
  const color = acc.color || CATEGORY_PALETTE[0];
  return `<div class="cat-dot${size === 'sm' ? ' cat-dot--sm' : ''}" style="${tintStyle(color)}">${catIconSvg(accountIconKey(acc.type))}</div>`;
}

const shortDate = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

/* ---------------------------- O ⋮ de uma folha ---------------------------- */

/** O botão ⋮ para o cabeçalho de uma folha (openSheet(…, { head })). */
const moreHead = (label) => `<button type="button" class="sheet__more" data-more aria-label="${label}" aria-haspopup="true" aria-expanded="false">${iconMoreDots}</button>`;

/** Liga o ⋮ da folha aberta: um pequeno menu por baixo, que fecha ao tocar fora ou com Esc. */
function wireMore(itemsHtml) {
  const sheet = qs('#sheetOverlay .sheet');
  const btn = sheet && qs('[data-more]', sheet);
  if (!btn) return;
  const menu = el(`<div class="more-menu acc-pop hidden" role="menu">${itemsHtml}</div>`);
  qs('.sheet__grab', sheet).appendChild(menu);
  const toggle = (open) => {
    menu.classList.toggle('hidden', !open);
    btn.setAttribute('aria-expanded', open);
    if (open) qs('button', menu).focus({ preventScroll: true });
  };
  btn.addEventListener('click', () => toggle(menu.classList.contains('hidden')));
  sheet.addEventListener('click', (e) => { if (!menu.contains(e.target) && !btn.contains(e.target)) toggle(false); });
  menu.addEventListener('click', () => toggle(false));
  menu.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); toggle(false); btn.focus(); } });
}

/* ---------------------------- A lista de contas ---------------------------- */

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
      <div class="list-item__amount${bal < 0 ? ' is-bad' : ''}"><span class="v">${formatKz(bal)}</span></div>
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
  // Abaixo de zero é atenção (âmbar), com ícone e palavra: quase sempre falta registar algo.
  const warn = negatives.length
    ? `<p class="acc-warn">${iconOver}<span>${negatives.length === 1
      ? `<b>${escapeHtml(negatives[0].a.name)}</b> está abaixo de zero (<span class="v">${formatKz(negatives[0].bal)}</span>).`
      : negatives.length === 2
        ? `<b>${escapeHtml(negatives[0].a.name)}</b> e <b>${escapeHtml(negatives[1].a.name)}</b> estão abaixo de zero.`
        : `${negatives.length} contas estão abaixo de zero.`} Se não bate com a realidade, toca na conta e confere o saldo.</span></p>`
    : '';

  const body = el(`
    <div class="stack">
      <section class="acc-sum">
        <p class="acc-sum__q">${held.length ? 'Disponível agora' : 'Tens agora'}</p>
        <p class="acc-sum__total v">${formatKzShort(total).replace(/^(−?)Kz /, '<small>$1Kz</small> ')}</p>
        ${parts.length > 1 ? segmentBarHtml(parts, formatKz) : ''}
        ${warn}
      </section>
      <div class="acc-list">
        ${bals.map((x) => accountRow(x.a, x.bal > 0 && sumPos > 0 && positive.length > 1 ? (x.bal / sumPos) * 100 : null)).join('')}
      </div>
      ${held.length ? `<h3 class="acc-sec">Guardado</h3><div class="acc-list">${held.map((a) => accountRow(a, null)).join('')}</div>` : ''}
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
    block.appendChild(el(`<h3 class="acc-sec">${adjusts.length ? (STATE.transfers.length ? 'Transferências e acertos' : 'Acertos') : 'Últimas transferências'}</h3>`));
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
            <div class="list-item__amount"><span class="v">${tr.type === 'income' ? '+' : '−'}${formatKz(tr.amount)}</span></div>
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
            <div class="list-item__amount"><span class="v">${formatKz(tr.amount)}</span></div>
            <button type="button" class="icon-btn" data-action="delete-transfer" data-from="accounts" data-id="${tr.id}" aria-label="Apagar transferência">×</button>
          </div>`;
        }).join('')}
      </div>`));
  }
  openSheet('Contas e carteiras', body);
}

/* ---------------------------- Uma conta ---------------------------- */

export function openAccountSheet(existing) {
  const type = existing ? existing.type : 'bank';
  const bal = existing ? balanceOn(existing.id) : 0;
  let bank = bankOf(existing);
  const pot = existing ? holdingPot(existing.id) : null;
  const status = !existing ? ''
    : bal < 0 ? `<span class="badge badge--warn">${iconOver}abaixo de zero</span>`
      : existing.checkedAt ? `<span class="acc-bal__ok">${iconCheck}conferido a ${shortDate(existing.checkedAt)}</span>`
        : '<span class="acc-bal__ok">ainda por conferir</span>';
  const bankBtn = (b) => {
    const on = b ? !!bank && bank.key === b.key : !bank;
    return `<button type="button" class="acc-bank${on ? ' active' : ''}" data-bank="${b ? b.key : ''}" aria-pressed="${on}">${b
      ? `<img src="${b.logo}" alt="" width="32" height="32"><span>${b.name}</span>`
      : `<i class="acc-bank__other" aria-hidden="true">${catIconSvg('bank')}</i><span>Outro</span>`}</button>`;
  };
  const body = el(`
    <form class="stack" id="accountForm">
      ${existing ? `
      <section class="acc-bal">
        <div class="acc-bal__top"><span>Saldo hoje</span>${status}</div>
        <b class="acc-bal__value v">${formatKz(bal)}</b>
        <button type="button" class="btn btn-block acc-bal__btn" data-action="tx-check" data-from="accounts" data-id="${existing.id}">${iconCheck}${existing.type === 'bank' ? 'Conferir com o banco' : 'Conferir o saldo'}</button>
      </section>
      ${pot ? `<p class="acc-note">Aqui está <b>${escapeHtml(pot.name)}</b>: o saldo desta conta é o valor dela e não conta no dinheiro disponível. Muda isto na aplicação, em Futuro.</p>` : ''}` : ''}
      <div class="field" id="accBankF">
        <label id="accBankT">Banco <span class="opt">(opcional)</span></label>
        <div class="acc-banks" id="accBankChips" role="group" aria-labelledby="accBankT">
          ${BANKS.map(bankBtn).join('')}${bankBtn(null)}
        </div>
      </div>
      <div class="field">
        <label for="accName">Nome da conta</label>
        <input class="input" id="accName" type="text" name="name" placeholder="Ex: Banco BAI, Multicaixa Express, Dinheiro" value="${existing ? escapeHtml(existing.name) : ''}" maxlength="28" required autofocus>
      </div>
      <div class="field">
        <label id="accTypeT">Tipo</label>
        <div class="segmented" id="accTypeChips" role="group" aria-labelledby="accTypeT">
          ${Object.keys(ACCOUNT_TYPES).map((k) => `<button type="button" class="${k === type ? 'active' : ''}" data-type="${k}" aria-pressed="${k === type}">${TYPE_SHORT[k]}</button>`).join('')}
        </div>
      </div>
      ${existing ? `
      <details class="acc-more">
        <summary>Saldo inicial<span class="v">${formatKz(openingOf(existing))}</span></summary>
        <div class="field">
          <input class="input" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="${openingOf(existing)}" aria-label="Saldo inicial">
          <span>O que tinhas quando começaste a usar o app. Mudar isto muda o saldo de todos os dias para trás; para acertar o de hoje, usa <b>Conferir</b>.</span>
        </div>
      </details>` : `
      <div class="field">
        <label for="accOpening">Saldo atual (Kz)</label>
        <input class="input" id="accOpening" type="number" inputmode="decimal" step="0.01" name="opening" placeholder="0,00" value="">
      </div>`}
      <details class="acc-more">
        <summary>Cor<i class="acc-more__sw" style="background:${colorVar(existing ? existing.color || CATEGORY_PALETTE[0] : CATEGORY_PALETTE[0])}" aria-hidden="true"></i></summary>
        <div class="chip-group" id="accColorChips">
          ${CATEGORY_PALETTE.map((c) => `<button type="button" class="color-swatch ${(existing ? existing.color : CATEGORY_PALETTE[0]) === c ? 'active' : ''}" data-color="${c}" style="background:${colorVar(c)}" aria-label="${COLOR_NAMES[c]}"></button>`).join('')}
        </div>
      </details>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Adicionar conta'}</button>
      </div>
    </form>
  `);
  // Escolher o banco: o logótipo passa a ser o da conta; numa conta nova, o nome e o tipo ficam logo preenchidos.
  const pickType = (k) => qsa('#accTypeChips button', body).forEach((x) => { const on = x.dataset.type === k; x.classList.toggle('active', on); x.setAttribute('aria-pressed', on); });
  qsa('#accBankChips .acc-bank', body).forEach((c) => c.addEventListener('click', () => {
    bank = BANKS.find((b) => b.key === c.dataset.bank) || null;
    qsa('#accBankChips .acc-bank', body).forEach((x) => { x.classList.toggle('active', x === c); x.setAttribute('aria-pressed', x === c); });
    if (bank && !existing && !body.name.value.trim()) body.name.value = bank.name;
    if (bank) pickType('bank');
  }));
  const syncBankField = () => { const t = qs('#accTypeChips .active', body); qs('#accBankF', body).classList.toggle('hidden', !!t && t.dataset.type !== 'bank'); };
  qsa('#accTypeChips button', body).forEach((c) => c.addEventListener('click', () => { pickType(c.dataset.type); syncBankField(); }));
  syncBankField();
  qsa('#accColorChips .color-swatch', body).forEach((item) => item.addEventListener('click', () => {
    qsa('#accColorChips .color-swatch', body).forEach((c) => c.classList.remove('active'));
    item.classList.add('active');
    qs('.acc-more__sw', body).style.background = colorVar(item.dataset.color);
  }));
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
    const openingChanged = !!existing && Math.abs(openingBalance - openingOf(existing)) > 0.004;
    if (openingChanged && checked) {
      const hit = reconciledHits([{ accountId: existing.id, date: checked }]);
      if (!(await askConfirm('Mudar o saldo inicial?', 'Mudar', false, `Muda o saldo de todos os dias para trás.${reconciledNote(hit)}`))) return;
      checked = undefined;
    }
    const rec = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      name,
      type: qs('#accTypeChips .active', body).dataset.type,
      openingBalance,
      color: qs('#accColorChips .color-swatch.active', body).dataset.color
    };
    // O banco escolhido; "Outro" numa conta cujo nome parece de um banco guarda-se como "nenhum".
    const kind = rec.type === 'bank' ? (bank ? bank.key : '') : '';
    const guess = bankOf({ name });
    if (kind || guess) rec.bank = kind; else delete rec.bank;
    if (checked) rec.checkedAt = checked; else delete rec.checkedAt;
    // A registar o que já passou: o saldo de uma conta nova é o de agora (o que registares de antes não o muda).
    // Mudar à mão o saldo inicial tira a âncora: passa a valer o que escreveste.
    if (!existing && pastOn()) rec.anchor = newAnchor(openingBalance);
    if (openingChanged) delete rec.anchor;
    await DB.put('accounts', rec);
    await loadState();
    closeSheet();
    openAccountsSheet();
    render();
    showToast(existing ? 'Conta atualizada' : 'Conta adicionada');
  });
  openSheet(existing ? escapeHtml(existing.name) : 'Nova conta', body, existing ? { head: moreHead(`Mais opções de ${escapeHtml(existing.name)}`) } : {});
  // Apagar não está à vista: fica no ⋮ (e pede o nome escrito e o dedo no botão).
  if (existing) wireMore(`<button type="button" class="more-menu__item" role="menuitem" data-action="delete-account" data-id="${existing.id}">${iconTrash}Apagar conta</button>`);
}

/**
 * Apagar uma conta (actions.js › delete-account, depois de ver que não está em uso): escreve-se o nome da conta
 * e mantém-se o dedo no botão. O app só apaga contas sem movimentos, por isso nada mais se perde.
 */
export function confirmDeleteAccount(acc) {
  if (!acc) return Promise.resolve(false);
  const bal = balanceOn(acc.id);
  const detail = bal
    ? `Tem <b class="v">${formatKz(bal)}</b> e nenhum movimento. Sai da lista e o total ${bal > 0 ? 'desce' : 'sobe'} <span class="v">${formatKz(Math.abs(bal))}</span>. Não dá para desfazer.`
    : 'Não tem dinheiro nem movimentos: sai só da lista. Não dá para desfazer.';
  return askTypedConfirm(`Apagar a conta ${escapeHtml(acc.name)}?`, acc.name, 'Apagar', detail, null, 'Manter a conta');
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
  openSheet('Acerto de saldo', body, { head: moreHead('Mais opções do acerto') });
  wireMore(`<button type="button" class="more-menu__item" role="menuitem" data-action="delete-tx" data-id="${tx.id}">${iconTrash}Apagar acerto</button>`);
}
