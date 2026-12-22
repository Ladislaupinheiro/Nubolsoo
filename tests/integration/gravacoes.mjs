// O que mexe em dinheiro, gravado a sério numa base de dados em memória: os saldos batem, o que nasce junto fica junto,
// uma falha a meio não deixa nada pela metade, e desfazer volta ao ponto de partida.
import { app, end, ok } from '../lib/unit.mjs';

const N = await app(), { STATE, DB } = N, today = N.todayISO(), yesterday = N.addDays(today, -1);
const bal = (id) => N.accountBalance(id), all = async () => JSON.stringify(await DB.exportAll());
const last = (store) => STATE[store].at(-1);
async function start() {
  await DB.clearAll();
  await DB.batch([
    ['put', 'settings', { key: 'schema', v: 3 }],
    ['put', 'accounts', { id: 'a1', name: 'Banco', type: 'bank', openingBalance: 100000, color: 'c1' }],
    ['put', 'accounts', { id: 'a2', name: 'Carteira', type: 'cash', openingBalance: 5000, color: 'c6' }],
    ['put', 'people', N.newPersonRecord('Teste')]
  ]);
  await N.loadState();
}
/** Corre `fn` com a gravação na tabela `store` a falhar a meio. Devolve true se deu erro e nada ficou gravado. */
async function failing(store, fn) {
  const before = await all(), real = globalThis.IDBObjectStore.prototype.put;
  globalThis.IDBObjectStore.prototype.put = function (...a) { if (this.name === store) throw new DOMException('cheio', 'QuotaExceededError'); return real.apply(this, a); };
  let failed = false;
  try { await fn(); } catch { failed = true; } finally { globalThis.IDBObjectStore.prototype.put = real; }
  return failed && (await all()) === before;
}
const tx = (more) => ({ id: N.uid(), type: 'expense', category: 'Alimentação', amount: 1000, description: '', date: today, accountId: 'a1', ...more });

/* ---------- Movimentos ---------- */
await start();
await N.saveTransaction(tx());
ok('um gasto desce o saldo da conta', bal('a1') === 99000, bal('a1'));
await N.saveTransaction(tx({ type: 'income', category: 'Mesada', amount: 500 }), { extras: [{ amount: 700, date: yesterday, m: null }] });
ok('duas entradas na mesma folha são dois movimentos, cada um no seu dia', STATE.transactions.length === 3 && bal('a1') === 100200 && STATE.transactions.some((t) => t.amount === 700 && t.date === yesterday));
await N.saveTransaction(tx({ description: 'Ginásio', amount: 200 }), { repeats: true });
const gym = STATE.recurring[0];
ok('repetir todos os meses cria a recorrente já com a primeira vez marcada', gym && gym.amount === 200 && N.isPaid(gym, today) && bal('a1') === 100000);
const nova = N.newPersonRecord('Pessoa nova');
await N.saveTransaction(tx({ category: N.SUPPORT_CAT, amount: 300, personId: nova.id }), { newPerson: nova });
ok('apoio a uma pessoa nova: a pessoa e o gasto ficam juntos', STATE.people.some((p) => p.id === nova.id) && N.supportTx(nova.id).length === 1);
ok('se o movimento não gravar, a pessoa nova também não fica', await failing('transactions', () => N.saveTransaction(tx({ category: N.SUPPORT_CAT, personId: 'x' }), { newPerson: { ...nova, id: 'x' } })));

/* ---------- Apagar e desfazer; contas conferidas ---------- */
await start();
await N.saveTransaction(tx({ date: yesterday }));
await N.checkAccount(STATE.accounts.find((a) => a.id === 'a1'), today, 0);
const hit = N.reconciledHits([{ accountId: 'a1', date: yesterday }]);
ok('mexer num dia já conferido dá por isso', hit.length === 1 && hit[0].id === 'a1');
const before = await all();
const undo = await N.deleteRecord('transactions', STATE.transactions[0].id, hit);
ok('apagar devolve o dinheiro e a conta deixa de estar conferida', bal('a1') === 100000 && !STATE.accounts.find((a) => a.id === 'a1').checkedAt);
await undo();
ok('desfazer deixa tudo exatamente como estava', (await all()) === before);

/* ---------- Transferir e conferir ---------- */
await start();
await N.saveTransfer({ from: 'a1', to: 'a2', amount: 20000, date: today, note: '' });
ok('transferir muda as contas, não o total', bal('a1') === 80000 && bal('a2') === 25000 && N.totalBalance() === 105000);
await N.saveTransfer({ from: 'a1', to: 'a2', amount: 1000, date: today, note: '' }, last('transfers'));
ok('mudar uma transferência não cria outra', STATE.transfers.length === 1 && bal('a1') === 99000);
const a2 = () => STATE.accounts.find((a) => a.id === 'a2');
await N.checkAccount(a2(), today, -500);
ok('acertar o saldo: a conta fica certa e o acerto não conta como gasto', bal('a2') === 5500 && a2().checkedAt === today && N.monthLine(N.currentMonthKey()).out.total === 0);
await N.checkAccount(a2(), today, -500, 'Outros');
ok('registar o que faltava conta como gasto', bal('a2') === 5000 && N.monthLine(N.currentMonthKey()).out.total === 500);

/* ---------- Kilapes ---------- */
await start();
const p = STATE.people[0];
await N.addEntry({ personId: p.id, kind: 'lend', amount: 9000, date: today, accountId: 'a1' });
ok('emprestar tira da conta e a pessoa fica a dever', bal('a1') === 91000 && N.personBalance(p.id) === 9000);
await N.addEntry({ personId: p.id, kind: 'receive', amount: 4000, date: today, accountId: 'a1' });
await N.forgive(p.id, 5000, 'a1');
ok('perdoar: ficam quites, o saldo não muda e o apoio aparece', N.personBalance(p.id) === 0 && bal('a1') === 95000 && N.supportTx(p.id).length === 1);
const pardon = STATE.kilapes.find((k) => k.kind === 'forgive');
await N.updateEntry(pardon, { amount: 3000, date: today });
ok('mudar um perdão muda também o apoio', N.supportTx(p.id)[0].amount === 3000 && N.personBalance(p.id) === 2000 && bal('a1') === 95000);
ok('um perdão nunca fica sem o apoio', await failing('transactions', () => N.forgive(p.id, 100, 'a1')));
await N.deleteEntry(STATE.kilapes.find((k) => k.kind === 'forgive'));
ok('apagar o perdão apaga o apoio', !N.supportTx(p.id).length && N.personBalance(p.id) === 5000);
await N.addSupport({ person: p, amount: 100, date: today, accountId: 'a1', monthly: true });
await N.deletePersonRecord(p);
ok('apagar uma pessoa: os kilapes saem, o apoio e a recorrente ficam sem o nome', !STATE.kilapes.length && STATE.transactions.length === 1 && !STATE.transactions[0].personId && !STATE.recurring[0].personId && bal('a1') === 99900);

/* ---------- Futuro ---------- */
await start();
const goal = { id: 'g', name: 'Reserva', target: 50000, emergency: true, createdAt: today, color: 'c1' };
await N.saveGoal(goal);
const made = N.newPotFor(goal, 'c1');
await N.putMove(N.newMove({ potId: made.pot.id, kind: 'in', amount: 10000, date: today, accountId: 'a1' }), made.ops);
ok('guardar numa meta sem aplicação cria-a, e o dinheiro sai da conta', bal('a1') === 90000 && N.goalInfo(goal).value === 10000);
ok('o património não muda por guardares', N.netWorthAtMonthEnd(N.currentMonthKey()) === 105000);
const pot = STATE.savings[0];
await N.deleteGoalRecord(goal, [pot]);
ok('apagar a meta não apaga o dinheiro', !STATE.goals.length && N.potValue(pot.id) === 10000 && STATE.savings[0].goalId === null);
await N.deletePotRecord(STATE.savings[0]);
ok('apagar a aplicação leva o histórico e devolve o saldo', !STATE.savingMoves.length && bal('a1') === 100000);

/* ---------- Categorias ---------- */
await start();
const cat = STATE.categories.find((c) => c.name === 'Alimentação'), leisure = STATE.categories.find((c) => c.type === 'expense' && c.id !== cat.id && c.name !== N.SUPPORT_CAT);
await N.saveTransaction(tx({ sub: cat.subs[0] }));
await N.savePlan(N.currentMonthKey(), { [cat.name]: 3000, [leisure.name]: 1000 });
const changed = await N.saveCategory({ ...cat, name: 'Comida', subs: ['Feira'] }, cat, { [cat.subs[0]]: 'Feira' });
ok('mudar o nome de uma categoria: movimentos e limites acompanham', changed && STATE.transactions[0].category === 'Comida' && STATE.transactions[0].sub === 'Feira' && STATE.budgetPlans[0].limits.Comida === 3000);
await N.mergeCategories(STATE.categories.find((c) => c.name === 'Comida'), leisure);
ok('juntar categorias: os movimentos passam e os limites somam-se', STATE.transactions[0].category === leisure.name && STATE.budgetPlans[0].limits[leisure.name] === 4000 && !STATE.categories.some((c) => c.name === 'Comida'));

/* ---------- Recorrentes ---------- */
await start();
await N.saveRule({ id: 'r', type: 'expense', category: 'Outros', amount: 700, description: 'Internet', frequency: 'monthly', accountId: 'a1', startDate: today, endDate: null, active: true, autoPost: true, variable: false, nextIndex: 0, createdAt: today });
const twice = await Promise.all([N.processRecurring(), N.processRecurring()]);
ok('uma automática nunca se regista duas vezes', twice.flat().length === 1 && STATE.transactions.length === 1 && bal('a1') === 99300);
await N.unsettleOccurrence('r', today);
await Promise.all([N.settleOccurrence('r', today, 700, []), N.settleOccurrence('r', today, 700, [])]);
ok('marcar duas vezes seguidas só paga uma', STATE.transactions.length === 1);

/* ---------- Cópia ---------- */
await DB.put('settings', { key: 'security', pinHash: 'x' });
await N.loadState();
const copy = JSON.parse(JSON.stringify(await N.backupData())), full = await all();
ok('o código não vai na cópia', !copy.settings.some((s) => s.key === 'security'));
await N.saveTransaction(tx());
const back = await N.restoreBackup(copy);
await N.loadState();
ok('restaurar traz os dados da cópia e mantém o código deste telemóvel', STATE.transactions.length === 1 && !!STATE.security);
await back();
await N.loadState();
ok('desfazer o restauro volta ao que era', STATE.transactions.length === 2);
const keep = await all();
ok('uma cópia estragada não muda nada', (await N.restoreBackup({ ...copy, transactions: [{ id: 1 }] })) === null && (await all()) === keep && full !== keep);
ok('um ficheiro que não é uma cópia é recusado', N.readBackup('olá') === undefined && N.readBackup('{"a":1}') === null);

/* ---- Ao gravar, o STATE atualiza-se sem reler tudo: tem de ficar igual ao que está no telemóvel ---- */
await start();
let seed = 11, wrong = 0;
const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
const STORES = ['transactions', 'transfers', 'goals', 'savings', 'savingMoves', 'people', 'kilapes', 'recurring', 'accounts', 'categories', 'budgetPlans'];
for (let i = 0; i < 400; i++) {
  const ops = Array.from({ length: 1 + rnd(4) }, () => {
    const store = STORES[rnd(STORES.length)], id = ['a', 'B', 'mx9', 'Z-1', 'mx10', 'é'][rnd(6)] + rnd(6), month = '2026-0' + (1 + rnd(9));
    if (!rnd(4)) return ['delete', store, store === 'budgetPlans' ? month : id];
    return ['put', store, store === 'budgetPlans' ? { month, limits: {} } : { id, name: ['Ana', 'ana', 'Édipo', 'Zé', ''][rnd(5)], date: month + '-1' + rnd(3), type: 'expense', category: 'Outros', amount: rnd(999), kind: 'in', startDate: month + '-01', gone: undefined }];
  });
  await N.save(ops);
  const now = JSON.stringify(STATE);
  await N.loadState();
  if (JSON.stringify(STATE) !== now) wrong++;
}
ok('depois de gravar, o que está no ecrã é o que está no telemóvel (400 gravações ao acaso)', !wrong, wrong);
await Promise.all([N.loadState(), N.save([['put', 'people', N.newPersonRecord('A meio')]]), N.loadState()]);
ok('gravar com uma leitura a meio não perde o que se gravou', STATE.people.some((p) => p.name === 'A meio'));
end();
