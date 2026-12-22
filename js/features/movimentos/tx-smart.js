/* =========================================================
   features/movimentos/tx-smart.js — Recorrentes inteligentes, só ao registar: a que corresponde ao que estás a escrever (liga-se, sem contar a
   dobrar) ou o convite para passar a repetir-se.
   ========================================================= */

import { dayMon, MONTH_NAMES } from '../../core/dates.js';
import { looksRecurring, matchOccurrence } from '../../core/rec-match.js';
import { ruleName } from '../../core/recurring.js';
import { escapeHtml, qs } from '../../shared/dom.js';
import { iconRepeat } from '../../shared/icons.js';

/** `draft()`: o que está escrito; `skip()`: não procurar (apoio com pessoa); `onMatch()`: corre a cada procura. */
export function wireSmart(form, draft, skip, onMatch) {
  // A ocorrência que corresponde e, se a desmarcaste, qual foi.
  let match = null, linkOff = '';
  const occName = (m) => `${escapeHtml(ruleName(m.rule))} de ${m.rule.frequency === 'weekly' ? dayMon(m.date) : MONTH_NAMES[Number(m.date.slice(5, 7)) - 1].toLowerCase()}`;
  function refreshSmart() {
    const box = qs('#txSmart', form);
    if (!box) return;
    const draftNow = draft();
    match = skip() ? null : matchOccurrence(draftNow);
    onMatch();
    if (match) {
      const key = match.rule.id + '|' + match.date;
      box.innerHTML = `
        <label class="rc-smart">
          <span class="rc-smart__ic">${iconRepeat}</span>
          <span class="rc-smart__t"><b>Corresponde a ${occName(match)}</b><small>Prevista a ${dayMon(match.date)}. Fica marcada como ${draftNow.type === 'income' ? 'recebida' : 'paga'}, sem contar a dobrar.</small></span>
          <input type="checkbox" id="txLink" ${linkOff === key ? '' : 'checked'} aria-label="Ligar a esta recorrente">
        </label>`;
      qs('#txLink', box).addEventListener('change', (e) => { linkOff = e.target.checked ? '' : key; });
      return;
    }
    const rec = form.repeat ? looksRecurring(draftNow) : null;
    if (!rec) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <label class="rc-smart rc-smart--sug">
        <span class="rc-smart__ic">${iconRepeat}</span>
        <span class="rc-smart__t"><b>${rec.signal === 'history' ? 'Registaste o mesmo há um mês.' : 'Costuma repetir-se.'}</b><small>Lembrar todos os meses, dia ${rec.day}? Fica nas Recorrentes e só regista quando confirmares.</small></span>
        <input type="checkbox" id="txRepeatSug" ${form.repeat.checked ? 'checked' : ''} role="switch" aria-label="Repete-se todos os meses">
      </label>`;
    qs('#txRepeatSug', box).addEventListener('change', (e) => { form.repeat.checked = e.target.checked; form.repeat.dispatchEvent(new Event('change')); });
  }

  return {
    refresh: refreshSmart,
    match: () => match,
    /** A recorrente a que o movimento fica ligado (null se não há, ou se a desmarcaste). */
    link: () => { const box = qs('#txLink', form); return match && box && box.checked ? match : null; }
  };
}
