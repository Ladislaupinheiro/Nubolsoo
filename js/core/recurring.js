/* =========================================================
   core/recurring.js — Contas fixas e recorrentes (um só conceito).
   Uma regra tem frequência (mensal/semanal/anual) e um modo:
     • eu confirmo (por omissão): aparece em Recorrentes como Por pagar/receber e só vira movimento num toque;
     • automático (autoPost = true, só se o utilizador o escolher): o movimento é criado sozinho quando a data chega.
   Nada é automático sem ser escolhido: uma regra sem autoPost pede confirmação.
   O estado "pago" deriva do movimento (recurringId + recurringDate);
   ========================================================= */

import { MONTH_NAMES } from './constants.js';
import { daysInMonth, formatKz, localISO, todayISO } from './format.js';
import { STATE, loadState } from './state.js';
import { candidateTx } from './rec-match.js';

export const FREQUENCY_LABELS = { monthly: 'Mensal', weekly: 'Semanal', yearly: 'Anual' };

const pad = (n) => String(n).padStart(2, '0');

export const isAuto = (rule) => rule.autoPost === true;

/** Data (YYYY-MM-DD) da ocorrência nº i (0 = a data de início). Calculada a partir do início, para não acumular desvios (ex.: dia 31). */
export function occurrenceDate(rule, i) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return localISO(new Date(y, m - 1, d + 7 * i));
  const total = (m - 1) + (rule.frequency === 'yearly' ? 12 * i : i);
  const ny = y + Math.floor(total / 12);
  const nm = total % 12;
  const day = Math.min(d, daysInMonth(`${ny}-${pad(nm + 1)}`));
  return `${ny}-${pad(nm + 1)}-${pad(day)}`;
}

/** Todas as datas em que a regra cai no mês `mKey` (0 a 5 datas; semanal pode ter 5). */
function occurrencesInMonth(rule, mKey) {
  const out = [];
  for (let i = 0; i < 6000; i++) {
    const date = occurrenceDate(rule, i);
    const month = date.slice(0, 7);
    if (month > mKey) break;
    if (rule.endDate && date > rule.endDate) break;
    if (month === mKey) out.push(date);
  }
  return out;
}

function occurrenceTx(rule, date) {
  return STATE.transactions.find((t) => t.recurringId === rule.id && t.recurringDate === date) || null;
}

export function isOccurrencePaid(rule, date) {
  return !!occurrenceTx(rule, date);
}

/** Itens do mês: uma linha por ocorrência de cada regra ativa, ordenados por data. */
export function monthItems(mKey) {
  const today = todayISO();
  const items = [];
  STATE.recurring.filter((r) => r.active !== false).forEach((rule) => {
    occurrencesInMonth(rule, mKey).forEach((date) => {
      const paid = isOccurrencePaid(rule, date);
      items.push({ rule, date, paid, auto: isAuto(rule), overdue: !paid && date < today });
    });
  });
  return items.sort((a, b) => a.date.localeCompare(b.date));
}

/* Criar movimentos de recorrentes é sempre um de cada vez: quem vem a seguir já vê o que o anterior criou e não repete. */
let queue = Promise.resolve();
const inTurn = (fn) => {
  const run = queue.then(fn);
  queue = run.catch(() => {});
  return run;
};

/** Marca uma ocorrência como paga/recebida: cria o movimento ligado à regra. */
export const settleOccurrence = (ruleId, date, amount) => inTurn(() => settle(ruleId, date, amount));

async function settle(ruleId, date, amount) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule || isOccurrencePaid(rule, date)) return;
  const sameMonth = date.slice(0, 7) === todayISO().slice(0, 7);
  await DB.put('transactions', {
    id: DB.uid(), type: rule.type, category: rule.category, amount: amount > 0 ? amount : rule.amount,
    description: rule.description || '', date: sameMonth ? todayISO() : date,
    accountId: rule.accountId || STATE.accounts[0].id, recurringId: rule.id, recurringDate: date,
    ...(rule.personId ? { personId: rule.personId } : {}),
    ...(rule.sub ? { sub: rule.sub } : {})
  });
  await loadState();
}

/** Desfaz o pagamento: apaga o movimento ligado. */
export async function unsettleOccurrence(ruleId, date) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule) return;
  const tx = occurrenceTx(rule, date);
  if (tx) await DB.delete('transactions', tx.id);
  await loadState();
}

/**
 * Gera os movimentos das regras automáticas cujas datas já chegaram. Se já registaste esse movimento à mão
 * (candidateTx), liga-o em vez de criar outro. Devolve os movimentos criados.
 */
export const processRecurring = () => inTurn(postDue);

async function postDue() {
  const today = todayISO();
  const created = [];
  const used = new Set();
  let changed = false;
  for (const rule of STATE.recurring) {
    if (rule.active === false || !isAuto(rule)) continue;
    let i = rule.nextIndex || 0;
    const start = i;
    while (i - start < 500) {
      const date = occurrenceDate(rule, i);
      if (date > today || (rule.endDate && date > rule.endDate)) break;
      const mine = !occurrenceTx(rule, date) ? candidateTx(rule, date) : null;
      if (mine && !used.has(mine.id)) {
        used.add(mine.id);
        await DB.put('transactions', { ...mine, recurringId: rule.id, recurringDate: date });
        changed = true;
      } else if (!occurrenceTx(rule, date)) {
        const tx = {
          id: DB.uid(), type: rule.type, category: rule.category, amount: rule.amount,
          description: rule.description || '', date, accountId: rule.accountId,
          recurringId: rule.id, recurringDate: date,
          ...(rule.personId ? { personId: rule.personId } : {}),
          ...(rule.sub ? { sub: rule.sub } : {})
        };
        await DB.put('transactions', tx);
        created.push(tx);
      }
      i++;
    }
    if (i !== start) { await DB.put('recurring', { ...rule, nextIndex: i }); changed = true; }
  }
  if (changed) await loadState();
  return created;
}

/** Frase para avisar o que foi registado sozinho: "Registei Netflix (Kz 7.500)." / "Registei 3 recorrentes automáticas: …". */
export function autoPostedText(created) {
  if (!created.length) return '';
  const name = (t) => t.description || t.category;
  if (created.length === 1) return `Registei ${name(created[0])} (${formatKz(created[0].amount)}), automática.`;
  const names = [...new Set(created.map(name))];
  return `Registei ${created.length} recorrentes automáticas: ${names.slice(0, 3).join(', ')}${names.length > 3 ? '…' : ''}.`;
}

/** Próxima data da regra depois de `after` (null se a regra já acabou). */
export function nextOccurrence(rule, after = todayISO()) {
  const d = occurrenceDate(rule, firstIndexAfter(rule, after));
  return rule.endDate && d > rule.endDate ? null : d;
}

const WEEKDAYS_AT = ['aos domingos', 'às segundas', 'às terças', 'às quartas', 'às quintas', 'às sextas', 'aos sábados'];
/** O ritmo da regra numa frase: "todos os meses, dia 12" / "todas as semanas, às sextas" / "todos os anos, a 5 de março". */
export function ruleRhythm(rule) {
  const [y, m, d] = rule.startDate.split('-').map(Number);
  if (rule.frequency === 'weekly') return `todas as semanas, ${WEEKDAYS_AT[new Date(y, m - 1, d).getDay()]}`;
  if (rule.frequency === 'yearly') return `todos os anos, a ${d} de ${MONTH_NAMES[m - 1].toLowerCase()}`;
  return `todos os meses, dia ${d}`;
}

/** Primeiro índice de ocorrência cuja data é posterior a `date` (para não duplicar lançamentos já gerados ao mudar a regra). */
export function firstIndexAfter(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) <= date) i++;
  return i;
}
