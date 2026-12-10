/* =========================================================
   views/form-parts.js — Peças de formulário partilhadas pelas folhas
   (Kilapes, Poupança): chips de conta, escolha única em chips e campo de data com atalhos.
   ========================================================= */

import { escapeHtml, qs, qsa } from '../core/dom.js';
import { iconCamera } from '../core/icons.js';
import { localISO, todayISO } from '../core/format.js';
import { STATE } from '../core/state.js';
import { showToast } from '../ui/toast.js';
import { avatarHtml, fileToResizedDataUrl } from '../ui/widgets.js';
import { accountDotHtml } from './accounts.js';

/** Foto de perfil: toca-se no próprio avatar para escolher (sem botão). "Remover foto" só aparece havendo foto. */
export function photoPickerHtml(photo, name) {
  return `
    <div class="photo-picker">
      <button type="button" class="photo-picker__avatar" data-photo-pick aria-label="${photo ? 'Trocar foto' : 'Adicionar foto'}">
        <span data-photo-view>${avatarHtml(photo, name, 'avatar--lg')}</span>
        <span class="photo-picker__badge">${iconCamera}</span>
      </button>
      <button type="button" class="photo-picker__remove${photo ? '' : ' hidden'}" data-photo-remove>Remover foto</button>
      <input type="file" accept="image/*" class="hidden" data-photo-input>
    </div>`;
}

/** Liga o seletor de foto; devolve { get(), refresh() } (o refresh actualiza a letra inicial ao escrever o nome). */
export function wirePhoto(root, initial, getName) {
  let photo = initial || null;
  const view = qs('[data-photo-view]', root);
  const pick = qs('[data-photo-pick]', root);
  const del = qs('[data-photo-remove]', root);
  const input = qs('[data-photo-input]', root);
  const refresh = () => {
    view.innerHTML = avatarHtml(photo, getName(), 'avatar--lg');
    del.classList.toggle('hidden', !photo);
    pick.setAttribute('aria-label', photo ? 'Trocar foto' : 'Adicionar foto');
  };
  pick.addEventListener('click', () => input.click());
  input.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { photo = await fileToResizedDataUrl(file); refresh(); } catch (err) { showToast('Não foi possível usar essa imagem', 'warn'); }
  });
  del.addEventListener('click', () => { photo = null; refresh(); });
  return { get: () => photo, refresh };
}

/** Chips das contas, com "Nenhuma" (ou outro texto) à frente. */
export function accountChipsHtml(selectedId, noneLabel = 'Nenhuma') {
  return `<button type="button" class="chip${!selectedId ? ' active' : ''}" data-acc="">${noneLabel}</button>`
    + STATE.accounts.map((a) => `<button type="button" class="chip${a.id === selectedId ? ' active' : ''}" data-acc="${a.id}">${accountDotHtml(a)}${escapeHtml(a.name)}</button>`).join('');
}

/** Escolha única num grupo de chips; devolve uma função que lê o valor ativo. */
export function singleChoice(root, selector, attr, onPick) {
  const chips = qsa(selector, root);
  chips.forEach((c) => c.addEventListener('click', () => {
    chips.forEach((x) => x.classList.toggle('active', x === c));
    if (onPick) onPick(c.dataset[attr]);
  }));
  return () => { const a = chips.find((c) => c.classList.contains('active')); return a ? a.dataset[attr] : ''; };
}

/** Campo "Data" com atalhos Hoje / Ontem (o input chama-se `date`). */
export function dateFieldHtml(value) {
  const yesterday = localISO(new Date(Date.now() - 864e5));
  return `
    <div class="field">
      <label>Data</label>
      <div class="chip-group">
        <button type="button" class="chip" data-quickdate="${todayISO()}">Hoje</button>
        <button type="button" class="chip" data-quickdate="${yesterday}">Ontem</button>
      </div>
      <input class="input" type="date" name="date" value="${value}" max="${todayISO()}" required>
    </div>`;
}

export function wireDate(form) {
  const sync = () => qsa('[data-quickdate]', form).forEach((c) => c.classList.toggle('active', c.dataset.quickdate === form.date.value));
  qsa('[data-quickdate]', form).forEach((c) => c.addEventListener('click', () => { form.date.value = c.dataset.quickdate; sync(); }));
  form.date.addEventListener('input', sync);
  sync();
}

/** Bloco recolhível "Data e nota" (ou outro título). */
export function moreFieldsHtml(summary, inner) {
  return `<details class="kp-more"><summary>${summary}</summary><div class="stack">${inner}</div></details>`;
}

export function noteFieldHtml(value = '', placeholder = '') {
  return `<div class="field"><label>Nota <span class="opt">(opcional)</span></label><input class="input" type="text" name="note" maxlength="60" value="${escapeHtml(value)}" placeholder="${placeholder}"></div>`;
}
