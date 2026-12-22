// As contas do núcleo: saldos, metas, kilapes, recorrentes, análises, percentagens.
import { app, end, ok as t } from '../lib/unit.mjs';

const N = await app(), { STATE } = N;
const F = N;
const A = N;
const fmt = N;
const CT = N;
const today = fmt.todayISO(), mk = fmt.currentMonthKey();
STATE.accounts = [{id:'a1',name:'BAI',openingBalance:100000},{id:'a2',name:'Poupança',openingBalance:0}];
STATE.transactions = [{id:'t1',type:'income',amount:50000,category:'Salário',date:today,accountId:'a1'},{id:'t2',type:'expense',amount:10000,category:'Lazer',date:today,accountId:'a1'}];
STATE.transfers = []; STATE.recurring = []; STATE.kilapes = []; STATE.people = [];
const SV = N;
STATE.savings = [{id:'i1',name:'DP',invest:'dp',target:0,rate:12,maturity:null}];
STATE.savingMoves = [
 {id:'m0',potId:'i1',kind:'in',amount:20000,date:today,accountId:null,createdAt:'0'},
 {id:'m1',potId:'i1',kind:'in',amount:5000,date:today,accountId:'a1',createdAt:'1'},
 {id:'m2',potId:'i1',kind:'value',amount:300,date:today,createdAt:'2'},
 {id:'m3',potId:'i1',kind:'out',amount:1000,date:today,accountId:'a2',createdAt:'3'},
 {id:'m4',potId:'i1',kind:'value',amount:-100,date:today,createdAt:'4'}];
t('pot value = 20000+5000+300-1000-100', SV.potValue('i1') === 24200, SV.potValue('i1'));
const st = SV.potStats('i1');
t('pot stats contributed/gain', st.contributed === 24000 && st.gain === 200 && Math.abs(st.gainPct - 200/24000*100) < 1e-9, JSON.stringify(st));
t('a1 balance = 100000+50000-10000-5000 (guardar)', F.accountBalance('a1') === 135000, F.accountBalance('a1'));
t('a2 balance = +1000 retirar', F.accountBalance('a2') === 1000, F.accountBalance('a2'));
t('total balance consistent with accounts', F.totalBalance() === F.accountBalance('a1') + F.accountBalance('a2'), F.totalBalance());
t('networth at month end = totalBalance + savings', F.netWorthAtMonthEnd(mk) === F.totalBalance() + SV.totalSavings(), F.netWorthAtMonthEnd(mk));
t('net worth unchanged by guardar/retirar', F.netWorthAtMonthEnd(mk) === 100000+50000-10000+20000+300-100, F.netWorthAtMonthEnd(mk));
t('monthly yield 12%/ano', SV.monthlyYield(STATE.savings[0]) === 242, SV.monthlyYield(STATE.savings[0]));
// kilapes (conta corrente por pessoa)
const K = N;
const past = (d) => fmt.localISO(new Date(Date.now() + d * 864e5));
STATE.people = [{id:'pa',name:'Ana'},{id:'pb',name:'Bruno'},{id:'pc',name:'Carla'},{id:'pd',name:'Dino'}];
STATE.kilapes = [
 {id:'k1',personId:'pa',kind:'lend',amount:8000,date:today,accountId:'a1',createdAt:'1',due:past(-3)},
 {id:'k2',personId:'pa',kind:'receive',amount:2000,date:today,accountId:'a1',createdAt:'2'},
 {id:'k3',personId:'pb',kind:'borrow',amount:3000,date:today,accountId:null,createdAt:'3',due:past(20)},
 {id:'k4',personId:'pb',kind:'pay',amount:500,date:today,accountId:'a2',createdAt:'4'},
 {id:'k5',personId:'pc',kind:'lend',amount:0.1,date:today,accountId:null,createdAt:'5'},
 {id:'k6',personId:'pc',kind:'lend',amount:0.2,date:today,accountId:null,createdAt:'6'},
 {id:'k7',personId:'pc',kind:'receive',amount:0.3,date:today,accountId:null,createdAt:'7'},
 {id:'k8',personId:'pd',kind:'lend',amount:1000,date:today,accountId:null,createdAt:'8'}];
t('lent 8000 out, 2000 back: a1 -6000', F.accountBalance('a1') === 135000 - 8000 + 2000, F.accountBalance('a1'));
t('pay 500 from a2; borrow w/o account no effect', F.accountBalance('a2') === 1000 - 500, F.accountBalance('a2'));
t('balance owes me', K.personBalance('pa') === 6000, K.personBalance('pa'));
t('balance I owe', K.personBalance('pb') === -2500, K.personBalance('pb'));
t('float rounding settles to 0', K.personBalance('pc') === 0, K.personBalance('pc'));
t('totals', JSON.stringify(K.kilapeTotals()) === JSON.stringify({ toMe: 7000, byMe: 2500 }), JSON.stringify(K.kilapeTotals()));
const P = N;
t('personDue late', K.personDue('pa').days === -3 && K.personDue('pa').status === 'late', JSON.stringify(K.personDue('pa') && K.personDue('pa').days));
t('personDue borrow in 20 days', K.personDue('pb').days === 20 && K.personDue('pb').remaining === 2500);
t('personDue null without terms', K.personDue('pd') === null);
t('loan paid/remaining', K.loansFor('pa')[0].paid === 2000 && K.loansFor('pa')[0].remaining === 6000);
const order = P.peopleRows().map((r) => r.person.id).join(',');
t('peopleRows: late, due, no due, quites', order === 'pa,pb,pd,pc', order);
t('duePeople within 30', P.duePeople(30).map((x) => x.person.id).join() === 'pa,pb', P.duePeople(30).map((x) => x.person.id).join());
t('peopleCounts', JSON.stringify(P.peopleCounts()) === JSON.stringify({ todos: 4, kilapes: 3, apoio: 0 }), JSON.stringify(P.peopleCounts()));
// FIFO: o acerto abate primeiro o empréstimo mais antigo
STATE.people.push({id:'pe',name:'Eva'},{id:'pf',name:'Fábio'});
STATE.kilapes.push(
 {id:'e1',personId:'pe',kind:'lend',amount:1000,date:past(-10),createdAt:'1'},
 {id:'e2',personId:'pe',kind:'lend',amount:2000,date:past(-5),createdAt:'2'},
 {id:'e3',personId:'pe',kind:'receive',amount:1500,date:today,createdAt:'3'});
const le = K.loansFor('pe');
t('FIFO allocation', le[0].remaining === 0 && le[0].settledOn === today && le[1].paid === 500 && le[1].remaining === 1500, JSON.stringify(le.map((l) => [l.paid, l.remaining])));
// Prestações: 60.000 em 12 x 5.000, todas as semanas
STATE.kilapes.push(
 {id:'f1',personId:'pf',kind:'lend',amount:60000,date:past(-20),createdAt:'1',plan:{amount:5000,every:'week',first:past(-14)}},
 {id:'f2',personId:'pf',kind:'receive',amount:5000,date:past(-14),createdAt:'2'},
 {id:'f3',personId:'pf',kind:'receive',amount:5000,date:past(-6),createdAt:'3'});
const lf = K.loansFor('pf')[0];
t('plan n/covered/dueCount', lf.plan.n === 12 && lf.plan.covered === 2 && lf.plan.dueCount === 3, JSON.stringify([lf.plan.n, lf.plan.covered, lf.plan.dueCount]));
t('plan next installment today', lf.nextDate === today && lf.days === 0 && lf.plan.nextAmount === 5000 && lf.status === 'soon', JSON.stringify([lf.nextDate, lf.days, lf.plan.nextAmount, lf.status]));
t('installment text on time', K.paymentInstallmentText(lf, lf.payments[0]) === 'Prestação 1 de 12 · a tempo', K.paymentInstallmentText(lf, lf.payments[0]));
t('installment text late', K.paymentInstallmentText(lf, lf.payments[1]) === 'Prestação 2 de 12 · com atraso', K.paymentInstallmentText(lf, lf.payments[1]));
const kpv = K.loansFor('pf', today, [{id:'x',personId:'pf',kind:'receive',amount:10000,date:today,createdAt:'~'}])[0];
t('preview covers two installments', K.paymentInstallmentText(kpv, kpv.payments[2]) === 'Prestações 3 e 4 de 12 · a tempo', K.paymentInstallmentText(kpv, kpv.payments[2]));
t('punctuality 1 of 2 (+1 due today unpaid)', JSON.stringify(K.loanPunctuality(lf)) === JSON.stringify({ onTime: 1, due: 3 }), JSON.stringify(K.loanPunctuality(lf)));
t('monthly schedule clamps day', K.planSchedule(3000, {amount:1000,every:'month',first:'2026-01-31'}).join() === '2026-01-31,2026-02-28,2026-03-31', K.planSchedule(3000, {amount:1000,every:'month',first:'2026-01-31'}).join());
t('schedule last smaller', K.planSchedule(10500, {amount:5000,every:'week',first:'2026-01-02'}).length === 3);
t('rhythm weekday', P.planRhythm({every:'week',first:'2026-12-18'}) === 'às sextas' && P.planRhythm({every:'week',first:'2026-12-19'}) === 'aos sábados' && P.planRhythm({every:'month',first:'2026-12-05'}) === 'todos os meses, dia 5', P.planRhythm({every:'week',first:'2026-12-18'}));
// Perdoar: o perdão e a despesa de apoio passam pela mesma conta → saldo igual
const beforeForgive = F.accountBalance('a1'), totalBefore = F.totalBalance();
STATE.people.push({id:'pg',name:'Gil'});
STATE.kilapes.push({id:'gl',personId:'pg',kind:'lend',amount:4000,date:past(-30),accountId:'a1',createdAt:'1'});
const afterLend = F.accountBalance('a1');
STATE.kilapes.push({id:'gf',personId:'pg',kind:'forgive',amount:4000,date:today,accountId:'a1',createdAt:'2',txId:'gt'});
STATE.transactions.push({id:'gt',type:'expense',category:CT.SUPPORT_CAT,amount:4000,description:'Kilape perdoado',date:today,accountId:'a1',personId:'pg',forgiveId:'gf'});
t('lend takes cash', afterLend === beforeForgive - 4000, afterLend);
t('forgive keeps account balance', F.accountBalance('a1') === afterLend && F.totalBalance() === totalBefore - 4000, [F.accountBalance('a1'), afterLend].join());
t('perdoar fecha a conta e não soma ao apoio (o dinheiro já saiu ao emprestar)', K.personBalance('pg') === 0 && P.personSupport('pg').total === 0);
// Apoio de antes da app (offBook): conta nos totais, não no saldo
const tb = F.totalBalance();
STATE.transactions.push({id:'s1',type:'expense',category:CT.SUPPORT_CAT,amount:7000,description:'Propinas',date:today,accountId:null,personId:'pd',offBook:true});
STATE.transactions.push({id:'s2',type:'expense',category:CT.SUPPORT_CAT,amount:3000,description:'Saúde',date:today,accountId:'a1',personId:'pe'});
t('offBook ignored by balances', F.totalBalance() === tb - 3000 && F.netWorthAtMonthEnd(mk) === F.totalBalance() + SV.totalSavings(), F.totalBalance() - tb);
const sy = P.supportYear();
t('support year total/people (sem o perdoado)', sy.total === 10000 && sy.people === 2, JSON.stringify(sy));
t('top supported', P.topSupported(undefined, 2).map((x) => x.name + ':' + x.value).join() === 'Dino:7000,Eva:3000', P.topSupported(undefined, 2).map((x) => x.name + ':' + x.value).join());
t('support by month', P.supportByMonth()[Number(mk.slice(5, 7)) - 1] === 10000);
t('timeline: forgive shown once, support bubble', P.personTimeline('pg').length === 2 && P.personTimeline('pd').some((i) => i.type === 'support'), JSON.stringify(P.personTimeline('pg').map((i) => i.type)));
t('apoio counts (o perdoado não é apoio)', P.peopleCounts().apoio === 2, JSON.stringify(P.peopleCounts()));
t('reminder text', /Kz 6\.000/.test(P.reminderText(STATE.people[0])) && /combinado/.test(P.reminderText(STATE.people[0])), P.reminderText(STATE.people[0]));
t('statement', /Falta: Kz 6\.000/.test(P.statementText(STATE.people[0])), P.statementText(STATE.people[0]));
STATE.transactions = STATE.transactions.filter((x) => !['gt','s1','s2'].includes(x.id));
t('dueText', K.dueText(-1) === 'atrasado 1 dia' && K.dueText(0) === 'vence hoje' && K.dueText(1) === 'vence amanhã', [K.dueText(-1), K.dueText(0), K.dueText(1)].join('|'));
t('whatsapp url', /^https:\/\/wa\.me\/244923/.test(P.whatsappUrl({name:'Ana',phone:'923 111 111'}, 'oi')), P.whatsappUrl({name:'Ana',phone:'923 111 111'}, 'oi'));
t('shortName', ['Sr. Kiala','Tio Manuel','Ana Paula','Dona Rosa Neto','Joana'].map(P.shortName).join('|') === 'Sr. Kiala|Tio Manuel|Ana|Dona Rosa|Joana', ['Sr. Kiala','Tio Manuel','Ana Paula','Dona Rosa Neto','Joana'].map(P.shortName).join('|'));
t('initials', ['Sr. Kiala','Paulo (mano)','Mãe','ana paula'].map(P.initials).join() === 'SK,P,M,AP', ['Sr. Kiala','Paulo (mano)','Mãe','ana paula'].map(P.initials).join());
const CI = N;
t('support category icon', CI.guessCatIcon(CT.SUPPORT_CAT) === 'care' && CI.guessCatIcon('Família') === 'users', CI.guessCatIcon(CT.SUPPORT_CAT));
STATE.kilapes = []; STATE.people = [];
// metas
const dIn = (d) => fmt.localISO(new Date(Date.now() + d * 864e5));
const nextY = String(Number(mk.slice(0,4)) + 1) + mk.slice(4) + '-15';
STATE.goals = [
 {id:'g1',name:'Sem prazo',target:200000,deadline:null,createdAt:dIn(-30)},
 {id:'g2',name:'Ano',target:120000,deadline:nextY,createdAt:today},
 {id:'g3',name:'Atrasada',target:100000,deadline:dIn(50),createdAt:dIn(-50)},
 {id:'g4',name:'A tempo',target:100000,deadline:dIn(50),createdAt:dIn(-50)},
 {id:'g5',name:'Passou',target:100000,deadline:dIn(-3),createdAt:dIn(-90)},
 {id:'g6',name:'Feita',target:1000,deadline:dIn(-3),createdAt:dIn(-90)}];
STATE.savings = STATE.goals.map((g) => ({id:'p'+g.id.slice(1),name:g.name,invest:'cash',goalId:g.id}));
STATE.savingMoves = [
 {id:'x1',potId:'p1',kind:'in',amount:5000,date:today},
 {id:'x3',potId:'p3',kind:'in',amount:20000,date:today},
 {id:'x4',potId:'p4',kind:'in',amount:50000,date:today},
 {id:'x5',potId:'p5',kind:'in',amount:10,date:today},
 {id:'x6a',potId:'p6',kind:'in',amount:600,date:dIn(-20),createdAt:'1'},
 {id:'x6b',potId:'p6',kind:'in',amount:600,date:dIn(-10),createdAt:'2'},
 {id:'x6c',potId:'p6',kind:'out',amount:300,date:dIn(-5),createdAt:'3'}];
const gi = (id) => SV.goalInfo(STATE.goals.find((g) => g.id === id));
t('goal open', gi('g1').status === 'open' && gi('g1').remaining === 195000 && gi('g1').monthly === null, JSON.stringify(gi('g1')));
t('monthly needed w/ deadline', gi('g2').monthly === 10000 && gi('g2').status === 'ontrack', JSON.stringify(gi('g2')));
t('goal behind', gi('g3').status === 'behind', JSON.stringify(gi('g3')));
t('goal on track', gi('g4').status === 'ontrack', JSON.stringify(gi('g4')));
t('goal late', gi('g5').status === 'late' && gi('g5').daysLeft === -3, JSON.stringify(gi('g5')));
t('goal reached marker = first crossing move', SV.goalReachedMoveId(STATE.goals[5]) === 'x6b', SV.goalReachedMoveId(STATE.goals[5]));
t('goal reached then spent stays done', gi('g6').status === 'done' && gi('g6').pct === 100 && gi('g6').value === 900, JSON.stringify(gi('g6')));
// meta com duas aplicações: soma
STATE.savings.push({id:'p1b',name:'DP',invest:'dp',rate:10,maturity:null,goalId:'g1'});
STATE.savingMoves.push({id:'x1b',potId:'p1b',kind:'in',amount:15000,date:today},{id:'x1c',potId:'p1b',kind:'value',amount:500,date:today});
t('goal value sums linked pots', SV.goalValue(STATE.goals[0]) === 20500 && SV.goalMoves(STATE.goals[0]).length === 3, SV.goalValue(STATE.goals[0]));
t('unlinked pot not counted', (STATE.savings.push({id:'pz',name:'Solto',invest:'cash',goalId:null}), STATE.savingMoves.push({id:'xz',potId:'pz',kind:'in',amount:999,date:today}), SV.goalValue(STATE.goals[0]) === 20500));
// emergência: ao baixar do alvo deixa de estar completa
STATE.goals.push({id:'gE',name:'Emergência',target:1000,emergency:true,createdAt:dIn(-90)});
STATE.savings.push({id:'pE',name:'Cofre',invest:'cash',goalId:'gE'});
STATE.savingMoves.push({id:'e1',potId:'pE',kind:'in',amount:1000,date:dIn(-10),createdAt:'1'},{id:'e2',potId:'pE',kind:'out',amount:400,date:dIn(-2),createdAt:'2'});
t('emergency below target not done', SV.goalInfo(STATE.goals.at(-1)).status === 'open', JSON.stringify(SV.goalInfo(STATE.goals.at(-1))));
// avisos
const dIso = (d) => fmt.localISO(new Date(Date.now() + d * 864e5));
STATE.goals.push({id:'gW',name:'Viagem',target:1e6,deadline:dIso(120),createdAt:today},{id:'gL',name:'Casa',target:1e7,deadline:dIso(2000),createdAt:today});
STATE.savings.push(
 {id:'w1',name:'DP longo',invest:'dp',maturity:dIso(300),goalId:'gW'},
 {id:'w2',name:'Ações X',invest:'acoes',goalId:'gW'},
 {id:'w3',name:'Imóvel',invest:'imovel',goalId:'gW'},
 {id:'w4',name:'Poupança',invest:'poupanca',goalId:'gW'},
 {id:'w5',name:'Ações longas',invest:'acoes',goalId:'gL'},
 {id:'w6',name:'DP 6m',invest:'dp',maturity:dIso(180),goalId:'gE'});
['w1','w2','w3','w4','w5','w6'].forEach((id) => STATE.savingMoves.push({id:'m'+id,potId:id,kind:'in',amount:100,date:today}));
const kinds = (gid) => SV.goalWarnings(STATE.goals.find((g) => g.id === gid)).map((w) => w.potId + ':' + w.kind).sort().join(',');
t('warnings short goal', kinds('gW') === 'w1:maturity,w2:risk,w3:illiquid', kinds('gW'));
t('no warnings long goal w/ stocks', kinds('gL') === '', kinds('gL'));
t('emergency liquidity warning', kinds('gE') === 'w6:liquidity', kinds('gE'));
t('potWarnings filters', SV.potWarnings(STATE.savings.find((p) => p.id === 'w2')).length === 1 && SV.potWarnings(STATE.savings.find((p) => p.id === 'pz')).length === 0);
t('cash pot has no yield/maturity', SV.monthlyYield({id:'pE',invest:'cash',rate:10}) === null && SV.maturityDays({invest:'cash',maturity:today}) === null);
STATE.goals = [];
// média de despesas (3 meses completos com despesas)
STATE.transactions = [-1,-2,-3,-4].map((n,i) => ({id:'av'+i,type:'expense',amount:[30000,60000,0,999999][i],category:'X',date:fmt.shiftMonth(mk,n)+'-10',accountId:'a1'})).filter((x) => x.amount > 0);
t('avgMonthlyExpense', SV.avgMonthlyExpense() === 45000, SV.avgMonthlyExpense());
STATE.transactions = [];
t('inDaysText', [0,1,5,90,800].map(SV.inDaysText).join('|') === 'hoje|amanhã|em 5 dias|em 3 meses|em 2 anos', [0,1,5,90,800].map(SV.inDaysText).join('|'));
// forecast
STATE.transactions = [{id:'t2',type:'expense',amount:10000,category:'Lazer',date:today,accountId:'a1'}];
STATE.savings = []; STATE.savingMoves = [];
const f = A.monthForecast();
const day = Number(today.slice(8,10)), total = fmt.daysInMonth(mk);
t('forecast remaining days', f.remaining === total - day);
t('previsão: com menos de 5 dias de registos e sem histórico, o dia a dia fica de fora', f.projVar === 0 && f.early === true, JSON.stringify(f));
t('forecast = saldo + depois + por receber - por pagar - dia a dia', f.forecast === f.balance + f.later + f.pendingIn - f.pendingOut - f.projVar, JSON.stringify(f));
// orçamento
const B = N;
const prev1 = fmt.shiftMonth(mk, -1), prev2 = fmt.shiftMonth(mk, -2), prev3 = fmt.shiftMonth(mk, -3), next1 = fmt.shiftMonth(mk, 1);
STATE.categories = [{id:'c1',name:'Lazer',type:'expense'},{id:'c2',name:'Alimentação',type:'expense'},{id:'c3',name:'Roupas',type:'expense'}];
STATE.budgetPlans = [{month:prev2,limits:{Lazer:20000}},{month:mk,limits:{Lazer:40000,'Alimentação':60000}}];
t('planFor: mês sem plano próprio usa o anterior', B.planFor(prev1).month === prev2 && B.planFor(next1).month === mk && B.planFor(prev3) === null);
t('limitsFor mês passado = limites da altura', B.limitsFor(prev1).Lazer === 20000);
STATE.recurring = [{id:'r1',type:'expense',category:'Alimentação',amount:5000,description:'Gás',frequency:'monthly',startDate:prev3+'-01',endDate:null,active:true}];
STATE.transactions = [
  {id:'b1',type:'expense',amount:10000,category:'Lazer',date:mk+'-01',accountId:'a1'},
  {id:'b2',type:'expense',amount:5000,category:'Alimentação',date:mk+'-01',accountId:'a1',recurringId:'r1',recurringDate:mk+'-01'},
  {id:'b3',type:'expense',amount:7000,category:'Roupas',date:mk+'-01',accountId:'a1'},
  {id:'b4',type:'income',amount:90000,category:'Salário',date:mk+'-01',accountId:'a1'},
  {id:'p1',type:'expense',amount:25000,category:'Lazer',date:prev1+'-03',accountId:'a1'},
  {id:'p2',type:'expense',amount:30000,category:'Alimentação',date:prev1+'-03',accountId:'a1'},
  {id:'p3',type:'expense',amount:18500,category:'Lazer',date:prev2+'-03',accountId:'a1'},
];
const vs = B.variableSpend(mk);
t('variableSpend ignora contas fixas e receitas', vs.Lazer === 10000 && !vs['Alimentação'] && vs.Roupas === 7000 && Object.keys(vs).length === 2, JSON.stringify(vs));
t('paceStatus', [B.paceStatus(0,0,0.5), B.paceStatus(110,100,0.5), B.paceStatus(70,100,0.5), B.paceStatus(50,100,0.5), B.paceStatus(20,100,0.05), B.paceStatus(90,100,1)].join() === 'none,over,ahead,ok,ok,ok');
const ov = B.budgetOverview(mk);
const dl = total - day + 1;
t('overview: total, gasto, fora do plano', ov.total === 100000 && ov.spentAll === 17000 && ov.outside === 7000 && ov.left === 83000, JSON.stringify({t:ov.total,s:ov.spentAll,o:ov.outside,l:ov.left}));
t('overview: por dia arredondado a 100', ov.daysLeft === dl && ov.perDay === Math.floor(83000 / dl / 100) * 100, ov.perDay);
const pv = B.budgetOverview(prev1);
t('mês passado: plano da altura e progresso 1', pv.total === 20000 && pv.left === 20000 - 55000 && pv.progress === 1 && pv.status === 'over' && pv.perDay === 0);
const sg = B.suggestedLimits(mk);
t('suggestedLimits: média dos meses com movimentos, arredondada a 1000', sg.Lazer === 22000 && sg['Alimentação'] === 15000, JSON.stringify(sg));
STATE.transactions.push({id:'adj1',type:'expense',amount:3000,category:'Acerto de saldo',date:mk+'-01',accountId:'a1',kind:'adjust'},{id:'off1',type:'expense',amount:4000,category:'Lazer',date:mk+'-01',accountId:null,offBook:true});
t('variableSpend ignora acertos e o apoio de antes da app', (() => { const v = B.variableSpend(mk); return v.Lazer === 10000 && !v['Acerto de saldo']; })(), JSON.stringify(B.variableSpend(mk)));
STATE.transactions = STATE.transactions.filter((x) => x.id !== 'adj1' && x.id !== 'off1');
{
  const dimM = fmt.daysInMonth(mk), pc = B.monthPace(mk, 30000, mk + '-10');
  t('monthPace: acumulado até hoje e ritmo', pc.tDay === 10 && pc.cum.length === 10 && pc.cum[0] === 17000 && pc.cum[9] === 17000 && pc.spent === 17000 && pc.rate === 1700, JSON.stringify(pc));
  t('monthPace: projeção e dia em que passa o plano', pc.proj === 17000 + 1700 * (dimM - 10) && pc.crossDay === 18 && pc.overDay === null, JSON.stringify({ proj: pc.proj, cross: pc.crossDay }));
  t('monthPace: dentro do plano não marca dia', B.monthPace(mk, 100000, mk + '-10').crossDay === null);
  const pp = B.monthPace(prev1, 20000, mk + '-10');
  t('monthPace: mês passado sem projeção e com o dia em que passou', pp.proj === null && pp.overDay === 3 && pp.cum.length === fmt.daysInMonth(prev1) && pp.spent === 55000, JSON.stringify({ o: pp.overDay, s: pp.spent }));
  const pf = B.monthPace(next1, 30000, mk + '-10');
  t('monthPace: mês futuro vazio', pf.cum.length === 0 && pf.spent === 0 && pf.proj === null);
  STATE.transactions.push({id:'fut1',type:'expense',amount:2000,category:'Lazer',date:mk+'-20',accountId:'a1'});
  t('monthPace: registado para depois de hoje conta hoje', B.monthPace(mk, 30000, mk + '-10').spent === 19000);
  STATE.transactions = STATE.transactions.filter((x) => x.id !== 'fut1');
  const ph = B.planHistory(mk, 3);
  t('planHistory: gasto e plano de cada mês', ph.map((h) => h.spent + '/' + h.plan).join() === '18500/20000,55000/20000,17000/100000', ph.map((h) => h.spent + '/' + h.plan).join());
}
const hist = B.categoryHistory('Lazer', mk, 3);
t('categoryHistory', hist.map((h) => h.spent + '/' + h.limit).join() === '18500/20000,25000/20000,10000/40000', hist.map((h) => h.spent + '/' + h.limit).join());
t('alerta 80%', B.budgetAlert('Lazer', mk, 30000, 33000) === 'Lazer: já usaste 83% do limite', B.budgetAlert('Lazer', mk, 30000, 33000));
t('alerta limite passado', B.budgetAlert('Lazer', mk, 33000, 45000) === 'Lazer ficou ' + fmt.formatKz(5000) + ' além do limite');
t('sem alerta abaixo de 80% ou já avisado', B.budgetAlert('Lazer', mk, 1000, 2000) === null && B.budgetAlert('Lazer', mk, 33000, 35000) === null && B.budgetAlert('Lazer', mk, 45000, 47000) === null);
STATE.transactions.push({id:'b5',type:'expense',amount:90000,category:'Roupas',date:mk+'-02',accountId:'a1'});
t('alerta do plano todo para categoria sem limite', B.budgetAlert('Roupas', mk, 7000, 97000) === 'O mês ficou ' + fmt.formatKz(7000) + ' além do plano', B.budgetAlert('Roupas', mk, 7000, 97000));

// ---- Acertar saldo (movimento kind 'adjust': conta em tudo) ----
STATE.kilapes = []; STATE.savingMoves = []; STATE.savings = [];
STATE.transactions = [{id:'z1',type:'expense',amount:10000,category:'Lazer',date:today,accountId:'a1'}, CT.adjustTx('adj1','a1',-5000,today)];
STATE.transfers = [{id:'x1',fromId:'a1',toId:'a2',amount:20000,date:today}];
t('acerto negativo = despesa "Acerto de saldo"', STATE.transactions[1].type === 'expense' && STATE.transactions[1].amount === 5000 && STATE.transactions[1].category === 'Acerto de saldo');
t('acerto positivo = receita', CT.adjustTx('q','a1',3000,today).type === 'income' && CT.adjustTx('q','a1',3000,today).amount === 3000);
t('acerto entra no saldo da conta', F.accountBalance('a1') === 100000-10000-20000-5000, F.accountBalance('a1'));
t('acerto não mexe na outra conta', F.accountBalance('a2') === 20000, F.accountBalance('a2'));
t('total = soma das contas com acerto', F.totalBalance() === F.accountBalance('a1') + F.accountBalance('a2'), F.totalBalance());
t('acerto NÃO conta como saída do mês (só mexe no saldo)', A.monthLine(mk).out.total === 10000, A.monthLine(mk).out.total);
t('acerto não conta no orçamento (é uma correção, não um gasto)', B.variableSpend(mk)['Acerto de saldo'] === undefined, JSON.stringify(B.variableSpend(mk)));
{ const keepR = STATE.recurring, keepT = STATE.transactions;
  STATE.recurring = [{id:'rr',type:'expense',category:'Moradia',amount:180000,description:'Renda',frequency:'monthly',startDate:today,endDate:null,active:true}];
  STATE.transactions = [{id:'w1',type:'expense',amount:180000,category:'Moradia',description:'renda ',date:today,accountId:'a1'},{id:'w2',type:'expense',amount:9000,category:'Moradia',description:'Lâmpadas',date:today,accountId:'a1'}];
  t('conta fixa = ligada a uma recorrente (sem ligação, conta no dia a dia; a ligação é a Fase 2)', B.variableSpend(mk)['Moradia'] === 189000, JSON.stringify(B.variableSpend(mk)));
  t('…e no ritmo do mês', B.monthPace(mk, 50000, today).spent === 189000, B.monthPace(mk, 50000, today).spent);
  STATE.recurring = keepR; STATE.transactions = keepT; }
STATE.transactions.push(CT.adjustTx('adj2','a2',3000,fmt.shiftMonth(mk,1)+'-05'));
t('acerto futuro fora do fim do mês', F.netWorthAtMonthEnd(mk) === 100000-10000-5000, F.netWorthAtMonthEnd(mk));
t('sem limite sugerido para acertos', !('Acerto de saldo' in B.suggestedLimits(fmt.shiftMonth(mk,1))), JSON.stringify(B.suggestedLimits(fmt.shiftMonth(mk,1))));
STATE.transfers = [];
// ---- Categoria sugerida ----
STATE.categories = [{id:'e1',name:'Alimentação',type:'expense'},{id:'e2',name:'Transporte',type:'expense'},{id:'e3',name:'Lazer',type:'expense'},{id:'i1',name:'Salário',type:'income'}];
STATE.transactions = [
 {id:'s1',type:'expense',amount:1,category:'Lazer',description:'Kero compras',date:today,accountId:'a1'},
 {id:'s2',type:'expense',amount:1,category:'Alimentação',description:'Kero',date:past(-1),accountId:'a1'},
 {id:'s3',type:'expense',amount:1,category:'Alimentação',description:'Kero mercado',date:past(-2),accountId:'a1'},
 {id:'s4',type:'expense',amount:1,category:'Transporte',description:'x',date:past(-3),accountId:'a1',recurringId:'r'}];
t('sugestão: mesma descrição (a mais recente)', F.suggestCategory('kero', 'expense') === 'Alimentação', F.suggestCategory('kero', 'expense'));
t('sugestão: primeira palavra, a mais usada', F.suggestCategory('Kero Talatona', 'expense') === 'Alimentação', F.suggestCategory('Kero Talatona', 'expense'));
t('sugestão: prefixo enquanto escreves', F.suggestCategory('Ker', 'expense') === 'Alimentação', F.suggestCategory('Ker', 'expense'));
t('sugestão: palavras-chave (Uber → Transporte)', F.suggestCategory('Uber para o trabalho', 'expense') === 'Transporte', F.suggestCategory('Uber para o trabalho', 'expense'));
t('sugestão: família de ícones (Almoço → Alimentação)', F.suggestCategory('Almoço', 'expense') === 'Alimentação', F.suggestCategory('Almoço', 'expense'));
t('sugestão: sem pista → null', F.suggestCategory('xyzw', 'expense') === null && F.suggestCategory('ab', 'expense') === null);
t('sugestão: respeita o tipo', F.suggestCategory('Salário de maio', 'income') === 'Salário', F.suggestCategory('Salário de maio', 'income'));
t('última categoria usada (ignora recorrentes)', F.lastUsedCategory('expense') === 'Lazer', F.lastUsedCategory('expense'));

// ---- Recorrentes: nada automático sem escolha; aviso do que foi registado ----
const RC = N;
t('regra sem autoPost não é automática', RC.isAuto({}) === false && RC.isAuto({autoPost:false}) === false && RC.isAuto({autoPost:true}) === true);
t('aviso de 1 automática', RC.autoPostedText([{description:'Netflix',amount:7500}]) === 'Registei Netflix (' + fmt.formatKz(7500) + '), automática.', RC.autoPostedText([{description:'Netflix',amount:7500}]));
t('aviso de várias', RC.autoPostedText([{description:'A',amount:1},{description:'B',amount:1},{description:'A',amount:1}]) === 'Registei 3 recorrentes automáticas: A, B.');
t('sem nada registado, sem aviso', RC.autoPostedText([]) === '');
// ---- Ritmo do orçamento: margem de 5 % ----
const BG = N;
t('ritmo 3% acima → ainda a tempo', BG.paceStatus(51500, 100000, 0.5) === 'ok', BG.paceStatus(51500, 100000, 0.5));
t('ritmo 8% acima → acima do ritmo', BG.paceStatus(54000, 100000, 0.5) === 'ahead', BG.paceStatus(54000, 100000, 0.5));
t('início do mês (menos de 25% gasto) → sem alarme', BG.paceStatus(20000, 100000, 0.1) === 'ok', BG.paceStatus(20000, 100000, 0.1));
// ---- Movimentos: o extrato (core/ledger.js) ----
const L = N;
const d0 = mk + '-01', d2 = mk + '-02', d3 = mk + '-03';
const mvPrev = fmt.shiftMonth(mk, -1);
STATE.accounts = [{id:'a1',name:'Banco BAI',openingBalance:100000},{id:'a2',name:'Dinheiro',openingBalance:5000}];
STATE.people = [{id:'pa',name:'Ana Paula'}];
STATE.savings = [{id:'i1',name:'Cofre'}];
STATE.categories = [{id:'e1',name:'Transporte',type:'expense'},{id:'e2',name:'Alimentação',type:'expense'},{id:'i1',name:'Salário',type:'income'}];
STATE.transactions = [
 {id:'x1',type:'income',amount:50000,category:'Salário',description:'Salário',date:d0,accountId:'a1'},
 {id:'x2',type:'expense',amount:1500,category:'Transporte',description:'Táxi',date:d2,accountId:'a2'},
 {id:'x3',type:'expense',amount:1500,category:'Transporte',description:'Taxi',date:d3,accountId:'a2'},
 {id:'x4',type:'expense',amount:3000,category:'Apoio a pessoas',description:'Kilape perdoado',date:d3,accountId:'a1',personId:'pa',forgiveId:'kf'},
 {id:'x5',type:'expense',amount:9000,category:'Apoio a pessoas',description:'Propinas',date:d3,accountId:null,personId:'pa',offBook:true},
 {id:'x6',type:'expense',amount:2000,category:'Acerto de saldo',description:'',date:d3,accountId:'a1',kind:'adjust'},
 {id:'x7',type:'expense',amount:800,category:'Alimentação',description:'Pão',date:mvPrev+'-10',accountId:'a2'},
 {id:'x8',type:'expense',amount:500,category:'Transporte',description:'Táxi',date:mvPrev+'-02',accountId:'a2',recurringId:'rz'}];
STATE.transfers = [{id:'tr1',fromId:'a1',toId:'a2',amount:20000,date:d2,note:'ATM'}];
STATE.savingMoves = [{id:'sm1',potId:'i1',kind:'in',amount:10000,date:d2,accountId:'a1'},{id:'sm2',potId:'i1',kind:'value',amount:300,date:d2},{id:'sm3',potId:'i1',kind:'in',amount:7000,date:d2,accountId:null}];
STATE.kilapes = [{id:'kl',personId:'pa',kind:'lend',amount:6000,date:d2,accountId:'a1'},{id:'kf',personId:'pa',kind:'forgive',amount:3000,date:d3,accountId:'a1',txId:'x4'},{id:'kn',personId:'pa',kind:'lend',amount:999,date:d2,accountId:null}];
STATE.recurring = [];
const all = L.ledger();
t('extrato junta tx, transferência, guardar e kilape (sem valor, sem perdão, sem os sem conta)', all.map((e) => e.id).sort().join() === 'kl,sm1,tr1,x1,x2,x3,x4,x5,x6,x7,x8', all.map((e) => e.id).sort().join());
t('extrato do mais recente para o mais antigo', all.every((e, i) => !i || all[i - 1].date >= e.date));
const byId = (list, id) => list.find((e) => e.id === id);
t('todas as contas: transferência não mexe no total', byId(all, 'tr1').cash === 0);
t('perdão e apoio de antes da app não mexem no saldo; nenhum conta como gasto do mês', byId(all, 'x4').cash === 0 && byId(all, 'x5').cash === 0 && byId(all, 'x4').spend === 0 && byId(all, 'x5').spend === 0);
t('guardar e emprestar tiram do saldo, não são gasto', byId(all, 'sm1').cash === -10000 && byId(all, 'kl').cash === -6000 && byId(all, 'kl').spend === 0);
const a1 = L.withBalance(L.ledger('a1'), 'a1');
t('numa conta: a transferência sai com sinal', byId(a1, 'tr1').cash === -20000 && byId(L.ledger('a2'), 'tr1').cash === 20000);
t('fica: o mais recente = saldo da conta', a1[0].after === F.accountBalance('a1'), a1[0].after + ' vs ' + F.accountBalance('a1'));
t('fica: cada linha = a de cima menos o movimento de cima', a1.every((e, i) => !i || Math.abs(e.after - (a1[i - 1].after - a1[i - 1].cash)) < 0.001));
t('fica: o mais antigo menos ele = saldo inicial', Math.abs(a1[a1.length - 1].after - a1[a1.length - 1].cash - 100000) < 0.001, a1[a1.length - 1].after);
const ser = L.accountSeries('a1', mk);
t('saldo da conta no mês: começa no fim do mês anterior e acaba no de hoje', ser[0] === 100000 && ser[ser.length - 1] === F.accountBalance('a1'), JSON.stringify(ser.slice(0, 4)));
const f0 = { period: 'month', from: '', to: '', types: [], cats: [], min: 0, max: 0 };
const inMk = all.filter((e) => e.date.slice(0, 7) === mk);
const pick = (f) => inMk.filter((e) => L.matchFilter(e, f)).map((e) => e.id).sort().join();
t('filtro despesas inclui apoio, mas não acertos', pick({ ...f0, types: ['expense'] }) === 'x2,x3,x4,x5', pick({ ...f0, types: ['expense'] }));
t('filtro pessoas = kilapes + apoio', pick({ ...f0, types: ['people'] }) === 'kl,x4,x5', pick({ ...f0, types: ['people'] }));
t('filtro acertos', pick({ ...f0, types: ['adjust'] }) === 'x6');
t('filtro entre contas + guardado (ou)', pick({ ...f0, types: ['transfer', 'save'] }) === 'sm1,tr1');
t('filtro categoria e valor (e)', pick({ ...f0, cats: ['Transporte'], min: 1000, max: 1500 }) === 'x2,x3' && pick({ ...f0, cats: ['Transporte'], min: 1600 }) === '');
t('contagem de filtros', L.filterCount(f0) === 0 && L.filterCount({ ...f0, period: '3m', types: ['expense'], min: 1 }) === 3);
const r3 = L.periodRange({ ...f0, period: '3m' }, mk);
t('período: últimos 3 meses', r3.from === fmt.shiftMonth(mk, -2) + '-01' && r3.to === mk + '-31', JSON.stringify(r3));
t('período: datas trocadas endireitam', JSON.stringify(L.periodRange({ ...f0, period: 'custom', from: d3, to: d0 }, mk)) === JSON.stringify({ from: d0, to: d3 }));
const tt = L.totals(inMk);
t('totais do mês: entrou, gastaste, entrou/saiu do saldo', tt.in === 50000 && tt.out === 9000 && tt.income === 50000 && tt.spend === 3000 && tt.cashIn === 50000 && tt.cashOut === 1500 + 1500 + 2000 + 10000 + 6000, JSON.stringify(tt));
const ds = L.dailySpend(all, mk);
t('gasto por dia', ds.length === fmt.daysInMonth(mk) && ds[1] === 1500 && ds[2] === 1500, JSON.stringify(ds.slice(0, 4)));
const pace = L.paceVsLastMonth(all, mk);
t('comparação com o mês anterior até ao mesmo dia', pace && pace.prevKey === mvPrev && pace.now === L.dailySpend(all, mk).slice(0, pace.day).reduce((s, x) => s + x, 0) && pace.diff === pace.now - pace.prev, JSON.stringify(pace));
t('sem gastos no mês anterior → sem comparação', L.paceVsLastMonth(all, fmt.shiftMonth(mk, -5)) === null);
const bs = L.barScale([0, 1000, 900, 205000, 800]);
t('barras: um dia enorme leva corte', bs.broken.join() === '3' && Math.round(bs.cap) === 1150, JSON.stringify(bs));
t('barras: sem dia enorme, escala até ao maior', L.barScale([100, 200, 150]).cap === 200 && L.barScale([100, 200, 150]).broken.length === 0);
const sr = L.searchLedger('taxi');
t('pesquisa sem acentos e em todos os meses', sr.map((e) => e.id).sort().join() === 'x2,x3,x8', sr.map((e) => e.id).sort().join());
t('pesquisa pelo valor com milhares', L.searchLedger('1.500').map((e) => e.id).sort().join() === 'x2,x3', L.searchLedger('1.500').map((e) => e.id).join());
t('pesquisa pelo nome da pessoa, conta e aplicação', L.searchLedger('ana').some((e) => e.id === 'kl') && L.searchLedger('cofre').some((e) => e.id === 'sm1') && L.searchLedger('atm').some((e) => e.id === 'tr1'));
t('pesquisa desde uma data', L.searchLedger('taxi', mk + '-01').length === 2);
const ss = L.searchSummary(sr);
t('resposta: total, vezes, média por mês', ss.measure === 'spend' && ss.total === 3500 && ss.count === 3 && ss.months === 2 && ss.perMonth === 1750 && ss.top.key === mk, JSON.stringify(ss));
t('resposta: receitas quando não há gasto', L.searchSummary(L.searchLedger('salario')).measure === 'income');
const hb = L.habits('expense');
t('habituais: 2 vezes em 90 dias, a mesma descrição (sem acentos)', hb.length === 1 && hb[0].description === 'Taxi' && hb[0].count === 2 && hb[0].amount === 1500 && hb[0].accountId === 'a2', JSON.stringify(hb));
STATE.recurring = [{ id: 'rq', type: 'expense', category: 'Transporte', amount: 1, frequency: 'monthly', startDate: '2026-01-31', active: true }];
t('o que falta pagar este mês', JSON.stringify(L.billsDue(mk)) === JSON.stringify({ count: 1, total: 1 }), JSON.stringify(L.billsDue(mk)));
t('próxima vez de uma recorrente (dia 31 → fim do mês)', RC.nextOccurrence(STATE.recurring[0], '2026-02-01') === '2026-02-28', RC.nextOccurrence(STATE.recurring[0], '2026-02-01'));
t('ritmo de uma recorrente', RC.ruleRhythm({ frequency: 'monthly', startDate: '2026-01-12' }) === 'todos os meses, dia 12' && RC.ruleRhythm({ frequency: 'weekly', startDate: '2026-12-11' }) === 'todas as semanas, às sextas' && RC.ruleRhythm({ frequency: 'yearly', startDate: '2026-03-05' }) === 'todos os anos, a 5 de março');
t('recorrente acabada não tem próxima', RC.nextOccurrence({ frequency: 'monthly', startDate: '2026-01-12', endDate: '2026-02-01' }, '2026-03-01') === null);
STATE.transactions.push({id:'fut',type:'income',amount:7000,category:'Salário',description:'Agendado',date:fmt.localISO(new Date(Date.now()+3*864e5)),accountId:'a1'});
t('saldo de hoje sem o que está registado para depois', L.balanceOn('a1') === F.accountBalance('a1') - 7000, L.balanceOn('a1') + ' vs ' + F.accountBalance('a1'));
t('saldo no mês acaba no de hoje (sem o agendado)', L.accountSeries('a1', mk).pop() === L.balanceOn('a1'));
STATE.transactions.pop();

// ---- Análises (core/analysis.js), com um "hoje" fixo ----
{
const T = '2026-06-15';
STATE.accounts = [{id:'a1',name:'Banco',openingBalance:100000}];
STATE.people = [{id:'pa',name:'Ana Paula'}];
STATE.savings = [{id:'p1',name:'Cofre'}];
STATE.recurring = []; STATE.transfers = [];
const ex = (id, amount, category, description, date, more = {}) => ({id,type:'expense',amount,category,description,date,accountId:'a1',...more});
STATE.transactions = [
 {id:'i0',type:'income',amount:100000,category:'Salário',description:'Salário',date:'2026-03-01',accountId:'a1'},
 ex('m3',6000,'Alimentação','Mercado','2026-03-10'), ex('m4',6000,'Alimentação','Mercado','2026-04-10'), ex('l4',9000,'Lazer','Cinema','2026-04-20'), ex('m5',6000,'Alimentação','Mercado','2026-05-10'),
 {id:'i1',type:'income',amount:200000,category:'Salário',description:'Salário',date:'2026-06-01',accountId:'a1'},
 ex('r1',30000,'Casa','Renda','2026-06-05',{recurringId:'rr'}),
 ex('p1',2000,'Alimentação','Pão','2026-06-06'), ex('p2',2000,'Alimentação','Pão','2026-06-08'), ex('p3',3000,'Alimentação','pão ','2026-06-10'),
 ex('s1',10000,'Apoio a pessoas','Propinas','2026-06-09',{personId:'pa'}),
 ex('fu',50000,'Alimentação','Rancho','2026-06-20')];
STATE.savingMoves = [{id:'sm',potId:'p1',kind:'in',amount:20000,date:'2026-06-12',accountId:'a1'}];
STATE.kilapes = [{id:'kk',personId:'pa',kind:'lend',amount:5000,date:'2026-06-13',accountId:'a1'}];
const fl = A.monthLine('2026-06', T);
t('linha: entrou e saiu por grupo', fl.in.total === 200000 && fl.in.other === 200000 && fl.out.fixed === 30000 && fl.out.daily === 7000 && fl.out.support === 10000 && fl.out.spend === 47000 && fl.out.people === 5000 && fl.out.total === 52000, JSON.stringify(fl));
t('linha: sobrou, guardado (cofre sem meta = poupança) e o que ficou', fl.left === 148000 && fl.saved.saving === 20000 && fl.saved.total === 20000 && fl.kept === 128000, JSON.stringify(fl));
t('linha: sem o que está para depois de hoje', !fl.names.dailyCats.includes('Rancho') && fl.out.daily === 7000);
const cn = A.compareToNormal('2026-06', T);
t('normal: 3 meses anteriores até ao mesmo dia', cn && cn.months.join() === '2026-03,2026-04,2026-05' && cn.day === 15, JSON.stringify(cn));
t('normal: diferenças da maior para a menor', cn.rows.map((r) => r.cat + ':' + r.diff).join() === 'Casa:30000,Apoio a pessoas:10000,Alimentação:1000', cn.rows.map((r) => r.cat + ':' + r.diff).join());
t('normal: sem meses anteriores, nada a comparar', A.compareToNormal('2026-03', T) === null);
t('saldo de hoje sem o agendado', A.totalBalanceOn(T) === F.totalBalance() + 50000, A.totalBalanceOn(T) + ' vs ' + F.totalBalance());
const fc = A.monthForecast(T);
t('previsão: agendado, dia a dia ao ritmo e dias que faltam', fc.later === -50000 && fc.projVar === 17000 && fc.remaining === 15 && fc.forecast === fc.balance - 50000 - 17000, JSON.stringify(fc));
const col = A.costOfLiving(T);
t('custo do mês: média dos 3 meses completos', col && col.avg === 9000 && col.months.join() === '2026-03,2026-04,2026-05' && col.trend === null, JSON.stringify(col));
t('ano: meses até hoje', A.yearByMonth('2026', T).map((m) => m.key).join() === '2026-01,2026-02,2026-03,2026-04,2026-05,2026-06');
const yc = A.yearCategories('2026', T);
t('ano: categorias com média pelos meses com registos', yc[0].cat === 'Casa' && yc.find((c) => c.cat === 'Alimentação').value === 25000 && yc.find((c) => c.cat === 'Alimentação').perMonth === 6250, JSON.stringify(yc));
t('categoria mês a mês', A.categoryMonths('Alimentação', '2026-06', 4, T).map((m) => m.value).join() === '6000,6000,6000,7000');
const PR = N;
t('em quê: junta pela descrição', PR.categoryProducts('Alimentação', '2026-06', T).map((g) => g.name + ':' + g.count).join() === 'Pão:3', JSON.stringify(PR.categoryProducts('Alimentação', '2026-06', T)));
}

// ---- Recorrentes (core/rec-insights.js), com um "hoje" fixo ----
{
const RI = N;
const T = '2026-06-15';
STATE.accounts = [{id:'a1',name:'Banco',openingBalance:100000},{id:'a2',name:'Dinheiro',openingBalance:5000}];
STATE.people = []; STATE.savings = []; STATE.savingMoves = []; STATE.kilapes = []; STATE.transfers = []; STATE.recDismissed = [];
const rule = (id, type, amount, description, frequency, startDate, accountId, more = {}) => ({id,type,amount,description,category:type==='income'?'Salário':'Moradia',frequency,startDate,endDate:null,active:true,autoPost:false,nextIndex:0,accountId,createdAt:'2026-06-01',...more});
STATE.recurring = [
 rule('rS','income',300000,'Salário','monthly','2026-01-25','a1'),
 rule('rR','expense',100000,'Renda','monthly','2026-01-05','a1'),
 rule('rI','expense',20000,'Internet','monthly','2026-01-12','a1'),
 rule('rP','expense',30000,'Propinas','monthly','2026-03-20','a2'),
 rule('rY','expense',120000,'Seguro','yearly','2026-09-10','a1'),
 rule('rW','income',5000,'Explicações','weekly','2026-06-05','a2',{endDate:'2026-08-31'})];
const lk = (id, r, amount, recurringDate, date, accountId) => ({id,type:r.type,amount,category:r.category,description:r.description,date,accountId,recurringId:r.id,recurringDate});
const [rS, rR, , , , rW] = STATE.recurring;
STATE.transactions = [
 lk('s4',rS,280000,'2026-04-25','2026-04-25','a1'), lk('s5',rS,300000,'2026-05-25','2026-05-27','a1'),
 lk('r5',rR,100000,'2026-05-05','2026-05-05','a1'), lk('r6',rR,100000,'2026-06-05','2026-06-05','a1'),
 lk('w1',rW,5000,'2026-06-05','2026-06-05','a2'), lk('w2',rW,5000,'2026-06-12','2026-06-12','a2'),
 ...['04','05','06'].map((m) => ({id:'g'+m,type:'expense',amount:15000,category:'Saúde',description:'Ginásio',date:'2026-'+m+'-03',accountId:'a1'}))];
const items = RI.recItems('2026-06', T);
const b = RI.monthBalance(items);
t('recorrentes: entra e sai no mês, feito e atrasado', b.inTotal === 320000 && b.inDone === 10000 && b.outTotal === 150000 && b.outDone === 100000 && b.outLate === 20000 && b.net === 170000, JSON.stringify(b));
t('recorrentes: semanal num mês normal', RI.monthlyValue(rW) === 21666.67, RI.monthlyValue(rW));
const sp = RI.recurringSplit(T);
t('recorrentes: um mês normal (anuais ÷ 12)', sp.outTotal === 160000 && sp.inTotal === 321666.67 && fmt.formatPct(fmt.pctOf(sp.outTotal, sp.inTotal)) === '50%' && sp.outs.map((x) => x.rule.id).join() === 'rR,rP,rI,rY', JSON.stringify({ i: sp.inTotal, o: sp.outTotal }));
const cp = RI.cashPlan(T);
t('chega: o real até hoje e o previsto depois', cp.days[3].value === 540000 && cp.days[14].value === 430000 && cp.low.day === 20 && cp.low.value === 405000 && cp.end === 710000, JSON.stringify({ d4: cp.days[3], d15: cp.days[14], low: cp.low, end: cp.end }));
const a2 = cp.accounts.find((x) => x.id === 'a2'), a1 = cp.accounts.find((x) => x.id === 'a1');
t('chega: conta a conta (no Dinheiro faltam 10.000 para as Propinas)', a2.short === 10000 && a2.minDay === 20 && a2.culprit.rule.id === 'rP' && a1.short === 0 && a1.min === 415000, JSON.stringify(cp.accounts.map((x) => ({ id: x.id, min: x.min, short: x.short }))));
t('chega: até o salário entrar', cp.anchor.name === 'Salário' && cp.anchor.day === 25 && cp.anchor.outBefore === 50000 && cp.anchor.inBefore === 5000, JSON.stringify(cp.anchor));
const nx = RI.nextMonths(6, T);
t('próximos meses: o mais apertado é o da anual', nx.tight.key === '2026-09' && nx.tight.yearly === 120000 && nx.months[0].in === 300000 + 5 * 5000, JSON.stringify(nx.months.map((m) => m.key + ':' + m.in + '/' + m.out)));
t('próximos meses: uma entrada que acaba', nx.ends.length === 1 && nx.ends[0].rule.id === 'rW' && nx.ends[0].from === '2026-09', JSON.stringify(nx.ends.map((e) => e.from)));
const ch = RI.valueChanges(T);
t('mudou de valor: o salário subiu em maio', ch.length === 1 && ch[0].rule.id === 'rS' && ch[0].from === 280000 && ch[0].to === 300000 && ch[0].since === '2026-05' && fmt.formatPct(ch[0].pct) === '7%' && !ch[0].stale, JSON.stringify(ch.map((c) => ({ id: c.rule.id, k: c.kind, f: c.from, to: c.to }))));
const sg = RI.suggestions(T);
t('parece recorrente: o ginásio de 3 meses', sg.length === 1 && sg[0].name === 'Ginásio' && sg[0].amount === 15000 && sg[0].day === 3 && RI.suggestionStart(sg[0]) === '2026-07-03', JSON.stringify(sg));
STATE.recDismissed = [sg[0].key];
t('parece recorrente: "Não é" não volta a aparecer', RI.suggestions(T).length === 0);
STATE.recDismissed = [];
const h = RI.ruleHistory(rS, T);
t('uma recorrente: cada vez, a tempo ou dias depois', h.map((x) => x.state).join() === 'missed,missed,missed,ok,late,open' && h[4].delay === 2, h.map((x) => x.state + (x.delay || '')).join());
t('uma recorrente: total do ano', RI.ruleYearTotal(rS, 2026) === 580000);
STATE.recurring = []; STATE.transactions = [];
}
{ // Futuro: o que guardas por mês, ritmo, previsão, disponibilidade
const sm = (n) => fmt.shiftMonth(mk, n);
const dISO = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
STATE.transactions = [1, 2, 3].map((n) => ({ id: 'fx' + n, type: 'expense', amount: 100000, category: 'Lazer', date: sm(-n) + '-05', accountId: 'a1' }));
STATE.goals = [{ id: 'gA', name: 'Viagem', target: 300000, deadline: SV.isoInMonths(6), createdAt: sm(-3) + '-01' }, { id: 'gE', name: 'Fundo', target: 300000, emergency: true }];
STATE.savings = [
  { id: 'pA', name: 'Cofre', invest: 'cash', goalId: 'gA' }, { id: 'pE', name: 'Emerg', invest: 'cash', goalId: 'gE' },
  { id: 'pD', name: 'DP velho', invest: 'dp', rate: 10, maturity: dISO(-1) }, { id: 'pD2', name: 'DP', invest: 'dp', rate: 10, maturity: dISO(10) },
  { id: 'pF', name: 'Fundo K', invest: 'fundo', rate: 0 }];
const mv = (id, potId, kind, amount, m, accountId) => ({ id, potId, kind, amount, date: sm(m) + '-08', accountId: accountId || null });
STATE.savingMoves = [mv('a3', 'pA', 'in', 10000, -3, 'a1'), mv('a2', 'pA', 'in', 20000, -2, 'a1'), mv('a1', 'pA', 'in', 30000, -1, 'a1'), mv('a0', 'pA', 'in', 5000, 0, 'a1'),
  mv('ai', 'pA', 'in', 50000, -1), mv('av', 'pA', 'value', 1000, -1), mv('e1', 'pE', 'in', 150000, -1, 'a1'),
  mv('d1', 'pD', 'in', 200000, -3, 'a1'), mv('d2', 'pD2', 'in', 100000, -3, 'a1'), mv('f1', 'pF', 'in', 50000, -3, 'a1')];
const A_ = new Set(['pA']);
t('futuro: guardado no mês só conta o que veio das contas', SV.savedInMonth(sm(-1), A_) === 30000 && SV.savedInMonth(sm(-1)) === 180000, SV.savedInMonth(sm(-1), A_) + '/' + SV.savedInMonth(sm(-1)));
const pc = SV.savingPace(A_, sm(-3));
t('futuro: ritmo = média dos meses completos', pc && pc.months === 3 && pc.avg === 20000, JSON.stringify(pc));
t('futuro: ritmo sem meses completos = null', SV.savingPace(A_, mk) === null);
const fc = SV.goalForecast(STATE.goals[0]);
t('futuro: a este ritmo chega 4 meses depois do prazo', fc.rate === 20000 && fc.reach === sm(10) && fc.late === 4, JSON.stringify(fc));
const nd = SV.goalsNeed();
t('futuro: só as metas com prazo pedem por mês', nd.rows.length === 1 && nd.rows[0].goal.id === 'gA' && nd.total === nd.rows[0].monthly && nd.rows[0].remaining === 184000, JSON.stringify(nd.rows.map((r) => [r.goal.id, r.monthly])));
const ec = SV.emergencyCover(STATE.goals[1]);
t('futuro: fundo de emergência em meses de despesas', ec.avg === 100000 && ec.months === 1.5 && ec.targetMonths === 3, JSON.stringify(ec));
const av = { hand: 0, locked: 0, swing: 0 }; STATE.savings.forEach((p) => { av[SV.potAvailability(p)] += SV.potValue(p.id); });
t('futuro: à mão / preso / a oscilar (depósito vencido fica à mão)', av.hand === 466000 && av.locked === 100000 && av.swing === 50000, JSON.stringify(av));
const mt = SV.maturingPots(30);
t('futuro: o que vence em breve, o mais próximo primeiro', mt.map((x) => x.p.id).join() === 'pD,pD2' && mt[0].days === -1 && mt[1].value === 100000, JSON.stringify(mt.map((x) => [x.p.id, x.days])));
STATE.goals = []; STATE.savings = []; STATE.savingMoves = []; STATE.transactions = [];
}
{ // subcategorias e etiquetas
const L2 = N;
const d = today;
STATE.accounts = [{ id: 'a1', name: 'BAI', openingBalance: 0 }];
STATE.categories = [{ id: 'c1', name: 'Alimentação', type: 'expense', subs: ['Supermercado', 'Restaurantes'] }, { id: 'c2', name: 'Transporte', type: 'expense', subs: ['Táxi'] }];
STATE.transfers = []; STATE.kilapes = []; STATE.savingMoves = []; STATE.recurring = []; STATE.people = [];
STATE.transactions = [
  { id: 's1', type: 'expense', amount: 6000, category: 'Alimentação', sub: 'Supermercado', description: 'Kero', date: d, accountId: 'a1' },
  { id: 's2', type: 'expense', amount: 4000, category: 'Alimentação', sub: 'Restaurantes', description: 'Jantar', date: d, accountId: 'a1', note: '#viagem-lisboa' },
  { id: 's3', type: 'expense', amount: 1000, category: 'Alimentação', description: 'Pão', date: d, accountId: 'a1' },
  { id: 's4', type: 'expense', amount: 3000, category: 'Transporte', sub: 'Táxi', description: 'Aeroporto', date: d, accountId: 'a1', note: '#viagem-lisboa #trabalho' },
  { id: 's5', type: 'expense', amount: 500, category: 'Transporte', description: 'Viagem de táxi', date: d, accountId: 'a1' }];
const ids = (l) => l.map((e) => e.id).sort().join();
t('sem etiquetas: "#viagem" procura "viagem" (descrição e notas)', ids(L2.searchLedger('#viagem')) === 's2,s4,s5', ids(L2.searchLedger('#viagem')));
t('pesquisa normal encontra a subcategoria e a antiga etiqueta (na nota)', ids(L2.searchLedger('supermercado')) === 's1' && ids(L2.searchLedger('trabalho')) === 's4', ids(L2.searchLedger('trabalho')));
t('"#" sozinho não procura nada', L2.searchLedger('#').length === 0);
const g0 = { period: 'month', from: '', to: '', types: [], cats: [], subs: [], min: 0, max: 0 };
const fl = (f) => ids(L2.ledger().filter((e) => L2.matchFilter(e, f)));
t('filtro subcategoria afina só a sua categoria', fl({ ...g0, cats: ['Alimentação', 'Transporte'], subs: [L2.subKey('Alimentação', 'Supermercado')] }) === 's1,s4,s5', fl({ ...g0, cats: ['Alimentação', 'Transporte'], subs: [L2.subKey('Alimentação', 'Supermercado')] }));
t('filtro "sem subcategoria"', fl({ ...g0, cats: ['Alimentação'], subs: [L2.subKey('Alimentação', '')] }) === 's3');
t('contagem com subcategorias', L2.filterCount({ ...g0, subs: ['x', 'y'] }) === 2);
const cs = A.categorySubs('Alimentação', mk);
t('em que parte: por subcategoria, sem subcategoria no fim', cs.map((x) => x.sub + ':' + x.value).join() === 'Supermercado:6000,Restaurantes:4000,:1000', JSON.stringify(cs));
t('subcategoria sugerida pela descrição', F.suggestSub('kero', 'Alimentação', 'expense') === 'Supermercado' && F.suggestSub('Pão', 'Alimentação', 'expense') === null);
t('subcategorias da categoria', F.catSubs('Transporte', 'expense').join() === 'Táxi' && F.catSubs('Nada', 'expense').length === 0);
t('habituais trazem a subcategoria', (() => { STATE.transactions.push({ id: 's6', type: 'expense', amount: 6000, category: 'Alimentação', sub: 'Supermercado', description: 'Kero', date: d, accountId: 'a1' }); const h = L2.habits('expense'); return h.length === 1 && h[0].sub === 'Supermercado'; })());
STATE.transactions = []; STATE.categories = [];
}
{ // conferir: data, gasto sem registo, acerto neutro, dias conferidos
const L3 = N;
const dd = (n) => fmt.localISO(new Date(Date.now() + n * 864e5));
STATE.accounts = [{ id: 'c1', name: 'Dinheiro', type: 'cash', openingBalance: 10000, checkedAt: dd(-5) }];
STATE.transfers = []; STATE.kilapes = []; STATE.savingMoves = []; STATE.recurring = []; STATE.people = []; STATE.categories = [];
STATE.transactions = [
  { id: 'r1', type: 'expense', amount: 2000, category: 'Alimentação', description: 'Pão', date: dd(-10), accountId: 'c1' },
  { id: 'r2', type: 'expense', amount: 1000, category: 'Outros', description: CT.UNRECORDED.expense, date: dd(-5), accountId: 'c1' },
  CT.adjustTx('r3', 'c1', -500, dd(-5)),
  { id: 'r4', type: 'expense', amount: 3000, category: 'Transporte', description: 'Táxi', date: dd(-1), accountId: 'c1' }];
t('saldo numa data passada ignora o que veio depois', L3.balanceOn('c1', dd(-5)) === 10000 - 2000 - 1000 - 500 && L3.balanceOn('c1') === 3500, L3.balanceOn('c1', dd(-5)));
const sp = L3.totals(L3.ledger().filter((e) => e.date >= dd(-5)));
t('gasto sem registo conta como gasto; o acerto não', sp.spend === 4000 && sp.cashOut === 4500, JSON.stringify(sp));
t('dia conferido: antes e no dia sim, depois não', F.reconciledAccount('c1', dd(-10)) && F.reconciledAccount('c1', dd(-5)) && !F.reconciledAccount('c1', dd(-4)));
t('conta sem conferir nunca está conferida', (() => { STATE.accounts[0].checkedAt = undefined; return F.reconciledAccount('c1', dd(-10)) === null; })());
STATE.transactions = []; STATE.accounts = [];
}
{ // Fase 1: a regra única dos 5 pilares e a mesma conta em todo o app
const L4 = N;
const B4 = N;
const P4 = N;
const SV4 = N;
const M = '2026-05', T4 = '2026-06-15';
STATE.accounts = [{ id: 'a1', name: 'Banco', openingBalance: 500000 }];
STATE.people = [{ id: 'pa', name: 'Ana' }]; STATE.recurring = []; STATE.budgetPlans = []; STATE.recDismissed = [];
STATE.categories = [];
STATE.goals = [{ id: 'gE', name: 'Emergência', emergency: true }, { id: 'gV', name: 'Viagem', target: 100000 }];
STATE.savings = [{ id: 'pE', name: 'Emerg', invest: 'cash', goalId: 'gE' }, { id: 'pV', name: 'DP viagem', invest: 'dp', goalId: 'gV' }, { id: 'pI', name: 'Fundo', invest: 'fundo' }, { id: 'pC', name: 'Cofre', invest: 'cash' }];
const tx = (id, type, amount, category, more = {}) => ({ id, type, amount, category, description: id, date: M + '-10', accountId: 'a1', ...more });
STATE.transactions = [
  tx('sal', 'income', 300000, 'Salário', { recurringId: 'rs', recurringDate: M + '-10' }), tx('frl', 'income', 50000, 'Freelance'),
  tx('ren', 'expense', 100000, 'Moradia', { recurringId: 'rr', recurringDate: M + '-10' }), tx('mer', 'expense', 20000, 'Alimentação'),
  tx('apo', 'expense', 15000, 'Apoio a pessoas', { personId: 'pa' }), tx('per', 'expense', 4000, 'Apoio a pessoas', { personId: 'pa', forgiveId: 'kf4' }),
  CT.adjustTx('adj', 'a1', -3000, M + '-10'), tx('sem', 'expense', 2500, 'Outros', { description: CT.UNRECORDED.expense })];
STATE.transfers = [{ id: 'trf', fromId: 'a1', toId: 'a1', amount: 1000, date: M + '-10' }];
STATE.kilapes = [{ id: 'kl', personId: 'pa', kind: 'lend', amount: 8000, date: M + '-11', accountId: 'a1' }, { id: 'kb', personId: 'pa', kind: 'borrow', amount: 5000, date: M + '-11', accountId: 'a1' },
  { id: 'kr', personId: 'pa', kind: 'receive', amount: 3000, date: M + '-12', accountId: 'a1' }, { id: 'kp', personId: 'pa', kind: 'pay', amount: 2000, date: M + '-12', accountId: 'a1' }];
STATE.savingMoves = [{ id: 'mE', potId: 'pE', kind: 'in', amount: 30000, date: M + '-15', accountId: 'a1' }, { id: 'mV', potId: 'pV', kind: 'in', amount: 40000, date: M + '-15', accountId: 'a1' },
  { id: 'mI', potId: 'pI', kind: 'in', amount: 25000, date: M + '-15', accountId: 'a1' }, { id: 'mC', potId: 'pC', kind: 'out', amount: 6000, date: M + '-16', accountId: 'a1' },
  { id: 'mX', potId: 'pI', kind: 'value', amount: 900, date: M + '-20' }];
const E = Object.fromEntries(L4.ledger().map((e) => [e.id, e]));
const pg = (id) => `${E[id].pillar}/${E[id].group}`;
t('regra: receitas (recorrente = fixa)', pg('sal') === 'in/fixed' && pg('frl') === 'in/other', pg('sal') + ' ' + pg('frl'));
t('regra: gastos (fixa, dia a dia, apoio, sem registo)', pg('ren') === 'out/fixed' && pg('mer') === 'out/daily' && pg('apo') === 'out/support' && pg('sem') === 'out/daily');
t('regra: kilapes (emprestar/devolver saem, pedir/receber entram)', pg('kl') === 'out/people' && pg('kp') === 'out/people' && pg('kb') === 'in/people' && pg('kr') === 'in/people');
t('regra: fora da linha (acerto, entre contas, apoio de um perdão)', E.adj.pillar === null && E.trf.pillar === null && E.per.pillar === null && E.per.spend === 0);
t('regra: pilares pela intenção (fundo de emergência, meta mesmo em DP, aplicado sem meta, cofre sem meta)', E.mE.pillar === 'reserve' && E.mV.pillar === 'saving' && E.mI.pillar === 'invest' && E.mC.pillar === 'saving' && E.mC.value === -6000 && !E.mX);
const ln = A.monthLine(M, T4);
t('linha do mês: entrou/saiu/sobrou', ln.in.total === 358000 && ln.in.people === 8000 && ln.out.total === 147500 && ln.out.people === 10000 && ln.out.spend === 137500 && ln.left === 210500, JSON.stringify({ i: ln.in, o: ln.out, l: ln.left }));
t('linha do mês: guardado por pilar e o que ficou', ln.saved.reserve === 30000 && ln.saved.saving === 34000 && ln.saved.invest === 25000 && ln.saved.total === 89000 && ln.kept === 121500, JSON.stringify(ln.saved));
// A mesma conta em todos os ecrãs
const { in: { total: tmIn }, out: { total: tmOut }, left: tmLeft } = A.monthLine(M, T4), tm = { in: tmIn, out: tmOut, left: tmLeft }, yb = A.yearByMonth('2026', T4).find((m) => m.key === M), tt4 = L4.totals(A.monthEntries(M, T4));
t('mesmos números: Início, Movimentos, Análises (mês e ano)', tm.in === ln.in.total && tm.out === ln.out.total && tt4.in === ln.in.total && tt4.out === ln.out.total && yb.in === ln.in.total && yb.out === ln.out.total && yb.left === ln.left && yb.saved === ln.saved.total, JSON.stringify({ tm, yb }));
const vs4 = B4.variableSpend(M);
t('mesmos números: Orçamento (dia a dia + apoio, sem contas fixas, sem kilapes)', Object.values(vs4).reduce((a, v) => a + v, 0) === ln.out.daily + ln.out.support && !vs4.Moradia, JSON.stringify(vs4));
t('mesmos números: Pessoas (apoio do ano)', P4.supportYear('2026').total === ln.out.support);
const lastM = fmt.shiftMonth(fmt.currentMonthKey(), -1);
STATE.transactions = STATE.transactions.map((x) => ({ ...x, date: lastM + '-10' })); STATE.kilapes.forEach((x) => { x.date = lastM + '-11'; }); STATE.savingMoves.forEach((x) => { x.date = lastM + '-15'; });
t('mesmos números: Futuro (despesa média do fundo de emergência = consumo do mês)', SV4.avgMonthlyExpense() === A.monthLine(lastM).out.spend, SV4.avgMonthlyExpense() + ' vs ' + A.monthLine(lastM).out.spend);
STATE.transactions = []; STATE.kilapes = []; STATE.savingMoves = []; STATE.savings = []; STATE.goals = []; STATE.transfers = []; STATE.people = []; STATE.accounts = [];
}
{ // Fase 2: recorrentes inteligentes (ligar o previsto ao registado)
const RM = N;
const RC = N;
const K5 = N;
/** Põe na base de dados o que está no STATE (as gravações leem-na de volta). */
const store = () => N.DB.importAll(STATE);
const rec = (st, id) => STATE[st].find((x) => x.id === id);
const T5 = fmt.todayISO(), cur5 = T5.slice(0, 7), dd = T5.slice(8, 10);
const start5 = fmt.shiftMonth(cur5, -3) + '-' + dd;
const rule = (id, type, category, amount, description, more = {}) => ({ id, type, category, amount, description, frequency: 'monthly', startDate: start5, endDate: null, active: true, autoPost: false, variable: false, nextIndex: 0, accountId: 'a1', createdAt: T5, ...more });
STATE.accounts = [{ id: 'a1', name: 'Banco', openingBalance: 0 }];
STATE.categories = [{ id: 'c1', name: 'Salário', type: 'income' }, { id: 'c2', name: 'Moradia', type: 'expense', subs: ['Renda', 'Internet'] }, { id: 'c3', name: 'Outros', type: 'expense' }];
STATE.people = []; STATE.kilapes = []; STATE.savingMoves = []; STATE.savings = []; STATE.goals = []; STATE.transfers = []; STATE.budgetPlans = [];
STATE.recurring = [rule('rs', 'income', 'Salário', 300000, 'Salário'), rule('rr', 'expense', 'Moradia', 100000, 'Renda', { sub: 'Renda' })];
STATE.transactions = [];
const draft = (more) => ({ type: 'income', amount: 300000, category: 'Salário', description: 'Salário', date: T5, ...more });
const m1 = RM.matchOccurrence(draft());
t('liga: o salário que registas corresponde ao previsto este mês', m1 && m1.rule.id === 'rs' && m1.date === T5, JSON.stringify(m1 && { r: m1.rule.id, d: m1.date }));
t('liga: valor fora de ±20% não corresponde', RM.matchOccurrence(draft({ amount: 400000 })) === null);
t('liga: longe da data prevista (mais de 10 dias) não corresponde', RM.matchOccurrence(draft({ date: K5.addDays(T5, 13) })) === null || RM.matchOccurrence(draft({ date: K5.addDays(T5, 13) })).date !== T5);
t('liga: pela descrição, mesmo noutra categoria', (RM.matchOccurrence({ type: 'expense', amount: 98000, category: 'Outros', description: 'renda', date: T5 }) || {}).rule?.id === 'rr');
t('liga: subcategoria diferente na mesma categoria não é a mesma', RM.matchOccurrence({ type: 'expense', amount: 100000, category: 'Moradia', sub: 'Internet', description: 'Pagamento', date: T5 }) === null);
t('liga: tipo diferente nunca', RM.matchOccurrence({ ...draft(), type: 'expense' }) === null);
// O caso que aconteceu: salário registado à mão, depois "Recebi" nas Recorrentes.
STATE.transactions.push({ id: 'm1', type: 'income', amount: 300000, category: 'Salário', description: 'Salário', date: T5, accountId: 'a1' });
const before = A.monthForecast(T5);
t('antes de ligar: a previsão contava o salário duas vezes (registado + por receber)', before.pendingIn === 300000);
const found = RM.candidateTx(rec('recurring', 'rs'), T5);
t('"Recebi": encontra o salário já registado', found && found.id === 'm1');
await store();
await RM.linkTx(found, rec('recurring', 'rs'), T5);
const after = A.monthForecast(T5), ln5 = A.monthLine(cur5, T5);
t('depois de ligar: uma só entrada, conta fixa, e a previsão já não a soma', STATE.transactions.filter((x) => x.type === 'income').length === 1 && !!RC.paidTx(rec('recurring', 'rs').id, T5) && after.pendingIn === 0 && ln5.in.total === 300000 && ln5.in.fixed === 300000, JSON.stringify({ p: after.pendingIn, i: ln5.in }));
t('um movimento já ligado não volta a ser candidato', RM.candidateTx(rec('recurring', 'rs'), T5) === null);
await RM.unlinkTx(STATE.transactions.find((x) => x.id === 'm1'));
t('desligar: a ocorrência volta a ficar por receber; o movimento fica', !RC.paidTx(rec('recurring', 'rs').id, T5) && STATE.transactions.some((x) => x.id === 'm1' && !x.recurringId));
// Automática: não duplica o que já registaste
STATE.recurring.push({ id: 'rn', type: 'expense', category: 'Outros', amount: 5000, description: 'Netflix', frequency: 'monthly', startDate: T5, endDate: null, active: true, autoPost: true, variable: false, nextIndex: 0, accountId: 'a1' });
STATE.transactions.push({ id: 'nf', type: 'expense', amount: 5000, category: 'Outros', description: 'Netflix', date: T5, accountId: 'a1' });
await store();
const n0 = STATE.transactions.length;
const made = await RC.processRecurring();
t('automática: liga o Netflix já registado em vez de criar outro', made.length === 0 && STATE.transactions.length === n0 && STATE.transactions.find((x) => x.id === 'nf').recurringId === 'rn', JSON.stringify({ made: made.length, n: STATE.transactions.length }));
// Costuma repetir-se?
const lr = (more) => RM.looksRecurring({ type: 'expense', amount: 1000, category: 'Outros', description: 'Pão', date: T5, ...more });
STATE.recurring = STATE.recurring.filter((r) => r.id !== 'rs');
t('repete-se? salário (categoria)', (RM.looksRecurring(draft()) || {}).signal === 'category');
t('repete-se? renda (subcategoria)', (lr({ category: 'Moradia', sub: 'Renda', description: 'Casa' }) || {}).signal === 'category');
t('repete-se? "Mensalidade do ginásio" (descrição)', (lr({ description: 'Mensalidade do ginásio' }) || {}).signal === 'word');
STATE.transactions.push({ id: 'ex', type: 'income', amount: 30000, category: 'Freelance', description: 'Explicações', date: K5.addDays(T5, -31), accountId: 'a1' });
t('repete-se? o mesmo há um mês (histórico)', (RM.looksRecurring({ type: 'income', amount: 31000, category: 'Freelance', description: 'explicações', date: T5 }) || {}).signal === 'history');
t('repete-se? pão não', lr() === null);
t('repete-se? já tem recorrente com a mesma descrição: não recomenda', RM.looksRecurring({ type: 'expense', amount: 100000, category: 'Moradia', sub: 'Renda', description: 'Renda', date: T5 }) === null);
STATE.transactions = []; STATE.recurring = []; STATE.accounts = []; STATE.categories = [];
}
{ // Fase 3: Futuro em três pilares (pela intenção)
const SV6 = N;
const L6 = N;
const D = fmt.todayISO();
STATE.accounts = [{ id: 'a1', name: 'Banco', openingBalance: 1000000 }];
STATE.transactions = []; STATE.kilapes = []; STATE.transfers = []; STATE.recurring = [];
STATE.goals = [{ id: 'gE', name: 'Emergência', emergency: true, target: 300000 }, { id: 'gV', name: 'Viagem', target: 500000 }];
STATE.savings = [
  { id: 'pE', name: 'Cofre emergência', invest: 'cash', goalId: 'gE' },
  { id: 'pV', name: 'DP viagem', invest: 'dp', goalId: 'gV' },
  { id: 'pC', name: 'Cofre', invest: 'cash' },
  { id: 'pP', name: 'Conta poupança', invest: 'poupanca' },
  { id: 'pD', name: 'DP', invest: 'dp' },
  { id: 'pX', name: 'DP que é poupança', invest: 'dp', pillar: 'saving' },
  { id: 'pK', name: 'Cofre que é investimento', invest: 'cash', pillar: 'invest' },
  { id: 'pA', name: 'Ações', invest: 'acoes' }];
const mv = (id, potId, kind, amount) => ({ id, potId, kind, amount, date: D, accountId: kind === 'value' ? undefined : 'a1' });
STATE.savingMoves = [mv('1', 'pE', 'in', 100000), mv('2', 'pV', 'in', 200000), mv('3', 'pC', 'in', 10000), mv('4', 'pP', 'in', 20000),
  mv('5', 'pD', 'in', 300000), mv('6', 'pD', 'value', 15000), mv('7', 'pX', 'in', 40000), mv('8', 'pK', 'in', 5000), mv('9', 'pA', 'in', 50000), mv('10', 'pA', 'value', -5000)];
const P = (id) => SV6.potPillar(SV6.potById(id));
t('intenção: fundo de emergência = Reserva; meta = Poupança, mesmo num DP', P('pE') === 'reserve' && P('pV') === 'saving');
t('intenção: sem meta e sem escolha, o produto decide (cofre/conta poupança = Poupança; DP/ações = Investimento)', P('pC') === 'saving' && P('pP') === 'saving' && P('pD') === 'invest' && P('pA') === 'invest');
t('intenção: sem meta, a tua escolha ganha ao produto', P('pX') === 'saving' && P('pK') === 'invest');
const pt = SV6.pillarTotals();
t('totais por pilar', pt.reserve === 100000 && pt.saving === 270000 && pt.invest === 365000 && pt.total === SV6.totalSavings(), JSON.stringify(pt));
const is = SV6.investSummary();
t('investimento: vale, puseste, rendeu e %', is.value === 365000 && is.contributed === 355000 && is.gain === 10000 && Math.abs(is.gainPct - 10000 / 355000 * 100) < 1e-9 && is.yearGain === 10000, JSON.stringify({ v: is.value, c: is.contributed, g: is.gain }));
const moves = L6.ledger().filter((e) => e.src === 'move');
t('a mesma intenção nas Análises (cada guardar conta no pilar da aplicação)', moves.length === 8 && moves.every((e) => e.pillar === SV6.potPillar(SV6.potById(e.rec.potId))));
STATE.savingMoves = []; STATE.savings = []; STATE.goals = []; STATE.accounts = [];
}
// Percentagens honestas (formatPct): nunca 100% do que não é tudo, nem 0% do que é alguma coisa.
{
  const cases = [[0, '0%'], [0.3, '<1%'], [1, '1%'], [49.5, '50%'], [99.5, '99%'], [99.7, '99%'], [100, '100%'], [100.2, '101%'], [150, '150%']];
  const bad = cases.filter(([v, w]) => fmt.formatPct(v) !== w).map(([v, w]) => `${v}→${fmt.formatPct(v)} (devia ${w})`);
  t('percentagens: 99,7% não é "100%", 0,3% não é "0%"', !bad.length, bad.join('; '));
  t('percentagens: pctOf sem base é null', fmt.pctOf(5, 0) === null && fmt.pctOf(622, 622) === 100);
  const sum = (xs) => xs.reduce((n, x) => n + (parseInt(x, 10) || 0), 0);
  const f1 = fmt.formatParts([24.4, 34.6, 41.5]), f2 = fmt.formatParts([1, 1, 1]), f3 = fmt.formatParts([997, 3]), f4 = fmt.formatParts([0, 5, 0]);
  t('partes de um todo somam 100% (24+35+42 dava 101)', sum(f1) === 100 && sum(f2) === 100 && f2.join() === '34%,33%,33%', JSON.stringify([f1, f2]));
  t('partes: 99,7% e 0,3% → "99%" e "<1%"; só uma parte → 100%', f3.join() === '99%,<1%' && f4.join() === '0%,100%,0%', JSON.stringify([f3, f4]));
}
end();
