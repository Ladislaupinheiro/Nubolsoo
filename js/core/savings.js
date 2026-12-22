/* =========================================================
   core/savings.js — Futuro: metas (o destino) e aplicações (o veículo).
   Meta (store 'goals'): para quê, quanto e até quando. Não guarda dinheiro: o seu valor é a soma
     das aplicações ligadas a ela. `emergency` marca o fundo de emergência.
   Aplicação (store 'savings'): onde o dinheiro está de facto (dinheiro guardado, depósito a prazo, OT…),
     com taxa e vencimento. Serve no máximo uma meta (`goalId`); uma meta pode juntar várias.
   O valor de cada aplicação vem dos movimentos (store 'savingMoves'):
     in    — guardei   (sai de uma conta, se indicada)
     out   — retirei   (entra numa conta, se indicada)
     value — rendimento/atualização de valor (com sinal; não mexe nas contas)
   Poupança do mês = o que saiu das contas da app para guardar (um valor que já existia não conta).
   Ritmo = a média dos meses completos (até 3); daí a previsão de cada meta e o que as metas pedem por mês.
   Pilares (pela intenção, potPillar): Reserva = o fundo de emergência; Poupança = uma meta, ou sem meta se escolhes
   "guardar"; Investimento = sem meta, para render. Sem escolha, o produto decide (cofre/conta poupança → Poupança).
   ========================================================= */

import { guessCatIcon } from './cat-rules.js';
import { CATEGORY_PALETTE } from './constants.js';
import { daysBetween, localISO, todayISO } from './dates.js';
import { norm } from './format.js';
import { r2 } from './num.js';
import { STATE } from './state.js';

/**
 * Tipos de aplicação, com o ícone do azulejo.
 *   yields   — rende/oscila: mostra taxa, vencimento e "Atualizar valor"
 *   risky    — o valor pode cair de um mês para o outro
 *   illiquid — não se transforma em dinheiro depressa
 */
export const INVEST_TYPES = [
  { key: 'cash', label: 'Dinheiro guardado', icon: 'piggy', yields: false },
  { key: 'poupanca', label: 'Conta poupança', icon: 'bank', yields: true },
  { key: 'dp', label: 'Depósito a prazo', icon: 'bank', yields: true },
  { key: 'ot', label: 'Obrigações do Tesouro', icon: 'receipt', yields: true },
  { key: 'fundo', label: 'Fundo', icon: 'trend', yields: true },
  { key: 'acoes', label: 'Ações', icon: 'trend', yields: true, risky: true },
  { key: 'cripto', label: 'Cripto', icon: 'coins', yields: true, risky: true },
  { key: 'imovel', label: 'Imóvel', icon: 'home', yields: true, illiquid: true },
  { key: 'outro', label: 'Outro', icon: 'dots', yields: true }
];
export const investType = (key) => INVEST_TYPES.find((t) => t.key === key) || INVEST_TYPES[0];
export const potYields = (p) => investType(p.invest).yields;

export const MOVE_SIGN = { in: 1, out: -1, value: 1 };

export function potById(id) { return STATE.savings.find((p) => p.id === id) || null; }
export function goalById(id) { return STATE.goals.find((g) => g.id === id) || null; }
/** Aplicações ligadas a uma meta. */
export function potsOfGoal(goalId) { return STATE.savings.filter((p) => p.goalId === goalId); }
/** Meta de uma aplicação (ou null). */
export function goalOfPot(p) { return p && p.goalId ? goalById(p.goalId) : null; }

/* ----------------------- Pilares ----------------------- */
/** Produtos que, sem meta nem escolha, contam como Poupança (os outros, como Investimento). */
const SAVING_PRODUCTS = new Set(['cash', 'poupanca']);
/** O pilar que uma aplicação sem meta teria sem escolha tua (pelo produto). */
export const defaultPillar = (invest) => (SAVING_PRODUCTS.has(invest || 'cash') ? 'saving' : 'invest');

/**
 * A intenção do dinheiro de uma aplicação: 'reserve' (o fundo de emergência), 'saving' (uma meta, ou sem meta e
 * "guardar") ou 'invest' (sem meta, para render). O produto (cofre, DP, fundo…) só diz onde o dinheiro está.
 */
export function potPillar(p) {
  const goal = goalOfPot(p);
  if (goal && goal.emergency) return 'reserve';
  if (goal) return 'saving';
  return p && (p.pillar === 'saving' || p.pillar === 'invest') ? p.pillar : defaultPillar(p && p.invest);
}

/** Aplicações de um pilar. */
export const potsOfPillar = (k) => STATE.savings.filter((p) => potPillar(p) === k);

/* ----------------------- Aplicações ----------------------- */

export const byRecent = (a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || ''));

/** Movimentos de uma aplicação, do mais recente para o mais antigo. */
export function movesFor(potId) { return STATE.savingMoves.filter((m) => m.potId === potId).sort(byRecent); }

/** O que os movimentos de uma aplicação somam (guardado − retirado + rendimento), até uma data se dada. */
export function potMovesValue(potId, untilISO) {
  return r2(STATE.savingMoves.reduce((s, m) => (m.potId === potId && (!untilISO || m.date <= untilISO) ? s + MOVE_SIGN[m.kind] * m.amount : s), 0));
}

/** Efeito no saldo das contas: guardar tira dinheiro da conta, retirar põe. */
export function savingsCash(accountId, untilISO) {
  return STATE.savingMoves.reduce((s, m) => {
    if (!m.accountId || m.kind === 'value' || (accountId && m.accountId !== accountId) || (untilISO && m.date > untilISO)) return s;
    return s + (m.kind === 'in' ? -m.amount : m.amount);
  }, 0);
}

/** Dias até ao vencimento da aplicação (negativo = já venceu), ou null. */
export function maturityDays(pot) {
  return potYields(pot) && pot.maturity ? daysBetween(todayISO(), pot.maturity) : null;
}

/* ----------------------- Se precisares amanhã, quanto consegues usar? ----------------------- */

const AVAIL = { cash: 'hand', poupanca: 'hand', dp: 'locked', ot: 'locked', imovel: 'locked', outro: 'locked', fundo: 'swing', acoes: 'swing', cripto: 'swing' };
/** 'hand' (à mão), 'locked' (preso até vencer ou difícil de vender) ou 'swing' (pode oscilar). Um depósito vencido fica à mão. */
export function potAvailability(p) {
  const k = AVAIL[p.invest || 'cash'] || 'hand';
  const days = maturityDays(p);
  return k === 'locked' && days !== null && days < 0 ? 'hand' : k;
}

/* ----------------------- Datas ----------------------- */

/** Texto de um número de dias no futuro: "hoje", "amanhã", "em 5 dias", "em 3 meses". */
export function inDaysText(days) {
  if (days === 0) return 'hoje';
  if (days === 1) return 'amanhã';
  if (days < 60) return `em ${days} dias`;
  const months = Math.round(days / 30.4);
  return months < 24 ? `em ${months} meses` : `em ${Math.round(months / 12)} anos`;
}

/** Data ISO daqui a n meses (mantendo o dia, se possível). */
export function isoInMonths(n) {
  const d = new Date();
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  return localISO(new Date(target.getFullYear(), target.getMonth(), Math.min(d.getDate(), last)));
}

const ICON_RULES = [
  [/emergenc|imprevist|reserva|almofada/, 'piggy'],
  [/viage|ferias|lisboa|dubai|brasil|praia/, 'plane'],
  [/carro|viatura|mota/, 'car'],
  [/casa|terreno|obra|apartamento|renda/, 'home'],
  [/estud|propina|faculdade|universidade|curso|mestrado/, 'cap'],
  [/casament|lobolo|alambamento|festa|aniversar/, 'gift'],
  [/telemovel|iphone|telefone/, 'phone'],
  [/computador|portatil|laptop|macbook/, 'laptop'],
  [/negocio|loja|kitanda/, 'briefcase'],
  [/filho|bebe|crianca/, 'baby'],
  [/cofre|guardado|em casa/, 'piggy']
];

export function guessIcon(name, invest) {
  const n = norm(name);
  const hit = ICON_RULES.find(([re]) => re.test(n));
  if (hit) return hit[1];
  if (invest) return investType(invest).icon;
  const cat = guessCatIcon(name);
  return cat === 'tag' ? 'sprout' : cat;
}

/** Ícone de uma meta ou aplicação: o escolhido, ou deduzido do nome (e do tipo, nas aplicações). */
export const itemIcon = (x) => x.icon || guessIcon(x.name, x.invest && x.invest !== 'cash' ? x.invest : null);

export const itemColor = (x) => x.color || CATEGORY_PALETTE[0];
