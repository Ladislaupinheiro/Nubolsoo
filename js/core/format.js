/* =========================================================
   core/format.js — Formatação e utilitários de datas/moeda. Sem acesso a DOM ou STATE.
   ========================================================= */

import { MONTH_NAMES } from './constants.js';

/* ----------------------- Modo discreto (esconde valores em público) ----------------------- */
let hidden = false;
try { hidden = localStorage.getItem('nubolso-hide') === '1'; } catch (e) { /* sem localStorage */ }
export function amountsHidden() { return hidden; }
export function setAmountsHidden(v) {
  hidden = !!v;
  try { localStorage.setItem('nubolso-hide', hidden ? '1' : '0'); } catch (e) { /* ignora */ }
}

/** Valor em Kz. Sem centésimos quando o valor é inteiro (mais curto e legível); `full` força 2 casas. */
export function formatKz(v, full) {
  if (hidden) return 'Kz •••••';
  const n = Number.isFinite(v) ? v : 0;
  const sign = n < 0 ? '-' : '';
  const abs = Math.abs(n);
  const hasCents = full || Math.round(abs * 100) % 100 !== 0;
  const parts = abs.toFixed(hasCents ? 2 : 0).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Kz ${parts[0]}${parts[1] ? ',' + parts[1] : ''}`;
}

/** Só o número (sem "Kz"), para quando a moeda é mostrada à parte, mais pequena. */
export function formatNum(v) { return hidden ? '•••••' : formatKz(v).replace('Kz ', ''); }

/** Data local (não UTC) em YYYY-MM-DD — evita erros de dia/mês perto da meia-noite. */
export function localISO(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function todayISO() { return localISO(); }

/** "dd/mm" ou "dd/mm/aaaa" se não for este ano. */
export function shortDate(iso) {
  const [y, m, d] = iso.split('-');
  return y === todayISO().slice(0, 4) ? `${d}/${m}` : `${d}/${m}/${y}`;
}

export function currentMonthKey() { return localISO().slice(0, 7); }

export function monthLabel(key) {
  const [y, m] = key.split('-').map(Number);
  return `${MONTH_NAMES[m - 1]} ${y}`;
}

export function shiftMonth(key, delta) {
  let [y, m] = key.split('-').map(Number);
  m += delta;
  while (m < 1) { m += 12; y--; }
  while (m > 12) { m -= 12; y++; }
  return `${y}-${String(m).padStart(2, '0')}`;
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
