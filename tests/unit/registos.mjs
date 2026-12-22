// Reserva numa conta, compras com produtos, apoio e várias entradas.
import { app, end, ok as t } from '../lib/unit.mjs';

const N = await app(), { STATE } = N;
const F = N;
const A = N;
const L = N;
const SV = N;
const fmt = N;
const today = fmt.todayISO(), mk = fmt.currentMonthKey();
const reset = () => Object.assign(STATE, { transactions: [], transfers: [], recurring: [], kilapes: [], people: [], goals: [], savings: [], savingMoves: [], accounts: [], categories: [], budgetPlans: [] });

/* ---------- Reserva numa conta tua ---------- */
reset();
STATE.accounts = [{ id: 'a1', name: 'BAI', openingBalance: 100000 }, { id: 'a2', name: 'Dinheiro', openingBalance: 0 }, { id: 'a3', name: 'Bic', openingBalance: 0 }];
STATE.goals = [{ id: 'g', name: 'Reserva', emergency: true, target: 300000 }];
STATE.savings = [{ id: 'r', name: 'Reserva', invest: 'cash', goalId: 'g', holdIn: 'a3' }];
STATE.savingMoves = [{ id: 'm1', potId: 'r', kind: 'in', amount: 5000, date: today, accountId: 'a1', createdAt: '1' }, { id: 'm2', potId: 'r', kind: 'out', amount: 5000, date: today, accountId: 'a2', createdAt: '2' }];
STATE.transfers = [{ id: 'tr', fromId: 'a1', toId: 'a3', amount: 20000, date: today }];
t('Bic: saldo = o que lá entrou (20 000)', F.accountBalance('a3') === 20000, F.accountBalance('a3'));
t('Reserva vale o saldo do Bic', SV.potValue('r') === 20000, SV.potValue('r'));
t('disponível sem o Bic (BAI 75 000 + Dinheiro 5 000)', F.totalBalance() === 80000 && A.totalBalanceOn() === 80000, F.totalBalance() + ' / ' + A.totalBalanceOn());
t('património sem contar a dobrar (= 100 000 iniciais)', F.netWorthAtMonthEnd(mk) === 100000, F.netWorthAtMonthEnd(mk));
const line = A.monthLine(mk);
t('passar BAI → Bic conta como guardado na Reserva, não como gasto', line.saved.reserve === 20000 && line.out.total === 0, JSON.stringify(line.saved));
const bic = L.withBalance(L.ledger('a3'), 'a3');
t('extrato do Bic bate com o saldo', bic.length === 3 && bic[bic.length - 1].after - bic[bic.length - 1].cash === 0 && bic[0].after === 20000, JSON.stringify(bic.map((e) => [e.src, e.cash, e.after])));
t('contas do dia a dia sem o Bic', F.dailyAccounts().map((a) => a.id).join() === 'a1,a2' && F.dailyAccounts('a3').length === 3);
t('pilares: Reserva 20 000', SV.pillarTotals().reserve === 20000);
STATE.transactions = [{ id: 'j', type: 'income', amount: 300, category: 'Outros', date: today, accountId: 'a3', kind: 'adjust' }];
t('acerto no Bic (juros) sobe a Reserva e não o disponível', SV.potValue('r') === 20300 && F.totalBalance() === 80000);
STATE.savings = [{ id: 'r', name: 'Reserva', invest: 'cash', goalId: 'g' }];
STATE.transactions = [];
t('sem ligação, tudo como antes (Bic conta no disponível)', F.totalBalance() === 100000 && SV.potValue('r') === 0);

/* ---------- Compras com vários produtos ---------- */
const P = N;
const PE = N;
const RM = N;
reset();
STATE.accounts = [{ id: 'a1', name: 'BAI', openingBalance: 100000 }];
const d1 = mk + '-02', d2 = mk + '-05', d3 = mk + '-09';
STATE.transactions = [
  { id: 'c1', type: 'expense', category: 'Alimentação', sub: 'Praça', amount: 2300, date: d1, accountId: 'a1', description: 'Pão, Ovos e Tomate',
    items: [{ name: 'Pão', qty: 4, amount: 800 }, { name: 'Ovos', amount: 1000 }, { name: 'Tomate', amount: 500 }] },
  { id: 'c2', type: 'expense', category: 'Alimentação', sub: 'Supermercado', amount: 600, date: d2, accountId: 'a1', description: 'pão' },
  { id: 'c3', type: 'expense', category: 'Alimentação', sub: 'Praça', amount: 1200, date: d3, accountId: 'a1', description: 'Compras', items: [{ name: 'Pao', qty: 2, amount: 400 }, { name: 'Arroz', amount: 800 }] }
];
t('total = soma dos produtos', P.itemsTotal(STATE.transactions[0].items) === 2300 && P.itemsTotal(STATE.transactions[2].items) === 1200);
const cp = P.categoryProducts('Alimentação', mk, mk + '-28');
t('despesa simples conta como um produto (pela descrição)', P.productStats('pao', mk, mk + '-28').buys.some((b) => b.id === 'c2' && b.amount === 600));
t('compra com produtos não conta a descrição a dobrar', !cp.some((x) => /compras|pão, ovos/i.test(x.name)) && cp.find((x) => x.key === 'ovos').value === 1000, JSON.stringify(cp));
const pao = cp.find((x) => x.key === 'pao');
t('produtos da categoria: Pão junta "Pão", "pão" e "Pao" (1 800 em 3 compras)', pao && pao.value === 1800 && pao.count === 3, JSON.stringify(cp));
t('total da categoria igual com e sem produtos (4 100)', cp.reduce((s, x) => s + x.value, 0) + P.unnamedSpend('Alimentação', mk, mk + '-28') === 4100, JSON.stringify(cp));
const ps = P.productStats('pao', mk, mk + '-28');
t('Pão: 7 unidades, 1 800 no mês', ps.qty === 7 && ps.month === 1800 && ps.count === 3, JSON.stringify([ps.qty, ps.month, ps.count]));
const praca = ps.channels.find((c) => c.sub === 'Praça'), sup = ps.channels.find((c) => c.sub === 'Supermercado');
t('Pão por canal: Praça 200/unidade, Supermercado 600', praca && praca.unit === 200 && sup && sup.unit === 600, JSON.stringify(ps.channels));
t('nome do produto pela forma mais usada', ['Pão', 'pão', 'Pao'].includes(ps.name));
t('rótulo da lista ("Pão, Ovos e Tomate")', P.itemsLabel([{ name: 'Pão' }, { name: 'Ovos' }, { name: 'Tomate' }]) === 'Pão, Ovos e Tomate');
t('gastos do mês iguais à soma das compras (linha)', A.monthLine(mk, mk + '-28').out.total === 4100, JSON.stringify(A.monthLine(mk, mk + '-28').out));

/* ---------- Apoio: pessoas que conheces e que não conheces ---------- */
reset();
STATE.accounts = [{ id: 'a1', name: 'BAI', openingBalance: 100000 }];
STATE.people = [{ id: 'p1', name: 'Mãe Joana' }];
STATE.transactions = [
  { id: 's1', type: 'expense', category: 'Apoio a pessoas', amount: 5000, date: d1, accountId: 'a1', personId: 'p1' },
  { id: 's2', type: 'expense', category: 'Apoio a pessoas', amount: 1000, date: d2, accountId: 'a1' },
  { id: 's3', type: 'expense', category: 'Apoio a pessoas', amount: 500, date: d3, accountId: 'a1' }
];
const sy = PE.supportYear(mk.slice(0, 4));
t('apoio do ano: 6 500, 5 000 a quem conheces, 1 500 a quem não conheces', sy.total === 6500 && sy.known === 5000 && sy.unknown === 1500 && sy.people === 1, JSON.stringify(sy));
const top = PE.topSupported(mk.slice(0, 4));
t('quem mais apoiaste: a Mãe, e à parte "Pessoas que não conheço"', top.length === 2 && top[0].person && top[1].unknown && top[1].value === 1500, JSON.stringify(top.map((x) => [x.name, x.value])));
const bp = PE.supportByPerson(mk, mk + '-28');
t('apoio do mês por pessoa (desconhecidos no fim, 2 vezes)', bp.length === 2 && bp[0].id === 'p1' && bp[1].unknown && bp[1].count === 2, JSON.stringify(bp));

/* ---------- Duas mesadas: cada uma ligada à sua recorrente ---------- */
reset();
STATE.accounts = [{ id: 'a1', name: 'BAI', openingBalance: 0 }];
const start = fmt.shiftMonth(mk, -2) + '-01';
STATE.recurring = [
  { id: 'rA', type: 'income', category: 'Mesada', amount: 12000, description: 'Mesada', frequency: 'monthly', startDate: fmt.shiftMonth(mk, -2) + '-10', accountId: 'a1', active: true, nextIndex: 0 },
  { id: 'rB', type: 'income', category: 'Mesada', amount: 8000, description: 'Mesada', frequency: 'monthly', startDate: fmt.shiftMonth(mk, -2) + '-20', accountId: 'a1', active: true, nextIndex: 0 }
];
const m1 = RM.matchOccurrence({ type: 'income', amount: 12000, category: 'Mesada', sub: '', description: 'Mesada', date: mk + '-10' });
const m2 = RM.matchOccurrence({ type: 'income', amount: 8000, category: 'Mesada', sub: '', description: 'Mesada', date: mk + '-20' });
t('Mesada de 12 000 (dia 10) liga à recorrente do dia 10', m1 && m1.rule.id === 'rA' && m1.date === mk + '-10', JSON.stringify(m1 && [m1.rule.id, m1.date]));
t('Mesada de 8 000 (dia 20) liga à recorrente do dia 20', m2 && m2.rule.id === 'rB' && m2.date === mk + '-20', JSON.stringify(m2 && [m2.rule.id, m2.date]));
STATE.transactions = [
  { id: 'e1', type: 'income', category: 'Mesada', amount: 12000, date: mk + '-10', accountId: 'a1', description: 'Mesada', recurringId: 'rA', recurringDate: mk + '-10' },
  { id: 'e2', type: 'income', category: 'Mesada', amount: 8000, date: mk + '-20', accountId: 'a1', description: 'Mesada', recurringId: 'rB', recurringDate: mk + '-20' }
];
const REC = N;
const open = REC.monthItems(mk).filter((i) => !i.paid);
t('as duas ficam recebidas e separadas (nada por receber, 2 movimentos, 20 000)', open.length === 0 && STATE.transactions.length === 2 && A.monthLine(mk, mk + '-28').in.total === 20000, JSON.stringify([open.length, A.monthLine(mk, mk + '-28').in]));

end();
