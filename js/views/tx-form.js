/* =========================================================
   views/tx-form.js — Folhas de Movimentos: registar/editar um movimento, transferir entre contas
   e conferir uma conta com o banco.
   Registar: Despesa · Receita · Entre contas na mesma folha; "Os teus habituais" preenchem tudo num toque;
     valor primeiro, grande; a categoria é escolhida pela descrição (tu só corriges).
     A subcategoria ("Qual?") é opcional e só aparece se a categoria tiver; também é sugerida pela descrição.
     Mais detalhes: nota, etiquetas, para alguém (apoio, fica em Pessoas) e repetir todos os meses.
     Recorrentes inteligentes (rec-match.js): se o movimento é uma recorrente por marcar, aparece "É o Salário de
     dezembro" já marcado (guardar liga-o, sem duplicar); se não é mas parece repetir-se, o "Repete-se todos os meses"
     aparece à vista como recomendação (desligado: a decisão é tua).
   Editar: o que se repete (e quando), quanto já gastaste nessa categoria no mês, e as ações
     Repetir hoje · Ver todos.
   Conferir: dizes quanto o banco mostra; a app compara, explica a diferença e deixa registar o que falta
     ou acertar o saldo. A conta fica marcada como conferida nesse dia (checkedAt).
   ========================================================= */

import { MONTH_NAMES, SUPPORT_CAT, UNRECORDED, adjustTx } from '../core/constants.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { accountBalance, accountById, catList, catSubs, lastUsedCategory, suggestCategory, suggestSub, txForMonth } from '../core/finance-selectors.js';
import { formatKz, formatNum, localISO, todayISO } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconCopy, iconHeart, iconRepeat, iconSearch } from '../core/icons.js';
import { balanceOn, habits } from '../core/ledger.js';
import { personById, shortName } from '../core/people.js';
import { nextOccurrence, ruleRhythm } from '../core/recurring.js';
import { looksRecurring, matchOccurrence } from '../core/rec-match.js';
import { ruleName } from '../core/rec-insights.js';
import { STATE, UI, loadState } from '../core/state.js';
import { budgetAlert, variableSpend } from '../core/budget.js';
import { render } from '../router.js';
import { onSubmit } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { catDotHtml, fitAmountInput } from '../ui/widgets.js';
import { accountDotHtml, openAccountsSheet } from './accounts.js';
import { catOps, catOrder, confirmReconciled, dateFieldHtml, limitChips, noteFieldHtml, singleChoice, tagFieldHtml, wireDate, wireTags, withOwnCat } from './form-parts.js';
import { peopleByRecent, personAvatarHtml, supportCatOps } from './people.js';

const r2 = (v) => Math.round(v * 100) / 100;
const short = (iso) => `${Number(iso.slice(8, 10))} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;
const CAT_WHY = { desc: '· pela descrição', last: '· a última que usaste', habit: '· do habitual' };
const TYPE_LABEL = { expense: 'Saída', income: 'Entrada', transfer: 'Entre contas' };
const NOTE_EG = 'Ex: recibo nº 123, para a festa';

/** Despesa · Receita · Entre contas (a transferência só com 2 contas ou mais, e só ao registar). */
function typeTabsHtml(active, withTransfer) {
  const types = withTransfer ? ['expense', 'income', 'transfer'] : ['expense', 'income'];
  return `<div class="segmented" id="txTypeSeg" role="tablist" aria-label="Tipo">${types.map((k) =>
    `<button type="button" role="tab" aria-selected="${k === active}" class="${k === active ? `active ${k === 'transfer' ? '' : k}` : ''}" data-type="${k}">${TYPE_LABEL[k]}</button>`).join('')}</div>`;
}


/** "hoje", "ontem" ou "12 dez". */
const dayWord = (iso) => (iso === todayISO() ? 'hoje' : iso === localISO(new Date(Date.now() - 864e5)) ? 'ontem' : short(iso));

const accountChip = (a, on) => `<button type="button" class="chip${on ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}<span class="chip__meta">${formatNum(balanceOn(a.id))}</span></button>`;

/* ======================= Registar / editar ======================= */

/** `draft` guarda o que já foi escrito ao trocar de tipo (para não perder o valor) ou vem preenchido (Repetir, Conferir). */
export function openTransactionSheet(existing, forcedType, draft) {
  const d = draft || {};
  const type = forcedType || (existing ? existing.type : 'expense');
  if (type === 'transfer') { openTransferSheet(null, { draft: d }); return; }
  const cats = withOwnCat(catList(type), existing && existing.type === type ? existing.category : '', type);
  const offBook = !!(existing && existing.offBook); // apoio de antes do app: não saiu de nenhuma conta
  const multi = STATE.accounts.length > 1 && !offBook;
  const accId = d.accountId || (existing && existing.accountId) || (UI.tab === 'transacoes' && UI.txAccount) || STATE.accounts[0].id;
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
  const forPeople = !existing && type === 'expense' ? peopleByRecent() : [];
  const moreDefault = ['nota', 'etiquetas', forPeople.length ? 'para alguém' : '', 'repetir'].filter(Boolean).join(' · ');
  const ordered = catOrder(cats, type, [activeCat]);

  const body = el(`
    <form class="stack" id="txForm">
      ${typeTabsHtml(type, !existing && multi)}
      ${hab.length ? `<div class="field">
        <label>Os teus habituais <span class="opt">· um toque preenche tudo</span></label>
        <div class="hscroll mv-habits" id="txHabits">${hab.map((h, i) => {
          const acc = multi ? accountById(h.accountId) : null;
          return `<button type="button" class="mv-hab" data-i="${i}"><b>${escapeHtml(h.description)}</b><span>${formatNum(h.amount)}${acc ? ` · ${escapeHtml(acc.name)}` : ''}</span></button>`;
        }).join('')}</div>
      </div>` : ''}

      <div class="amount-field ${type}">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${amountVal}" required aria-label="Valor em kwanzas">
      </div>
      ${existing ? ruleBlock(existing) + personBlock(existing) : ''}

      <div class="field">
        <label for="txDesc">Descrição <span class="opt">(opcional)</span></label>
        <input class="input" id="txDesc" type="text" name="description" placeholder="Ex: Almoço, Táxi, Salário" value="${escapeHtml(descVal)}" enterkeyhint="done" autocomplete="off">
      </div>

      <div class="field">
        <label>Categoria <span class="cat-why" id="txCatWhy">${catWhy}</span></label>
        <div class="chip-group" id="txCatChips">
          ${ordered.map((c) => `<button type="button" class="chip${c.name === activeCat ? ' active' : ''}" data-cat="${escapeHtml(c.name)}">${catDotHtml(c.name, type)}${escapeHtml(c.name)}</button>`).join('')}
        </div>
        <div class="sub-row hidden" id="txSubRow"><span class="sub-row__l">Qual?</span><div class="hscroll sub-row__chips" id="txSubChips"></div></div>
      </div>

      ${multi ? `<div class="field">
        <label>${type === 'income' ? 'Para que conta?' : 'De que conta?'}</label>
        <div class="hscroll" id="txAccChips">${STATE.accounts.map((a) => accountChip(a, a.id === accId)).join('')}</div>
      </div>` : ''}

      ${existing ? '' : '<div id="txSmart" aria-live="polite"></div>'}

      ${existing ? dateFieldHtml(dateVal).replace(` max="${todayISO()}"`, '') + noteFieldHtml(existing.note || '', NOTE_EG) + tagFieldHtml() : `<details class="kp-more">
        <summary>Mais detalhes<span class="rec-sum" id="txMoreSum">${dayWord(dateVal)} · ${moreDefault}</span></summary>
        <div class="stack">
          ${dateFieldHtml(dateVal).replace(` max="${todayISO()}"`, '')}
          ${noteFieldHtml(d.note || '', NOTE_EG)}
          ${tagFieldHtml()}
          ${forPeople.length ? `<div class="field">
            <label>Para alguém? <span class="opt">· apoio, não é para devolver</span></label>
            <div class="hscroll" id="txFor">${forPeople.map((p) => `<button type="button" class="chip" data-person="${p.id}" aria-pressed="false">${personAvatarHtml(p, 'avatar--xs')}${escapeHtml(p.name)}</button>`).join('')}</div>
            <p class="pp-note pp-note--sup" id="txForNote"></p>
          </div>` : ''}
          <label class="pp-switch"><span><b>Repete-se todos os meses</b><small id="txRepeatHint"></small></span><input type="checkbox" name="repeat"></label>
        </div>
      </details>`}

      ${existing ? actionsBlock(existing) : ''}

      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Guardar'}</button>
        ${existing ? `<button type="button" class="btn btn-block btn-danger" data-action="delete-tx" data-id="${existing.id}">Apagar</button>` : ''}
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
    const draftNow = { amount: form.amount.value, description: form.description.value, date: form.date.value, accountId: getAcc(), note: form.note.value, tags: tagCtl.get() };
    openTransactionSheet(existing, btn.dataset.type, draftNow);
  }));

  // Escrever a descrição escolhe a categoria, até tocares numa: a partir daí a escolha é tua.
  let picked = !!existing || !!d.category;
  let forId = '';
  let catBefore = '';
  let syncMore = () => {};
  // Recorrentes inteligentes (só ao registar): a ocorrência que corresponde e, se a desmarcaste, qual foi.
  let match = null, linkOff = '';
  const occName = (m) => `${escapeHtml(ruleName(m.rule))} de ${m.rule.frequency === 'weekly' ? short(m.date) : MONTH_NAMES[Number(m.date.slice(5, 7)) - 1].toLowerCase()}`;
  function refreshSmart() {
    const box = qs('#txSmart', body);
    if (!box) return;
    const draftNow = { type, amount: parseFloat(form.amount.value) || 0, category: activeCatName(), sub, description: form.description.value, date: form.date.value || todayISO() };
    match = forId ? null : matchOccurrence(draftNow);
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
  const tagCtl = wireTags(body, d.tags || (existing && existing.tags) || [], () => syncMore());

  // Subcategoria: só as da categoria escolhida; tocar outra vez tira. Ao mudar de categoria, a que não existe lá cai.
  let sub = d.sub !== undefined ? d.sub : existing ? existing.sub || '' : '';
  let subPicked = !!sub;
  const activeCatName = () => { const c = qs('#txCatChips .chip.active', body); return c ? c.dataset.cat : ''; };
  function drawSubs() {
    const subs = catSubs(activeCatName(), type);
    if (!subs.includes(sub)) sub = '';
    qs('#txSubRow', body).classList.toggle('hidden', !subs.length);
    qs('#txSubChips', body).innerHTML = subs.map((s) => `<button type="button" class="chip chip--sub${s === sub ? ' active' : ''}" data-sub="${escapeHtml(s)}" aria-pressed="${s === sub}">${escapeHtml(s)}</button>`).join('');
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
  drawSubs();
  if (!existing && descVal.trim()) guessSub();
  catChips().forEach((chip) => chip.addEventListener('click', () => {
    picked = true;
    why.textContent = '';
    catChips().forEach((c) => c.classList.toggle('active', c === chip));
    if (forId && chip.dataset.cat !== SUPPORT_CAT) setFor(''); // outra categoria: deixa de ser apoio
    drawSubs();
    guessSub();
  }));

  // Para alguém: fica em Apoio a pessoas, ligado à pessoa (aparece na página dela). Tocar outra vez tira.
  const forNote = qs('#txForNote', body);
  function setFor(id) {
    forId = id;
    qsa('#txFor .chip', body).forEach((c) => { c.classList.toggle('active', c.dataset.person === id); c.setAttribute('aria-pressed', c.dataset.person === id); });
    const p = id ? personById(id) : null;
    if (forNote) forNote.innerHTML = p ? `${iconHeart}<span>Fica em <b>${SUPPORT_CAT}</b> e na página de ${escapeHtml(shortName(p.name))}. Se é para devolver, regista em Pessoas como empréstimo.</span>` : '';
    // Ao escolher a pessoa a categoria passa a apoio; ao tirá-la volta a que estava.
    const cur = qs('#txCatChips .chip.active', body);
    if (p) { if (cur && cur.dataset.cat !== SUPPORT_CAT) catBefore = cur.dataset.cat; picked = true; pickCat(SUPPORT_CAT, '· apoio'); }
    else if (catBefore && cur && cur.dataset.cat === SUPPORT_CAT) pickCat(catBefore, '');
    syncMore();
  }
  qsa('#txFor .chip', body).forEach((c) => c.addEventListener('click', () => setFor(forId === c.dataset.person ? '' : c.dataset.person)));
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
    const accChip = qs(`#txAccChips .chip[data-acc="${h.accountId}"]`, body);
    if (accChip) accChip.click();
    qsa('.mv-hab', body).forEach((x) => x.classList.toggle('is-on', x === b));
  }));

  ['amount', 'description', 'date'].forEach((n) => form[n].addEventListener('input', refreshSmart));
  qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', refreshSmart));

  // O resumo de "Mais detalhes" diz o que já está escolhido lá dentro, para se ver com a secção fechada.
  const repeat = form.repeat;
  if (repeat) {
    const hint = qs('#txRepeatHint', body);
    const sum = qs('#txMoreSum', body);
    syncMore = () => {
      const day = Number((form.date.value || todayISO()).slice(8, 10));
      hint.textContent = `Fica nas Recorrentes: lembra-te no dia ${day} de cada mês e só regista quando confirmares.`;
      const p = forId ? personById(forId) : null;
      const nTags = tagCtl.get().length;
      const parts = [p ? `para ${shortName(p.name)}` : '', repeat.checked ? `repete-se dia ${day}` : '', form.note.value.trim() ? 'com nota' : '', nTags ? (nTags === 1 ? `#${tagCtl.get()[0]}` : `${nTags} etiquetas`) : ''].filter(Boolean);
      sum.textContent = `${dayWord(form.date.value || todayISO())} · ${parts.join(' · ') || moreDefault}`;
    };
    form.date.addEventListener('input', syncMore);
    qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', syncMore));
    repeat.addEventListener('change', () => { syncMore(); const sg = qs('#txRepeatSug', body); if (sg) sg.checked = repeat.checked; });
    form.note.addEventListener('input', syncMore);
    syncMore();
  }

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
    if (!record.amount || record.amount <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    // Só o que mexe no saldo (valor, tipo, conta ou dia) pode desacertar um dia já conferido.
    const moved = !offBook && (!existing || existing.amount !== record.amount || existing.type !== record.type || existing.accountId !== record.accountId || existing.date !== record.date);
    const ops = moved ? await confirmReconciled([...(existing ? [{ accountId: existing.accountId, date: existing.date }] : []), { accountId: record.accountId, date: record.date, fresh: !existing }]) : [];
    if (!ops) return;
    const note = form.note.value.trim();
    if (note) record.note = note; else delete record.note;
    if (forId) { ops.push(...supportCatOps()); record.category = SUPPORT_CAT; record.personId = forId; }
    // A subcategoria só se guarda se existir na categoria; a de uma categoria já apagada fica como estava.
    const gone = cats.some((c) => c.gone && c.name === record.category);
    if (sub && catSubs(record.category, type).includes(sub)) record.sub = sub; else if (!gone) delete record.sub;
    const tags = tagCtl.get();
    if (tags.length) record.tags = tags; else delete record.tags;
    // É uma recorrente por marcar: liga-se a ela (fica paga/recebida, sem segundo movimento).
    const link = !existing && match && qs('#txLink', body) && qs('#txLink', body).checked ? match : null;
    if (link) { record.recurringId = link.rule.id; record.recurringDate = link.date; }
    // Repete-se: cria a regra (eu confirmo) e este movimento conta como a primeira vez.
    if (!link && repeat && repeat.checked) {
      const ruleId = DB.uid();
      ops.push(['put', 'recurring', {
        id: ruleId, type, category: record.category, amount: record.amount, description: record.description,
        frequency: 'monthly', accountId: record.accountId, startDate: record.date, endDate: null,
        active: true, autoPost: false, variable: false, nextIndex: 0, createdAt: todayISO(), ...(forId ? { personId: forId } : {}), ...(record.sub ? { sub: record.sub } : {})
      }]);
      record.recurringId = ruleId;
      record.recurringDate = record.date;
    }
    // Gasto variável da categoria antes e depois, para avisar ao passar 80 % / 100 % do limite.
    const mKey = record.date.slice(0, 7);
    const tracked = type === 'expense' && !record.recurringId;
    const before = tracked ? variableSpend(mKey)[record.category] || 0 : 0;
    await DB.batch([...ops, ['put', 'transactions', record]]);
    await loadState();
    const alert = tracked ? budgetAlert(record.category, mKey, before, variableSpend(mKey)[record.category] || 0) : null;
    closeSheet();
    UI.txMonth = mKey;
    render();
    if (alert) showToast(alert, 'warn');
    else showToast(existing ? 'Movimento atualizado' : link ? `Guardado e ligado a ${ruleName(link.rule)}` : record.recurringId ? 'Guardado. Repete-se todos os meses' : `${forId ? 'Apoio guardado' : type === 'income' ? 'Entrada guardada' : 'Gasto guardado'}${record.date === todayISO() ? '' : ` a ${short(record.date)}`}`);
  });

  openSheet(existing ? 'Um movimento' : 'Novo movimento', body);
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
    <button type="button" class="pp-link mv-unlink" data-action="tx-unlink" data-id="${t.id}">Não é desta recorrente</button>`;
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

/** Quanto já foi nessa categoria no mês, e as ações: Repetir hoje · Ver todos. */
function actionsBlock(t) {
  const month = t.date.slice(0, 7);
  const same = txForMonth(month).filter((x) => x.type === t.type && x.category === t.category);
  const total = same.reduce((s, x) => s + x.amount, 0);
  const mName = MONTH_NAMES[Number(month.slice(5, 7)) - 1].toLowerCase();
  const context = t.kind === 'adjust' ? '' : `<p class="mv-ctx">Em ${escapeHtml(t.category)} ${t.type === 'income' ? 'recebeste' : 'gastaste'} <b>${formatKz(total)}</b> em ${mName}${same.length > 1 ? `, em ${same.length} movimentos` : ''}.</p>`;
  const q = t.description || t.category;
  return `
    ${context}
    <div class="mv-acts">
      <button type="button" class="mv-act" data-action="tx-repeat" data-id="${t.id}"><i>${iconCopy}</i>Repetir hoje</button>
      <button type="button" class="mv-act" data-action="tx-find" data-q="${escapeHtml(q)}"><i>${iconSearch}</i>Ver todos</button>
    </div>
    <p class="t-foot"><b>Ver todos</b> mostra todas as vezes de “${escapeHtml(q)}”.</p>`;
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
    <form class="stack" id="transferForm">
      ${existing ? '' : typeTabsHtml('transfer', true)}
      <div class="amount-field">
        <span class="cur">Kz</span>
        <input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" value="${existing ? existing.amount : d.amount || ''}" required aria-label="Valor em kwanzas">
      </div>
      <div class="field">
        <label>Sai de</label>
        <div class="hscroll" id="trFrom">${chips(fromId)}</div>
        <p class="trf-hint" id="trHint"></p>
      </div>
      <div class="field">
        <label>Entra em</label>
        <div class="hscroll" id="trTo">${chips(toId)}</div>
      </div>
      ${existing ? noteFieldHtml(existing.note || '', 'Ex: Levantamento no ATM') + dateFieldHtml(existing.date) : `
      <details class="kp-more"><summary>Mais detalhes<span class="rec-sum" id="trMoreSum"></span></summary><div class="stack">
        ${dateFieldHtml(d.date || todayISO())}${noteFieldHtml('', 'Ex: Levantamento no ATM')}
      </div></details>`}
      <p class="t-foot">Não conta como gasto: o dinheiro só muda de sítio.</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">${existing ? 'Guardar alterações' : 'Transferir'}</button>
        ${existing ? `<button type="button" class="btn btn-block btn-danger" data-action="delete-transfer" data-id="${existing.id}"${opts.from ? ` data-from="${opts.from}"` : ''}>Apagar</button>` : ''}
      </div>
    </form>
  `);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const trSum = qs('#trMoreSum', body);
  if (trSum) {
    const syncSum = () => { trSum.textContent = `${dayWord(form.date.value || todayISO())} · ${form.note.value.trim() ? 'com nota' : 'nota'}`; };
    form.date.addEventListener('input', syncSum);
    form.note.addEventListener('input', syncSum);
    qsa('[data-quickdate]', body).forEach((c) => c.addEventListener('click', syncSum));
    syncSum();
  }
  const hint = qs('#trHint', body);
  let getFrom = () => fromId, getTo = () => toId;
  const update = () => {
    const from = accountById(getFrom());
    if (!from) { hint.textContent = ''; return; }
    // Ao editar, o saldo de agora já tem esta transferência: tira-se antes de mostrar.
    const bal = balanceOn(from.id) + (existing && existing.fromId === from.id && existing.date <= todayISO() ? existing.amount : 0);
    const after = bal - (parseFloat(form.amount.value) || 0);
    hint.classList.toggle('is-warn', after < 0);
    hint.innerHTML = after < 0
      ? `${iconAlert}<span>${escapeHtml(from.name)} fica com <b>${formatKz(after)}</b>.</span>`
      : `<span>${escapeHtml(from.name)} tem <b>${formatKz(bal)}</b>${form.amount.value ? `; fica com ${formatKz(after)}` : ''}.</span>`;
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
  openSheet(existing ? 'Entre contas' : 'Novo movimento', body);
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
      <details class="kp-more hidden" id="ckWhyBox"><summary>Porque pode não bater?</summary><div id="ckWhy"></div></details>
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
      <button type="button" class="pp-link ck-exact" data-ck="register">Sei exatamente o que foi: registar com detalhe</button>`;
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
    const fresh = accountById(acc.id) || acc;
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
  openTransactionSheet(null, t.type, { amount: t.amount, description: t.description || '', category: t.category, sub: t.sub || '', tags: t.tags || [], accountId: t.accountId, date: todayISO() });
}
