/* =========================================================
   features/movimentos/tx-incomes.js — Várias entradas de uma vez (ex.: as duas mesadas): cada uma é um movimento, com o seu dia e valor,
   ligado à sua recorrente. A primeira é a de cima.
   ========================================================= */

import { addDays, dayMon, shiftMonth, todayISO } from '../../core/dates.js';
import { formatKz } from '../../core/format.js';
import { r2 } from '../../core/num.js';
import { matchOccurrence } from '../../core/rec-match.js';
import { monthItems, ruleName } from '../../core/recurring.js';
import { el, qs, qsa } from '../../shared/dom.js';
import { iconPlus } from '../../shared/icons.js';
import { plural } from '../../shared/text.js';

export const incomesHtml = () => `
      <div class="field" id="txInF">
        <div class="it-list" id="txInRows"></div>
        <button type="button" class="mv-link" id="txAddIn">${iconPlus}Outra entrada <span class="opt">· com o seu dia e valor</span></button>
        <p class="it-sum hidden" id="txInSum"></p>
      </div>`;

/** `draft()`: o movimento de cima como está escrito; `first()`: a recorrente a que ele corresponde (ou null). */
export function wireIncomes(form, draft, first) {
  const inRows = qs('#txInRows', form);
  const occKey = (m) => m.rule.id + '|' + m.date;
  /** A ocorrência de cada linha extra, sem repetir a da primeira entrada nem a de outra linha. */
  function inMatches() {
    if (!inRows) return [];
    const used = new Set(first() ? [occKey(first())] : []);
    return qsa('.it-row', inRows).map((r) => {
      const amount = parseFloat(qs('.it-amt', r).value) || 0, date = qs('.it-date', r).value;
      const m = amount > 0 && date ? matchOccurrence({ ...draft(), amount, date }) : null;
      if (!m || used.has(occKey(m))) return null;
      used.add(occKey(m));
      return m;
    });
  }
  function syncIn() {
    if (!inRows) return;
    const rows = qsa('.it-row', inRows);
    const ms = inMatches();
    rows.forEach((r, i) => {
      const m = ms[i];
      qs('.it-match', r).textContent = m ? `Fica como ${ruleName(m.rule)} de ${dayMon(m.date)}` : '';
      qs('.it-n', r).textContent = i + 2;
    });
    const vals = [parseFloat(form.amount.value) || 0, ...rows.map((r) => parseFloat(qs('.it-amt', r).value) || 0)].filter((v) => v > 0);
    const sumP = qs('#txInSum', form);
    sumP.classList.toggle('hidden', !rows.length);
    sumP.textContent = rows.length ? `${plural(vals.length, 'entrada', 'entradas')}, ${formatKz(r2(vals.reduce((s, v) => s + v, 0)))} ao todo. A 1.ª é a de cima; cada uma fica no seu dia, em separado.` : '';
  }
  /** A próxima recorrente por receber desta categoria que ainda nenhuma entrada usa (a de data mais perto de hoje),
      até daqui a uma semana: a de um mês que ainda não chegou não se propõe. */
  function nextOpen() {
    const cur = todayISO().slice(0, 7);
    const soon = addDays(todayISO(), 7);
    const used = new Set([first() ? occKey(first()) : '', ...inMatches().filter(Boolean).map(occKey)]);
    const now = Date.parse(todayISO());
    return [shiftMonth(cur, -1), cur, shiftMonth(cur, 1)].flatMap((k) => monthItems(k))
      .filter((i) => !i.paid && i.date <= soon && i.rule.type === 'income' && i.rule.category === draft().category && !used.has(occKey(i)))
      .sort((a, b) => Math.abs(Date.parse(a.date) - now) - Math.abs(Date.parse(b.date) - now))[0] || null;
  }
  function addIn(r = {}) {
    const row = el(`
      <div class="it-row it-row--in">
        <span class="it-n" aria-hidden="true"></span>
        <input class="input it-date" type="date" value="${r.date || todayISO()}" aria-label="Dia desta entrada">
        <input class="input it-amt" type="number" inputmode="decimal" min="0" step="0.01" placeholder="Valor" value="${r.amount || ''}" aria-label="Valor desta entrada">
        <button type="button" class="icon-btn it-del" aria-label="Tirar esta entrada">×</button>
        <small class="it-match"></small>
      </div>`);
    inRows.appendChild(row);
    qsa('input', row).forEach((i) => i.addEventListener('input', syncIn));
    qs('.it-del', row).addEventListener('click', () => { row.remove(); syncIn(); });
    syncIn();
    if (!r.amount) qs('.it-amt', row).focus();
  }
  if (inRows) qs('#txAddIn', form).addEventListener('click', () => { const o = nextOpen(); addIn(o ? { date: o.date, amount: o.rule.amount } : {}); });

  /** As linhas com valor, para gravar: [{ amount, date, m }] (`m`: a recorrente de cada uma). */
  const read = () => {
    if (!inRows) return [];
    const ms = inMatches();
    return qsa('.it-row', inRows).map((r, i) => ({ amount: parseFloat(qs('.it-amt', r).value) || 0, date: qs('.it-date', r).value || todayISO(), m: ms[i] })).filter((x) => x.amount > 0);
  };
  return { sync: syncIn, read };
}
