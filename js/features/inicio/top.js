/* =========================================================
   features/inicio/top.js — O cabeçalho do Início: a data, "Olá", o olho (esconder valores) e o avatar (Ajustes).
   ========================================================= */

import { STATE } from '../../core/state.js';
import { setValuesHidden, valuesHidden } from '../../shared/look.js';
import { avatarHtml } from '../../shared/widgets.js';

function todayKicker() {
  const s = new Date().toLocaleDateString('pt-PT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/* O olho do Início: esconde (desfoca) os valores para quem está ao lado, e mostra-os outra vez. */
const ICON_EYE = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/></svg>';
const ICON_EYE_OFF = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.6 3.4M6.6 6.6C3.9 8.3 2.5 12 2.5 12S6 18.5 12 18.5a9.4 9.4 0 0 0 5.4-1.7"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/><path d="M3 3l18 18"/></svg>';
function eyeHtml() {
  const hidden = valuesHidden();
  return `<button type="button" class="topbar__eye" aria-pressed="${hidden}" aria-label="${hidden ? 'Mostrar valores' : 'Esconder valores'}">${hidden ? ICON_EYE_OFF : ICON_EYE}</button>`;
}

/** Esconde ou mostra os valores: muda só o botão (o foco fica onde estava). */
function wireEye(topbar) {
  const eye = topbar.querySelector('.topbar__eye');
  eye.addEventListener('click', () => {
    setValuesHidden(!valuesHidden());
    const hidden = valuesHidden();
    eye.setAttribute('aria-pressed', String(hidden));
    eye.setAttribute('aria-label', hidden ? 'Mostrar valores' : 'Esconder valores');
    eye.innerHTML = hidden ? ICON_EYE_OFF : ICON_EYE;
  });
}

export function homeTop() {
  const profile = STATE.profile || {};
  const firstName = (profile.name || '').trim().split(/\s+/)[0];
  return {
    home: true,
    title: firstName ? `Olá, ${firstName}` : 'Início',
    plain: 'Início',
    kicker: todayKicker(),
    actions: `${eyeHtml()}
        <button type="button" class="topbar__avatar" data-action="nav" data-tab="ajustes" aria-label="Ajustes">${avatarHtml(profile.photo, profile.name, 'avatar--sm')}</button>`,
    wire: wireEye
  };
}
