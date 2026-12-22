/* =========================================================
   core/people.js — Pessoas: kilapes (core/kilapes.js) + apoio (dinheiro dado, sem volta).
   O apoio é uma despesa normal na categoria "Apoio a pessoas", ligada à pessoa por personId.
   `offBook` marca o apoio de antes de usar a app: conta no histórico e nos totais, não no saldo das contas.
   ========================================================= */

import { SUPPORT_CAT } from './constants.js';
import { daysBetween, monthLow, shortDate, todayISO } from './dates.js';
import { formatKz } from './format.js';
import { uid } from './ids.js';
import {
  entriesFor, isLoan, kilapeTotals, KIND_SIGN, loanPunctuality, loansFor, paymentInstallmentText, personBalance, personDue
} from './kilapes.js';
import { fromState } from './memo.js';
import { r2 } from './num.js';
import { STATE } from './state.js';
import { bornAt, isSpend } from './tx.js';

const TITLES = /^(sr|sra|srª|dr|dra|drª|eng|prof|dona|dom|tio|tia|mano|mana|mamã|mama|papá|papa|avó|avô|kota|madrinha|padrinho)\.?$/i;

/** Nome curto para frases: primeiro nome, ou título + nome. */
export function shortName(name) {
  const parts = (name || '').trim().split(/\s+/);
  return parts.length > 1 && TITLES.test(parts[0]) ? parts[0] + ' ' + parts[1] : parts[0];
}

/** Iniciais do avatar: "Sr. Kiala" → SK, "Paulo (mano)" → P. */
export function initials(name) {
  const words = (name || '').trim().split(/\s+/).filter((w) => /^\p{L}/u.test(w));
  return (words.slice(0, 2).map((w) => w.charAt(0)).join('') || '?').toUpperCase();
}

/** Cor fixa de cada pessoa (c1–c8), tirada do id: não muda quando a lista muda. */
export function personColor(person) {
  let h = 0;
  for (const ch of String(person.id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return 'c' + (1 + (h % 8));
}

export function personById(id) { return STATE.people.find((p) => p.id === id) || null; }

/* ----------------------- Datas em palavras ----------------------- */
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const weekday = (iso) => WEEKDAYS[new Date(iso + 'T00:00:00').getDay()];

/** "hoje", "amanhã", "na sexta", "no sábado", "a 18 dez". */
export function whenText(iso, today = todayISO()) {
  const d = daysBetween(today, iso);
  if (d === 0) return 'hoje';
  if (d === 1) return 'amanhã';
  if (d > 1 && d < 7) { const w = weekday(iso); return (w === 'sábado' || w === 'domingo' ? 'no ' : 'na ') + w; }
  return 'a ' + shortDate(iso);
}

/** "hoje", "ontem", "há 3 dias", "a 2 dez", "em outubro", "em outubro de 2025". */
export function agoText(iso, today = todayISO()) {
  const d = daysBetween(iso, today);
  if (d <= 0) return 'hoje';
  if (d === 1) return 'ontem';
  if (d < 7) return `há ${d} dias`;
  if (d <= 30) return 'a ' + shortDate(iso);
  return `em ${monthLow(iso)}${iso.slice(0, 4) !== today.slice(0, 4) ? ' de ' + iso.slice(0, 4) : ''}`;
}

/** "sexta, 18 dez". */
export const longDate = (iso) => `${weekday(iso)}, ${shortDate(iso)}`;
/** "10 de novembro". */
export const dayMonth = (iso) => `${Number(iso.slice(8, 10))} de ${monthLow(iso)}`;

/* ----------------------- Apoio ----------------------- */
const isSupport = (t) => t.type === 'expense' && t.category === SUPPORT_CAT;
export const currentYear = () => todayISO().slice(0, 4);

const allSupport = fromState(['transactions'], () => STATE.transactions.filter(isSupport));
/** Movimentos de apoio (de uma pessoa, se indicada), do mais recente para o mais antigo. */
export function supportTx(personId) {
  return allSupport().filter((t) => personId === undefined || t.personId === personId);
}

/** O apoio que conta nos totais: sem o de um kilape perdoado (esse dinheiro já saiu quando emprestaste). */
const countedSupport = (personId) => supportTx(personId).filter((t) => !t.forgiveId);

/** Um apoio a alguém que conheces (com ficha em Pessoas). */
const isKnown = (t) => !!(t.personId && personById(t.personId));

/** Apoio do ano: total, pessoas apoiadas, conhecidas vs. que não conheces, e o peso nos gastos do ano (pela regra única, isSpend). */
export function supportYear(year = currentYear()) {
  const txs = countedSupport().filter((t) => t.date.startsWith(year));
  const total = txs.reduce((s, t) => s + t.amount, 0);
  const spent = STATE.transactions.filter((t) => isSpend(t) && t.date.startsWith(year)).reduce((s, t) => s + t.amount, 0);
  const people = new Set(txs.filter(isKnown).map((t) => t.personId)).size;
  // Pessoas que não conheces: o apoio sem pessoa (ou de uma pessoa que já apagaste). Conta, mas à parte.
  const unknown = txs.filter((t) => !isKnown(t)).reduce((s, t) => s + t.amount, 0);
  // O de antes do app conta no que apoiaste, mas não saiu das tuas contas: fica fora do peso nas saídas.
  const fromAccounts = txs.filter(isSpend).reduce((s, t) => s + t.amount, 0);
  return { total, people, known: total - unknown, unknown, pct: spent > 0 ? (fromAccounts / spent) * 100 : 0, count: txs.length };
}

/** Apoio por mês do ano (12 valores; os meses que ainda não chegaram ficam a 0). */
export function supportByMonth(year = currentYear()) {
  const out = Array(12).fill(0);
  countedSupport().forEach((t) => { if (t.date.startsWith(year)) out[Number(t.date.slice(5, 7)) - 1] += t.amount; });
  return out;
}

/** A quem foi o apoio de um mês (até `today`): as pessoas que conheces, por valor, e por fim as que não conheces. */
export function supportByPerson(mKey, today) {
  const by = new Map();
  countedSupport().filter((t) => t.date.startsWith(mKey) && (!today || t.date <= today)).forEach((t) => {
    const k = isKnown(t) ? t.personId : '';
    const r = by.get(k) || { id: k, value: 0, count: 0 };
    r.value += t.amount;
    r.count += 1;
    by.set(k, r);
  });
  const known = [...by.values()].filter((r) => r.id).map((r) => ({ ...r, name: personById(r.id).name })).sort((a, b) => b.value - a.value);
  const unknown = by.get('');
  return unknown ? [...known, { ...unknown, name: 'Pessoas que não conheço', unknown: true }] : known;
}

/** Quem mais apoiaste no ano: as `n` primeiras pessoas, o resto junto ("Outras 2 pessoas") e, à parte, as que não conheces. */
export function topSupported(year = currentYear(), n = 4) {
  const by = new Map();
  countedSupport().filter((t) => t.date.startsWith(year)).forEach((t) => {
    const k = isKnown(t) ? t.personId : '';
    by.set(k, (by.get(k) || 0) + t.amount);
  });
  const named = [...by.entries()].filter(([k]) => k).sort((a, b) => b[1] - a[1]);
  const rows = named.slice(0, n).map(([id, value]) => ({ person: personById(id), name: personById(id).name, value }));
  const rest = named.slice(n);
  const restValue = rest.reduce((s, [, v]) => s + v, 0);
  if (restValue > 0) rows.push({ person: null, name: `Outras ${rest.length} ${rest.length === 1 ? 'pessoa' : 'pessoas'}`, value: restValue, other: true });
  if (by.get('') > 0) rows.push({ person: null, name: 'Pessoas que não conheço', value: by.get(''), other: true, unknown: true });
  return rows;
}

/** Apoio a uma pessoa: total do ano, vezes no ano e total de sempre. */
export function personSupport(personId, year = currentYear()) {
  const all = countedSupport(personId);
  const inYear = all.filter((t) => t.date.startsWith(year));
  return {
    year: inYear.reduce((s, t) => s + t.amount, 0), yearCount: inYear.length,
    total: all.reduce((s, t) => s + t.amount, 0), last: all[0] || null
  };
}

/** Regra recorrente de apoio ativa com a pessoa ("Apoio todos os meses · dia 5"). */
function supportRule(personId) {
  return STATE.recurring.find((r) => r.personId === personId && r.active !== false) || null;
}

/* ----------------------- Lista ----------------------- */
/**
 * Uma linha por pessoa: { person, balance, due, support, rule, group, rank }.
 * Ordem: atrasos → prazos mais próximos → em aberto sem prazo → apoio (mais recente primeiro) → quites.
 */
export function peopleRows(filter = 'todos') {
  const today = todayISO();
  const rows = STATE.people.map((person) => {
    const balance = personBalance(person.id);
    const due = balance !== 0 ? personDue(person.id) : null;
    const support = personSupport(person.id);
    const rule = supportRule(person.id);
    const hasSupport = support.total > 0 || !!rule;
    let rank;
    if (balance !== 0) rank = due ? (due.days < 0 ? -1e6 + due.days : due.days) : 1e5;
    else if (hasSupport) rank = 2e5 + daysBetween(support.last ? support.last.date : today, today);
    else rank = 3e5;
    return { person, balance, due, support, rule, kilape: balance !== 0, apoio: hasSupport, rank };
  });
  return rows
    .filter((r) => filter === 'todos' || (filter === 'kilapes' ? r.kilape : r.apoio))
    .sort((a, b) => a.rank - b.rank || a.person.name.localeCompare(b.person.name, 'pt'));
}

export function peopleCounts() {
  const rows = peopleRows();
  return { todos: rows.length, kilapes: rows.filter((r) => r.kilape).length, apoio: rows.filter((r) => r.apoio).length };
}

/** Pessoas com kilape em aberto e prazo, os atrasos primeiro (para o Início). */
export function duePeople(withinDays = 7) {
  return STATE.people
    .map((person) => ({ person, balance: personBalance(person.id), due: personDue(person.id) }))
    .filter((x) => x.balance !== 0 && x.due && x.due.days <= withinDays)
    .sort((a, b) => a.due.days - b.due.days);
}

/** Resumo do topo: quanto devem, quanto deves, quantas pessoas, e os atrasados. */
export function peopleSummary() {
  const { toMe, byMe } = kilapeTotals();
  const open = STATE.people.map((p) => ({ person: p, balance: personBalance(p.id) })).filter((x) => x.balance !== 0);
  const late = open.map((x) => ({ ...x, due: personDue(x.person.id) })).filter((x) => x.due && x.due.days < 0)
    .sort((a, b) => a.due.days - b.due.days);
  return {
    toMe, byMe, late,
    nToMe: open.filter((x) => x.balance > 0).length,
    nByMe: open.filter((x) => x.balance < 0).length
  };
}

/** Quando ficaram quites pela última vez (data do lançamento que zerou o saldo), ou null. */
export function settledSince(personId) {
  let run = 0, when = null;
  entriesFor(personId).forEach((k) => {
    run = r2(run + KIND_SIGN[k.kind] * k.amount);
    if (run === 0) when = k.date;
  });
  return run === 0 ? when : null;
}

/** Desde quando há registos com a pessoa (kilapes ou apoio). */
export function firstRecord(personId) {
  const dates = [...entriesFor(personId).map((k) => k.date), ...supportTx(personId).map((t) => t.date)];
  return dates.length ? dates.sort()[0] : null;
}

/* ----------------------- Página da pessoa ----------------------- */
/** "às sextas" / "todos os meses, dia 14". */
export function planRhythm(plan) {
  if (plan.every === 'month') return `todos os meses, dia ${Number(plan.first.slice(8, 10))}`;
  const w = weekday(plan.first);
  return `${w === 'sábado' || w === 'domingo' ? 'aos' : 'às'} ${w}s`;
}

/** Termos de um empréstimo numa frase curta: "12 prestações de Kz 5.000, às sextas." / "Para devolver até 28 dez." */
export function termsText(entry) {
  if (entry.plan && entry.plan.amount > 0) {
    const n = Math.ceil(entry.amount / entry.plan.amount - 1e-9);
    return `${n} ${n === 1 ? 'prestação' : 'prestações'} de ${formatKz(entry.plan.amount)}, ${planRhythm(entry.plan)}.`;
  }
  if (entry.due) return `Para devolver até ${shortDate(entry.due)}.`;
  return '';
}

/**
 * Conversa com a pessoa, do mais antigo para o mais recente: kilapes, apoio e lembretes.
 * Cada item: { type: 'entry'|'support'|'reminder'|'settled', side: 'me'|'them'|'mid', date, ... }.
 */
export function personTimeline(personId) {
  const p = personById(personId);
  const first = p ? shortName(p.name) : '';
  const loans = loansFor(personId);
  const payInfo = new Map();
  loans.forEach((l) => l.payments.forEach((pay) => {
    const txt = paymentInstallmentText(l, pay);
    if (txt && !payInfo.has(pay.entry.id)) payInfo.set(pay.entry.id, txt);
  }));
  const items = [];
  let run = 0;
  entriesFor(personId).forEach((k) => {
    run = r2(run + KIND_SIGN[k.kind] * k.amount);
    const lines = [];
    if (k.note) lines.push(k.note + (/[.!?]$/.test(k.note) ? '' : '.'));
    if (isLoan(k)) { const t = termsText(k); if (t) lines.push(t); }
    if (payInfo.has(k.id)) lines.push(payInfo.get(k.id));
    if (k.kind === 'forgive') lines.push('Passou a apoio.');
    const title = {
      lend: 'Emprestaste', borrow: `${first} emprestou-te`, receive: `${first} pagou`, pay: 'Pagaste', forgive: 'Perdoaste'
    }[k.kind];
    items.push({
      type: 'entry', id: k.id, kind: k.kind, date: k.date, sort: k.date + bornAt(k), amount: k.amount, title,
      text: lines.join(' '), side: k.kind === 'borrow' || k.kind === 'receive' ? 'them' : 'me', settledAfter: run === 0
    });
  });
  supportTx(personId).filter((t) => !t.forgiveId).forEach((t) => {
    items.push({
      type: 'support', id: t.id, date: t.date, sort: t.date + bornAt(t), amount: t.amount, title: 'Apoiaste',
      text: `${t.description ? t.description + '. ' : ''}Não é para devolver.${t.offBook ? ' Antes do app.' : ''}`, side: 'me'
    });
  });
  (p && p.reminders ? p.reminders : []).forEach((d) => items.push({ type: 'reminder', date: d, sort: d + 'zz', side: 'mid' }));
  return items.sort((a, b) => a.sort.localeCompare(b.sort));
}

/** Factos do histórico ("Como costuma correr?"): só o que pode ser contado. */
export function personStats(personId) {
  const loans = loansFor(personId).filter((l) => l.entry.kind === 'lend');
  if (!loans.length) return null;
  const lent = loans.reduce((s, l) => s + l.amount, 0);
  const back = loans.reduce((s, l) => s + l.paid - l.forgiven, 0);
  const settled = loans.filter((l) => l.settledOn && !l.forgiven);
  const avgDays = settled.length ? Math.round(settled.reduce((s, l) => s + daysBetween(l.entry.date, l.settledOn), 0) / settled.length) : null;
  const agreed = settled.filter((l) => l.entry.due);
  const avgAgreed = agreed.length ? Math.round(agreed.reduce((s, l) => s + daysBetween(l.entry.date, l.entry.due), 0) / agreed.length) : null;
  let onTime = 0, due = 0;
  loans.forEach((l) => { const x = loanPunctuality(l); onTime += x.onTime; due += x.due; });
  const late = loans.filter((l) => l.status === 'late');
  return {
    lent, count: loans.length, since: loans[0].entry.date.slice(0, 4), back,
    open: loans.reduce((s, l) => s + l.remaining, 0), late: late.length,
    avgDays, avgAgreed, onTime, due
  };
}

/* ----------------------- Mensagens ----------------------- */
/** Lançamentos desde a última vez que ficaram quites (o que explica o saldo de agora). */
function openEntries(personId) {
  const all = entriesFor(personId);
  let run = 0, start = 0;
  all.forEach((k, i) => { run = r2(run + KIND_SIGN[k.kind] * k.amount); if (run === 0) start = i + 1; });
  return all.slice(start);
}

const STATEMENT_LABEL = { lend: 'Emprestei', borrow: 'Emprestaste-me', receive: 'Pagaste', pay: 'Paguei', forgive: 'Perdoei' };

/** Linhas do extrato: [{ date, label, amount }] e o que falta. */
export function statementLines(personId) {
  const lines = openEntries(personId).map((k) => ({
    date: k.date, label: STATEMENT_LABEL[k.kind] + (k.note ? ` (${k.note})` : ''), amount: k.amount, kind: k.kind
  }));
  return { lines, balance: personBalance(personId) };
}

/** Texto do lembrete, no tom escolhido (gentil ou direto). */
export function reminderText(person, tone = 'gentle') {
  const first = shortName(person.name);
  const bal = personBalance(person.id);
  const due = personDue(person.id, 'lend');
  const plan = due && due.plan;
  if (bal <= 0) return `Olá, ${first}!`;
  const what = plan ? `da prestação de ${formatKz(due.plan.nextAmount)} do kilape` : `do kilape de ${formatKz(bal)}`;
  const when = due ? `, que tínhamos combinado para ${dayMonth(due.nextDate)}` : '';
  if (tone === 'direct') {
    const late = due && due.days < 0 ? ` Já passou do prazo (${dayMonth(due.nextDate)}).` : due ? ` Combinámos para ${dayMonth(due.nextDate)}.` : '';
    return `Olá, ${first}. Falta pagar ${plan ? `a prestação de ${formatKz(due.plan.nextAmount)}` : formatKz(bal)} do kilape.${late} Consegues tratar disso esta semana? Agradeço.`;
  }
  return `Olá, ${first}! Espero que esteja tudo bem por aí. Só a lembrar ${what}${when}. Quando der, avisa-me. Agradeço!`;
}

/** Extrato em texto simples (para WhatsApp ou copiar). */
export function statementText(person) {
  const { lines, balance } = statementLines(person.id);
  const body = lines.map((l) => `${shortDate(l.date)} · ${l.label}: ${formatKz(l.amount)}`).join('\n');
  const end = balance > 0 ? `Falta: ${formatKz(balance)}` : balance < 0 ? `Devo-te: ${formatKz(-balance)}` : 'Estamos quites.';
  return `Extrato\n${body}${body ? '\n' : ''}${end}`;
}

/** Link do WhatsApp com a mensagem; sem número, abre o WhatsApp para escolher o contacto. */
export function whatsappUrl(person, text) {
  let digits = (person.phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (/^9\d{8}$/.test(digits)) digits = '244' + digits; // número angolano sem indicativo
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/** Último lembrete e se houve pagamento desde então. */
export function lastReminder(person) {
  const r = (person.reminders || []).slice().sort().pop();
  if (!r) return null;
  const paidSince = entriesFor(person.id).some((k) => (k.kind === 'receive' || k.kind === 'forgive') && k.date >= r);
  return { date: r, days: daysBetween(r, todayISO()), paidSince };
}

/** Pessoas pela atividade mais recente (kilapes ou apoio). */
export function peopleByRecent() {
  const last = new Map();
  STATE.kilapes.forEach((k) => { if ((last.get(k.personId) || '') < k.date) last.set(k.personId, k.date); });
  supportTx().forEach((t) => { if (t.personId && (last.get(t.personId) || '') < t.date) last.set(t.personId, t.date); });
  return [...STATE.people].sort((a, b) => (last.get(b.id) || '').localeCompare(last.get(a.id) || '') || a.name.localeCompare(b.name, 'pt'));
}

export const newPersonRecord = (name) => ({ id: uid(), name, phone: '', note: '', photo: null, relation: '', reminders: [], createdAt: todayISO() });
