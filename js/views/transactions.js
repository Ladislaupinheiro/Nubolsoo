/* =========================================================
   views/transactions.js — Movimentos: lista agrupada por dia, filtros e formulário de lançamento rápido
   (valor primeiro, grande; categorias e contas em carrossel; "Hoje/Ontem" a um toque).
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountById, catList, txForMonth } from '../core/finance-selectors.js';
import { formatKz, localISO, monthLabel, todayISO } from '../core/format.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { budgetAlert, variableSpend } from '../core/budget.js';
import { catDotHtml, fitAmountInput, monthNavHtml, emptyArtHtml } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';

function dayLabel(iso) {
  const today = todayISO();
  const yest = localISO(new Date(Date.now() - 864e5));
  if (iso === today) return 'Hoje';
  if (iso === yest) return 'Ontem';
  const [y, m, d] = iso.split('-').map(Number);
  const wd = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'][new Date(y, m - 1, d).getDay()];
  return `${wd}, ${d} ${MONTH_NAMES[m - 1].slice(0, 3).toLowerCase()}`;
}

/** Minúsculas e sem acentos, para a pesquisa não depender de "ç", "ã", etc. */
const norm = (v) => String(v == null ? '' : v).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Um movimento corresponde se todas as palavras aparecem na descrição, categoria, conta ou valor. */
function matchesQuery(t, words) {
  const acc = accountById(t.accountId);
  const hay = norm([t.description, t.category, acc ? acc.name : '', t.amount, String(t.amount).replace('.', ',')].join(' '));
  return words.every((w) => hay.includes(w));
}

export function renderTransactions(main) {
  const wrap = el(`<div class="stack"></div>`);

  wrap.appendChild(el(`
    <div class="searchbar">
      <input type="search" id="txSearch" class="input" placeholder="Pesquisar em todos os movimentos" value="${escapeHtml(UI.txQuery)}" autocomplete="off" enterkeyhint="search" aria-label="Pesquisar movimentos">
    </div>
  `));

  const monthBlock = el(`<div class="stack" id="txMonthBlock"></div>`);
  monthBlock.appendChild(el(monthNavHtml('tx-month-prev', 'tx-month-next', monthLabel(UI.txMonth))));
  const monthTx = txForMonth(UI.txMonth);
  const incTotal = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expTotal = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
  monthBlock.appendChild(el(`
    <div class="grid-2">
      <div class="stat"><div class="label">Receitas</div><div class="value pos">+${formatKz(incTotal)}</div></div>
      <div class="stat"><div class="label">Despesas</div><div class="value">${formatKz(expTotal)}</div></div>
    </div>
  `));
  wrap.appendChild(monthBlock);

  wrap.appendChild(el(`
    <div class="segmented" id="txTypeFilter">
      <button class="${UI.txType === 'all' ? 'active neutral' : ''}" data-action="tx-filter-type" data-value="all">Tudo</button>
      <button class="${UI.txType === 'income' ? 'active income' : ''}" data-action="tx-filter-type" data-value="income">Receitas</button>
      <button class="${UI.txType === 'expense' ? 'active expense' : ''}" data-action="tx-filter-type" data-value="expense">Despesas</button>
    </div>
  `));

  const results = el(`<div class="stack" id="txResults"></div>`);
  wrap.appendChild(results);

  // Só a lista é refeita ao escrever — o campo de pesquisa mantém o foco e o teclado aberto.
  const fillResults = () => {
    const words = norm(UI.txQuery).split(/s+/).filter(Boolean);
    const searching = words.length > 0;
    monthBlock.style.display = searching ? 'none' : '';
    results.innerHTML = '';
    let list = searching ? STATE.transactions.filter((t) => matchesQuery(t, words)) : monthTx;
    list = list.filter((t) => UI.txType === 'all' || t.type === UI.txType);
    if (searching && list.length) {
      const total = list.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
      results.appendChild(el(`<div class="day-head"><span>${list.length} resultado${list.length === 1 ? '' : 's'}</span><span>${total >= 0 ? '+' : ''}${formatKz(total)}</span></div>`));
    }
    if (!list.length) {
      results.appendChild(el(`<div class="empty card">${emptyArtHtml(searching ? 'search' : 'receipt')}<p class="display">Nada por aqui</p><p>${searching ? 'Nenhum movimento corresponde à pesquisa.' : monthTx.length ? 'Nenhum movimento com este filtro.' : 'Ainda não há movimentos neste mês.'}</p>${searching ? '' : '<button type="button" class="btn btn-accent" data-action="open-tx-sheet">Adicionar movimento</button>'}</div>`));
      return;
    }
    const days = {};
    list.forEach((t) => { (days[t.date] ||= []).push(t); });
    Object.keys(days).sort().reverse().forEach((date) => {
      const items = days[date];
      const net = items.reduce((s, t) => s + (t.type === 'income' ? t.amount : -t.amount), 0);
      const year = date.slice(0, 4) !== todayISO().slice(0, 4) ? ` ${date.slice(0, 4)}` : '';
      results.appendChild(el(`<div class="day-head"><span>${dayLabel(date)}${year}</span><span>${net >= 0 ? '+' : ''}${formatKz(net)}</span></div>`));
      const card = el(`<div class="card day-group"></div>`);
      items.forEach((t) => card.appendChild(transactionRow(t)));
      results.appendChild(card);
    });
  };
  qs('#txSearch', wrap).addEventListener('input', (e) => { UI.txQuery = e.target.value; fillResults(); });
  fillResults();

  main.appendChild(wrap);
}

export function transactionRow(t) {
  const acc = STATE.accounts.length > 1 ? accountById(t.accountId) : null;
  const sub = [t.description ? t.category : '', acc ? escapeHtml(acc.name) : '', t.recurringId ? '↻ recorrente' : ''].filter(Boolean).join(' · ');
  return el(`
    <div class="list-item" data-action="open-tx-sheet" data-id="${t.id}">
      ${catDotHtml(t.category, t.type)}
      <div class="list-item__body">
        <div class="list-item__title">${escapeHtml(t.description || t.category)}</div>
        ${sub ? `<div class="list-item__sub">${sub}</div>` : ''}
      </div>
      <div class="list-item__amount ${t.type === 'income' ? 'pos' : 'neg'}">${t.type === 'income' ? '+' : '-'}${formatKz(t.amount)}</div>
    </div>
  `);
}

/** `draft` guarda o que já foi escrito quando se troca Receita/Despesa (para não perder o valor). */
export function openTransactionSheet(existing, forcedType, draft) {
  const type = forcedType || (existing ? existing.type : 'expense');
  const cats = catList(type);
  const d = draft || {};
  const accId = d.accountId || (existing && existing.accountId) || STATE.accounts[0].id;
  const dateVal = d.date || (existing ? existing.date : todayISO());
  const amountVal = d.amount !== undefined ? d.amount : (existing ? existing.amount : '');
  const descVal = d.description !== undefined ? d.description : (existing ? existing.description || '' : '');
  const activeCat = d.category && cats.some((c) => c.name === d.category) ? d.category
    : (existing && existing.type === type ? existing.category : cats[0] && cats[0].name);
  const yesterday = localISO(new Date(Date.now() - 864e5));

  const body = el(`
    <form class="stack" id="txForm">
      <div class="segmented" id="txTypeSeg">
        <button type="button" class="${type === 'income' ? 'active income' : ''}" data-type="income">Receita</button>
        <button type="button" class="${type === 'expense' ? 'active expense' : ''}" data-type="expense">Despesa</button>
      </div>

      <div class="amount-field ${type}">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${amountVal}" required aria-label="Valor em kwanzas">
      </div>

      <div class="field">
        <label>Categoria</label>
        <div class="cat-scroll" id="txCatChips">
          ${cats.map((c) => `<button type="button" class="chip ${c.name === activeCat ? 'active' : ''}" data-cat="${escapeHtml(c.name)}">${catDotHtml(c.name, type)}${escapeHtml(c.name)}</button>`).join('')}
        </div>
      </div>

      ${STATE.accounts.length > 1 ? `<div class="field">
        <label>Conta</label>
        <div class="hscroll" id="txAccChips">
          ${STATE.accounts.map((a) => `<button type="button" class="chip ${a.id === accId ? 'active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('')}
        </div>
      </div>` : ''}

      <div class="field">
        <label>Descrição <span class="opt">(opcional)</span></label>
        <input class="input" type="text" name="description" placeholder="Ex: Almoço, Uber, Salário" value="${escapeHtml(descVal)}" enterkeyhint="done">
      </div>

      <div class="field">
        <label>Data</label>
        <div class="chip-group">
          <button type="button" class="chip" data-quickdate="${todayISO()}">Hoje</button>
          <button type="button" class="chip" data-quickdate="${yesterday}">Ontem</button>
        </div>
        <input class="input" type="date" name="date" value="${dateVal}" required>
      </div>

      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Guardar'}</button>
        ${existing ? `<button type="button" class="btn btn-block btn-danger" data-action="delete-tx" data-id="${existing.id}">Eliminar</button>` : ''}
      </div>
    </form>
  `);

  const form = body;
  const syncQuickDates = () => qsa('[data-quickdate]', body).forEach((c) => c.classList.toggle('active', c.dataset.quickdate === form.date.value));
  fitAmountInput(form.amount);
  syncQuickDates();
  form.date.addEventListener('input', syncQuickDates);
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', () => { form.date.value = c.dataset.quickdate; syncQuickDates(); }));

  // Trocar o tipo reabre a folha, mas guarda o que já foi escrito.
  qsa('#txTypeSeg button', body).forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.dataset.type === type) return;
      const accChip = qs('#txAccChips .chip.active', body);
      const draftNow = { amount: form.amount.value, description: form.description.value, date: form.date.value, accountId: accChip ? accChip.dataset.acc : accId };
      closeSheet();
      openTransactionSheet(existing, btn.dataset.type, draftNow);
    });
  });
  ['#txCatChips .chip', '#txAccChips .chip'].forEach((sel) => {
    qsa(sel, body).forEach((chip) => chip.addEventListener('click', () => {
      qsa(sel, body).forEach((c) => c.classList.remove('active'));
      chip.classList.add('active');
    }));
  });

  body.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const activeChip = qs('#txCatChips .chip.active', body);
    const accChip = qs('#txAccChips .chip.active', body);
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      type,
      category: activeChip ? activeChip.dataset.cat : (cats[0] ? cats[0].name : 'Outros'),
      amount: parseFloat(f.amount.value),
      description: f.description.value.trim(),
      date: f.date.value,
      accountId: accChip ? accChip.dataset.acc : accId
    };
    if (!record.amount || record.amount <= 0) { showToast('Indica um valor válido', 'warn'); f.amount.focus(); return; }
    // Gasto variável da categoria antes e depois, para avisar ao passar 80 % / 100 % do limite.
    const mKey = record.date.slice(0, 7);
    const tracked = type === 'expense' && !record.recurringId;
    const before = tracked ? variableSpend(mKey)[record.category] || 0 : 0;
    await DB.put('transactions', record);
    await loadState();
    const alert = tracked ? budgetAlert(record.category, mKey, before, variableSpend(mKey)[record.category] || 0) : null;
    closeSheet();
    UI.txMonth = record.date.slice(0, 7);
    render();
    if (alert) showToast(alert, 'warn');
    else showToast(existing ? 'Movimento atualizado' : (type === 'income' ? 'Receita guardada' : 'Despesa guardada'));
  });

  openSheet(existing ? 'Editar movimento' : 'Novo movimento', body);
  if (!existing) setTimeout(() => form.amount.focus(), 120);
}
