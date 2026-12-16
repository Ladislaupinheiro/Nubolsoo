/* =========================================================
   core/recurring.js — Contas fixas e recorrentes (um só conceito).
   Uma regra tem frequência (mensal/semanal/anual) e um modo:
     • eu confirmo (por omissão): aparece em Recorrentes como Por pagar/receber e só vira movimento num toque;
     • automático (autoPost = true, só se o utilizador o escolher): o movimento é criado sozinho quando a data chega.
   Nada é automático sem ser escolhido: uma regra sem autoPost pede confirmação.
   O estado "pago" deriva do movimento (recurringId + recurringDate). Uma vez que não vai acontecer ("Esta vez não",
   ou os dias em pausa) fica em `skipped`: não aparece nem conta em lado nenhum.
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

const isPaid = (rule, date) => !!occurrenceTx(rule, date);
export const isSkipped = (rule, date) => (rule.skipped || []).includes(date);

/** Itens do mês: uma linha por ocorrência de cada regra ativa (sem as que não vão acontecer), ordenados por data. */
export function monthItems(mKey) {
  const today = todayISO();
  const items = [];
  STATE.recurring.filter((r) => r.active !== false).forEach((rule) => {
    occurrencesInMonth(rule, mKey).forEach((date) => {
      const paid = isPaid(rule, date);
      if (!paid && isSkipped(rule, date)) return;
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

/** Marca uma ocorrência como paga/recebida: cria o movimento ligado à regra, no dia `on` em que aconteceu (por omissão, o de settlePlan). */
export const settleOccurrence = (ruleId, date, amount, ops, on) => inTurn(() => settle(ruleId, date, amount, ops, on));

/**
 * O dia e a conta propostos para uma ocorrência marcada agora: a data prevista, se já passou (o salário de dia 1 marcado
 * a 16 entrou a 1, e os saldos de lá para cá contam com ele); senão, hoje.
 */
export const settlePlan = (rule, date) => ({
  date: date < todayISO() ? date : todayISO(),
  accountId: rule.accountId || STATE.accounts[0].id
});

/** O movimento de uma ocorrência. `byRule`: foi a recorrente que o criou, e por isso desfazer pode apagá-lo. */
const txOf = (rule, occurrence, { date, accountId, amount }) => ({
  id: DB.uid(), type: rule.type, category: rule.category, amount, description: rule.description || '', date, accountId,
  recurringId: rule.id, recurringDate: occurrence, byRule: true,
  ...(rule.personId ? { personId: rule.personId } : {}),
  ...(rule.sub ? { sub: rule.sub } : {})
});

async function settle(ruleId, date, amount, ops = [], on = '') {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule || isPaid(rule, date)) return;
  const plan = settlePlan(rule, date);
  await DB.batch([...ops, ['put', 'transactions', txOf(rule, date, { ...plan, date: on || plan.date, amount: amount > 0 ? amount : rule.amount })]]);
  await loadState();
}

/**
 * Desfaz o pagamento. Só apaga o movimento se foi a recorrente a criá-lo; um que escreveste tu fica, e só se desliga.
 * Devolve o movimento como estava (null se não havia), para dar para voltar atrás.
 */
export const unsettleOccurrence = (ruleId, date, ops = []) => inTurn(async () => {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  const tx = rule && occurrenceTx(rule, date);
  if (!tx) return null;
  await DB.batch([...ops, tx.byRule ? ['delete', 'transactions', tx.id] : ['put', 'transactions', unlinked(tx)]]);
  await loadState();
  return tx;
});

/** O movimento de uma ocorrência, se já estiver marcada. */
export const paidTx = (ruleId, date) => STATE.transactions.find((t) => t.recurringId === ruleId && t.recurringDate === date) || null;

/** O mesmo movimento, sem recorrente. */
export function unlinked(tx) {
  const rest = { ...tx };
  delete rest.recurringId;
  delete rest.recurringDate;
  delete rest.byRule;
  return rest;
}

/**
 * Gera os movimentos das regras automáticas cujas datas já chegaram. Se já registaste esse movimento à mão
 * (candidateTx), liga-o em vez de criar outro. Devolve os movimentos criados.
 */
export const processRecurring = () => inTurn(postDue);

async function postDue() {
  const today = todayISO();
  const created = [], ops = [];
  const used = new Set();
  for (const rule of STATE.recurring) {
    if (rule.active === false || !isAuto(rule)) continue;
    let i = rule.nextIndex || 0;
    const start = i;
    while (i - start < 500) {
      const date = occurrenceDate(rule, i);
      if (date > today || (rule.endDate && date > rule.endDate)) break;
      i++;
      if (isPaid(rule, date) || isSkipped(rule, date)) continue;
      const mine = candidateTx(rule, date);
      if (mine && !used.has(mine.id)) {
        used.add(mine.id);
        ops.push(['put', 'transactions', { ...mine, recurringId: rule.id, recurringDate: date }]);
      } else {
        const tx = txOf(rule, date, { date, accountId: rule.accountId || STATE.accounts[0].id, amount: rule.amount });
        ops.push(['put', 'transactions', tx]);
        created.push(tx);
      }
    }
    if (i !== start) ops.push(['put', 'recurring', { ...rule, nextIndex: i }]);
  }
  // O movimento e o avanço da regra gravam-se juntos: nunca fica um sem o outro (e nada se repete).
  if (ops.length) { await DB.batch(ops); await loadState(); }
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

/* ----------------------- Esta vez não, pausar e retomar ----------------------- */

/** Uma vez que não vai acontecer deixa de aparecer e de contar (`skip` = false volta a pô-la). */
export async function skipOccurrence(ruleId, date, skip = true) {
  const rule = STATE.recurring.find((r) => r.id === ruleId);
  if (!rule) return;
  const others = (rule.skipped || []).filter((d) => d !== date);
  await DB.put('recurring', { ...rule, skipped: skip ? [...others, date] : others });
  await loadState();
}

/** A regra em pausa, a partir de hoje. */
export const paused = (rule, today = todayISO()) => ({ ...rule, active: false, pausedAt: today });

/** A regra retomada: os dias em pausa não ficam em atraso, e uma automática só volta a registar a partir de hoje. */
export function resumed(rule, today = todayISO()) {
  const { pausedAt, ...rest } = rule;
  const next = { ...rest, active: true, nextIndex: firstIndexFrom(rule, today) };
  if (!pausedAt) return next;
  const off = [];
  for (let i = firstIndexFrom(rule, pausedAt); i < next.nextIndex; i++) off.push(occurrenceDate(rule, i));
  return { ...next, skipped: [...new Set([...(rule.skipped || []), ...off])] };
}

/* ----------------------- Mudar o dia ou o ritmo ----------------------- */

/** A vez da regra nova que corresponde a uma data da antiga: o mesmo mês (ou ano), a mesma semana; ou null. */
function sameTurn(rule, date, sameFreq) {
  const after = firstIndexFrom(rule, date);
  const gap = (d) => Math.abs(Date.parse(d) - Date.parse(date)) / 864e5;
  const fits = (d) => (rule.frequency === 'monthly' ? d.slice(0, 7) === date.slice(0, 7)
    : rule.frequency === 'yearly' && sameFreq ? d.slice(0, 4) === date.slice(0, 4)
      : gap(d) <= (rule.frequency === 'weekly' ? 3 : 10));
  return [after - 1, after].filter((i) => i >= 0).map((i) => occurrenceDate(rule, i)).filter(fits).sort((a, b) => gap(a) - gap(b))[0] || null;
}

/**
 * Depois de mudar o dia ou o ritmo: o que já estava pago continua pago, na data nova do mesmo período.
 * Devolve { ops, skipped }: as gravações dos movimentos e as vezes que não contam, já nas datas novas.
 */
export function movedDates(old, rule) {
  const same = old.frequency === rule.frequency;
  const taken = new Set(), ops = [];
  STATE.transactions.filter((t) => t.recurringId === old.id).sort((a, b) => b.recurringDate.localeCompare(a.recurringDate)).forEach((t) => {
    const to = sameTurn(rule, t.recurringDate, same);
    const date = to && !taken.has(to) ? to : t.recurringDate;
    taken.add(date);
    if (date !== t.recurringDate) ops.push(['put', 'transactions', { ...t, recurringDate: date }]);
  });
  const skipped = [...new Set((old.skipped || []).map((d) => sameTurn(rule, d, same)).filter((d) => d && !taken.has(d)))];
  return { ops, skipped };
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

/** Índice da primeira ocorrência depois de `date`. */
function firstIndexAfter(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) <= date) i++;
  return i;
}

/** Índice da primeira ocorrência a partir de `date` (contando com esse dia). */
export function firstIndexFrom(rule, date) {
  let i = 0;
  while (i < 5000 && occurrenceDate(rule, i) < date) i++;
  return i;
}
