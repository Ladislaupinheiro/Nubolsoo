/* =========================================================
   features/pessoas/register.js — Registar com uma pessoa: emprestei, pedi emprestado ou apoiei.
   ========================================================= */

import { SUPPORT_CAT } from '../../core/constants.js';
import { todayISO } from '../../core/dates.js';
import { personById, shortName } from '../../core/people.js';
import { STATE } from '../../core/state.js';
import { addEntry, addSupport } from '../../data/people.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { accountChipsHtml, dateFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { iconHeart } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { confirmReconciled } from '../../shared/reconciled.js';
import { openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { fitAmountInput } from '../../shared/widgets.js';
import { openPerson } from './open.js';
import { accName, dateWord, lastAccountWith } from './parts.js';
import { termsHtml, wireTerms } from './terms.js';

const KIND_COPY = {
  lend: { hint: 'vai voltar para ti', acc: 'Saiu de', terms: 'Como vai devolver?', submit: 'Registar kilape' },
  borrow: { hint: 'vais devolver', acc: 'Entrou em', terms: 'Como vais devolver?', submit: 'Registar kilape' },
  support: { hint: 'não é para devolver', acc: 'Saiu de', terms: '', submit: 'Registar apoio' }
};

/** Registar com uma pessoa que já existe (a pessoa cria-se antes, em "Nova pessoa"). */
export function openRegisterSheet(opts = {}) {
  let kind = opts.kind || 'lend';
  const person = opts.personId ? personById(opts.personId) : null;
  if (!person) return;
  const name = shortName(person.name);

  const body = el(`
    <form class="stack" id="ppReg">
      <div class="segmented pp-kind" id="ppKind">
        <button type="button" data-kind="lend">Emprestei</button>
        <button type="button" data-kind="borrow">Pedi</button>
        <button type="button" data-kind="support">Apoiei</button>
      </div>
      <div>
        <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" placeholder="0" required aria-label="Valor em kwanzas"></div>
        <p class="t-foot center" id="ppHint"></p>
      </div>
      <div id="ppLoan" class="stack">${termsHtml(null, '')}</div>
      <div id="ppSup" class="stack">
        <p class="pp-note pp-note--sup">${iconHeart}<span id="ppSupNote"></span></p>
      </div>
      <details class="kp-more">
        <summary>Mais detalhes<span class="rec-sum" id="ppSum"></span></summary>
        <div class="stack">
          <div class="field" id="ppAccField">
            <label id="ppAccLabel"></label>
            <div class="hscroll" id="ppAcc">${accountChipsHtml(lastAccountWith(person.id), 'Nenhuma')}</div>
          </div>
          ${dateFieldHtml(todayISO())}
          <div class="field" id="ppNoteField"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" placeholder="Ex: para a renda"></div>
          <div id="ppSupOpts">
            <label class="pp-switch"><span><b>Todos os meses</b><small>Para uma ajuda fixa, como a da mãe</small></span><input type="checkbox" name="monthly" role="switch"></label>
            <label class="pp-switch"><span><b>Foi antes de usar o app</b><small>Fica no histórico e nos totais, mas não mexe no saldo de hoje.</small></span><input type="checkbox" name="offBook" role="switch"></label>
          </div>
        </div>
      </details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block" id="ppSubmit"></button></div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);

  const getAcc = STATE.accounts.length ? singleChoice(form, '#ppAcc .chip', 'acc', () => updateSum()) : () => '';
  const amount = () => parseFloat(form.amount.value) || 0;
  const terms = wireTerms(form, amount, null, () => updateSum());
  qs('.pp-terms-label', form).id = 'ppTermsLabel';

  function updateSum() {
    const off = kind === 'support' && form.offBook.checked;
    const acc = getAcc();
    const where = off ? 'Antes do app' : acc ? `${KIND_COPY[kind].acc} ${accName(acc)}` : 'Fora das contas';
    const parts = [where, dateWord(form.date.value || todayISO())];
    if (kind === 'support' && form.monthly.checked && !off) parts.push('todos os meses');
    parts.push(form.note.value.trim() ? 'com nota' : 'sem nota');
    qs('#ppSum', form).textContent = parts.join(' · ');
  }
  function updateCopy() {
    qs('#ppSupNote', form).innerHTML = `Fica como saída em <b>${SUPPORT_CAT}</b>. Conta no orçamento, nas análises e no que já deste a ${escapeHtml(name)}.`;
  }
  const setKind = (k) => {
    kind = k;
    const sup = k === 'support';
    qsa('#ppKind button', form).forEach((b) => { b.className = b.dataset.kind === k ? `active${k === 'support' ? ' sup' : ''}` : ''; });
    qs('.amount-field', form).classList.remove('income'); // emprestar não é uma entrada: o valor fica neutro
    qs('.amount-field', form).classList.toggle('sup', sup);
    qs('#ppHint', form).textContent = KIND_COPY[k].hint;
    qs('#ppAccLabel', form).textContent = KIND_COPY[k].acc;
    qs('#ppTermsLabel', form).textContent = KIND_COPY[k].terms;
    qs('#ppLoan', form).classList.toggle('hidden', sup);
    qs('#ppSup', form).classList.toggle('hidden', !sup);
    qs('#ppSupOpts', form).classList.toggle('hidden', !sup);

    // O apoio sai sempre de uma conta (ou é de antes da app): sem "Nenhuma".
    const none = qs('#ppAcc [data-acc=""]', form);
    if (none) {
      none.classList.toggle('hidden', sup);
      if (sup && none.classList.contains('active')) { const f = qs('#ppAcc [data-acc]:not([data-acc=""])', form); if (f) f.click(); }
    }
    qs('#ppSubmit', form).textContent = KIND_COPY[k].submit;
    updateCopy();
    updateSum();
  };
  qsa('#ppKind button', form).forEach((b) => b.addEventListener('click', () => setKind(b.dataset.kind)));
  form.amount.addEventListener('input', () => terms.update());
  form.note.addEventListener('input', updateSum);
  form.date.addEventListener('input', updateSum);
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', updateSum));
  form.offBook.addEventListener('change', () => {
    qs('#ppAccField', form).classList.toggle('hidden', form.offBook.checked);
    form.monthly.disabled = form.offBook.checked;
    if (form.offBook.checked) form.monthly.checked = false;
    updateSum();
  });
  form.monthly.addEventListener('change', updateSum);
  setKind(kind);

  onSubmit(form, async () => {
    const value = amount();
    if (value <= 0) { showToast('Indica o valor', 'warn'); form.amount.focus(); return; }
    let t = null;
    if (kind !== 'support') { t = terms.read(); if (t.error) { showToast(t.error, 'warn'); return; } }
    const date = form.date.value || todayISO();

    if (kind === 'support') {
      // Não se pergunta para quê: o apoio é teu, o uso é de quem o recebe. A nota fica, se quiseres.
      const offBook = form.offBook.checked;
      const accountId = offBook ? null : getAcc() || (STATE.accounts[0] && STATE.accounts[0].id);
      const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
      if (!ops) return;
      await addSupport({ person, amount: value, date, accountId, note: form.note.value.trim(), offBook, monthly: form.monthly.checked }, ops);
    } else {
      const accountId = getAcc() || null;
      const ops = await confirmReconciled([{ accountId, date, fresh: true }]);
      if (!ops) return;
      await addEntry({ personId: person.id, kind, amount: value, date, accountId, note: form.note.value.trim(), ...(t.due ? { due: t.due } : {}), ...(t.plan ? { plan: t.plan } : {}) }, ops);
    }
    openPerson(person.id);
    showToast(kind === 'support' ? 'Apoio registado' : 'Kilape registado');
  });

  openSheet(`<span class="pp-sheet-title">${personAvatarHtml(person, 'avatar--sm')}<span>Com ${escapeHtml(name)}</span></span>`, body);
  setTimeout(() => form.amount.focus(), 320);
}
