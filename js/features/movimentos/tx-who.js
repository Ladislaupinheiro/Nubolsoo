/* =========================================================
   features/movimentos/tx-who.js — A quem? Só no apoio: uma pessoa tua, uma nova (só o nome) ou alguém que não conheces (sem ficha).
   Nunca se pergunta para quê: o apoio é teu, o uso é de quem o recebe.
   ========================================================= */

import { SUPPORT_CAT } from '../../core/constants.js';
import { peopleByRecent, personById, shortName } from '../../core/people.js';
import { escapeHtml, qs, qsa } from '../../shared/dom.js';
import { iconHeart, iconPlus } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';

export const whoHtml = () => `
      <div class="field hidden" id="txWhoF">
        <label>A quem?</label>
        <div class="hscroll" id="txWho">
          ${peopleByRecent().map((p) => `<button type="button" class="chip" data-who="${p.id}" aria-pressed="false">${personAvatarHtml(p, 'avatar--xs')}${escapeHtml(p.name)}</button>`).join('')}
          <button type="button" class="chip" data-who="new" aria-pressed="false">${iconPlus}Pessoa nova</button>
          <button type="button" class="chip" data-who="none" aria-pressed="false">Alguém que não conheço</button>
        </div>
        <input class="input hidden" id="txNewP" name="newPerson" type="text" maxlength="40" placeholder="Nome da pessoa" autocomplete="off" enterkeyhint="done" aria-label="Nome da pessoa nova">
        <p class="pp-note pp-note--sup hidden" id="txWhoNote"></p>
      </div>`;

/** `who0`: um id, 'new', 'none' ou '' (por escolher); `isSupport()`: a categoria de agora é a do apoio? */
export function wireWho(form, who0, isSupport, onChange) {
  let who = who0;
  const whoF = qs('#txWhoF', form);
  const newP = qs('#txNewP', form);
  const whoNote = qs('#txWhoNote', form);
  function drawWho() {
    if (!whoF) return;
    whoF.classList.toggle('hidden', !isSupport());
    qsa('#txWho .chip', form).forEach((c) => { c.classList.toggle('active', c.dataset.who === who); c.setAttribute('aria-pressed', c.dataset.who === who); });
    newP.classList.toggle('hidden', who !== 'new');
    const p = who && who !== 'new' && who !== 'none' ? personById(who) : null;
    const text = who === 'none' ? 'Conta no apoio do mês, sem nome nem ficha em Pessoas.'
      : who === 'new' ? 'A pessoa fica em Pessoas, só com o nome. O resto juntas quando quiseres.'
        : p ? `Fica em <b>${SUPPORT_CAT}</b> e na página de ${escapeHtml(shortName(p.name))}. Se é para devolver, regista em Pessoas como empréstimo.` : '';
    whoNote.classList.toggle('hidden', !text);
    whoNote.innerHTML = text ? `${iconHeart}<span>${text}</span>` : '';
  }
  qsa('#txWho .chip', form).forEach((c) => c.addEventListener('click', () => {
    who = who === c.dataset.who ? '' : c.dataset.who;
    drawWho();
    onChange();
    if (who === 'new') setTimeout(() => newP.focus(), 60);
  }));

  return { draw: drawWho, get: () => who, to: () => (isSupport() && who && who !== 'none' ? who : '') };
}
