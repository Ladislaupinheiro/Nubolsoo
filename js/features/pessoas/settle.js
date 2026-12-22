/* =========================================================
   features/pessoas/settle.js — Acertar um kilape: recebi, paguei ou perdoei.
   ========================================================= */

import { SUPPORT_CAT } from '../../core/constants.js';
import { shortDate, todayISO } from '../../core/dates.js';
import { formatKz, formatNum } from '../../core/format.js';
import { loansFor, openLoans, paymentInstallmentText, personBalance, personDue } from '../../core/kilapes.js';
import { r2 } from '../../core/num.js';
import { dayMonth, personById, shortName } from '../../core/people.js';
import { STATE } from '../../core/state.js';
import { addEntry, forgive } from '../../data/people.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { accountChipsHtml, dateFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { iconCheck, iconDoc, iconHeart } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { fitAmountInput } from '../../shared/widgets.js';
import { lastAccountWith } from './parts.js';

/** `side`: 'lend' ou 'borrow' quando se vem de um prazo (o que vence é desse lado, mesmo que o saldo seja do outro). */
export function openSettleSheet(personId, side = '') {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal === 0) return;
  const owes = side ? side === 'lend' : bal > 0;
  const mine = openLoans(p.id).filter((l) => l.entry.kind === (owes ? 'lend' : 'borrow'));
  const total = owes === bal > 0 ? Math.abs(bal) : r2(mine.reduce((s, l) => s + l.remaining, 0));
  const first = escapeHtml(shortName(p.name));
  const kind = owes ? 'receive' : 'pay';
  const planLoan = mine.find((l) => l.plan);
  const inst = planLoan ? Math.min(planLoan.plan.nextAmount, total) : 0;
  // Vindo de um prazo: começa no que vence, se for só uma parte do que há para acertar.
  const due = side && !inst ? personDue(p.id, side) : null;
  const now = due && due.remaining < total ? due.remaining : 0;
  const start = inst || now || total;

  const body = el(`
    <form class="stack" id="ppSettle">
      <div class="pp-owe">${personAvatarHtml(p, 'avatar--sm')}<span>${owes ? 'Deve-te' : 'Deves'}</span><b class="v">${formatNum(total)}</b></div>
      <div class="amount-field${owes ? ' income' : ''}"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${start}" required aria-label="Valor em kwanzas"></div>
      <div class="chip-group" id="ppQuick">
        ${inst ? `<button type="button" class="chip" data-v="${inst}">Prestação <small class="v">${formatKz(inst).replace('Kz ', '')}</small></button>` : ''}
        ${now ? `<button type="button" class="chip" data-v="${now}">O que vence <small class="v">${formatNum(now)}</small></button>` : ''}
        <button type="button" class="chip" data-v="${total}">Tudo <small class="v">${formatKz(total).replace('Kz ', '')}</small></button>
        <button type="button" class="chip" data-v="">Outro</button>
      </div>
      ${STATE.accounts.length ? `
      <div class="field">
        <label>${owes ? 'Recebido em' : 'Pago de'}</label>
        <div class="hscroll" id="ppAcc">${accountChipsHtml(lastAccountWith(p.id), 'Nenhuma')}</div>
      </div>` : ''}
      ${dateFieldHtml(todayISO())}
      <p class="pp-note pp-note--pos" id="ppResult"></p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${owes ? 'Registar recebimento' : 'Registar pagamento'}</button>
      ${owes ? `<p class="pp-forgive">Não vai conseguir pagar o resto? <button type="button" class="pp-forgive__btn" data-action="pp-forgive" data-id="${p.id}">Perdoar</button></p>` : ''}</div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc') : () => '';
  const quick = qsa('#ppQuick .chip', form);
  const syncQuick = () => {
    const v = Number(form.amount.value);
    let hit = false;
    quick.forEach((c) => { const on = !hit && c.dataset.v !== '' && Number(c.dataset.v) === v; if (on) hit = true; c.classList.toggle('active', on); });
    if (!hit) quick[quick.length - 1].classList.add('active');
  };
  quick.forEach((c) => c.addEventListener('click', () => {
    if (c.dataset.v === '') { form.amount.value = ''; form.amount.focus(); } else form.amount.value = c.dataset.v;
    form.amount.dispatchEvent(new Event('input'));
  }));

  const result = () => {
    const a = Math.min(parseFloat(form.amount.value) || 0, total);
    const out = qs('#ppResult', form);
    if (a <= 0) { out.innerHTML = ''; out.classList.add('hidden'); return; }
    out.classList.remove('hidden');
    const preview = { id: '__preview', personId: p.id, kind, amount: a, date: form.date.value || todayISO(), createdAt: '~' };
    const loans = loansFor(p.id, todayISO(), [preview]);
    let inst = '';
    loans.forEach((l) => l.payments.forEach((pay) => {
      if (inst || pay.entry.id !== '__preview' || !l.plan) return;
      const txt = paymentInstallmentText(l, pay);
      const [which, when] = txt.split(' · ');
      inst = which.startsWith('Parte') ? `Paga ${which.charAt(0).toLowerCase() + which.slice(1)}.`
        : which.startsWith('Prestações') ? `Ficam pagas as <b>${which.toLowerCase()}</b>${when ? `, ${when}` : ''}.`
          : `Fica paga a <b>${which.toLowerCase()}</b>${when ? `, ${when}` : ''}.`;
    }));
    const rest = r2(total - a);
    const after = r2(bal + (owes ? -a : a));
    const end = rest > 0 ? `Depois disto, ${owes ? 'falta' : 'ainda deves'} <b>${formatKz(rest)}</b>.`
      : after === 0 ? 'Ficam quites.' : `Depois disto, ${after > 0 ? `${first} deve-te` : `deves a ${first}`} <b>${formatKz(Math.abs(after))}</b>.`;
    out.innerHTML = `${iconCheck}<span>${inst ? inst + ' ' : ''}${end}</span>`;
  };
  form.amount.addEventListener('input', () => { syncQuick(); result(); });
  form.date.addEventListener('input', result);
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', result));
  syncQuick();
  result();

  onSubmit(form, async () => {
    let a = parseFloat(form.amount.value) || 0;
    if (a <= 0) { showToast('Indica o valor', 'warn'); return; }
    a = Math.min(a, total);
    const date = form.date.value || todayISO(), accountId = getAcc() || null;
    const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
    if (!ops) return;
    await addEntry({ personId: p.id, kind, amount: a, date, accountId }, ops);
    closeSheet();
    render();
    showToast(personBalance(p.id) === 0 ? `Quites com ${shortName(p.name)}!` : owes ? 'Recebimento registado' : 'Pagamento registado');
  });
  openSheet(owes ? `Recebi de ${first}` : `Paguei a ${first}`, body);
}

export function openForgiveSheet(personId) {
  const p = personById(personId);
  if (!p) return;
  const bal = personBalance(p.id);
  if (bal <= 0) return;
  const lend = openLoans(p.id).filter((l) => l.entry.kind === 'lend');
  const since = lend.length ? lend[0].entry.date : null;
  const first = escapeHtml(shortName(p.name));
  const body = el(`
    <form class="stack" id="ppForgive">
      <div class="pp-forgive__who">${personAvatarHtml(p, 'avatar--md')}<p>${first} deve-te <b>${formatKz(bal)}</b>${since ? ` desde ${dayMonth(since)}` : ''}.</p></div>
      <div class="chip-group center-row" id="ppPart">
        <button type="button" class="chip active" data-part="all">Tudo · ${formatKz(bal).replace('Kz ', '')}</button>
        <button type="button" class="chip" data-part="some">Só uma parte</button>
      </div>
      <div class="amount-field hidden" id="ppPartField"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${bal}" aria-label="Valor a perdoar"></div>
      <section class="pp-steps" aria-label="O que acontece">
        <div class="pp-step"><span class="pp-step__ic">${iconCheck}</span><span>${first} <b>deixa de te dever</b><span id="ppStepAll"> e o prazo acaba</span>.</span></div>
        <div class="pp-step"><span class="pp-step__ic pp-step__ic--sup">${iconHeart}</span><span>Os <b id="ppStepV">${formatKz(bal)}</b> passam a <b>apoio</b>: saída de hoje em ${SUPPORT_CAT}, no orçamento e nas análises.</span></div>
        <div class="pp-step"><span class="pp-step__ic">${iconDoc}</span><span><b>O histórico fica</b>${since ? `: emprestaste a ${shortDate(since)} e perdoaste a ${shortDate(todayISO())}` : ''}.</span></div>
      </section>
      <p class="t-foot">O saldo das tuas contas não muda: o dinheiro já tinha saído quando emprestaste.</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-sup btn-block" id="ppForgiveBtn">Perdoar ${formatKz(bal)}</button>
        <button type="button" class="btn btn-block" data-action="pp-settle" data-id="${p.id}">Agora não</button>
      </div>
    </form>`);
  const form = body;
  const value = () => Math.min(bal, parseFloat(form.amount.value) || 0);
  const sync = () => {
    const v = value();
    qs('#ppForgiveBtn', form).textContent = `Perdoar ${formatKz(v)}`;
    qs('#ppStepV', form).textContent = formatKz(v);
    qs('#ppStepAll', form).classList.toggle('hidden', v < bal);
  };
  singleChoice(form, '#ppPart .chip', 'part', (v) => {
    qs('#ppPartField', form).classList.toggle('hidden', v !== 'some');
    form.amount.value = v === 'some' ? '' : bal;
    if (v === 'some') form.amount.focus();
    sync();
  });
  form.amount.addEventListener('input', sync);
  onSubmit(form, async () => {
    const v = value();
    if (v <= 0) { showToast('Indica quanto perdoas', 'warn'); return; }
    const accountId = (lend[0] && lend[0].entry.accountId) || (STATE.accounts[0] && STATE.accounts[0].id) || null;
    await forgive(p.id, v, accountId);
    closeSheet();
    render();
    showToast(`Perdoaste ${formatKz(v)} a ${shortName(p.name)}`);
  });
  openSheet('Perdoar o kilape?', body);
}
