/* =========================================================
   core/dates.js — Dias (AAAA-MM-DD) e meses (AAAA-MM), sempre na hora local: contas e nomes.
   ========================================================= */

/** Dois algarismos: 7 → "07". */
export const pad = (n) => String(n).padStart(2, '0');

/** O dia do mês de uma data: "2026-12-07" → 7. */
export const dayOf = (iso) => Number(iso.slice(8, 10));

export const MONTH_NAMES = ['Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho', 'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'];

/** Data local (não UTC) em YYYY-MM-DD — evita erros de dia/mês perto da meia-noite. */
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function todayISO() { return localISO(); }
/** "dd/mm" ou "dd/mm/aaaa" se não for este ano. */
export function shortDate(iso) {
  const [y, m, d] = iso.split('-');
  return y === todayISO().slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
}

export function currentMonthKey() { return localISO().slice(0, 7); }
export function shiftMonth(key, delta) {
  let [y, m] = key.split('-').map(Number);
  m += delta;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${pad(m)}`;
}

export function daysInMonth(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

export function monthsBack(n, endKey) {
  const end = endKey || currentMonthKey();
  const arr = [];
  for (let i = n - 1; i >= 0; i--) arr.push(shiftMonth(end, -i));
  return arr;
}

export function monthShortLabel(key) { return MONTH_NAMES[Number(key.split('-')[1]) - 1].slice(0, 3); }

export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
export const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return localISO(d); };
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return localISO(new Date(y, m - 1 + n, Math.min(d, last)));
}

/** Nome do mês de uma chave "2026-12" (ou data): "Dezembro"; em minúsculas; e as três letras ("dez"). */
export const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];

export const monthLow = (k) => monthName(k).toLowerCase();
export const mon3 = (k) => monthLow(k).slice(0, 3);
/** "dezembro de 2025", sempre com o ano. */
export const monthYear = (k) => `${monthLow(k)} de ${k.slice(0, 4)}`;
/** "dezembro", com o ano só se não for este. */
export const monthText = (k) => (k.slice(0, 4) === todayISO().slice(0, 4) ? monthLow(k) : monthYear(k));

/** "16 dez". */
export const dayMon = (iso) => `${dayOf(iso)} ${mon3(iso)}`;
