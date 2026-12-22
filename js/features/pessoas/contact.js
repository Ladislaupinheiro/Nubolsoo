/* =========================================================
   features/pessoas/contact.js — A pessoa: criar, editar e apagar.
   ========================================================= */

import { formatKz } from '../../core/format.js';
import { newPersonRecord, personById, shortName, supportTx } from '../../core/people.js';
import { reconciledHits } from '../../core/reconciled.js';
import { STATE, UI } from '../../core/state.js';
import { deletePersonRecord, savePerson } from '../../data/people.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { onSubmit } from '../../shared/form.js';
import { render } from '../../shared/navigate.js';
import { photoPickerHtml, wirePhoto } from '../../shared/photo.js';
import { reconciledNote } from '../../shared/reconciled.js';
import { askConfirm, closeSheet, openSheet } from '../../shared/sheet.js';
import { plural } from '../../shared/text.js';
import { showToast } from '../../shared/toast.js';
import { openPerson } from './open.js';

const RELATIONS = ['Família', 'Amizade', 'Trabalho', 'Vizinhança', 'Cliente'];
/** Folha da pessoa: sem `personId` cria uma nova (e abre a página dela); com `personId` edita. */
export function openPersonEditSheet(personId) {
  const creating = !personId;
  const p = creating ? newPersonRecord('') : personById(personId);
  if (!p) return;
  const body = el(`
    <form class="stack" id="ppPerson">
      ${photoPickerHtml(p.photo, p.name)}
      <div class="field"><label>Nome</label><input class="input" type="text" name="name" value="${escapeHtml(p.name)}" maxlength="30" placeholder="Ex: Ana Kiala" autocomplete="off" required></div>
      <details class="kp-more"${creating ? '' : ' open'}><summary>Mais detalhes<span class="rec-sum">relação · telefone · nota</span></summary><div class="stack">
      <div class="field"><label>Relação</label>
        <div class="chip-group" id="ppRel">${RELATIONS.map((r) => `<button type="button" class="chip${(p.relation || '') === r ? ' active' : ''}" data-rel="${r}">${r}</button>`).join('')}</div>
        <input class="input" type="text" name="relation" value="${escapeHtml(p.relation || '')}" maxlength="30" placeholder="Ex: prima, padrinho, vizinha do 3.º">
      </div>
      <div class="field"><label>Telefone <span class="opt">· para lembrar no WhatsApp</span></label><input class="input" type="tel" name="phone" value="${escapeHtml(p.phone || '')}" placeholder="Ex: 923 456 789"></div>
      <div class="field"><label>Nota</label><input class="input" type="text" name="note" value="${escapeHtml(p.note || '')}" maxlength="80"></div>
      </div></details>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">${creating ? 'Adicionar' : 'Guardar'}</button></div>
    </form>`);
  const form = body;
  const photoCtl = wirePhoto(form, p.photo, () => form.name.value);
  form.name.addEventListener('input', () => { if (!photoCtl.get()) photoCtl.refresh(); });
  qsa('#ppRel .chip', form).forEach((c) => c.addEventListener('click', () => {
    const on = !c.classList.contains('active');
    qsa('#ppRel .chip', form).forEach((x) => x.classList.toggle('active', on && x === c));
    form.relation.value = on ? c.dataset.rel : '';
  }));
  form.relation.addEventListener('input', () => qsa('#ppRel .chip', form).forEach((x) => x.classList.toggle('active', x.dataset.rel === form.relation.value.trim())));
  onSubmit(form, async () => {
    const name = form.name.value.trim();
    if (!name) { showToast('Indica o nome', 'warn'); return; }
    if (STATE.people.some((x) => x.id !== p.id && x.name.toLowerCase() === name.toLowerCase())) { showToast('Já existe alguém com este nome', 'warn'); return; }
    await savePerson({ ...p, name, relation: form.relation.value.trim(), phone: form.phone.value.trim(), note: form.note.value.trim(), photo: photoCtl.get() });
    if (creating) {
      openPerson(p.id);
      showToast(`${shortName(name)} já está nas tuas pessoas`);
      return;
    }
    closeSheet();
    render();
    showToast('Contacto atualizado');
  });
  openSheet(creating ? 'Nova pessoa' : 'Editar contacto', body);
  if (creating) setTimeout(() => form.name.focus(), 320);
}

export async function deletePerson(personId) {
  const p = personById(personId);
  if (!p) return;
  const entries = STATE.kilapes.filter((k) => k.personId === p.id);
  const support = supportTx(p.id).filter((t) => !t.forgiveId);
  const parts = [
    entries.length ? `Os ${plural(entries.length, 'movimento', 'movimentos')} de kilapes saem, e os saldos das contas voltam ao que eram.` : '',
    support.length ? `O apoio (${formatKz(support.reduce((s, t) => s + t.amount, 0))}) fica nos movimentos, sem o nome.` : ''
  ].filter(Boolean).join(' ');
  const hit = reconciledHits(entries.filter((k) => !k.txId).map((k) => ({ accountId: k.accountId, date: k.date })));
  if (!(await askConfirm(`Apagar ${escapeHtml(p.name)}?`, 'Apagar', true, parts + reconciledNote(hit)))) return;
  await deletePersonRecord(p, hit);
  UI.personId = null;
  history.replaceState(null, '', '#/pessoas');
  render();
  showToast(`Pessoa apagada: ${shortName(p.name)}`);
}
