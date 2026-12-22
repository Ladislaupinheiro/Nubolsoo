/* =========================================================
   shared/photo.js — Escolher a foto de uma pessoa ou do perfil, tocando no próprio avatar.
   ========================================================= */

import { qs } from './dom.js';
import { iconCamera } from './icons.js';
import { showToast } from './toast.js';
import { avatarHtml, fileToResizedDataUrl } from './widgets.js';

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
