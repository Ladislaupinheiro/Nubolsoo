/* =========================================================
   features/pessoas/remind.js — Lembrar uma pessoa e o extrato para lhe enviar.
   ========================================================= */

import { shortDate } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { lastReminder, personById, reminderText, shortName, statementLines, statementText, whatsappUrl } from '../../core/people.js';
import { markReminded } from '../../data/people.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { onTap, saving } from '../../shared/form.js';
import { iconMessage } from '../../shared/icons.js';
import { render } from '../../shared/navigate.js';
import { closeSheet, openSheet } from '../../shared/sheet.js';
import { showToast } from '../../shared/toast.js';

export function openRemindSheet(personId, mode = 'remind') {
  const p = personById(personId);
  if (!p) return;
  const first = escapeHtml(shortName(p.name));
  const remind = mode === 'remind';
  const last = remind ? lastReminder(p) : null;
  const { lines, balance } = statementLines(p.id);
  const ago = last ? (last.days === 0 ? 'hoje' : last.days === 1 ? 'ontem' : `há ${last.days} dias`) : '';
  const body = el(`
    <div class="stack" id="ppRemind">
      ${last ? `<p class="pp-note">${iconMessage}<span>Já lembraste <b>${ago}</b>, a ${shortDate(last.date)}. ${last.paidSince ? 'Depois disso houve pagamento.' : 'Desde então não houve pagamento.'}</span></p>` : ''}
      ${remind ? `
      <div class="field"><label>Tom</label>
        <div class="segmented" id="ppTone"><button type="button" class="active" data-tone="gentle">Gentil</button><button type="button" data-tone="direct">Direto</button></div>
      </div>
      <label class="pp-switch"><span><b>Juntar o extrato</b><small>O que aconteceu e quanto falta, para não haver dúvidas</small></span><input type="checkbox" name="withStatement" role="switch" checked></label>` : ''}
      <div class="field"><label>Vai assim</label>
        <div class="pp-msg">
          ${remind ? '<p class="pp-msg__txt" id="ppMsg"></p>' : ''}
          <div class="pp-stmt" id="ppStmt">
            <p class="pp-stmt__h">Extrato</p>
            ${lines.map((l) => `<p class="pp-stmt__l"><span>${shortDate(l.date)} · ${escapeHtml(l.label)}</span><span>${formatKz(l.amount)}</span></p>`).join('')}
            <p class="pp-stmt__l pp-stmt__end"><b>${balance > 0 ? 'Falta' : balance < 0 ? 'Devo-te' : 'Quites'}</b><b>${balance ? formatKz(Math.abs(balance)) : ''}</b></p>
          </div>
        </div>
      </div>
      <div class="sheet-actions">
        <a class="btn btn-accent btn-block" id="ppWa" target="_blank" rel="noopener">${iconMessage}Enviar no WhatsApp</a>
        <button type="button" class="btn btn-block" id="ppCopy">Copiar texto</button>
      </div>
      ${remind ? '<p class="t-foot center">O app regista que lembraste hoje.</p>' : ''}
    </div>`);
  let tone = 'gentle';
  const text = () => {
    if (!remind) return statementText(p);
    const withSt = qs('[name="withStatement"]', body).checked;
    return reminderText(p, tone) + (withSt ? '\n\n' + statementText(p) : '');
  };
  const sync = () => {
    if (remind) {
      qs('#ppMsg', body).textContent = reminderText(p, tone);
      qs('#ppStmt', body).classList.toggle('hidden', !qs('[name="withStatement"]', body).checked);
    }
    qs('#ppWa', body).href = whatsappUrl(p, text());
  };
  if (remind) {
    qsa('#ppTone button', body).forEach((b) => b.addEventListener('click', () => {
      tone = b.dataset.tone;
      qsa('#ppTone button', body).forEach((x) => x.classList.toggle('active', x === b));
      sync();
    }));
    qs('[name="withStatement"]', body).addEventListener('change', sync);
  }
  const record = () => saving(async () => {
    if (!remind) return;
    await markReminded(personById(p.id) || p);
    closeSheet();
    render();
  });
  qs('#ppWa', body).addEventListener('click', () => { setTimeout(record, 300); });
  onTap(qs('#ppCopy', body), async () => {
    try { await navigator.clipboard.writeText(text()); showToast('Texto copiado'); } catch (err) { showToast('Não foi possível copiar', 'warn'); return; }
    await record();
  });
  sync();
  openSheet(remind ? `Lembrar ${first}` : `Extrato com ${first}`, body);
}
