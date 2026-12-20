/* =========================================================
   ui/text.js — Pequenas peças de texto comuns aos ecrãs: plurais, listas, nomes de mês, valores curtos,
   e o padrão de cada cartão (o título é a pergunta; a frase no fim é a resposta).
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { formatKzCompact } from '../core/format.js';
import { iconAlert, iconChevronRight, iconOver } from '../core/icons.js';

/** "1 dia" / "3 dias". */
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
/** "a, b e c". */
export const listText = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} e ${xs[xs.length - 1]}`);

/** Nome do mês de uma chave "2026-12" (ou data): "Dezembro"; em minúsculas; e as três letras ("dez"). */
export const monthName = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1];
export const monthLow = (k) => monthName(k).toLowerCase();
export const mon3 = (k) => monthLow(k).slice(0, 3);

/** Valor curto, sem "Kz", para rótulos e gráficos: "1,52 M", "446,7 mil". */
export const compact = (v) => formatKzCompact(v).replace('Kz ', '');

/**
 * O início de um cartão com a resposta primeiro: a pergunta (etiqueta pequena), a resposta numa frase
 * e, opcional, uma frase de apoio.
 */
export const ask = (q, a, b = '') => `<p class="card__q">${q}</p><p class="card__a">${a}</p>${b ? `<p class="card__b">${b}</p>` : ''}`;

/** O caminho para o detalhe, no fim do cartão ("Ver todas (11)", "Ver o mês"). */
export const more = (label, attrs) => `<button type="button" class="link-more" ${attrs}>${label}${iconChevronRight}</button>`;

/** O título de um cartão (a pergunta) e, opcional, a linha por baixo. */
export const head = (q, sub = '') => `<div class="card-head card-head--stack"><h2>${q}</h2>${sub ? `<p class="card-head__sub">${sub}</p>` : ''}</div>`;

/**
 * A resposta no fim de um cartão. Um problema leva ícone e cor, nunca só a cor:
 * tone 'warn' (âmbar) ou 'bad' (vermelho); `true` vale como 'bad'.
 */
const TONE = { bad: ' flow__answer--bad', warn: ' flow__answer--warn' };
export const answer = (html, tone = '') => {
  const t = tone === true ? 'bad' : tone || '';
  return `<p class="flow__answer${TONE[t] || ''}">${t === 'bad' ? iconOver : t === 'warn' ? iconAlert : ''}<span>${html}</span></p>`;
};

/**
 * A resposta curta de um mês: quanto sobrou. Uma só frase para todos os ecrãs, no tempo certo:
 * `when` = 'now' (mês a decorrer), 'past' (já acabou) ou 'future' (ainda não começou).
 */
export function monthAnswer(net, kz, when = 'now') {
  if (when === 'future') return net >= 0 ? `Vão sobrar ${kz}.` : `Vão faltar ${kz}.`;
  if (net === 0) return 'Saiu tudo o que entrou.';
  if (net < 0) return `Saiu mais ${kz} do que entrou.`;
  return when === 'past' ? `Sobraram ${kz}.` : `Sobram ${kz}.`;
}
/** Um mês sem movimentos: nunca é "erro", é só o estado (mês novo, passado vazio ou futuro). */
export const monthEmptyText = (when = 'now') => (when === 'future' ? 'Ainda nada registado para este mês.' : when === 'past' ? 'Não registaste nada neste mês.' : 'Ainda nada neste mês.');
