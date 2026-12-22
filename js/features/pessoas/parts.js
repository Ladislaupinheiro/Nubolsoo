/* =========================================================
   features/pessoas/parts.js — As peças comuns às folhas e às páginas das pessoas.
   ========================================================= */

import { addDays, shortDate, todayISO } from '../../core/dates.js';
import { formatKzShort } from '../../core/format.js';
import { entriesFor } from '../../core/kilapes.js';
import { supportTx } from '../../core/people.js';
import { STATE } from '../../core/state.js';

export const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Valor grande com o "Kz" pequeno à frente: "<cur>Kz</cur> 37 mil" (curto ou por extenso, conforme a preferência). */
export const bigKz = (v) => {
  const s = formatKzShort(v);
  const m = /^([+−]?)Kz (.+)$/.exec(s);
  return m ? `<span class="pp-cur">Kz</span><span class="v">${m[1]}${m[2]}</span>` : `<span class="v">${s}</span>`;
};

export const MONTHS_1 = ['j', 'f', 'm', 'a', 'm', 'j', 'j', 'a', 's', 'o', 'n', 'd'];
/** Conta do último registo com a pessoa (o acerto costuma passar pela mesma), senão a primeira. */
export function lastAccountWith(personId) {
  const ks = entriesFor(personId).filter((k) => k.accountId).map((k) => [k.date, k.accountId]);
  const ts = supportTx(personId).filter((t) => t.accountId).map((t) => [t.date, t.accountId]);
  const last = [...ks, ...ts].sort((a, b) => a[0].localeCompare(b[0])).pop();
  return last && STATE.accounts.some((a) => a.id === last[1]) ? last[1] : (STATE.accounts[0] ? STATE.accounts[0].id : '');
}

export const accName = (id) => { const a = STATE.accounts.find((x) => x.id === id); return a ? a.name : ''; };
export const dateWord = (iso) => (iso === todayISO() ? 'hoje' : iso === addDays(todayISO(), -1) ? 'ontem' : shortDate(iso));
