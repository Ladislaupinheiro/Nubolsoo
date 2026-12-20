/* =========================================================
   core/rec-match.js — Liga o previsto (as recorrentes) ao que é registado, para nada contar a dobrar.
     matchOccurrence: ao registar, a ocorrência por marcar que corresponde ao movimento (o mesmo tipo, a mesma
       categoria ou descrição, valor parecido e data perto da prevista).
     candidateTx: ao tocar em "Paguei/Recebi" (ou numa automática), o movimento já registado sem ligação que é dela.
     looksRecurring: ao registar algo sem recorrente, se parece repetir-se (sinais da categoria/subcategoria,
       da descrição ou do histórico) — para o app recomendar torná-lo recorrente.
   Ligar = o movimento fica com recurringId + recurringDate (a ocorrência passa a paga). Desligar volta a pô-la por marcar.
   ========================================================= */

import { shiftMonth } from './format.js';
import { addDays } from './kilapes.js';
import { norm } from './ledger.js';
import { monthItems, unlinked } from './recurring.js';
import { usualAmount } from './rec-insights.js';
import { STATE, loadState } from './state.js';

const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const words = (s) => norm(s).trim().split(/\s+/).filter(Boolean);
/** Até quantos dias antes ou depois da data prevista ainda é a mesma ocorrência. */
const windowDays = (rule) => (rule.frequency === 'weekly' ? 3 : 10);
/** Valor parecido: até ±20 % do habitual (±50 % numa recorrente de valor variável). */
const nearAmount = (rule, amount) => {
  const usual = usualAmount(rule);
  return usual > 0 && Math.abs(amount - usual) <= usual * (rule.variable ? 0.5 : 0.2);
};
const sameDesc = (a, b) => !!a && !!b && norm(a).trim() === norm(b).trim();
const sameFirstWord = (a, b) => { const x = words(a)[0], y = words(b)[0]; return !!x && x.length >= 3 && x === y; };

/** Pontos de semelhança entre um movimento e uma regra (0 = não é dela). Exige a mesma categoria ou descrição. */
function score(rule, t) {
  if (rule.type !== t.type || !(t.amount > 0) || !nearAmount(rule, t.amount)) return 0;
  const cat = rule.category === t.category;
  const desc = sameDesc(rule.description, t.description);
  const word = !desc && sameFirstWord(rule.description, t.description);
  if (!cat && !desc && !word) return 0;
  let s = (cat ? 2 : 0) + (desc ? 3 : word ? 1 : 0);
  if (cat && rule.sub && t.sub) s += rule.sub === t.sub ? 1 : -2;
  return s;
}

/** Ocorrências por marcar à volta de uma data (o mês dela, o anterior e o seguinte). */
function openAround(date) {
  const k = date.slice(0, 7);
  return [shiftMonth(k, -1), k, shiftMonth(k, 1)].flatMap((m) => monthItems(m)).filter((i) => !i.paid);
}

/**
 * A ocorrência por marcar que corresponde a um movimento por registar ({ type, amount, category, sub, description, date }),
 * ou null. Entre várias: a mais parecida e, depois, a de data mais perto.
 */
export function matchOccurrence(t) {
  if (!t || !t.date || (t.type !== 'income' && t.type !== 'expense')) return null;
  let best = null;
  openAround(t.date).forEach((i) => {
    const gap = Math.abs(daysBetween(i.date, t.date));
    if (gap > windowDays(i.rule)) return;
    const s = score(i.rule, t);
    if (s > 0 && (!best || s > best.s || (s === best.s && gap < best.gap))) best = { rule: i.rule, date: i.date, s, gap };
  });
  return best ? { rule: best.rule, date: best.date } : null;
}

/**
 * O movimento já registado, sem ligação, que é desta ocorrência (o mais parecido e de data mais perto), ou null.
 * O que ficou de uma recorrente apagada também serve: apagar e voltar a criar a renda não a conta duas vezes.
 */
export function candidateTx(rule, date) {
  let best = null;
  const rules = new Set(STATE.recurring.map((r) => r.id));
  STATE.transactions.forEach((t) => {
    if (rules.has(t.recurringId) || t.kind === 'adjust' || t.forgiveId || t.offBook) return;
    const gap = Math.abs(daysBetween(date, t.date));
    if (gap > windowDays(rule)) return;
    const s = score(rule, t);
    if (s > 0 && (!best || s > best.s || (s === best.s && gap < best.gap))) best = { t, s, gap };
  });
  return best ? best.t : null;
}

/** Liga um movimento a uma ocorrência (fica paga/recebida). */
export async function linkTx(tx, rule, date) {
  await DB.put('transactions', { ...tx, recurringId: rule.id, recurringDate: date });
  await loadState();
}

/** Desliga um movimento da recorrente: a ocorrência volta a ficar por marcar; o movimento fica. */
export async function unlinkTx(tx) {
  await DB.put('transactions', unlinked(tx));
  await loadState();
}

/* ----------------------- Parece repetir-se? ----------------------- */
/** Subcategorias e palavras que quase sempre se repetem todos os meses. */
// Já em minúsculas e sem acentos (comparam-se com norm); sem chamar norm aqui: os módulos carregam em ciclo.
const RECURRING_SUBS = new Set(['renda', 'agua', 'luz', 'electricidade', 'internet', 'internet fixa', 'gas', 'propinas', 'assinaturas', 'assinaturas e servicos digitais']);
const RECURRING_WORDS = ['salario', 'renda', 'propina', 'mensalidade', 'condominio', 'internet', 'netflix', 'ginasio', 'seguro', 'avenca'];

/**
 * Se um movimento sem recorrente parece repetir-se todos os meses: o sinal (category | word | history) e o dia,
 * ou null. Fica de fora o que já tem recorrente com a mesma descrição.
 */
export function looksRecurring(t) {
  if (!t || !(t.amount > 0) || (t.type !== 'income' && t.type !== 'expense') || !t.date) return null;
  const desc = norm(t.description || '').trim();
  if (desc && STATE.recurring.some((r) => r.type === t.type && norm(r.description).trim() === desc)) return null;
  const day = Number(t.date.slice(8, 10));
  if (t.type === 'income' && norm(t.category) === norm('Salário')) return { signal: 'category', day };
  if (t.sub && RECURRING_SUBS.has(norm(t.sub))) return { signal: 'category', day };
  if (desc && RECURRING_WORDS.some((w) => words(desc).some((x) => x.startsWith(w)))) return { signal: 'word', day };
  // O mesmo, com valor parecido, há cerca de um mês.
  if (desc) {
    const monthAgo = addDays(t.date, -30);
    const hit = STATE.transactions.find((x) => x.type === t.type && x.id !== t.id && norm(x.description).trim() === desc
      && Math.abs(daysBetween(x.date, monthAgo)) <= 7 && Math.abs(x.amount - t.amount) <= t.amount * 0.2);
    if (hit) return { signal: 'history', day };
  }
  return null;
}

