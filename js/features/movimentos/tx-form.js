/* =========================================================
   features/movimentos/tx-form.js — A folha de registar e editar um movimento. As peças dela: tx-items.js (produtos),
   tx-who.js (a quem), tx-incomes.js (várias entradas), tx-smart.js (recorrentes) e tx-detail.js (o que já está guardado).
   Registar: Despesa · Receita · Entre contas na mesma folha; "Os teus habituais" preenchem tudo num toque;
     valor primeiro, grande; a categoria é escolhida pela descrição (tu só corriges).
     A subcategoria ("Qual?") é opcional e só aparece se a categoria tiver; também é sugerida pela descrição.
     Mais detalhes: dia, nota e repetir todos os meses.
     Recorrentes inteligentes (rec-match.js): se o movimento é uma recorrente por marcar, aparece "É o Salário de
     dezembro" já marcado (guardar liga-o, sem duplicar); se não é mas parece repetir-se, o "Repete-se todos os meses"
     aparece à vista como recomendação (desligado: a decisão é tua).
   Editar: o título é o movimento (ícone + nome); o que se repete (e quando), quanto já gastaste nessa categoria no mês; no ⋮,
     Repetir hoje · Ver todas as vezes · Apagar (confirma-se a manter premido; dá para desfazer).
   ========================================================= */

import { accountById, dailyAccounts } from '../../core/balances.js';
import { budgetAlert, variableSpend } from '../../core/budget.js';
import { catList, catSubs, withOwnCat } from '../../core/categories.js';
import { SHOP_CAT, SUPPORT_CAT } from '../../core/constants.js';
import { dayMon, todayISO } from '../../core/dates.js';
import { formatNum, norm } from '../../core/format.js';
import { uid } from '../../core/ids.js';
import { habits } from '../../core/ledger.js';
import { newPersonRecord, personById } from '../../core/people.js';
import { putItems } from '../../core/products.js';
import { ruleName } from '../../core/recurring.js';
import { STATE, UI } from '../../core/state.js';
import { lastUsedCategory, suggestCategory, suggestSub } from '../../core/suggest.js';
import { saveTransaction } from '../../data/transactions.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { catOrder, dateFieldHtml, detailsHtml, limitChips, noteFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { moreHeadHtml, wireMoreMenu } from '../../shared/more-menu.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { catDotHtml, fitAmountInput, subIconHtml } from '../../shared/widgets.js';
import { accountChip, moreSummary, NOTE_EG, setForm, sheetTitle, typeTabsHtml } from './form-parts.js';
import { openTransferSheet } from './transfer-form.js';
import { actionsBlock, personBlock, ruleBlock, txMenuHtml } from './tx-detail.js';
import { incomesHtml, wireIncomes } from './tx-incomes.js';
import { itemsHtml, wireItems } from './tx-items.js';
import { wireSmart } from './tx-smart.js';
import { whoHtml, wireWho } from './tx-who.js';

const CAT_WHY = { desc: '· pela descrição', last: '· a última que usaste', habit: '· do habitual' };

/* ======================= Registar / editar ======================= */

/** Os teus habituais: valor, descrição, categoria e conta num toque. */
const habitsHtml = (hab, type, multi) => (hab.length ? `<div class="field">
        <label>Os teus habituais <span class="opt">· um toque preenche tudo</span></label>
        <div class="hscroll mv-habits" id="txHabits">${hab.map((h, i) => {
          const acc = multi ? accountById(h.accountId) : null;
          return `<button type="button" class="mv-hab" data-i="${i}">${catDotHtml(h.category, type, 'sm', h.sub)}<b>${escapeHtml(h.description)}</b><span><span class="v">${formatNum(h.amount)}</span>${acc ? `<small>${escapeHtml(acc.name)}</small>` : ''}</span></button>`;
        }).join('')}</div>
      </div>` : '');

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

  const body = el(`
    <form class="stack mv-form" id="txForm">
      ${typeTabsHtml(type, !existing && multi)}
      ${habitsHtml(hab, type, multi)}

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

      ${type === 'expense' ? whoHtml() + itemsHtml() : ''}

      ${type === 'income' && !existing ? incomesHtml() : ''}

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
    openTransactionSheet(existing, btn.dataset.type, { amount: form.amount.value, description: form.description.value, date: form.date.value, accountId: getAcc(), note: form.note.value, items: items.read().filter((i) => i.name) });
  }));

  // Escrever a descrição escolhe a categoria, até tocares numa: a partir daí a escolha é tua.
  let picked = !!existing || !!d.category;
  let syncMore = () => {};
  /** O movimento como está escrito, para procurar a recorrente. */
  const draftNow = () => ({ type, amount: parseFloat(form.amount.value) || 0, category: activeCatName(), sub, description: form.description.value, date: form.date.value || todayISO() });

  // Subcategoria: só as da categoria escolhida; tocar outra vez tira. Ao mudar de categoria, a que não existe lá cai.
  let sub = d.sub !== undefined ? d.sub : existing ? existing.sub || '' : '';
  let subPicked = !!sub;
  const activeCatName = () => { const c = qs('#txCatChips .chip.active', body); return c ? c.dataset.cat : ''; };
  const isSupportCat = () => type === 'expense' && activeCatName() === SUPPORT_CAT;
  const who0 = d.personId !== undefined ? d.personId : existing ? existing.personId || (existing.category === SUPPORT_CAT ? 'none' : '') : '';
  const who = wireWho(form, who0, isSupportCat, () => { syncMore(); smart.refresh(); });
  const items = wireItems(form, (d.items || (existing && existing.items) || []).map((i) => ({ ...i })), activeCatName);
  const smart = wireSmart(form, draftNow, () => !!who.to(), () => incomes.sync());
  const incomes = wireIncomes(form, draftNow, () => smart.match());
  function drawSubs() {
    const subs = catSubs(activeCatName(), type);
    if (!subs.includes(sub)) sub = '';
    qs('#txSubRow', body).classList.toggle('hidden', !subs.length);
    qs('#txSubChips', body).innerHTML = subs.map((s) => `<button type="button" class="chip chip--sub${s === sub ? ' active' : ''}" data-sub="${escapeHtml(s)}" aria-pressed="${s === sub}">${subIconHtml(activeCatName(), type, s)}${escapeHtml(s)}</button>`).join('');
    qs('#txSubL', body).textContent = type === 'expense' && activeCatName() === SHOP_CAT ? 'Onde compraste?' : 'Qual?';
    who.draw();
    items.draw();
    smart.refresh();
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
    if (h.items && h.items.length) items.fill(h.items);
    const accChip = qs(`#txAccChips .chip[data-acc="${h.accountId}"]`, body);
    if (accChip) accChip.click();
    qsa('.mv-hab', body).forEach((x) => x.classList.toggle('is-on', x === b));
  }));

  ['amount', 'description', 'date'].forEach((n) => form[n].addEventListener('input', smart.refresh));
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', smart.refresh));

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
      id: existing ? existing.id : uid(),
      type,
      category: active ? active.dataset.cat : (cats[0] ? cats[0].name : 'Outros'),
      amount: parseFloat(form.amount.value),
      description: form.description.value.trim(),
      date: form.date.value || todayISO(),
      accountId: offBook ? null : getAcc() || accId
    };
    const lack = putItems(record, type === 'expense' ? items.chosen() : []);
    if (lack) { showToast(lack, 'warn'); return; }
    if (!record.amount || record.amount <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    // Apoio: a pessoa escolhida, uma nova (criada agora, só com o nome) ou ninguém (alguém que não conheces).
    const support = type === 'expense' && record.category === SUPPORT_CAT;
    const to = who.get();
    let newPerson = null;
    if (support && to === 'new') {
      const name = form.newPerson.value.trim();
      if (!name) { showToast('Escreve o nome da pessoa', 'warn'); form.newPerson.focus(); return; }
      const same = STATE.people.find((p) => norm(p.name).trim() === norm(name));
      if (!same) newPerson = newPersonRecord(name);
      record.personId = same ? same.id : newPerson.id;
    } else if (support && to && to !== 'none' && personById(to)) record.personId = to;
    else if (support || (existing && existing.category === SUPPORT_CAT)) delete record.personId;
    // Mais entradas (só ao registar uma entrada): cada linha com valor é um movimento, ligado à sua recorrente.
    const extras = incomes.read();
    // Só o que mexe no saldo (valor, tipo, conta ou dia) pode desacertar um dia já conferido.
    const moved = !offBook && (!existing || existing.amount !== record.amount || existing.type !== record.type || existing.accountId !== record.accountId || existing.date !== record.date);
    const ops = moved ? await confirmReconciled([...(existing ? [{ accountId: existing.accountId, date: existing.date }] : []), { accountId: record.accountId, date: record.date, fresh: !existing }, ...extras.map((x) => ({ accountId: record.accountId, date: x.date, fresh: true }))]) : [];
    if (!ops) return;
    const note = form.note.value.trim();
    if (note) record.note = note; else delete record.note;
    // A subcategoria só se guarda se existir na categoria; a de uma categoria já apagada fica como estava.
    const gone = cats.some((c) => c.gone && c.name === record.category);
    if (sub && catSubs(record.category, type).includes(sub)) record.sub = sub; else if (!gone) delete record.sub;
    delete record.tags; // as etiquetas saíram do app (as antigas passaram para a nota)
    // É uma recorrente por marcar: liga-se a ela (fica paga/recebida, sem segundo movimento).
    const link = existing ? null : smart.link();
    if (link) { record.recurringId = link.rule.id; record.recurringDate = link.date; }
    const repeats = !link && !!repeat && repeat.checked;
    // Gasto variável da categoria antes e depois, para avisar ao passar 80 % / 100 % do limite.
    const mKey = record.date.slice(0, 7);
    const tracked = type === 'expense' && !record.recurringId && !repeats;
    const before = tracked ? variableSpend(mKey)[record.category] || 0 : 0;
    await saveTransaction(record, { extras, newPerson, repeats }, ops);
    const alert = tracked ? budgetAlert(record.category, mKey, before, variableSpend(mKey)[record.category] || 0) : null;
    closeSheet();
    UI.txMonth = mKey;
    render();
    if (alert) showToast(alert, 'warn');
    else if (extras.length) showToast(`${extras.length + 1} entradas guardadas, cada uma no seu dia`);
    else showToast(existing ? 'Movimento atualizado' : link ? `Guardado e ligado a ${ruleName(link.rule)}` : record.recurringId || repeats ? 'Guardado. Repete-se todos os meses' : `${support ? 'Apoio guardado' : type === 'income' ? 'Entrada guardada' : 'Gasto guardado'}${record.date === todayISO() ? '' : ` a ${dayMon(record.date)}`}`);
  });

  if (existing) {
    openSheet(sheetTitle(catDotHtml(existing.category, existing.type, '', existing.sub), existing.description || existing.sub || existing.category), body, { head: moreHeadHtml() });
    wireMoreMenu(txMenuHtml(existing));
  } else openSheet('Novo movimento', body);
  if (!existing && amountVal === '') setTimeout(() => form.amount.focus(), 120);
}

/** Repetir hoje: um movimento novo igual a este, com a data de hoje. */
export function repeatTransaction(t) {
  openTransactionSheet(null, t.type, { amount: t.amount, description: t.description || '', category: t.category, sub: t.sub || '', accountId: t.accountId, date: todayISO(), ...(t.items ? { items: t.items } : {}), ...(t.category === SUPPORT_CAT ? { personId: t.personId || 'none' } : {}) });
}

setForm(openTransactionSheet);
