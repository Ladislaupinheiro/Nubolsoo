/* =========================================================
   features/movimentos/check.js — Conferir o saldo de uma conta: dizes quanto o banco mostra; o app compara, explica a diferença e deixa
   registar o que falta ou acertar o saldo. A conta fica conferida nesse dia (checkedAt).
   ========================================================= */

import { accountById } from '../../core/balances.js';
import { catList } from '../../core/categories.js';
import { SUPPORT_CAT } from '../../core/constants.js';
import { dayMon, localISO, MONTH_NAMES, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { balanceOn } from '../../core/ledger.js';
import { r2 } from '../../core/num.js';
import { checkAccount } from '../../data/accounts.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { onSubmit } from '../../shared/form.js';
import { iconCheck } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { catDotHtml, fitAmountInput } from '../../shared/widgets.js';
import { openAccountsSheet } from '../ajustes/index.js';
import { openTransactionSheet } from './tx-form.js';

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
  const day = (iso) => (iso === today ? 'hoje' : `a ${dayMon(iso)}`);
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
    qs('#ckAppL', body).textContent = date === today ? 'No app' : `No app a ${dayMon(date)}`;
    qs('#ckThere', body).textContent = real === null ? '—' : formatKz(real);
    const acts = qs('#ckActs', body), foot = qs('#ckFoot', body), line = qs('#ckDiff', body), whyBox = qs('#ckWhyBox', body);
    if (!diff) {
      line.className = 'mv-cmp__diff is-ok';
      line.innerHTML = `<span>${iconCheck}Bate certo</span>`;
      qs('#ckWhat', body).innerHTML = '';
      whyBox.classList.add('hidden');
      acts.innerHTML = '<button type="submit" class="btn btn-accent btn-block">Marcar como conferido</button>';
      foot.textContent = `${acc.name} fica conferido até ${date === today ? 'hoje' : dayMon(date)}.`;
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
    qs('#ckQ', body).textContent = date === today ? c.q : `Quanto tinhas em ${acc.name} no fim de ${dayMon(date)}?`;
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
    await checkAccount(acc, date, diff, choice === 'fix' ? '' : catOf());
    closeSheet();
    if (opts.from === 'accounts') openAccountsSheet();
    render();
    showToast(!diff ? `${acc.name} conferido` : choice === 'fix' ? 'Saldo acertado e conferido' : `${diff > 0 ? 'Entrada registada' : 'Gasto registado'} e conta conferida`);
  });
  openSheet(`Conferir ${escapeHtml(acc.name)}`, body);
  setTimeout(() => { form.real.focus(); form.real.select(); }, 120);
}
