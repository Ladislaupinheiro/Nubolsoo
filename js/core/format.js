/* =========================================================
   core/format.js — Formatação e utilitários de datas/moeda. Sem acesso a DOM ou STATE.
   ========================================================= */

import { MONTH_NAMES } from './constants.js';

/** Valor em Kz. Sem centésimos quando o valor é inteiro (mais curto e legível); `full` força 2 casas. */
export function formatKz(v, full) {
  const n = Number.isFinite(v) ? Math.round(v * 100) / 100 : 0; // arredonda primeiro: nunca "−Kz 0"
  const sign = n < 0 ? '−' : ''; // sinal de menos tipográfico (não o hífen)
  const abs = Math.abs(n);
  const hasCents = full || Math.round(abs * 100) % 100 !== 0;
  const parts = abs.toFixed(hasCents ? 2 : 0).split('.');
  parts[0] = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sign}Kz ${parts[0]}${parts[1] ? ',' + parts[1] : ''}`;
}

/** Só o número (sem "Kz"), para quando a moeda é mostrada à parte, mais pequena. */
export function formatNum(v) { return formatKz(v).replace('Kz ', ''); }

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

/* ----------------------- Valor por extenso ----------------------- */
/* "1.234.567" → "um milhão, duzentos e trinta e quatro mil, quinhentos e sessenta e sete kwanzas".
   Português de Angola/Portugal: dezasseis, dezassete, dezanove, catorze; 10^9 = "mil milhões". */
const UNITS = ['zero', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'catorze', 'quinze', 'dezasseis', 'dezassete', 'dezoito', 'dezanove'];
const TENS = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
const HUNDREDS = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

/** 1–999 por extenso. */
function upTo999(n) {
  if (n === 100) return 'cem';
  const h = Math.floor(n / 100), r = n % 100, parts = [];
  if (h) parts.push(HUNDREDS[h]);
  if (r) parts.push(r < 20 ? UNITS[r] : TENS[Math.floor(r / 10)] + (r % 10 ? ' e ' + UNITS[r % 10] : ''));
  return parts.join(' e ');
}

/** Inteiro ≥ 0 por extenso (até centenas de milhares de milhões). */
function integerInWords(n) {
  n = Math.floor(Math.abs(n));
  if (n === 0) return 'zero';
  const scales = [
    [1e9, 'mil milhões', 'mil milhões'],
    [1e6, 'um milhão', 'milhões'],
    [1e3, 'mil', 'mil']
  ];
  const groups = [];
  let rest = n;
  for (const [size, one, many] of scales) {
    const q = Math.floor(rest / size);
    rest %= size;
    if (!q) continue;
    if (size === 1e9) groups.push({ text: (q === 1 ? '' : integerInWords(q) + ' ') + one, q });
    else if (q === 1) groups.push({ text: one, q });
    else groups.push({ text: `${upTo999(q)} ${many}`, q });
  }
  if (rest) groups.push({ text: upTo999(rest), q: rest });
  // Junta com "e" quando o último grupo é < 100 ou uma centena redonda ("dois mil e cem",
  // "um milhão e quinhentos mil"); senão com vírgula.
  return groups.reduce((acc, g, i) => {
    if (!i) return g.text;
    const last = i === groups.length - 1;
    const useE = last && (g.q < 100 || g.q % 100 === 0);
    return acc + (useE ? ' e ' : ', ') + g.text;
  }, '');
}

/** Valor em Kz por extenso ("" para menos de 1.000 — aí os algarismos já se leem bem). */
export function amountInWords(v) {
  const n = Math.abs(Number(v));
  if (!Number.isFinite(n) || n < 1000) return '';
  const int = Math.floor(n);
  const cents = Math.round((n - int) * 100);
  let words = integerInWords(int);
  words += /(milhão|milhões)$/.test(words) ? ' de kwanzas' : ' kwanzas';
  if (cents) words += ` e ${integerInWords(cents)} ${cents === 1 ? 'cêntimo' : 'cêntimos'}`;
  return (Number(v) < 0 ? 'menos ' : '') + words;
}

/** A escolha de Ajustes › Aparência › Valores (core/look.js põe-na aqui): `full` = valores por extenso nos cartões. */
export const FMT = { full: false };

/**
 * Valor grande num cartão (o total do mês, o saldo de uma meta…): curto ("Kz 1,77 M") ou por extenso
 * ("Kz 1.772.300"), conforme a escolha da pessoa. Para eixos e rótulos de gráficos, onde não há espaço,
 * usa-se sempre formatKzCompact.
 */
export function formatKzShort(v, sign) {
  if (!FMT.full) return formatKzCompact(v, sign);
  const n = Number.isFinite(v) ? Math.round(v) : 0;
  return (sign && n > 0 ? '+' : '') + formatKz(n);
}

/** Valor curto para rótulos e gráficos: "Kz 5,55 M", "Kz 446,7 mil", "Kz 850". `sign` mostra "+" nos positivos. */
export function formatKzCompact(v, sign) {
  const n = Number.isFinite(v) ? Math.round(v) : 0;
  const abs = Math.abs(n);
  const s = n < 0 ? '−' : sign && n > 0 ? '+' : '';
  const num = (x, dec) => x.toFixed(dec).replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '').replace('.', ',');
  if (abs >= 999500) return `${s}Kz ${num(abs / 1e6, 2)} M`; // daqui para cima, os milhares arredondavam para "1000 mil"
  if (abs >= 1e3) return `${s}Kz ${num(abs / 1e3, abs >= 99950 ? 0 : 1)} mil`;
  return `${s}Kz ${abs}`;
}
