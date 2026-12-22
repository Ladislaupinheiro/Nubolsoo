/* =========================================================
   features/ajustes/profile.js — O teu nome e a foto (Ajustes › perfil): a foto ao centro, o nome por baixo.
   O nome aparece no Início ("Olá, …") e no bloqueio; nada sai deste telemóvel.
   ========================================================= */

import { STATE } from '../../core/state.js';
import { saveProfile } from '../../data/settings.js';
import { el, escapeHtml, qs } from '../../shared/dom.js';
import { onSubmit } from '../../shared/form.js';
import { render } from '../../shared/navigate.js';
import { photoPickerHtml, wirePhoto } from '../../shared/photo.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';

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
    await saveProfile({ name, photo: photoCtl.get() });
    closeSheet();
    render(); // o nome também aparece em Ajustes
    showToast('Perfil atualizado');
  });

  openSheet('O teu nome e a foto', body);
}
