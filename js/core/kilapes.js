/* =========================================================
   core/kilapes.js — Kilapes: o dinheiro que vai e volta entre ti e cada pessoa (store 'kilapes').
   Lançamentos:
     lend    — emprestei            → a pessoa passa a dever-me mais
     borrow  — pedi emprestado      → passo a dever mais
     receive — recebi               → deve-me menos
     pay     — paguei               → devo menos
     forgive — perdoei o resto      → deixa de me dever; o valor passa a apoio (movimento de despesa ligado: txId)
   Cada empréstimo (lend/borrow) tem o seu prazo: `due` (de uma vez, até uma data), `plan` (prestações:
   { amount, every: 'week'|'month', first }) ou nenhum. Os acertos abatem primeiro o empréstimo mais antigo; o que
   for pago a mais fica guardado e abate o próximo. Quando o saldo chega a 0, fecham todos, dos dois lados.
   Saldo > 0: a pessoa deve-me.  Saldo < 0: eu devo à pessoa.  0: quites.
   ========================================================= */

import { localISO, shortDate, todayISO } from './format.js';
import { STATE } from './state.js';

export const KIND_SIGN = { lend: 1, pay: 1, borrow: -1, receive: -1, forgive: -1 };
/** Que empréstimos cada acerto abate. */
const SETTLES = { receive: 'lend', forgive: 'lend', pay: 'borrow' };
export const isLoan = (k) => k.kind === 'lend' || k.kind === 'borrow';

const r2 = (v) => Math.round(v * 100) / 100;
const byDate = (a, b) => (a.date + (a.createdAt || '')).localeCompare(b.date + (b.createdAt || ''));

/** Lançamentos de uma pessoa, do mais antigo para o mais recente (`extra`: lançamentos ainda por gravar, para pré-visualizar). */
export function entriesFor(personId, extra = []) {
  return [...STATE.kilapes, ...extra].filter((k) => k.personId === personId).sort(byDate);
}

/** Saldo com a pessoa (> 0 deve-me, < 0 devo). */
export function personBalance(personId) {
  return r2(STATE.kilapes.reduce((s, k) => (k.personId === personId ? s + KIND_SIGN[k.kind] * k.amount : s), 0));
}

/** Totais em aberto: quanto me devem e quanto devo (somando pessoa a pessoa). */
export function kilapeTotals() {
  let toMe = 0, byMe = 0;
  STATE.people.forEach((p) => { const b = personBalance(p.id); if (b > 0) toMe += b; else byMe -= b; });
  return { toMe: r2(toMe), byMe: r2(byMe) };
}

/** Efeito dos kilapes no saldo das contas: emprestar/pagar tira dinheiro, pedir/receber põe.
 *  Perdoar põe na conta o que o movimento de apoio ligado tira: o saldo fica igual. */
export function kilapeCash(accountId, untilISO) {
  return STATE.kilapes.reduce((s, k) => {
    if (!k.accountId || (accountId && k.accountId !== accountId) || (untilISO && k.date > untilISO)) return s;
    return s - KIND_SIGN[k.kind] * k.amount;
  }, 0);
}

/* ----------------------- Datas ----------------------- */
export const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 864e5);
export const addDays = (iso, n) => { const d = new Date(iso + 'T00:00:00'); d.setDate(d.getDate() + n); return localISO(d); };
export function addMonths(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const last = new Date(y, m - 1 + n + 1, 0).getDate();
  return localISO(new Date(y, m - 1 + n, Math.min(d, last)));
}

/** Datas das prestações de um empréstimo (a última pode ser mais pequena). */
export function planSchedule(amount, plan) {
  if (!plan || !(plan.amount > 0) || !plan.first) return [];
  const n = Math.min(520, Math.ceil(amount / plan.amount - 1e-9));
  return Array.from({ length: n }, (_, i) => (plan.every === 'month' ? addMonths(plan.first, i) : addDays(plan.first, 7 * i)));
}

/** Quantas prestações ficam pagas com `paid` (a última conta quando o empréstimo fica todo pago). */
const installmentsCovered = (paid, amount, plan, n) => (paid >= amount - 0.005 ? n : Math.min(n, Math.floor((paid + 0.005) / plan.amount)));

/* ----------------------- Empréstimos ----------------------- */
/**
 * Cada empréstimo da pessoa com os acertos já abatidos (do mais antigo para o mais recente).
 * { id, entry, amount, paid, remaining, payments: [{ entry, amount, from, to }], forgiven, settledOn,
 *   plan?: { n, amount, every, covered, dueCount, nextAmount, last, schedule }, nextDate, days, status }
 * status: done | late | soon (≤ 3 dias) | ok | none (sem prazo).
 */
export function loansFor(personId, today = todayISO(), extra = []) {
  const loans = [];
  const OTHER = { lend: 'borrow', borrow: 'lend' };
  // O que foi pago a mais de cada lado ({ entry, amount }): ainda não há empréstimo que o gaste.
  const over = { lend: [], borrow: [] };
  const openOf = (l) => r2(l.entry.amount - l.paid);
  /** Abate até `amount` num empréstimo; devolve o que sobra. */
  const pay = (l, entry, amount) => {
    const take = r2(Math.min(openOf(l), amount));
    if (take <= 0) return amount;
    l.payments.push({ entry, amount: take, from: l.paid, to: r2(l.paid + take) });
    l.paid = r2(l.paid + take);
    return r2(amount - take);
  };
  let balance = 0;
  entriesFor(personId, extra).forEach((k) => {
    balance = r2(balance + KIND_SIGN[k.kind] * k.amount);
    if (isLoan(k)) {
      const l = { entry: k, paid: 0, payments: [] };
      loans.push(l);
      over[k.kind].forEach((o) => { o.amount = pay(l, o.entry, o.amount); });
      over[k.kind] = over[k.kind].filter((o) => o.amount > 0);
    } else {
      const side = SETTLES[k.kind];
      let left = k.amount;
      loans.filter((l) => l.entry.kind === side).forEach((l) => { left = pay(l, k, left); });
      // Pagar de volta o que a outra pessoa tinha dado a mais.
      over[OTHER[side]].forEach((o) => { const t = Math.min(o.amount, left); o.amount = r2(o.amount - t); left = r2(left - t); });
      over[OTHER[side]] = over[OTHER[side]].filter((o) => o.amount > 0);
      if (left > 0) over[side].push({ entry: k, amount: left });
    }
    if (balance === 0) {
      loans.forEach((l) => pay(l, k, openOf(l)));
      over.lend = []; over.borrow = [];
    }
  });
  return loans.map((l) => describeLoan(l, today));
}

function describeLoan(l, today) {
  const e = l.entry;
  const remaining = r2(e.amount - l.paid);
  const last = l.payments[l.payments.length - 1];
  const out = {
    id: e.id, entry: e, amount: e.amount, paid: l.paid, remaining, payments: l.payments,
    forgiven: r2(l.payments.filter((p) => p.entry.kind === 'forgive').reduce((s, p) => s + p.amount, 0)),
    settledOn: remaining <= 0 && last ? last.entry.date : null, plan: null, nextDate: null, days: null
  };
  const schedule = planSchedule(e.amount, e.plan);
  if (schedule.length) {
    const n = schedule.length;
    const covered = installmentsCovered(l.paid, e.amount, e.plan, n);
    out.plan = {
      n, amount: e.plan.amount, every: e.plan.every, covered, schedule, last: schedule[n - 1],
      dueCount: schedule.filter((d) => d <= today).length,
      nextAmount: remaining > 0 ? r2(Math.min(e.plan.amount * (covered + 1), e.amount) - l.paid) : 0
    };
    if (remaining > 0) out.nextDate = schedule[covered];
  } else if (e.due && remaining > 0) {
    out.nextDate = e.due;
  }
  if (out.nextDate) out.days = daysBetween(today, out.nextDate);
  out.status = remaining <= 0 ? 'done' : out.days === null ? 'none' : out.days < 0 ? 'late' : out.days <= 3 ? 'soon' : 'ok';
  return out;
}

export function openLoans(personId) { return loansFor(personId).filter((l) => l.remaining > 0); }

/** O empréstimo em aberto mais urgente da pessoa (atrasos primeiro; `kind`: só os 'lend' ou só os 'borrow'), ou null se nenhum tem data. */
export function personDue(personId, kind) {
  const dated = openLoans(personId).filter((l) => l.days !== null && (!kind || l.entry.kind === kind));
  return dated.length ? dated.reduce((a, b) => (b.days < a.days ? b : a)) : null;
}

/** Prestações cobertas por um pagamento: "Prestação 3 de 12 · a tempo", "Prestações 3 e 4 de 12 · com atraso". */
export function paymentInstallmentText(loan, payment) {
  const p = loan.plan;
  if (!p) return '';
  const before = installmentsCovered(payment.from, loan.amount, p, p.n);
  const after = installmentsCovered(payment.to, loan.amount, p, p.n);
  if (after <= before) return `Parte da prestação ${before + 1} de ${p.n}`;
  const a = before + 1, b = after;
  const late = p.schedule.slice(before, after).some((d) => payment.entry.date > d);
  const which = a === b ? `Prestação ${a}` : b === a + 1 ? `Prestações ${a} e ${b}` : `Prestações ${a} a ${b}`;
  return `${which} de ${p.n} · ${late ? 'com atraso' : 'a tempo'}`;
}

/** Prazos cumpridos num empréstimo: prestações pagas até à data (ou o prazo único). { onTime, due } */
export function loanPunctuality(loan, today = todayISO()) {
  if (loan.plan) {
    const p = loan.plan;
    let onTime = 0;
    for (let k = 0; k < p.covered; k++) {
      const need = Math.min(p.amount * (k + 1), loan.amount) - 0.005;
      const pay = loan.payments.find((x) => x.to >= need);
      if (pay && pay.entry.kind !== 'forgive' && pay.entry.date <= p.schedule[k]) onTime++;
    }
    return { onTime, due: Math.max(p.dueCount, p.covered) };
  }
  if (loan.entry.due && (loan.settledOn || loan.entry.due <= today)) {
    const ok = loan.settledOn && !loan.forgiven && loan.settledOn <= loan.entry.due;
    return { onTime: ok ? 1 : 0, due: 1 };
  }
  return { onTime: 0, due: 0 };
}

/** Texto do prazo: "atrasado 3 dias", "vence hoje", "vence amanhã", "até 15 dez". */
export function dueText(days, date) {
  if (days === null || days === undefined) return '';
  if (days < 0) return `atrasado ${-days} ${days === -1 ? 'dia' : 'dias'}`;
  if (days === 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  return `até ${shortDate(date)}`;
}
