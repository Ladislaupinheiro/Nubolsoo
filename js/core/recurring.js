/* =========================================================
   core/recurring.js — Contas fixas e recorrentes (um só conceito).
   Uma regra tem frequência (mensal/semanal/anual) e um modo:
     • automático (autoPost ≠ false): o movimento é criado sozinho quando a data chega (salário, assinaturas);
     • eu confirmo (autoPost = false): aparece em "Contas" como Por pagar/receber e só vira movimento num toque.
   O estado "pago" deriva do movimento (recurringId + recurringDate); `paidMonths` é só legado.
   ========================================================= */

import { daysInMonth, localISO, todayISO } from './format.js';
import { STATE, loadState } from './state.js';

export const FREQUENCY_LABELS = { monthly: 'Mensal', weekly: 'Semanal', yearly: 'Anual' };

const pad = (n) => String(n).padStart(2, '0');

export const isAuto = (rule) => rule.autoPost !== false;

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

/** Próxima data ainda por gerar, ou null se a regra terminou. */
export function nextOccurrence(rule) {
  const date = occurrenceDate(rule, rule.nextIndex || 0);
  return rule.endDate && date > rule.endDate ? null : date;
}

/** Todas as datas em que a regra cai no mês `mKey` (0 a 5 datas; semanal pode ter 5). */
export function occurrencesInMonth(rule, mKey) {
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

export function occurrenceTx(rule, date) {
  return STATE.transactions.find((t) => t.recurringId === rule.id && t.recurringDate === date) || null;
}

export function isOccurrencePaid(rule, date) {
  return !!occurrenceTx(rule, date) || (rule.paidMonths || []).includes(date.slice(0, 7));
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

/** Marca uma ocorrência como paga/recebida: cria o movimento ligado à regra. */
export async function settleOccurrence(ruleId, date) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule || isOccurrencePaid(rule, date)) return;
  const sameMonth = date.slice(0, 7) === todayISO().slice(0, 7);
  await DB.put('transactions', {
    id: DB.uid(), type: rule.type, category: rule.category, amount: rule.amount,
    description: rule.description || '', date: sameMonth ? todayISO() : date,
    accountId: rule.accountId || STATE.accounts[0].id, recurringId: rule.id, recurringDate: date
  });
  await loadState();
}

/** Desfaz o pagamento: apaga o movimento ligado (e o marcador legado). */
export async function unsettleOccurrence(ruleId, date) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule) return;
  const tx = occurrenceTx(rule, date);
  if (tx) await DB.delete('transactions', tx.id);
  if ((rule.paidMonths || []).includes(date.slice(0, 7))) {
    await DB.put('recurring', { ...rule, paidMonths: rule.paidMonths.filter((m) => m !== date.slice(0, 7)) });
  }
  await loadState();
}

/** Gera os movimentos das regras automáticas cujas datas já chegaram. Devolve quantos criou. */
export async function processRecurring() {
  const today = todayISO();
  let created = 0, changed = false;
  for (const rule of STATE.recurring) {
    if (rule.active === false || !isAuto(rule)) continue;
    let i = rule.nextIndex || 0;
    const start = i;
    while (i - start < 500) {
      const date = occurrenceDate(rule, i);
      if (date > today || (rule.endDate && date > rule.endDate)) break;
      if (!occurrenceTx(rule, date)) {
        await DB.put('transactions', {
          id: DB.uid(), type: rule.type, category: rule.category, amount: rule.amount,
          description: rule.description || '', date, accountId: rule.accountId,
          recurringId: rule.id, recurringDate: date
        });
        created++;
      }
      i++;
    }
    if (i !== start) { await DB.put('recurring', { ...rule, nextIndex: i }); changed = true; }
  }
  if (changed) await loadState();
  return created;
}

/** Primeiro índice de ocorrência cuja data é posterior a `date` (para não duplicar lançamentos já gerados ao mudar a regra). */
export function firstIndexAfter(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) <= date) i++;
  return i;
}
