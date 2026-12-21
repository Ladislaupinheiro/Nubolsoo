/* =========================================================
   views/tx-form.js — Folhas de Movimentos: registar/editar um movimento, transferir entre contas
   e conferir uma conta com o banco.
   Registar: Despesa · Receita · Entre contas na mesma folha; "Os teus habituais" preenchem tudo num toque;
     valor primeiro, grande; a categoria é escolhida pela descrição (tu só corriges).
     A subcategoria ("Qual?") é opcional e só aparece se a categoria tiver; também é sugerida pela descrição.
     Mais detalhes: dia, nota e repetir todos os meses.
     Recorrentes inteligentes (rec-match.js): se o movimento é uma recorrente por marcar, aparece "É o Salário de
     dezembro" já marcado (guardar liga-o, sem duplicar); se não é mas parece repetir-se, o "Repete-se todos os meses"
     aparece à vista como recomendação (desligado: a decisão é tua).
   Editar: o título é o movimento (ícone + nome); o que se repete (e quando), quanto já gastaste nessa categoria no mês; no ⋮,
     Repetir hoje · Ver todas as vezes · Apagar (confirma-se a manter premido; dá para desfazer).
   Conferir: dizes quanto o banco mostra; a app compara, explica a diferença e deixa registar o que falta
     ou acertar o saldo. A conta fica marcada como conferida nesse dia (checkedAt).
   ========================================================= */

import { MONTH_NAMES, SHOP_CAT, SUPPORT_CAT, UNRECORDED, adjustTx } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { frozen } from '../core/past.js';
import { accountBalance, accountById, catList, catSubs, dailyAccounts, holdingPot, lastUsedCategory, suggestCategory, suggestSub, txForMonth } from '../core/finance-selectors.js';
import { formatKz, formatKzShort, formatNum, localISO, shiftMonth, todayISO } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconCopy, iconHeart, iconPlus, iconRepeat, iconSearch, iconSwap, iconTrash } from '../core/icons.js';
import { itemsLabel, itemsTotal, knownProducts, productKey } from '../core/products.js';
import { plural } from '../ui/text.js';
import { balanceOn, habits, norm } from '../core/ledger.js';
import { personById, shortName } from '../core/people.js';
import { monthItems, nextOccurrence, ruleRhythm } from '../core/recurring.js';
import { looksRecurring, matchOccurrence } from '../core/rec-match.js';
import { ruleName } from '../core/rec-insights.js';
import { STATE, UI, loadState } from '../core/state.js';
import { budgetAlert, variableSpend } from '../core/budget.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, fitAmountInput, subIconHtml } from '../ui/widgets.js';
import { accountDotHtml, openAccountsSheet } from './accounts.js';
import { catOps, catOrder, confirmReconciled, dateFieldHtml, detailsHtml, limitChips, moreHeadHtml, moreItemHtml, noteFieldHtml, singleChoice, wireDate, wireMoreMenu, withOwnCat } from './form-parts.js';
import { peopleByRecent, personAvatarHtml, supportCatOps } from './people.js';

const r2 = (v) => Math.round(v * 100) / 100;
const short = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;
const CAT_WHY = { desc: '· pela descrição', last: '· a última que usaste', habit: '· do habitual' };
const TYPE_LABEL = { expense: 'Saída', income: 'Entrada', transfer: 'Entre contas' };
const NOTE_EG = 'Ex: recibo nº 123, para a festa';

/** Despesa · Receita · Entre contas (a transferência só com 2 contas ou mais, e só ao registar). */
function typeTabsHtml(active, withTransfer) {
  const types = withTransfer ? ['expense', 'income', 'transfer'] : ['expense', 'income'];
  return `<div class="segmented mv-type" id="txTypeSeg" role="tablist" aria-label="Tipo">${types.map((k) =>
    `<button type="button" role="tab" aria-selected="${k === active}" class="${k === active ? `active ${k === 'transfer' ? '' : k}` : ''}" data-type="${k}">${TYPE_LABEL[k]}</button>`).join('')}</div>`;
}


/** "hoje", "ontem" ou "12 dez". */
const dayWord = (iso) => (iso === todayISO() ? 'hoje' : iso === localISO(new Date(Date.now() - 864e5)) ? 'ontem' : short(iso));

/** Uma conta para escolher: o nome e, por baixo, quanto tem (para saber de onde sai). */
const accountChip = (a, on) => `<button type="button" class="chip mv-acct${on ? ' active' : ''}" data-acc="${a.id}" aria-pressed="${on}">${accountDotHtml(a, 'sm')}<span class="mv-acct__t"><b>${escapeHtml(a.name)}</b><span class="v">${formatKzShort(balanceOn(a.id)).replace('Kz ', '')}</span></span></button>`;

/** O título de uma folha de um movimento: o ícone da categoria e o nome ("Almoço"). */
const sheetTitle = (iconHtml, text) => `<span class="mv-sh-title">${iconHtml.replace(/^<div/, '<span').replace(/<\/div>$/, '</span>')}<span>${escapeHtml(text)}</span></span>`;

/** "Mais detalhes" fechado diz o que tem lá dentro: "hoje · sem nota", "12 dez · com nota · repete-se dia 12". */
function moreSummary(form, extra = []) {
  const note = form.note && form.note.value.trim() ? 'com nota' : 'sem nota';
  return [dayWord(form.date.value || todayISO()), note, ...extra].filter(Boolean).join(' · ');
}

/* ======================= Registar / editar ======================= */

/** `draft` guarda o que já foi escrito ao trocar de tipo (para não perder o valor) ou vem preenchido (Repetir, Conferir). */
export function openTransactionSheet(existing, forcedType, draft) {
  const d = draft || {};
  const type = forcedType || (existing ? existing.type : 'expense');
  if (type === 'transfer') { openTransferSheet(null, { draft: d }); return; }
  const cats = withOwnCat(catList(type), existing && existing.type === type ? existing.category : '', type);
  const offBook = !!(existing && existing.offBook); // apoio de antes do app: não saiu de nenhuma conta
  // As contas do dia a dia: a que guarda uma aplicação (a Reserva no Bic) só aparece se já é a deste movimento.
  const accs = dailyAccounts(existing && existing.accountId);
  const multi = accs.length > 1 && !offBook;
  const pickAcc = (id) => (id && accs.some((a) => a.id === id) ? id : '');
  const accId = pickAcc(d.accountId) || (existing && existing.accountId) || (UI.tab === 'transacoes' && pickAcc(UI.txAccount)) || (accs[0] || STATE.accounts[0]).id;
  const dateVal = d.date || (existing ? existing.date : todayISO());
  const amountVal = d.amount !== undefined ? d.amount : (existing ? existing.amount : '');
  const descVal = d.description !== undefined ? d.description : (existing ? existing.description || '' : '');
  // Categoria inicial: a escolhida → a do movimento → a sugerida pela descrição → a última que usaste → a primeira.
  const suggested = !existing && descVal.trim() ? suggestCategory(descVal, type) : null;
  const last = !existing ? lastUsedCategory(type) : null;
  const activeCat = d.category && cats.some((c) => c.name === d.category) ? d.category
    : existing && existing.type === type ? existing.category
      : suggested || last || (cats[0] && cats[0].name);
  const catWhy = existing || d.category ? '' : suggested ? CAT_WHY.desc : last && activeCat === last ? CAT_WHY.last : '';
  const hab = existing ? [] : habits(type);
  const ordered = catOrder(cats, type, [activeCat]);
  // Produtos (só nas saídas): em Alimentação aparecem logo; nas outras, a pedido. A quem? (só no apoio).
  const items0 = (d.items || (existing && existing.items) || []).map((i) => ({ ...i }));
  const people = type === 'expense' ? peopleByRecent() : [];
  let who = d.personId !== undefined ? d.personId : existing ? existing.personId || (existing.category === SUPPORT_CAT ? 'none' : '') : '';

  const body = el(`
    <form class="stack mv-form" id="txForm">
      ${typeTabsHtml(type, !existing && multi)}
      ${hab.length ? `<div class="field">
        <label>Os teus habituais <span class="opt">· um toque preenche tudo</span></label>
        <div class="hscroll mv-habits" id="txHabits">${hab.map((h, i) => {
          const acc = multi ? accountById(h.accountId) : null;
          return `<button type="button" class="mv-hab" data-i="${i}">${catDotHtml(h.category, type, 'sm', h.sub)}<b>${escapeHtml(h.description)}</b><span><span class="v">${formatNum(h.amount)}</span>${acc ? `<small>${escapeHtml(acc.name)}</small>` : ''}</span></button>`;
        }).join('')}</div>
      </div>` : ''}

      <div class="mv-amount">
        <div class="amount-field ${type}">
          <span class="cur">Kz</span>
          <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${amountVal}" required aria-label="Valor em kwanzas">
        </div>
        <p class="it-sum hidden" id="txAmtSum"></p>
      </div>
      ${existing ? ruleBlock(existing) + personBlock(existing) : ''}

      <div class="field">
        <label for="txDesc">Descrição <span class="opt">(opcional)</span></label>
        <input class="input" id="txDesc" type="text" name="description" placeholder="Ex: Almoço, Táxi, Salário" value="${escapeHtml(descVal)}" enterkeyhint="done" autocomplete="off">
      </div>

      <div class="field">
        <label>Categoria <span class="cat-why" id="txCatWhy">${catWhy}</span></label>
        <div class="chip-group mv-cats" id="txCatChips">
          ${ordered.map((c) => `<button type="button" class="chip${c.name === activeCat ? ' active' : ''}" data-cat="${escapeHtml(c.name)}">${catDotHtml(c.name, type)}${escapeHtml(c.name)}</button>`).join('')}
        </div>
      </div>
      <div class="field mv-sub hidden" id="txSubRow">
        <label id="txSubL">Qual?</label>
        <div class="hscroll" id="txSubChips"></div>
      </div>

      ${type === 'expense' ? `
      <div class="field hidden" id="txWhoF">
        <label>A quem?</label>
        <div class="hscroll" id="txWho">
          ${people.map((p) => `<button type="button" class="chip" data-who="${p.id}" aria-pressed="false">${personAvatarHtml(p, 'avatar--xs')}${escapeHtml(p.name)}</button>`).join('')}
          <button type="button" class="chip" data-who="new" aria-pressed="false">${iconPlus}Pessoa nova</button>
          <button type="button" class="chip" data-who="none" aria-pressed="false">Alguém que não conheço</button>
        </div>
        <input class="input hidden" id="txNewP" name="newPerson" type="text" maxlength="40" placeholder="Nome da pessoa" autocomplete="off" enterkeyhint="done" aria-label="Nome da pessoa nova">
        <p class="pp-note pp-note--sup hidden" id="txWhoNote"></p>
      </div>
      <div class="field mv-items hidden" id="txItemsF">
        <label>O que compraste? <span class="opt">· o total é a soma</span></label>
        <div class="it-list" id="txItems"></div>
        <div class="mv-items__acts">
          <button type="button" class="mv-add" id="txItemAdd">${iconPlus}Produto</button>
          <div class="mv-quick" id="txItemQuick"></div>
        </div>
        <datalist id="txProdList">${knownProducts('', 60).map((p) => `<option value="${escapeHtml(p.name)}"></option>`).join('')}</datalist>
      </div>
      <button type="button" class="mv-link hidden" id="txItemsOpen">${iconPlus}Vários produtos nesta compra</button>` : ''}

      ${type === 'income' && !existing ? `
      <div class="field" id="txInF">
        <div class="it-list" id="txInRows"></div>
        <button type="button" class="mv-link" id="txAddIn">${iconPlus}Outra entrada <span class="opt">· com o seu dia e valor</span></button>
        <p class="it-sum hidden" id="txInSum"></p>
      </div>` : ''}

      ${multi ? `<div class="field">
        <label>${type === 'income' ? 'Para que conta?' : 'De que conta?'}</label>
        <div class="hscroll mv-accts" id="txAccChips">${accs.map((a) => accountChip(a, a.id === accId)).join('')}</div>
      </div>` : ''}

      ${existing ? '' : '<div id="txSmart" aria-live="polite"></div>'}

      ${detailsHtml('txMoreSum', '', `
          ${dateFieldHtml(dateVal).replace(` max="${todayISO()}"`, '')}
          ${noteFieldHtml(existing ? existing.note || '' : d.note || '', NOTE_EG)}
          ${existing ? '' : '<label class="pp-switch"><span><b>Repete-se todos os meses</b><small id="txRepeatHint"></small></span><input type="checkbox" name="repeat"></label>'}`)}

      ${existing ? actionsBlock(existing) : ''}

      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Guardar'}</button>
      </div>
    </form>
  `);

  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = multi ? singleChoice(body, '#txAccChips .chip', 'acc') : () => accId;
  const why = qs('#txCatWhy', body);
  const catChips = () => qsa('#txCatChips .chip[data-cat]', body);
  const pickCat = (name, reason) => {
    const chip = catChips().find((c) => c.dataset.cat === name);
    if (!chip) return false;
    chip.classList.remove('hidden');
    catChips().forEach((c) => c.classList.toggle('active', c === chip));
    why.textContent = reason;
    chip.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    drawSubs();
    return true;
  };

  limitChips(qs('#txCatChips', body), 'Outra…');

  // Trocar o tipo reabre a folha, mas guarda o que já foi escrito.
  qsa('#txTypeSeg button', body).forEach((btn) => btn.addEventListener('click', () => {
    if (btn.dataset.type === type) return;
    const draftNow = { amount: form.amount.value, description: form.description.value, date: form.date.value, accountId: getAcc(), note: form.note.value, items: readItems().filter((i) => i.name) };
    openTransactionSheet(existing, btn.dataset.type, draftNow);
  }));

  // Escrever a descrição escolhe a categoria, até tocares numa: a partir daí a escolha é tua.
  let picked = !!existing || !!d.category;
  let syncMore = () => {};
  // Recorrentes inteligentes (só ao registar): a ocorrência que corresponde e, se a desmarcaste, qual foi.
  let match = null, linkOff = '';
  const occName = (m) => `${escapeHtml(ruleName(m.rule))} de ${m.rule.frequency === 'weekly' ? short(m.date) : MONTH_NAMES[Number(m.date.slice(5, 7)) - 1].toLowerCase()}`;
  function refreshSmart() {
    const box = qs('#txSmart', body);
    if (!box) return;
    const draftNow = { type, amount: parseFloat(form.amount.value) || 0, category: activeCatName(), sub, description: form.description.value, date: form.date.value || todayISO() };
    match = supportTo() ? null : matchOccurrence(draftNow);
    syncIn();
    if (match) {
      const key = match.rule.id + '|' + match.date;
      box.innerHTML = `
        <label class="rc-smart">
          <span class="rc-smart__ic">${iconRepeat}</span>
          <span class="rc-smart__t"><b>Corresponde a ${occName(match)}</b><small>Prevista a ${short(match.date)}. Fica marcada como ${type === 'income' ? 'recebida' : 'paga'}, sem contar a dobrar.</small></span>
          <input type="checkbox" id="txLink" ${linkOff === key ? '' : 'checked'} aria-label="Ligar a esta recorrente">
        </label>`;
      qs('#txLink', box).addEventListener('change', (e) => { linkOff = e.target.checked ? '' : key; });
      return;
    }
    const rec = form.repeat ? looksRecurring(draftNow) : null;
    if (!rec) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <label class="rc-smart rc-smart--sug">
        <span class="rc-smart__ic">${iconRepeat}</span>
        <span class="rc-smart__t"><b>${rec.signal === 'history' ? 'Registaste o mesmo há um mês.' : 'Costuma repetir-se.'}</b><small>Lembrar todos os meses, dia ${rec.day}? Fica nas Recorrentes e só regista quando confirmares.</small></span>
        <input type="checkbox" id="txRepeatSug" ${form.repeat.checked ? 'checked' : ''} role="switch" aria-label="Repete-se todos os meses">
      </label>`;
    qs('#txRepeatSug', box).addEventListener('change', (e) => { form.repeat.checked = e.target.checked; form.repeat.dispatchEvent(new Event('change')); });
  }


  // Subcategoria: só as da categoria escolhida; tocar outra vez tira. Ao mudar de categoria, a que não existe lá cai.
  let sub = d.sub !== undefined ? d.sub : existing ? existing.sub || '' : '';
  let subPicked = !!sub;
  const activeCatName = () => { const c = qs('#txCatChips .chip.active', body); return c ? c.dataset.cat : ''; };
  function drawSubs() {
    const subs = catSubs(activeCatName(), type);
    if (!subs.includes(sub)) sub = '';
    qs('#txSubRow', body).classList.toggle('hidden', !subs.length);
    qs('#txSubChips', body).innerHTML = subs.map((s) => `<button type="button" class="chip chip--sub${s === sub ? ' active' : ''}" data-sub="${escapeHtml(s)}" aria-pressed="${s === sub}">${subIconHtml(activeCatName(), type, s)}${escapeHtml(s)}</button>`).join('');
    qs('#txSubL', body).textContent = type === 'expense' && activeCatName() === SHOP_CAT ? 'Onde compraste?' : 'Qual?';
    drawWho();
    drawItems();
    refreshSmart();
  }
  qs('#txSubChips', body).addEventListener('click', (e) => {
    const b = e.target.closest('[data-sub]');
    if (!b) return;
    sub = sub === b.dataset.sub ? '' : b.dataset.sub;
    subPicked = true;
    drawSubs();
  });
  const guessSub = () => {
    if (subPicked) return;
    const s = suggestSub(form.description.value, activeCatName(), type);
    if (s) { sub = s; drawSubs(); }
  };
  /* ---- A quem? Só no apoio: uma pessoa tua, uma pessoa nova (só o nome) ou alguém que não conheces (sem ficha).
     Nunca se pergunta para quê: o apoio é teu, o uso é de quem o recebe. ---- */
  const whoF = qs('#txWhoF', body);
  const newP = qs('#txNewP', body);
  const whoNote = qs('#txWhoNote', body);
  const isSupportCat = () => type === 'expense' && activeCatName() === SUPPORT_CAT;
  const supportTo = () => (isSupportCat() && who && who !== 'none' ? who : '');
  function drawWho() {
    if (!whoF) return;
    whoF.classList.toggle('hidden', !isSupportCat());
    qsa('#txWho .chip', body).forEach((c) => { c.classList.toggle('active', c.dataset.who === who); c.setAttribute('aria-pressed', c.dataset.who === who); });
    newP.classList.toggle('hidden', who !== 'new');
    const p = who && who !== 'new' && who !== 'none' ? personById(who) : null;
    const text = who === 'none' ? 'Conta no apoio do mês, sem nome nem ficha em Pessoas.'
      : who === 'new' ? 'A pessoa fica em Pessoas, só com o nome. O resto juntas quando quiseres.'
        : p ? `Fica em <b>${SUPPORT_CAT}</b> e na página de ${escapeHtml(shortName(p.name))}. Se é para devolver, regista em Pessoas como empréstimo.` : '';
    whoNote.classList.toggle('hidden', !text);
    whoNote.innerHTML = text ? `${iconHeart}<span>${text}</span>` : '';
  }
  qsa('#txWho .chip', body).forEach((c) => c.addEventListener('click', () => {
    who = who === c.dataset.who ? '' : c.dataset.who;
    drawWho();
    syncMore();
    refreshSmart();
    if (who === 'new') setTimeout(() => newP.focus(), 60);
  }));

  /* ---- O que compraste? Cada produto com nome, quantidade (opcional) e valor; o valor do movimento é a soma. ---- */
  const itemsF = qs('#txItemsF', body);
  const itemList = qs('#txItems', body);
  const amountBox = qs('.amount-field', body);
  let itemsOpen = items0.length > 0;
  const itemsShown = () => !!itemsF && !itemsF.classList.contains('hidden');
  const rowHtml = (it) => `
    <div class="it-row">
      <input class="input it-name" type="text" placeholder="Produto" list="txProdList" value="${escapeHtml(it.name || '')}" maxlength="40" autocomplete="off" aria-label="Produto">
      <input class="input it-qty" type="number" inputmode="decimal" min="0" step="any" placeholder="Qtd" value="${it.qty || ''}" aria-label="Quantidade (opcional)">
      <input class="input it-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Valor" value="${it.amount || ''}" aria-label="Valor do produto">
      <button type="button" class="icon-btn it-del" aria-label="Tirar este produto">×</button>
    </div>`;
  const readItems = () => (itemList ? qsa('.it-row', itemList).map((r) => ({ name: qs('.it-name', r).value.trim(), qty: parseFloat(qs('.it-qty', r).value) || null, amount: parseFloat(qs('.it-amt', r).value) || 0 })).filter((i) => i.name || i.amount > 0) : []);
  function syncItems() {
    if (!itemList) return;
    const valued = itemsShown() ? readItems().filter((i) => i.amount > 0) : [];
    const summed = valued.length > 0;
    if (summed) { form.amount.value = itemsTotal(valued); form.amount.dispatchEvent(new Event('input')); }
    form.amount.readOnly = summed;
    amountBox.classList.toggle('is-sum', summed);
    const n = qs('#txAmtSum', body);
    n.textContent = summed ? `A soma de ${plural(valued.length, 'produto', 'produtos')}` : '';
    n.classList.toggle('hidden', !summed);
  }
  const findProduct = (key) => knownProducts(activeCatName(), 200).find((p) => p.key === key) || knownProducts('', 400).find((p) => p.key === key);
  function addItem(it = {}, focus = false) {
    const r = el(rowHtml(it));
    if (it.unit) r.dataset.unit = it.unit;
    if (it.amount && !it.unit) r.dataset.typed = '1';
    itemList.appendChild(r);
    const nm = qs('.it-name', r), q = qs('.it-qty', r), a = qs('.it-amt', r);
    // Um produto que já compraste: o preço de uma unidade da última vez (vezes a quantidade), até mudares o valor.
    nm.addEventListener('change', () => {
      const k = findProduct(productKey(nm.value));
      if (k && !a.value) { r.dataset.unit = k.unit; a.value = r2(k.unit * (parseFloat(q.value) || 1)); }
      syncItems();
      drawQuick();
    });
    nm.addEventListener('input', syncItems);
    q.addEventListener('input', () => { if (r.dataset.unit && !r.dataset.typed) a.value = r2(Number(r.dataset.unit) * (parseFloat(q.value) || 1)); syncItems(); });
    a.addEventListener('input', () => { r.dataset.typed = '1'; syncItems(); });
    qs('.it-del', r).addEventListener('click', () => { r.remove(); syncItems(); drawQuick(); });
    syncItems();
    if (focus) nm.focus();
  }
  function drawQuick() {
    const box = qs('#txItemQuick', body);
    if (!box) return;
    const have = new Set(readItems().map((i) => productKey(i.name)));
    const list = knownProducts(activeCatName(), 10).filter((p) => !have.has(p.key)).slice(0, 6);
    box.innerHTML = list.map((p) => `<button type="button" class="chip mv-qchip" data-prod="${escapeHtml(p.key)}">${escapeHtml(p.name)}<span class="chip__meta">· ${formatNum(p.unit)}</span></button>`).join('');
    box.classList.toggle('hidden', !list.length);
  }
  function drawItems() {
    if (!itemsF) return;
    const cat = activeCatName();
    const show = cat !== SUPPORT_CAT && (itemsOpen || cat === SHOP_CAT);
    itemsF.classList.toggle('hidden', !show);
    qs('#txItemsOpen', body).classList.toggle('hidden', show || cat === SUPPORT_CAT);
    if (show) drawQuick();
    syncItems();
  }
  if (itemList) {
    items0.forEach((it) => addItem(it));
    qs('#txItemAdd', body).addEventListener('click', () => { itemsOpen = true; addItem({}, true); });
    qs('#txItemsOpen', body).addEventListener('click', () => {
      itemsOpen = true;
      drawItems();
      if (!qsa('.it-row', itemList).length) addItem({}, true);
    });
    qs('#txItemQuick', body).addEventListener('click', (e) => {
      const b = e.target.closest('[data-prod]');
      const k = b && findProduct(b.dataset.prod);
      if (!k) return;
      itemsOpen = true;
      addItem({ name: k.name, amount: k.unit, unit: k.unit });
      drawQuick();
    });
  }

  /* ---- Várias entradas de uma vez (ex.: as duas mesadas): cada uma é um movimento, com o seu dia e valor,
     ligado à sua recorrente. A primeira é a de cima. ---- */
  const inRows = qs('#txInRows', body);
  const occKey = (m) => m.rule.id + '|' + m.date;
  /** A ocorrência de cada linha extra, sem repetir a da primeira entrada nem a de outra linha. */
  function inMatches() {
    if (!inRows) return [];
    const used = new Set(match ? [occKey(match)] : []);
    return qsa('.it-row', inRows).map((r) => {
      const amount = parseFloat(qs('.it-amt', r).value) || 0, date = qs('.it-date', r).value;
      const m = amount > 0 && date ? matchOccurrence({ type, amount, category: activeCatName(), sub, description: form.description.value, date }) : null;
      if (!m || used.has(occKey(m))) return null;
      used.add(occKey(m));
      return m;
    });
  }
  function syncIn() {
    if (!inRows) return;
    const rows = qsa('.it-row', inRows);
    const ms = inMatches();
    rows.forEach((r, i) => {
      const m = ms[i];
      qs('.it-match', r).textContent = m ? `Fica como ${ruleName(m.rule)} de ${short(m.date)}` : '';
      qs('.it-n', r).textContent = i + 2;
    });
    const vals = [parseFloat(form.amount.value) || 0, ...rows.map((r) => parseFloat(qs('.it-amt', r).value) || 0)].filter((v) => v > 0);
    const sumP = qs('#txInSum', body);
    sumP.classList.toggle('hidden', !rows.length);
    sumP.textContent = rows.length ? `${plural(vals.length, 'entrada', 'entradas')}, ${formatKz(r2(vals.reduce((s, v) => s + v, 0)))} ao todo. A 1.ª é a de cima; cada uma fica no seu dia, em separado.` : '';
  }
  /** A próxima recorrente por receber desta categoria que ainda nenhuma entrada usa (a de data mais perto de hoje),
      até daqui a uma semana: a de um mês que ainda não chegou não se propõe. */
  function nextOpen() {
    const cur = todayISO().slice(0, 7);
    const soon = localISO(new Date(Date.now() + 7 * 864e5));
    const used = new Set([match ? occKey(match) : '', ...inMatches().filter(Boolean).map(occKey)]);
    const now = Date.parse(todayISO());
    return [shiftMonth(cur, -1), cur, shiftMonth(cur, 1)].flatMap((k) => monthItems(k))
      .filter((i) => !i.paid && i.date <= soon && i.rule.type === 'income' && i.rule.category === activeCatName() && !used.has(occKey(i)))
      .sort((a, b) => Math.abs(Date.parse(a.date) - now) - Math.abs(Date.parse(b.date) - now))[0] || null;
  }
  function addIn(r = {}) {
    const row = el(`
      <div class="it-row it-row--in">
        <span class="it-n" aria-hidden="true"></span>
        <input class="input it-date" type="date" value="${r.date || todayISO()}" aria-label="Dia desta entrada">
        <input class="input it-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Valor" value="${r.amount || ''}" aria-label="Valor desta entrada">
        <button type="button" class="icon-btn it-del" aria-label="Tirar esta entrada">×</button>
        <small class="it-match"></small>
      </div>`);
    inRows.appendChild(row);
    qsa('input', row).forEach((i) => i.addEventListener('input', syncIn));
    qs('.it-del', row).addEventListener('click', () => { row.remove(); syncIn(); });
    syncIn();
    if (!r.amount) qs('.it-amt', row).focus();
  }
  if (inRows) qs('#txAddIn', body).addEventListener('click', () => { const o = nextOpen(); addIn(o ? { date: o.date, amount: o.rule.amount } : {}); });

  drawSubs();
  if (!existing && descVal.trim()) guessSub();
  catChips().forEach((chip) => chip.addEventListener('click', () => {
    picked = true;
    why.textContent = '';
    catChips().forEach((c) => c.classList.toggle('active', c === chip));
    drawSubs();
    guessSub();
  }));
  form.description.addEventListener('input', () => {
    if (!picked) {
      const s = suggestCategory(form.description.value, type);
      if (s) pickCat(s, CAT_WHY.desc);
    }
    guessSub();
  });

  // Habituais: valor, descrição, categoria e conta de uma vez.
  qsa('.mv-hab', body).forEach((b) => b.addEventListener('click', () => {
    const h = hab[Number(b.dataset.i)];
    form.amount.value = h.amount;
    form.amount.dispatchEvent(new Event('input'));
    form.description.value = h.description;
    if (pickCat(h.category, CAT_WHY.habit)) { picked = true; sub = h.sub; subPicked = !!h.sub; drawSubs(); }
    if (itemList && h.items && h.items.length) {
      qsa('.it-row', itemList).forEach((r) => r.remove());
      itemsOpen = true;
      drawItems();
      h.items.forEach((it) => addItem(it));
      drawQuick();
    }
    const accChip = qs(`#txAccChips .chip[data-acc="${h.accountId}"]`, body);
    if (accChip) accChip.click();
    qsa('.mv-hab', body).forEach((x) => x.classList.toggle('is-on', x === b));
  }));

  ['amount', 'description', 'date'].forEach((n) => form[n].addEventListener('input', refreshSmart));
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', refreshSmart));

  // O resumo de "Mais detalhes" diz o que já está escolhido lá dentro, para se ver com a secção fechada.
  const repeat = form.repeat;
  const hint = qs('#txRepeatHint', body);
  const sum = qs('#txMoreSum', body);
  syncMore = () => {
    const day = Number((form.date.value || todayISO()).slice(8, 10));
    if (hint) hint.textContent = `Fica nas Recorrentes: lembra-te no dia ${day} de cada mês e só regista quando confirmares.`;
    sum.textContent = moreSummary(form, [repeat && repeat.checked ? `repete-se dia ${day}` : '']);
  };
  form.date.addEventListener('input', syncMore);
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', syncMore));
  if (repeat) repeat.addEventListener('change', () => { syncMore(); const sg = qs('#txRepeatSug', body); if (sg) sg.checked = repeat.checked; });
  form.note.addEventListener('input', syncMore);
  syncMore();

  onSubmit(body, async () => {
    const active = qs('#txCatChips .chip.active', body);
    const record = {
      ...(existing || {}),
      id: existing ? existing.id : DB.uid(),
      type,
      category: active ? active.dataset.cat : (cats[0] ? cats[0].name : 'Outros'),
      amount: parseFloat(form.amount.value),
      description: form.description.value.trim(),
      date: form.date.value || todayISO(),
      accountId: offBook ? null : getAcc() || accId
    };
    // Produtos: o valor é a soma (nunca conta a dobrar); sem descrição, a descrição é a lista dos nomes.
    const items = type === 'expense' && itemsShown() ? readItems() : [];
    const nameless = items.find((i) => !i.name);
    if (nameless) { showToast('Falta o nome de um produto', 'warn'); return; }
    const priceless = items.find((i) => !(i.amount > 0));
    if (priceless) { showToast(`Falta o valor de ${priceless.name}`, 'warn'); return; }
    if (items.length === 1 && !items[0].qty && (!record.description || norm(record.description) === norm(items[0].name))) {
      // Um só produto, sem quantidade: é uma despesa simples ("Pão", 500).
      record.amount = items[0].amount;
      record.description = items[0].name;
      delete record.items;
    } else if (items.length) {
      record.items = items.map((i) => (i.qty ? { name: i.name, qty: i.qty, amount: i.amount } : { name: i.name, amount: i.amount }));
      record.amount = itemsTotal(items);
      if (!record.description) record.description = itemsLabel(items);
    } else delete record.items;
    if (!record.amount || record.amount <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    // Apoio: a pessoa escolhida, uma nova (criada agora, só com o nome) ou ninguém (alguém que não conheces).
    const support = type === 'expense' && record.category === SUPPORT_CAT;
    let newPerson = null;
    if (support && who === 'new') {
      const name = form.newPerson.value.trim();
      if (!name) { showToast('Escreve o nome da pessoa', 'warn'); form.newPerson.focus(); return; }
      const same = STATE.people.find((p) => norm(p.name).trim() === norm(name));
      if (!same) newPerson = { id: DB.uid(), name, phone: '', note: '', photo: null, relation: '', reminders: [], createdAt: todayISO() };
      record.personId = same ? same.id : newPerson.id;
    } else if (support && who && who !== 'none' && personById(who)) record.personId = who;
    else if (support || (existing && existing.category === SUPPORT_CAT)) delete record.personId;
    // Mais entradas (só ao registar uma entrada): cada linha com valor é um movimento, ligado à sua recorrente.
    const ms = inMatches();
    const extras = inRows ? qsa('.it-row', inRows).map((r, i) => ({ amount: parseFloat(qs('.it-amt', r).value) || 0, date: qs('.it-date', r).value || todayISO(), m: ms[i] })).filter((x) => x.amount > 0) : [];
    // Só o que mexe no saldo (valor, tipo, conta ou dia) pode desacertar um dia já conferido.
    const moved = !offBook && (!existing || existing.amount !== record.amount || existing.type !== record.type || existing.accountId !== record.accountId || existing.date !== record.date);
    const ops = moved ? await confirmReconciled([...(existing ? [{ accountId: existing.accountId, date: existing.date }] : []), { accountId: record.accountId, date: record.date, fresh: !existing }, ...extras.map((x) => ({ accountId: record.accountId, date: x.date, fresh: true }))]) : [];
    if (!ops) return;
    const note = form.note.value.trim();
    if (note) record.note = note; else delete record.note;
    if (support) ops.push(...supportCatOps());
    if (newPerson) ops.push(['put', 'people', newPerson]);
    // A subcategoria só se guarda se existir na categoria; a de uma categoria já apagada fica como estava.
    const gone = cats.some((c) => c.gone && c.name === record.category);
    if (sub && catSubs(record.category, type).includes(sub)) record.sub = sub; else if (!gone) delete record.sub;
    delete record.tags; // as etiquetas saíram do app (as antigas passaram para a nota)
    // É uma recorrente por marcar: liga-se a ela (fica paga/recebida, sem segundo movimento).
    const link = !existing && match && qs('#txLink', body) && qs('#txLink', body).checked ? match : null;
    if (link) { record.recurringId = link.rule.id; record.recurringDate = link.date; }
    // Repete-se: cria a regra (eu confirmo) e este movimento conta como a primeira vez.
    if (!link && repeat && repeat.checked) {
      const ruleId = DB.uid();
      ops.push(['put', 'recurring', {
        id: ruleId, type, category: record.category, amount: record.amount, description: record.description,
        frequency: 'monthly', accountId: record.accountId, startDate: record.date, endDate: null,
        active: true, autoPost: false, variable: false, nextIndex: 0, createdAt: todayISO(), ...(support && record.personId ? { personId: record.personId } : {}), ...(record.sub ? { sub: record.sub } : {})
      }]);
      record.recurringId = ruleId;
      record.recurringDate = record.date;
    }
    // Gasto variável da categoria antes e depois, para avisar ao passar 80 % / 100 % do limite.
    const mKey = record.date.slice(0, 7);
    const tracked = type === 'expense' && !record.recurringId;
    const before = tracked ? variableSpend(mKey)[record.category] || 0 : 0;
    const more = extras.map((x) => {
      const t = { ...record, id: DB.uid(), amount: x.amount, date: x.date };
      delete t.recurringId;
      delete t.recurringDate;
      if (x.m) { t.recurringId = x.m.rule.id; t.recurringDate = x.m.date; }
      return ['put', 'transactions', t];
    });
    await DB.batch([...ops, ['put', 'transactions', record], ...more]);
    await loadState();
    const alert = tracked ? budgetAlert(record.category, mKey, before, variableSpend(mKey)[record.category] || 0) : null;
    closeSheet();
    UI.txMonth = mKey;
    render();
    if (alert) showToast(alert, 'warn');
    else if (more.length) showToast(`${more.length + 1} entradas guardadas, cada uma no seu dia`);
    else showToast(existing ? 'Movimento atualizado' : link ? `Guardado e ligado a ${ruleName(link.rule)}` : record.recurringId ? 'Guardado. Repete-se todos os meses' : `${support ? 'Apoio guardado' : type === 'income' ? 'Entrada guardada' : 'Gasto guardado'}${record.date === todayISO() ? '' : ` a ${short(record.date)}`}`);
  });

  if (existing) {
    openSheet(sheetTitle(catDotHtml(existing.category, existing.type, '', existing.sub), existing.description || existing.sub || existing.category), body, { head: moreHeadHtml() });
    wireMoreMenu(txMenuHtml(existing));
  } else openSheet('Novo movimento', body);
  if (!existing && amountVal === '') setTimeout(() => form.amount.focus(), 120);
}

/** "Repete-se todos os meses, dia 12 · Próximo: 12 jan" (movimento de uma recorrente). */
function ruleBlock(t) {
  const rule = t.recurringId ? STATE.recurring.find((r) => r.id === t.recurringId) : null;
  if (!rule) return '';
  const next = rule.active === false ? null : nextOccurrence(rule);
  const sub = rule.active === false ? 'Está em pausa' : next ? `Próximo: ${short(next)}` : 'Já não se repete';
  return `
    <div class="mv-rule">
      ${iconRepeat}
      <span class="mv-rule__t"><b>Repete-se ${ruleRhythm(rule)}</b><small>${sub}</small></span>
      <button type="button" class="mv-rule__btn" data-action="open-recurring-form" data-id="${rule.id}">Mudar</button>
    </div>
    <button type="button" class="mv-link mv-unlink" data-action="tx-unlink" data-id="${t.id}">Não é desta recorrente</button>`;
}

/** Movimento ligado a uma pessoa (apoio): atalho para a página dela. */
function personBlock(t) {
  const p = t.personId ? personById(t.personId) : null;
  if (!p) return '';
  return `
    <button type="button" class="mv-rule mv-rule--person" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p, 'avatar--sm')}
      <span class="mv-rule__t"><b>${t.type === 'income' ? 'De' : 'Para'} ${escapeHtml(shortName(p.name))}</b><small>Ver tudo com ${escapeHtml(shortName(p.name))}</small></span>
      ${iconChevronRight}
    </button>`;
}

/** Quanto já foi nessa categoria no mês (uma frase). As ações (Repetir hoje · Ver todas as vezes · Apagar) ficam no ⋮. */
function actionsBlock(t) {
  if (t.kind === 'adjust') return '';
  const month = t.date.slice(0, 7);
  const same = txForMonth(month).filter((x) => x.type === t.type && x.category === t.category);
  const total = same.reduce((s, x) => s + x.amount, 0);
  const mName = MONTH_NAMES[Number(month.slice(5, 7)) - 1].toLowerCase();
  return `<p class="mv-ctx">Em ${escapeHtml(t.category)} ${t.type === 'income' ? 'recebeste' : 'gastaste'} <b class="v">${formatKz(total)}</b> em ${mName}${same.length > 1 ? `, em ${same.length} movimentos` : ''}.</p>`;
}

/** O ⋮ de um movimento: repetir hoje, ver todas as vezes e, por fim, apagar (com confirmação a manter premido). */
const txMenuHtml = (t) => {
  const q = t.description || t.category;
  return moreItemHtml(iconCopy, 'Repetir hoje', `data-action="tx-repeat" data-id="${t.id}"`)
    + moreItemHtml(iconSearch, 'Ver todas as vezes', `data-action="tx-find" data-q="${escapeHtml(q)}"`)
    + moreItemHtml(iconTrash, 'Apagar movimento', `data-action="delete-tx" data-id="${t.id}"`);
};

/** O que a confirmação de apagar mostra: o movimento numa linha e o que acontece ao saldo (actions.js usa-o). */
export function deleteTxDetail(t) {
  const acc = t.accountId && !t.offBook ? accountById(t.accountId) : null;
  const where = [t.sub ? `${t.category} › ${t.sub}` : t.category, dayWord(t.date), acc ? acc.name : ''].filter(Boolean);
  const sign = t.type === 'income' ? '+' : '−';
  const dot = catDotHtml(t.category, t.type, '', t.sub).replace(/^<div/, '<span').replace(/<\/div>$/, '</span>');
  let after = '';
  if (acc && t.kind !== 'adjust' && t.date <= todayISO()) {
    const back = balanceOn(acc.id) + (t.type === 'income' ? -t.amount : t.amount);
    after = `<span class="mv-del__after">O saldo de ${escapeHtml(acc.name)} volta a <b class="v">${formatKz(back)}</b>.</span>`;
  }
  return `<span class="mv-del">${dot}<span class="mv-del__t"><b>${escapeHtml(t.kind === 'adjust' ? 'Acerto de saldo' : t.description || t.sub || t.category)}</b><span>${escapeHtml(where.join(' · '))}</span></span><b class="mv-del__v v">${sign}${formatNum(t.amount)}</b></span>${after}`;
}

/* ======================= Entre contas ======================= */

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
    openTransactionSheet(null, btn.dataset.type, { amount: form.amount.value, date: form.date.value, accountId: getFrom() });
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
    await DB.batch([...ops, ['put', 'transfers', {
      ...(existing || {}), id: existing ? existing.id : DB.uid(), fromId: from, toId: to, amount,
      date, note: form.note.value.trim(), createdAt: existing && existing.createdAt ? existing.createdAt : new Date().toISOString()
    }]]);
    await loadState();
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

/* ======================= Conferir com o banco ======================= */
/* Como uma reconciliação de verdade: confere-se a uma data (hoje ou a do extrato), diz-se o que foi a diferença
   (um gasto ou uma receita que não registaste, que contam nas análises, ou só um engano, que fica como acerto
   neutro) e a conta fica conferida até esse dia. Mexer depois num dia conferido avisa (confirmReconciled). */
const CHECK_COPY = {
  bank: { q: 'Quanto diz o banco?', hint: 'Vê no Multicaixa Express, no app do banco ou no extrato.', there: 'No banco' },
  wallet: { q: 'Quanto diz a carteira digital?', hint: 'Abre o app da carteira e vê o saldo.', there: 'Na carteira' },
  cash: { q: 'Quanto dinheiro tens contigo?', hint: 'Conta as notas e as moedas.', there: 'Contigo' }
};
const CAUSES = {
  up: ['Uma entrada que não registaste: um pagamento que te fizeram, uma devolução.', 'Um gasto registado nesta conta que saiu de outra.', 'Juros ou um estorno.'],
  down: ['Um gasto que não registaste: uma compra, um levantamento, uma taxa.', 'Uma entrada registada nesta conta que foi para outra.', 'Uma comissão ou um imposto do banco.']
};
const lastMonthEnd = () => { const n = new Date(); return localISO(new Date(n.getFullYear(), n.getMonth(), 0)); };


/** Conferir o saldo de uma conta com o real. `opts.from === 'accounts'`: volta à folha das contas no fim. */
export function openCheckSheet(accountId, opts = {}) {
  const acc = accountById(accountId);
  if (!acc) return;
  const c = CHECK_COPY[acc.type] || CHECK_COPY.bank;
  const today = todayISO();
  const eom = lastMonthEnd();
  let date = today;
  let bal = balanceOn(acc.id, date); // o real ainda não tem o que está registado para depois desse dia
  let realTouched = false, syncing = false;
  let choice = '';
  const body = el(`
    <form class="stack" id="checkForm">
      <p class="t-sub center"><label for="ckReal" id="ckQ">${c.q}</label></p>
      <div class="amount-field"><span class="cur">Kz</span><input id="ckReal" type="number" inputmode="decimal" step="0.01"${acc.type === 'bank' ? '' : ' min="0"'} name="real" value="${acc.type === 'bank' ? bal : Math.max(0, bal)}" required></div>
      <div class="chip-group center-row" id="ckDate">
        <button type="button" class="chip active" data-d="${today}" aria-pressed="true">Hoje</button>
        <button type="button" class="chip" data-d="${eom}" aria-pressed="false">Fim de ${MONTH_NAMES[Number(eom.slice(5, 7)) - 1].toLowerCase()}</button>
        <button type="button" class="chip" data-d="pick" aria-pressed="false">Outro dia</button>
      </div>
      <input class="input hidden" type="date" name="date" max="${today}" value="${today}" aria-label="Dia do saldo">
      <p class="t-foot center" id="ckHint">${c.hint}</p>
      <section class="mv-cmp" aria-live="polite">
        <div><span id="ckAppL">No app</span><b id="ckApp"></b></div>
        <div><span>${c.there}</span><b id="ckThere"></b></div>
        <div class="mv-cmp__diff" id="ckDiff"></div>
      </section>
      <div id="ckWhat"></div>
      <div class="sheet-actions" id="ckActs"></div>
      <p class="t-foot center" id="ckFoot"></p>
      <details class="mv-det hidden" id="ckWhyBox"><summary><span class="mv-det__l">Porque pode não bater?</span><svg class="mv-det__c" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary><div id="ckWhy"></div></details>
    </form>`);
  const form = body;
  fitAmountInput(form.real);
  const day = (iso) => (iso === today ? 'hoje' : `a ${short(iso)}`);
  const diffOf = () => { const v = parseFloat(form.real.value); return Number.isFinite(v) ? r2(v - bal) : null; };
  const catOf = () => { const a = qs('#ckCats .chip.active', body); return a ? a.dataset.cat : 'Outros'; };

  function drawWhat(diff) {
    const up = diff > 0;
    const kind = up ? 'income' : 'expense';
    const opt = (k, t, s) => `<button type="button" class="ck-opt${choice === k ? ' is-on' : ''}" data-ck-opt="${k}" aria-pressed="${choice === k}"><b>${t}</b><span>${s}</span></button>`;
    const cats = catList(kind).filter((x) => x.name !== SUPPORT_CAT);
    const hasOutros = cats.some((x) => x.name === 'Outros');
    const cur = qs('#ckCats .chip.active', body);
    const sel = cur && cur.dataset.kind === kind ? cur.dataset.cat : 'Outros';
    qs('#ckWhat', body).innerHTML = `
      <h3 class="mv-q">O que foi?</h3>
      <div class="ck-opts">
        ${up ? opt('income', 'Recebi e não registei', 'Conta como entrada nas análises.') : opt('expense', 'Gastei e não registei', 'Entra como gasto e conta nas análises.')}
        ${opt('fix', 'Só corrigir o saldo', 'Foi um engano a registar. Não conta como entrada nem saída.')}
      </div>
      ${choice !== 'fix' ? `<div class="field ck-cat"><label>Em que categoria? <span class="opt">· se não sabes, fica em Outros</span></label>
        <div class="hscroll" id="ckCats">${(hasOutros ? [] : ['Outros']).map((n) => `<button type="button" class="chip${sel === n ? ' active' : ''}" data-cat="${n}" data-kind="${kind}">${n}</button>`).join('')}${cats.map((x) => `<button type="button" class="chip${sel === x.name ? ' active' : ''}" data-cat="${escapeHtml(x.name)}" data-kind="${kind}">${catDotHtml(x.name, kind)}${escapeHtml(x.name)}</button>`).join('')}</div>
      </div>` : ''}`;
  }

  const update = () => {
    const diff = diffOf();
    const real = diff === null ? null : r2(bal + diff);
    qs('#ckApp', body).textContent = formatKz(bal);
    qs('#ckAppL', body).textContent = date === today ? 'No app' : `No app a ${short(date)}`;
    qs('#ckThere', body).textContent = real === null ? '—' : formatKz(real);
    const acts = qs('#ckActs', body), foot = qs('#ckFoot', body), line = qs('#ckDiff', body), whyBox = qs('#ckWhyBox', body);
    if (!diff) {
      line.className = 'mv-cmp__diff is-ok';
      line.innerHTML = `<span>${iconCheck}Bate certo</span>`;
      qs('#ckWhat', body).innerHTML = '';
      whyBox.classList.add('hidden');
      acts.innerHTML = '<button type="submit" class="btn btn-accent btn-block">Marcar como conferido</button>';
      foot.textContent = `${acc.name} fica conferido até ${date === today ? 'hoje' : short(date)}.`;
      return;
    }
    const up = diff > 0;
    // A sugestão: falta dinheiro no Dinheiro ou na carteira → quase sempre um gasto esquecido; no banco, ou a sobrar, só corrigir.
    if (!choice || (choice === 'expense' && up) || (choice === 'income' && !up)) choice = !up && acc.type !== 'bank' ? 'expense' : 'fix';
    line.className = 'mv-cmp__diff';
    line.innerHTML = `<span>${up ? 'Sobra em relação à app' : 'Falta em relação à app'}</span><b>${formatKz(Math.abs(diff))}</b>`;
    drawWhat(diff);
    whyBox.classList.remove('hidden');
    qs('#ckWhy', body).innerHTML = `<ul class="mv-why">${CAUSES[up ? 'up' : 'down'].map((t) => `<li>${t}</li>`).join('')}</ul>
      <p class="t-foot">Para a encontrar, abre ${escapeHtml(acc.name)} em Movimentos e compara o <b>fica</b> de cada movimento com o extrato.</p>`;
    acts.innerHTML = `
      <button type="submit" class="btn btn-accent btn-block">Acertar para ${formatKz(real)}</button>
      <button type="button" class="mv-link ck-exact" data-ck="register">Sei exatamente o que foi: registar com detalhe</button>`;
    foot.innerHTML = choice === 'fix'
      ? `Entra um acerto de ${up ? '+' : '−'}${formatKz(Math.abs(diff))} ${day(date)}: mexe no saldo, mas não conta como entrada nem saída.`
      : `Entra ${up ? 'uma entrada' : 'um gasto'} de ${formatKz(Math.abs(diff))} ${day(date)}, em ${escapeHtml(catOf())}. Depois podes abri-lo e dizer o que foi.`;
  };

  const setDate = (d) => {
    date = d;
    bal = balanceOn(acc.id, date);
    if (!realTouched) { syncing = true; form.real.value = acc.type === 'bank' ? bal : Math.max(0, bal); form.real.dispatchEvent(new Event('input')); syncing = false; }
    qs('#ckQ', body).textContent = date === today ? c.q : `Quanto tinhas em ${acc.name} no fim de ${short(date)}?`;
    update();
  };
  qsa('#ckDate .chip', body).forEach((b) => b.addEventListener('click', () => {
    qsa('#ckDate .chip', body).forEach((x) => { x.classList.toggle('active', x === b); x.setAttribute('aria-pressed', x === b); });
    form.date.classList.toggle('hidden', b.dataset.d !== 'pick');
    if (b.dataset.d === 'pick') { form.date.focus(); return; }
    setDate(b.dataset.d);
  }));
  form.date.addEventListener('input', () => { if (form.date.value) setDate(form.date.value > today ? today : form.date.value); });
  form.real.addEventListener('input', () => { if (!syncing) realTouched = true; update(); });
  body.addEventListener('click', (e) => {
    const o = e.target.closest('[data-ck-opt]');
    if (o) { choice = o.dataset.ckOpt; update(); return; }
    const cat = e.target.closest('#ckCats .chip');
    if (cat) { qsa('#ckCats .chip', body).forEach((x) => x.classList.toggle('active', x === cat)); update(); return; }
    if (!e.target.closest('[data-ck="register"]')) return;
    const diff = diffOf();
    if (!diff) return;
    openTransactionSheet(null, diff > 0 ? 'income' : 'expense', { amount: Math.abs(diff), accountId: acc.id, date });
  });
  update();

  onSubmit(body, async () => {
    const diff = diffOf();
    if (diff === null) { showToast('Indica o valor', 'warn'); return; }
    // Conferir um dia anterior ao já conferido, com diferença, muda esse saldo: avisa e a conta fica conferida até este dia.
    if (diff && acc.checkedAt && date < acc.checkedAt && !(await confirmReconciled([{ accountId: acc.id, date }]))) return;
    const ops = [];
    if (diff && choice === 'fix') ops.push(['put', 'transactions', adjustTx(DB.uid(), acc.id, diff, date)]);
    else if (diff) {
      const type = diff > 0 ? 'income' : 'expense', category = catOf();
      ops.push(...catOps(category, type), ['put', 'transactions', { id: DB.uid(), type, amount: Math.abs(diff), category, description: UNRECORDED[type], date, accountId: acc.id }]);
    }
    // Conferir um dia que já estava no saldo fixo (a registar o que já passou): a âncora passa a saldo inicial,
    // senão o acerto desse dia não mexia em nada.
    const cur = accountById(acc.id) || acc;
    const fresh = cur.anchor && date <= cur.anchor.date ? frozen(cur) : cur;
    const checkedAt = !diff && fresh.checkedAt && fresh.checkedAt > date ? fresh.checkedAt : date;
    await DB.batch([...ops, ['put', 'accounts', { ...fresh, checkedAt }]]);
    await loadState();
    closeSheet();
    if (opts.from === 'accounts') openAccountsSheet();
    render();
    showToast(!diff ? `${acc.name} conferido` : choice === 'fix' ? 'Saldo acertado e conferido' : `${diff > 0 ? 'Entrada registada' : 'Gasto registado'} e conta conferida`);
  });
  openSheet(`Conferir ${escapeHtml(acc.name)}`, body);
  setTimeout(() => { form.real.focus(); form.real.select(); }, 120);
}

/** Repetir hoje: um movimento novo igual a este, com a data de hoje. */
export function repeatTransaction(t) {
  openTransactionSheet(null, t.type, { amount: t.amount, description: t.description || '', category: t.category, sub: t.sub || '', accountId: t.accountId, date: todayISO(), ...(t.items ? { items: t.items } : {}), ...(t.category === SUPPORT_CAT ? { personId: t.personId || 'none' } : {}) });
}
