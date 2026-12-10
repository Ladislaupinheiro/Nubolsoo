/* =========================================================
   core/kilapes.js — Kilapes como conta corrente com cada pessoa.
   Cada pessoa tem um saldo feito de lançamentos simples (store 'kilapes'):
     lend    — emprestei / vendi a fiado     → a pessoa passa a dever-me mais
     receive — recebi                        → deve-me menos
     borrow  — pedi emprestado               → passo a dever mais
     pay     — paguei                        → devo menos
   Saldo > 0: a pessoa deve-me.  Saldo < 0: eu devo à pessoa.  0: quites.
   O prazo combinado vive na pessoa (people.dueDate) e só conta enquanto há saldo.
   ========================================================= */

import { formatKz, shortDate, todayISO } from './format.js';
import { STATE } from './state.js';

export const KIND_SIGN = { lend: 1, pay: 1, borrow: -1, receive: -1 };

/** Frase de cada lançamento, na perspetiva do utilizador. */
export const KIND_LABEL = { lend: 'Emprestaste', receive: 'Recebeste', borrow: 'Pediste emprestado', pay: 'Pagaste' };

// Títulos que não se usam sozinhos: "Sr. Kiala" fica "Sr. Kiala", não "Sr.".
const TITLES = /^(sr|sra|srª|dr|dra|drª|eng|prof|dona|dom|tio|tia|mano|mana|mamã|mama|papá|papa|avó|avô|kota|madrinha|padrinho)\.?$/i;

/** Nome curto para frases: primeiro nome, ou título + nome. */
export function shortName(name) {
  const parts = (name || '').trim().split(/\s+/);
  return parts.length > 1 && TITLES.test(parts[0]) ? parts[0] + ' ' + parts[1] : parts[0];
}

export function personById(id) { return STATE.people.find((p) => p.id === id) || null; }

/** Lançamentos de uma pessoa, do mais recente para o mais antigo. */
export function entriesFor(personId) {
  return STATE.kilapes.filter((k) => k.personId === personId)
    .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
}

/** Saldo com a pessoa (> 0 deve-me, < 0 devo). */
export function personBalance(personId) {
  return Math.round(STATE.kilapes.reduce((s, k) => (k.personId === personId ? s + KIND_SIGN[k.kind] * k.amount : s), 0) * 100) / 100;
}

/** Totais em aberto: quanto me devem e quanto devo (somando pessoa a pessoa). */
export function kilapeTotals() {
  let toMe = 0, byMe = 0;
  STATE.people.forEach((p) => { const b = personBalance(p.id); if (b > 0) toMe += b; else byMe -= b; });
  return { toMe, byMe };
}

/** Dias até ao prazo (negativo = atrasado), ou null se não há prazo ou já estão quites. */
export function daysToDue(person, balance = personBalance(person.id)) {
  if (!person.dueDate || balance === 0) return null;
  const ms = new Date(person.dueDate + 'T00:00:00') - new Date(todayISO() + 'T00:00:00');
  return Math.round(ms / 864e5);
}

/** Pessoas com saldo em aberto, atrasadas primeiro, depois por prazo e por valor. */
export function openPeople() {
  return STATE.people
    .map((p) => ({ person: p, balance: personBalance(p.id), days: daysToDue(p) }))
    .filter((x) => x.balance !== 0)
    .sort((a, b) => {
      const da = a.days === null ? 9999 : a.days, db = b.days === null ? 9999 : b.days;
      return da - db || Math.abs(b.balance) - Math.abs(a.balance);
    });
}

/** Pessoas quites (incluindo as que ainda não têm lançamentos), por ordem alfabética. */
export function settledPeople() {
  return STATE.people.filter((p) => personBalance(p.id) === 0).sort((a, b) => a.name.localeCompare(b.name, 'pt'));
}

/** Efeito dos kilapes no saldo das contas: emprestar/pagar tira dinheiro, pedir/receber põe. */
export function kilapeCash(accountId, untilISO) {
  return STATE.kilapes.reduce((s, k) => {
    if (!k.accountId || (accountId && k.accountId !== accountId) || (untilISO && k.date > untilISO)) return s;
    return s - KIND_SIGN[k.kind] * k.amount;
  }, 0);
}

/** Texto do prazo: "até 15/12", "vence hoje", "atrasado 3 dias". */
export function dueText(days, dueDate) {
  if (days === null) return '';
  if (days < 0) return `atrasado ${-days} ${days === -1 ? 'dia' : 'dias'}`;
  if (days === 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  return `até ${shortDate(dueDate)}`;
}

/** Ligação de WhatsApp com uma mensagem simpática a lembrar o valor. */
export function whatsappReminderUrl(person, balance) {
  const first = shortName(person.name);
  const prazo = person.dueDate ? `, combinado para ${shortDate(person.dueDate)}` : '';
  const msg = `Olá ${first}! Só a passar para lembrar do kilape de ${formatKz(balance)}${prazo}. Qualquer coisa, fala comigo. Obrigado(a)! 🙂`;
  let digits = (person.phone || '').replace(/\D/g, '').replace(/^00/, '');
  if (/^9\d{8}$/.test(digits)) digits = '244' + digits; // número angolano sem indicativo
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
