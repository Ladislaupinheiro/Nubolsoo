/* =========================================================
   features/pessoas/entry.js — Um lançamento de kilape: mudar e apagar.
   ========================================================= */

import { SUPPORT_CAT } from '../../core/constants.js';
import { formatKz } from '../../core/format.js';
import { personById, termsText } from '../../core/people.js';
import { reconciledHits } from '../../core/reconciled.js';
import { STATE } from '../../core/state.js';
import { deleteEntry, updateEntry } from '../../data/people.js';
import { el, escapeHtml, qs } from '../../shared/dom.js';
import { accountChipsHtml, dateFieldHtml, singleChoice, wireDate } from '../../shared/form-parts.js';
import { onSubmit } from '../../shared/form.js';
import { iconChevronRight, iconHeart, iconTrash } from '../../shared/icons.js';
import { moreHeadHtml, moreItemHtml, wireMoreMenu } from '../../shared/more-menu.js';
import { render } from '../../shared/navigate.js';
import { confirmReconciled, reconciledNote } from '../../shared/reconciled.js';
import { askConfirm, closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';
import { fitAmountInput } from '../../shared/widgets.js';

const ENTRY_LABEL = { lend: 'Emprestaste', borrow: 'Pediste emprestado', receive: 'Recebeste', pay: 'Pagaste', forgive: 'Perdoaste' };
export function openEntrySheet(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const p = personById(k.personId);
  const loan = k.kind === 'lend' || k.kind === 'borrow';
  const terms = loan ? termsText(k) : '';
  const body = el(`
    <form class="stack" id="ppEntry">
      <p class="t-sub center">${ENTRY_LABEL[k.kind]}${p ? ` · ${escapeHtml(p.name)}` : ''}</p>
      <div class="amount-field"><span class="cur">Kz</span><input type="number" inputmode="decimal" step="0.01" min="0" name="amount" value="${k.amount}" required aria-label="Valor em kwanzas"></div>
      ${k.kind === 'forgive' ? `<p class="pp-note pp-note--sup">${iconHeart}<span>Está também em Movimentos, como saída em ${SUPPORT_CAT}. Mudar ou apagar aqui muda os dois.</span></p>` : ''}
      ${loan ? `<button type="button" class="menu-row pp-terms-row" data-action="loan-terms" data-id="${k.id}"><span class="menu-row__label">Prazo<span>${terms || 'Sem prazo combinado'}</span></span>${iconChevronRight}</button>` : ''}
      ${STATE.accounts.length && k.kind !== 'forgive' ? `<div class="field"><label>Conta</label><div class="hscroll" id="ppAcc">${accountChipsHtml(k.accountId || '', 'Nenhuma')}</div></div>` : ''}
      ${dateFieldHtml(k.date)}
      <div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(k.note || '')}"></div>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-accent btn-block">Guardar</button>
      </div>
    </form>`);
  const form = body;
  fitAmountInput(form.amount);
  wireDate(form);
  const getAcc = qs('#ppAcc', form) ? singleChoice(form, '#ppAcc .chip', 'acc') : () => k.accountId || '';
  const linkedTx = k.txId ? STATE.transactions.find((t) => t.id === k.txId) : null;
  onSubmit(form, async () => {
    const amount = parseFloat(form.amount.value) || 0;
    if (amount <= 0) { showToast('Indica o valor', 'warn'); return; }
    const date = form.date.value || k.date, accountId = getAcc() || null;
    // Um perdão não mexe no saldo: o que "volta" sai logo como apoio.
    const moved = !linkedTx && (amount !== k.amount || date !== k.date || accountId !== (k.accountId || null));
    const ops = moved ? await confirmReconciled([{ accountId: k.accountId, date: k.date }, { accountId, date }]) : [];
    if (!ops) return;
    await updateEntry(k, { amount, date, accountId, note: form.note.value.trim() }, ops);
    closeSheet();
    render();
    showToast('Movimento atualizado');
  });
  // Apagar fica escondido no ⋮ (e ainda pede para manter o dedo no botão).
  openSheet('Um movimento', body, { head: moreHeadHtml() });
  wireMoreMenu(moreItemHtml(iconTrash, 'Apagar este movimento', `data-action="delete-kilape-entry" data-id="${k.id}"`));
}

/** Apagar um lançamento de kilape (vem do ⋮ da folha "Um movimento"): pede confirmação a manter premido. */
export async function deleteKilapeEntry(entryId) {
  const k = STATE.kilapes.find((x) => x.id === entryId);
  if (!k) return;
  const linkedTx = k.txId ? STATE.transactions.find((t) => t.id === k.txId) : null;
  const hit = linkedTx ? [] : reconciledHits([{ accountId: k.accountId, date: k.date }]);
  const detail = (k.kind === 'forgive' ? 'O apoio ligado também sai, e a pessoa volta a dever este valor.' : 'Não dá para desfazer.') + reconciledNote(hit);
  if (!(await askConfirm(`Apagar “${ENTRY_LABEL[k.kind]} ${formatKz(k.amount)}”?`, 'Apagar', true, detail))) return;
  await deleteEntry(k, hit);
  closeSheet();
  render();
  showToast('Movimento apagado');
}
