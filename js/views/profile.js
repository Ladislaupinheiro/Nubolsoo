/* =========================================================
   views/profile.js — O teu nome e a foto (Ajustes › perfil): a foto ao centro, o nome por baixo.
   O nome aparece no Início ("Olá, …") e no bloqueio; nada sai deste telemóvel.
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
    <form class="stack aj-profile-form" id="profileForm">
      ${photoPickerHtml(profile.photo, profile.name)}
      <div class="field">
        <label for="profileName">O teu nome</label>
        <input class="input" id="profileName" type="text" name="name" autocomplete="given-name" value="${profile.name ? escapeHtml(profile.name) : ''}" placeholder="Como te chamas?" autofocus>
      </div>
      <p class="t-foot">Aparece no Início e quando o app está bloqueado. Fica só neste telemóvel.</p>
      <div class="sheet-actions"><button type="submit" class="btn btn-accent btn-block">Guardar</button></div>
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

  openSheet('O teu nome e a foto', body);
}
