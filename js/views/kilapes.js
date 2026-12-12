/* =========================================================
   views/kilapes.js — Kilapes (identidade "Noite expressiva"): uma conta corrente com cada pessoa.
   Lista: "Quem te deve e a quem deves?" (duas barras na mesma escala) → pessoas em aberto, os prazos
   mais próximos primeiro, com o estado em ícone + palavra → quites. Dever não é um problema: o vermelho
   fica só para os atrasos.
   Lista (#/kilapes) → página da pessoa (#/kilapes/<id>) com saldo, ações e histórico.
   Folhas: novo kilape, Recebi/Paguei, prazo combinado, editar lançamento, editar contacto.
   ========================================================= */

import {
  KIND_LABEL, KIND_SIGN, daysToDue, dueText, entriesFor, kilapeTotals, openPeople,
  personBalance, personById, settledPeople, shortName, whatsappReminderUrl
} from '../core/kilapes.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { formatKz, localISO, shortDate, todayISO } from '../core/format.js';
import {
  iconAlert, iconArrowIn, iconArrowOut, iconCalendar, iconCheck, iconChevronRight,
  iconMessage, iconOver, iconPhone, iconPlus
} from '../core/icons.js';
import { STATE, UI, loadState } from '../core/state.js';
import { render } from '../router.js';
import { askConfirm, closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { avatarHtml, emptyArtHtml, fitAmountInput } from '../ui/widgets.js';
import { accountChipsHtml, dateFieldHtml, singleChoice, wireDate, photoPickerHtml, wirePhoto } from './form-parts.js';

const firstName = shortName;
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* ======================= Navegação ======================= */

/** Abre a página de uma pessoa (#/kilapes/<id>). */
export function openKilapePerson(id) {
  closeSheet();
  UI.tab = 'kilapes';
  UI.kilapePerson = id;
  history.pushState(null, '', '#/kilapes/' + id);
  render();
  window.scrollTo(0, 0);
}

/* ======================= Lista ======================= */

export function renderKilapes(main) {
  if (UI.kilapePerson) {
    const p = personById(UI.kilapePerson);
    if (p) { renderPerson(main, p); return; }
    UI.kilapePerson = null;
  }
  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);

  if (!STATE.people.length) {
    wrap.appendChild(el(`
      <div class="empty card">${emptyArtHtml('handshake')}
        <p class="display">Sem kilapes</p>
        <p>Emprestaste dinheiro, vendeste a fiado ou pediste emprestado? Regista aqui e sabes sempre quem deve o quê.</p>
      </div>`));
    return;
  }

  const open = openPeople();
  if (open.length) {
    wrap.appendChild(el(summaryHtml(open)));
    wrap.appendChild(el(`<div class="section-head"><h2>Em aberto <span class="section-head__n">${open.length}</span></h2></div>`));
    const card = el('<div class="card kp-list"></div>');
    open.forEach((x) => card.appendChild(el(personRowHtml(x))));
    wrap.appendChild(card);
  } else {
    wrap.appendChild(el(`<div class="card allgood"><span class="allgood__icon">${iconCheck}</span><p><b class="t-strong">Tudo em dia.</b> Ninguém te deve e não deves a ninguém.</p></div>`));
  }

  const settled = settledPeople();
  if (settled.length) {
    const card = el(`
      <div class="card">
        <button type="button" class="kp-fold" data-action="kilapes-toggle-settled" aria-expanded="${UI.kilapesShowSettled ? 'true' : 'false'}">
          <span>Quites</span><span class="t-foot">${settled.length} ${settled.length === 1 ? 'pessoa' : 'pessoas'}</span>${iconChevronRight}
        </button>
      </div>`);
    if (UI.kilapesShowSettled) settled.forEach((p) => card.appendChild(el(personRowHtml({ person: p, balance: 0, days: null }))));
    wrap.appendChild(card);
  }
}

/* Quem te deve e a quem deves? — duas barras na mesma escala e a resposta numa frase. */
function summaryHtml(open) {
  const { toMe, byMe } = kilapeTotals();
  const nTo = open.filter((x) => x.balance > 0).length, nBy = open.filter((x) => x.balance < 0).length;
  const late = open.filter((x) => x.days !== null && x.days < 0);
  const max = Math.max(toMe, byMe) || 1;
  const net = toMe - byMe;
  const people = (n) => `${n} ${n === 1 ? 'pessoa' : 'pessoas'}`;
  const row = (label, n, v, cls) => `
    <div class="flow__row">
      <div class="flow__top"><span>${label}${n ? ` <small>· ${people(n)}</small>` : ''}</span><b class="${cls === 'in' && v ? 'pos' : ''}">${formatKz(v)}</b></div>
      <div class="flow__bar"><i class="flow__fill ${cls === 'in' ? 'flow__fill--in' : 'flow__fill--out'}" style="width:${v ? Math.max(1.5, (v / max) * 100) : 0}%"></i></div>
    </div>`;
  const answer = net > 0 ? `No balanço, tens <b>${formatKz(net)}</b> a receber.`
    : net < 0 ? `No balanço, deves <b>${formatKz(-net)}</b>.`
    : 'O que te devem cobre o que deves.';
  const lateLine = late.length
    ? `<p class="flow__answer flow__answer--bad">${iconOver}<span><b>${late.length === 1 ? '1 kilape atrasado' : `${late.length} kilapes atrasados`}.</b> ${late.slice(0, 2).map((x) => escapeHtml(firstName(x.person.name))).join(' e ')}${late.length > 2 ? ' e outros' : ''} já ${late.length === 1 ? 'passou' : 'passaram'} do prazo.</span></p>`
    : '';
  return `
    <section class="card" aria-label="Resumo dos kilapes">
      <div class="card-head"><h2>Quem te deve e a quem deves?</h2></div>
      <div class="flow">${row('Devem-te', nTo, toMe, 'in')}${row('Deves', nBy, byMe, 'out')}</div>
      <p class="flow__answer kp-net"><span>${answer}</span></p>
      ${lateLine}
    </section>`;
}

/** Estado do prazo com ícone e palavra: atrasado (vermelho), perto (âmbar), resto discreto. */
function dueHtml(days, dueDate) {
  const txt = dueText(days, dueDate);
  if (!txt) return '';
  if (days < 0) return `<span class="kp-due kp-due--bad">${iconOver}${txt}</span>`;
  if (days <= 3) return `<span class="kp-due kp-due--warn">${iconAlert}${txt}</span>`;
  return `<span class="kp-due">${txt}</span>`;
}

function personRowHtml({ person, balance, days }) {
  const owesMe = balance > 0;
  const due = dueHtml(days, person.dueDate);
  return `
    <button type="button" class="kp-row" data-action="open-kilape-person" data-id="${person.id}">
      ${avatarHtml(person.photo, person.name)}
      <span class="kp-row__body">
        <span class="kp-row__name">${escapeHtml(person.name)}</span>
        <span class="kp-row__sub">${balance === 0 ? 'Quites' : owesMe ? 'Deve-te' : 'Deves-lhe'}${due ? ` · ${due}` : ''}</span>
      </span>
      ${balance !== 0 ? `<span class="kp-row__amount${owesMe ? ' t-pos' : ''}">${formatKz(Math.abs(balance))}</span>` : ''}
      ${iconChevronRight}
    </button>`;
}

/* ======================= Página da pessoa ======================= */

/** Desde a última vez que ficaram quites: quanto entrou na dívida e quanto já foi acertado. */
function repaidSoFar(personId, bal) {
  const sign = Math.sign(bal);
  let run = 0, grew = 0, shrank = 0;
  [...entriesFor(personId)].reverse().forEach((k) => {
    const d = KIND_SIGN[k.kind] * k.amount;
    run = Math.round((run + d) * 100) / 100;
    if (Math.sign(d) === sign) grew += k.amount; else shrank += k.amount;
    if (run === 0) { grew = 0; shrank = 0; }
  });
  return { grew, shrank };
}

function renderPerson(main, p) {
  const bal = personBalance(p.id);
  const days = daysToDue(p, bal);
  const owesMe = bal > 0;
  const first = escapeHtml(firstName(p.name));
  const headline = bal === 0 ? `Tu e ${first} estão quites` : owesMe ? `${first} deve-te` : `Deves a ${first}`;
  const dueCls = days !== null && days < 0 ? ' late' : days !== null && days <= 3 ? ' soon' : '';
  const dueIc = days !== null && days < 0 ? iconOver : days !== null && days <= 3 ? iconAlert : iconCalendar;
  const phone = (p.phone || '').replace(/[^\d+]/g, '');

  const action = (attrs, ic, label) => `
    <${attrs.startsWith('href') ? 'a' : 'button type="button"'} class="kp-action" ${attrs}>
      <span class="kp-action__ic">${ic}</span>${label}
    </${attrs.startsWith('href') ? 'a' : 'button'}>`;

  const wrap = el('<div class="stack"></div>');
  main.appendChild(wrap);
  wrap.appendChild(el(`
    <section class="hero kp-head">
      ${avatarHtml(p.photo, p.name, 'avatar--lg')}
      <p class="kp-head__line">${headline}</p>
      ${bal !== 0
        ? `<div class="kp-head__amount${owesMe ? ' t-pos' : ''}">${formatKz(Math.abs(bal))}</div>
           ${repaidHtml(p.id, bal)}
           <button type="button" class="due-chip${dueCls}" data-action="kilape-due" data-id="${p.id}">${dueIc}${days === null ? 'Combinar prazo' : cap(dueText(days, p.dueDate))}</button>`
        : `<div class="kp-head__ok">${iconCheck}</div>`}
    </section>`));

  // A ação principal (Recebi/Paguei, ou Novo kilape se estão quites) é o botão flutuante; aqui ficam as secundárias.
  const secondary = [
    bal !== 0 ? action(`data-action="new-kilape" data-person-id="${p.id}"`, iconPlus, 'Novo kilape') : '',
    owesMe ? action(`href="${whatsappReminderUrl(p, bal)}" target="_blank" rel="noopener"`, iconMessage, 'Lembrar') : '',
    phone ? action(`href="tel:${phone}"`, iconPhone, 'Ligar') : ''
  ].join('');
  if (secondary) wrap.appendChild(el(`<div class="kp-actions">${secondary}</div>`));

  // Histórico como uma conversa, do mais recente para o mais antigo, com marcas de "quites".
  const entries = entriesFor(p.id);
  const card = el(`<section class="card"><div class="card-head"><h2>O que aconteceu com ${first}?</h2></div><div class="kp-timeline"></div></section>`);
  const list = qs('.kp-timeline', card);
  if (!entries.length) {
    list.appendChild(el(`<p class="t-foot">Ainda sem lançamentos com ${first}.</p>`));
  } else {
    // saldo depois de cada lançamento (do mais antigo para o mais recente)
    let run = 0;
    const after = new Map();
    [...entries].reverse().forEach((k) => { run = Math.round((run + KIND_SIGN[k.kind] * k.amount) * 100) / 100; after.set(k.id, run); });
    entries.forEach((k, i) => {
      if (after.get(k.id) === 0 && i > 0) list.appendChild(el(`<div class="kp-mark">${iconCheck}Ficaram quites · ${shortDate(k.date)}</div>`));
      list.appendChild(el(entryRowHtml(k)));
    });
  }
  wrap.appendChild(card);

  wrap.appendChild(el(`
    <div class="menu-list">
      ${p.note ? `<div class="kp-note">${escapeHtml(p.note)}</div>` : ''}
      <button type="button" class="menu-row" data-action="edit-person" data-id="${p.id}">
        <span class="menu-row__label">Editar contacto<span>${p.phone ? escapeHtml(p.phone) : 'Nome, telefone e foto'}</span></span>${iconChevronRight}
      </button>
      <button type="button" class="menu-row" data-action="delete-person" data-id="${p.id}">
        <span class="menu-row__label t-neg">Eliminar ${first}</span>
      </button>
    </div>`));
}

/** Barra "quanto já foi acertado" — só aparece quando já houve algum pagamento. */
function repaidHtml(personId, bal) {
  const { grew, shrank } = repaidSoFar(personId, bal);
  if (!shrank || !grew) return '';
  const pctDone = Math.min(100, (shrank / grew) * 100);
  return `
    <div class="kp-repaid">
      <div class="pace__track"><div class="pace__fill" style="width:${pctDone.toFixed(1)}%;background:var(--accent-line)"></div></div>
      <p>${bal > 0 ? 'Já recebeste' : 'Já pagaste'} <b>${formatKz(shrank)}</b> de ${formatKz(grew)}</p>
    </div>`;
}

function entryRowHtml(k) {
  const cashOut = k.kind === 'lend' || k.kind === 'pay';
  const acc = k.accountId ? STATE.accounts.find((a) => a.id === k.accountId) : null;
  const sub = [shortDate(k.date), acc ? escapeHtml(acc.name) : '', k.note ? escapeHtml(k.note) : ''].filter(Boolean).join(' · ');
  return `
    <button type="button" class="kp-entry" data-action="edit-kilape-entry" data-id="${k.id}">
      <span class="kp-entry__ic ${cashOut ? 'out' : 'in'}">${cashOut ? iconArrowOut : iconArrowIn}</span>
      <span class="kp-entry__body"><span class="kp-entry__title">${KIND_LABEL[k.kind]}</span><span class="kp-entry__sub">${sub}</span></span>
      <span class="kp-entry__amount">${formatKz(k.amount)}</span>
    </button>`;
}

/* ======================= Peças partilhadas das folhas ======================= */

const DUE_OPTIONS = [['', 'Sem prazo'], ['7d', '1 semana'], ['eom', 'Fim do mês'], ['pick', 'Escolher…']];
function dueChipsHtml(current) {
  return (current ? `<button type="button" class="chip active" data-due="keep">${shortDate(current)}</button>` : '')
    + DUE_OPTIONS.map(([v, l]) => `<button type="button" class="chip${!current && v === '' ? ' active' : ''}" data-due="${v}">${l}</button>`).join('');
}
function resolveDue(choice, picked, current) {
  if (choice === 'keep') return current || null;
  if (choice === '7d') return localISO(new Date(Date.now() + 7 * 864e5));
  if (choice === 'eom') {
    const now = new Date();
    const end = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    return localISO(localISO(end) === todayISO() ? new Date(now.getFullYear(), now.getMonth() + 2, 0) : end);
  }
  if (choice === 'pick') return picked || null;
  return null;
}

/** Conta do último lançamento com a pessoa (se ainda existir): o acerto costuma passar pela mesma conta. */
function lastAccountFor(personId) {
  const last = entriesFor(personId)[0];
  return last && last.accountId && STATE.accounts.some((a) => a.id === last.accountId) ? last.accountId : '';
}

async function savePerson(person) {
  await DB.put('people', person);
}

/* ======================= Novo kilape ======================= */

const KIND_COPY = {
  lend: { hint: 'Dinheiro que emprestaste ou uma venda a fiado.', who: 'A quem?', acc: 'O dinheiro saiu de' },
  borrow: { hint: 'Dinheiro que te emprestaram ou uma compra a fiado.', who: 'Quem te emprestou?', acc: 'O dinheiro entrou em' }
};

export function openNewKilapeSheet(opts = {}) {
  const fixed = opts.personId ? personById(opts.personId) : null;
  // Na página de quem me deve, "novo kilape" é emprestar mais; de quem eu devo, é pedir mais.
  let kind = opts.kind || (fixed && personBalance(fixed.id) < 0 ? 'borrow' : 'lend');
  const people = [...STATE.people].sort((a, b) => Math.abs(personBalance(b.id)) - Math.abs(personBalance(a.id)) || a.name.localeCompare(b.name));

  const body = el(`
    <form class="stack" id="kpForm">
      <div class="segmented" id="kpKind">
        <button type="button" data-kind="lend">Emprestei</button>
        <button type="button" data-kind="borrow">Pedi emprestado</button>
      </div>
      <div>
        <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" required aria-label="Valor em kwanzas"></div>
        <p class="t-foot center" id="kpHint"></p>
      </div>
      <div class="field">
        <label id="kpWho"></label>
        ${fixed
          ? `<div class="kp-fixed">${avatarHtml(fixed.photo, fixed.name, 'avatar--xs')}<span>${escapeHtml(fixed.name)}</span></div>`
          : `<div class="${people.length > 4 ? 'cat-scroll' : 'chip-group'}" id="kpPeople">
               <button type="button" class="chip chip--new${people.length ? '' : ' active'}" data-person="__new">${iconPlus}Nova pessoa</button>
               ${people.map((p) => `<button type="button" class="chip" data-person="${p.id}">${avatarHtml(p.photo, p.name, 'avatar--xs')}${escapeHtml(p.name)}</button>`).join('')}
             </div>
             <input class="input${people.length ? ' hidden' : ''}" type="text" name="newName" placeholder="Nome da pessoa" maxlength="30" autocomplete="off">`}
      </div>
      <div class="field">
        <label>Prazo combinado <span class="opt">(opcional)</span></label>
        <div class="chip-group" id="kpDue">${dueChipsHtml(fixed && personBalance(fixed.id) !== 0 ? fixed.dueDate : null)}</div>
        <input class="input hidden" type="date" name="due" min="${todayISO()}">
      </div>
      ${STATE.accounts.length ? `
      <div class="field">
        <label id="kpAccLabel"></label>
        <div class="hscroll" id="kpAcc">${accountChipsHtml(fixed ? lastAccountFor(fixed.id) : '')}</div>
        <span>Com uma conta escolhida, o saldo dela acerta-se sozinho. Não conta como receita nem despesa.</span>
      </div>` : ''}
      <details class="kp-more">
        <summary>Data e nota</summary>
        <div class="stack">
          ${dateFieldHtml(todayISO())}
          <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" placeholder="Ex: venda de roupa a fiado" maxlength="60"></div>
        </div>
      </details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Registar kilape</button></div>
    </form>`);

  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);

  const setKind = (k) => {
    kind = k;
    qsa('#kpKind button', form).forEach((b) => { const on = b.dataset.kind === k; b.className = on ? `active ${k === 'lend' ? 'income' : 'expense'}` : ''; });
    qs('.amount-field', form).classList.toggle('income', k === 'lend');
    qs('#kpHint', form).textContent = KIND_COPY[k].hint;
    qs('#kpWho', form).textContent = fixed ? 'Pessoa' : KIND_COPY[k].who;
    const accLabel = qs('#kpAccLabel', form);
    if (accLabel) accLabel.textContent = KIND_COPY[k].acc;
  };
  qsa('#kpKind button', form).forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
  setKind(kind);

  let getPerson = () => (fixed ? fixed.id : '');
  if (!fixed) {
    getPerson = singleChoice(form, '#kpPeople .chip', 'person', (v) => {
      form.newName.classList.toggle('hidden', v !== '__new');
      if (v === '__new') form.newName.focus();
    });
  }
  const getDue = singleChoice(form, '#kpDue .chip', 'due', (v) => {
    form.due.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.due.focus();
  });
  const getAcc = STATE.accounts.length ? singleChoice(form, '#kpAcc .chip', 'acc') : () => '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }

    let person = fixed;
    const chosen = getPerson();
    if (!person && chosen && chosen !== '__new') person = personById(chosen);
    if (!person) {
      const name = form.newName.value.trim();
      if (!name) { showToast('Escolhe a pessoa ou escreve o nome', 'warn'); form.newName.classList.remove('hidden'); form.newName.focus(); return; }
      person = STATE.people.find((p) => p.name.toLowerCase() === name.toLowerCase())
        || { id: DB.uid(), name, phone: '', note: '', photo: null, dueDate: null, createdAt: todayISO() };
    }
    const dueChoice = getDue();
    if (dueChoice === 'pick' && !form.due.value) { showToast('Escolhe a data do prazo', 'warn'); return; }

    await savePerson({ ...person, dueDate: resolveDue(dueChoice, form.due.value, person.dueDate) });
    await DB.put('kilapes', {
      id: DB.uid(), personId: person.id, kind, amount,
      date: form.date.value || todayISO(), accountId: getAcc() || null,
      note: form.note.value.trim(), createdAt: new Date().toISOString()
    });
    await loadState();
    openKilapePerson(person.id);
    showToast('Kilape registado');
  });

  openSheet('Novo kilape', body);
  setTimeout(() => form.amount.focus(), 320);
}

/* ======================= Recebi / Paguei ======================= */

export function openSettleSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal === 0) return;
  const owesMe = bal > 0;
  const total = Math.abs(bal);
  const first = escapeHtml(firstName(p.name));
  const kind = owesMe ? 'receive' : 'pay';
  const defaultAcc = lastAccountFor(p.id);

  const body = el(`
    <form class="stack" id="kpSettle">
      <div class="kp-settle-who">${avatarHtml(p.photo, p.name, 'avatar--sm')}<span>${owesMe ? `${first} deve-te <b>${formatKz(total)}</b>` : `Deves <b>${formatKz(total)}</b> a ${first}`}</span></div>
      <div class="amount-field${owesMe ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" max="${total}" name="amount" value="${total}" required aria-label="Valor em kwanzas"></div>
      <div class="chip-group center-row" id="kpQuick">
        <button type="button" class="chip active" data-frac="1">Tudo</button>
        <button type="button" class="chip" data-frac="0.5">Metade</button>
      </div>
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${owesMe ? 'Recebido em' : 'Pago de'}</label>
        <div class="hscroll" id="kpAcc">${accountChipsHtml(defaultAcc)}</div>
      </div>` : ''}
      ${dateFieldHtml(todayISO())}
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" placeholder="Ex: pagou em dinheiro"></div>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${owesMe ? 'Registar recebimento' : 'Registar pagamento'}</button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const quick = qsa('#kpQuick .chip', form);
  const syncQuick = () => quick.forEach((c) => c.classList.toggle('active', Number(form.amount.value) === Math.round(total * Number(c.dataset.frac) * 100) / 100));
  quick.forEach((c) => c.addEventListener('click', () => {
    form.amount.value = Math.round(total * Number(c.dataset.frac) * 100) / 100;
    form.amount.dispatchEvent(new Event('input'));
  }));
  form.amount.addEventListener('input', syncQuick);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#kpAcc .chip', 'acc') : () => '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    let amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    amount = Math.min(amount, total);
    await DB.put('kilapes', {
      id: DB.uid(), personId: p.id, kind, amount,
      date: form.date.value || todayISO(), accountId: getAcc() || null,
      note: form.note.value.trim(), createdAt: new Date().toISOString()
    });
    const done = amount >= total;
    if (done && p.dueDate) await savePerson({ ...p, dueDate: null });
    await loadState();
    closeSheet();
    render();
    showToast(done ? `Quites com ${firstName(p.name)}!` : owesMe ? 'Recebimento registado' : 'Pagamento registado');
  });
  openSheet(owesMe ? `Recebi de ${first}` : `Paguei a ${first}`, body);
}

/* ======================= Prazo combinado ======================= */

export function openDueSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const body = el(`
    <form class="stack" id="kpDueForm">
      <p class="t-sub">Até quando ficou combinado acertar com ${escapeHtml(firstName(p.name))}? A app avisa-te no Início quando o prazo estiver perto.</p>
      <div class="chip-group" id="kpDue">${dueChipsHtml(p.dueDate)}</div>
      <input class="input hidden" type="date" name="due" min="${todayISO()}">
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar prazo</button></div>
    </form>`);
  const form = body;
  const getDue = singleChoice(form, '#kpDue .chip', 'due', (v) => {
    form.due.classList.toggle('hidden', v !== 'pick');
    if (v === 'pick') form.due.focus();
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const choice = getDue();
    if (choice === 'pick' && !form.due.value) { showToast('Escolhe a data', 'warn'); return; }
    const dueDate = resolveDue(choice, form.due.value, p.dueDate);
    await savePerson({ ...p, dueDate });
    await loadState();
    closeSheet();
    render();
    showToast(dueDate ? `Prazo: ${shortDate(dueDate)}` : 'Prazo removido');
  });
  openSheet('Prazo combinado', body);
}

/* ======================= Editar lançamento ======================= */

export function openEntrySheet(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const p = personById(k.personId);
  const body = el(`
    <form class="stack" id="kpEntry">
      <p class="t-sub center">${KIND_LABEL[k.kind]}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${k.amount}" required aria-label="Valor em kwanzas"></div>
      ${STATE.accounts.length ? `<div class="field"><label>Conta</label><div class="hscroll" id="kpAcc">${accountChipsHtml(k.accountId || '')}</div></div>` : ''}
      ${dateFieldHtml(k.date)}
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(k.note || '')}"></div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
        <button type="button" class="btn btn-danger btn-block" id="kpEntryDel">Eliminar lançamento</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#kpAcc .chip', 'acc') : () => '';
  const afterChange = async (msg) => {
    await loadState();
    // Se o saldo chegou a zero, o prazo deixa de fazer sentido.
    if (p && p.dueDate && personBalance(p.id) === 0) { await savePerson({ ...p, dueDate: null }); await loadState(); }
    closeSheet();
    render();
    showToast(msg);
  };
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    await DB.put('kilapes', { ...k, amount, date: form.date.value || k.date, accountId: getAcc() || null, note: form.note.value.trim() });
    await afterChange('Lançamento atualizado');
  });
  qs('#kpEntryDel', form).addEventListener('click', async () => {
    if (!(await askConfirm(`Eliminar “${KIND_LABEL[k.kind]} ${formatKz(k.amount)}”?`))) return;
    await DB.delete('kilapes', k.id);
    await afterChange('Lançamento eliminado');
  });
  openSheet('Lançamento', body);
}

/* ======================= Contacto ======================= */

export function openPersonEditSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const body = el(`
    <form class="stack" id="kpPerson">
      ${photoPickerHtml(p.photo, p.name)}
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" value="${escapeHtml(p.name)}" maxlength="30" required></div>
      <div class="field"><label>Telefone <span class="opt">(para lembrar no WhatsApp)</span></label><input class="input" type="tel" name="phone" value="${escapeHtml(p.phone || '')}" placeholder="Ex: 923 456 789"></div>
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" value="${escapeHtml(p.note || '')}" maxlength="80" placeholder="Ex: vizinha do 3.º andar"></div>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar</button></div>
    </form>`);
  const form = body;
  const photoCtl = wirePhoto(form, p.photo, () => form.name.value);
  form.name.addEventListener('input', () => { if (!photoCtl.get()) photoCtl.refresh(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = form.name.value.trim();
    if (!name) { showToast('Indica o nome', 'warn'); return; }
    if (STATE.people.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) { showToast('Já existe alguém com este nome', 'warn'); return; }
    await savePerson({ ...p, name, phone: form.phone.value.trim(), note: form.note.value.trim(), photo: photoCtl.get() });
    await loadState();
    closeSheet();
    render();
    showToast('Contacto atualizado');
  });
  openSheet('Editar contacto', body);
}

export async function deletePerson(personId) {
  const p = personById(personId);
  if (!p) return;
  const n = STATE.kilapes.filter((k) => k.personId === p.id).length;
  const msg = n
    ? `Eliminar <b>${escapeHtml(p.name)}</b> e os ${n} ${n === 1 ? 'lançamento' : 'lançamentos'} do histórico? Os saldos das contas ligadas voltam ao que eram.`
    : `Eliminar <b>${escapeHtml(p.name)}</b>?`;
  if (!(await askConfirm(msg, 'Eliminar'))) return;
  for (const k of STATE.kilapes.filter((x) => x.personId === p.id)) await DB.delete('kilapes', k.id);
  await DB.delete('people', p.id);
  await loadState();
  UI.kilapePerson = null;
  history.replaceState(null, '', '#/kilapes');
  render();
  showToast(`${firstName(p.name)} eliminado(a)`);
}

