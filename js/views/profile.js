/* =========================================================
   views/profile.js — Folha de edição do perfil do utilizador.
   ========================================================= */

import { el, escapeHtml, qs } from '../core/dom.js';
import { STATE } from '../core/state.js';
import { onSubmit } from '../ui/form.js';
import { closeSheet, openSheet } from '../ui/sheet.js';
import { showToast } from '../ui/toast.js';
import { photoPickerHtml, wirePhoto } from './form-parts.js';
import { render } from '../router.js';

export function openProfileSheet() {
  const profile = STATE.profile || {};

  const body = el(`
    <form class="stack" id="profileForm">
      ${photoPickerHtml(profile.photo, profile.name)}
      <div class="field">
        <label>O teu nome</label>
        <input class="input" type="text" name="name" value="${profile.name ? escapeHtml(profile.name) : ''}" placeholder="Como te chamas?" autofocus>
      </div>
      <button type="submit" class="btn btn-accent btn-block">Guardar</button>
    </form>
  `);

  const photoCtl = wirePhoto(body, profile.photo, () => qs('[name="name"]', body).value);
  qs('[name="name"]', body).addEventListener('input', () => { if (!photoCtl.get()) photoCtl.refresh(); });

  onSubmit(body, async () => {
    const name = body.name.value.trim();
    const record = { key: 'profile', name, photo: photoCtl.get() };
    await DB.put('settings', record);
    STATE.profile = record;
    closeSheet();
    render(); // o nome também aparece em Ajustes
    showToast('Perfil atualizado');
  });

  openSheet('O teu perfil', body);
}
