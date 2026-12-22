// Tira o retrato de uma versão do app: o HTML de cada ecrã e folha e os dados depois de cada gravação.
// Uso: node tests/lib/retrato.mjs <pasta do app> <ficheiro de saída> [ecras|folhas|gravar|novo]  (sem parte: tudo)
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { boot, steady } from './dom.mjs';

/** Os retratos de uma parte: { nome: texto }. Um processo só pode tirar uma parte (o app arranca uma vez). */
export async function shoot(root, part = '') {
const does = (p) => (part ? part === p : p !== 'novo'); // 'novo' parte de um app vazio, por isso corre sempre à parte
const A = await boot(root, { seed: part !== 'novo' });
const shots = {};
const page = () => ['#topbar', '#main', '#fab', '#bottomnav'].map((s) => A.$(s)?.innerHTML || '').join('\n');
const layer = () => [...document.querySelectorAll('.sheet-overlay:not(.is-closing), .toast:not(.is-leaving), #lockScreen')].map((n) => n.outerHTML).join('\n');
const keep = (name, text) => { shots[steady(name)] = steady(text); };
// A ordem dos campos de um registo não conta.
const sorted = (k, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v);
const data = async (name) => {
  keep('dados: ' + name, JSON.stringify(await A.DB.exportAll(), sorted, 1));
  await sameAsDisk(name);
};
// O que está no ecrã depois de gravar tem de ser o que se leria do telemóvel.
const at = (p) => import(pathToFileURL(root.replace(/[\\/]$/, '') + '/' + p).href);
async function sameAsDisk(name) {
  if (!fs.existsSync(root + '/js/data/load.js')) return;
  const { STATE } = await at('js/core/state.js'), before = JSON.stringify(STATE, sorted);
  await (await at('js/data/load.js')).loadState();
  if (JSON.stringify(STATE, sorted) !== before) A.problems.push('o STATE depois de "' + name + '" não é o que está gravado');
}
const first = async (store, f = () => true) => (await A.records(store)).find(f);

// 0. App vazio: as boas-vindas até ao fim, e os ecrãs sem nada
if (does('novo')) {
  const onb = (n) => keep('boas-vindas: ' + n, A.$('#onboarding')?.innerHTML || 'fechou');
  const go = (sel) => A.click('#onboarding ' + sel, 90);
  const type = (sel, v) => { const i = A.$('#onboarding ' + sel); i.value = v; i.dispatchEvent(new window.Event('input', { bubbles: true })); };
  const next = async () => { A.$('#onboarding form').requestSubmit(); await A.sleep(120); };
  onb('1'); await go('[data-page-next]'); onb('2'); await go('[data-page-next]'); onb('3'); await go('[data-go="1"]');
  type('[name="name"]', 'Nelo Kiala'); await go('[data-accent]:nth-child(3)'); onb('nome e cor'); await next();
  for (const k of ['bai', 'other', 'wallet']) { const b = A.$(`#onboarding [data-kind="${k}"]`); if (b) { b.click(); await A.sleep(20); } }
  onb('contas'); await next();
  document.querySelectorAll('#onboarding input[name^="v-"]').forEach((i, n) => type(`[name="${i.name}"]`, String((n + 1) * 1500)));
  type('[name="otherName"]', 'BAI'); onb('saldos'); await next(); onb('pronto'); await data('boas-vindas');
  await go('[data-past="1"]'); await go('[data-finish]'); onb('instalar'); await data('com o que já passou');
  if (A.$('#onboarding [data-later]')) { await go('[data-later]'); await A.sleep(400); } onb('fim');
  for (const t of ['dashboard', 'transacoes', 'analises', 'orcamento', 'recorrentes', 'futuro', 'pessoas', 'ajustes']) { await A.tab(t); keep('ecrã vazio: ' + t, page()); }
}

// 1. Ecrãs
if (does('ecras')) {
for (const t of ['dashboard', 'transacoes', 'analises', 'orcamento', 'recorrentes', 'futuro', 'pessoas', 'ajustes', 'ajustes/aparencia', 'ajustes/inicio', 'ajustes/dados', 'futuro/meta/g1', 'futuro/meta/g2', 'futuro/meta/g3', 'futuro/s1', 'futuro/s3', 'futuro/s8', 'pessoas/p1', 'pessoas/p2', 'pessoas/p3', 'pessoas/p6']) { await A.tab(t); keep('ecrã: ' + t, page()); }
for (const [t, steps] of [
  ['analises', [['bi-month-prev'], ['bi-cat', { cat: 'Alimentação' }], ['bi-cat-close'], ['bi-section', { value: 'ano' }], ['bi-year-prev'], ['bi-section', { value: 'mes' }]]],
  ['transacoes', [['tx-month-prev'], ['tx-month-next'], ['tx-account', { id: 'acc2' }], ['tx-account'], ['tx-quick', { type: 'expense' }], ['tx-clear-filters'], ['tx-more'], ['tx-search'], ['tx-search-close'], ['tx-find', { q: 'táxi' }]]],
  ['recorrentes', [['bills-month-prev'], ['bills-month-next'], ['rec-open', { id: 'rRenda' }], ['rec-close'], ['rec-open', { id: 'rSal' }], ['rec-open', { id: 'rGin' }], ['rec-close'], ['rec-done-toggle']]],
  ['pessoas', [['people-filter', { f: 'apoio' }], ['people-filter', { f: 'todos' }], ['open-person', { id: 'p2' }], ['person-show-all']]],
  ['futuro', [['open-goal', { id: 'g2' }], ['goal-moves-all']]]
]) { await A.tab('ajustes'); await A.tab(t); let i = 0; for (const [a, d] of steps) { await A.act(a, d); keep(`ecrã: ${t} ${++i} ${a}`, page()); } }
}

// 2. Folhas
if (part !== 'novo') {
await A.tab('dashboard');
const taxi = await first('transactions', (t) => t.description === 'Táxi'), renda = await first('transactions', (t) => t.description === 'Renda'), adj = await first('transactions', (t) => t.kind === 'adjust'), sup = await first('transactions', (t) => t.personId === 'p6');
const move = await first('savingMoves', (m) => m.potId === 's6'), val = await first('savingMoves', (m) => m.kind === 'value'), lend = await first('kilapes', (k) => k.kind === 'lend' && k.personId === 'p3'), cat = await first('categories', (c) => c.name === 'Alimentação');
const SHEETS = [
  ['open-tx-sheet'], ['open-tx-sheet', { id: taxi.id }], ['open-tx-sheet', { id: renda.id }], ['open-tx-sheet', { id: adj.id }], ['open-tx-sheet', { id: sup.id }], ['open-tx-sheet', { account: 'acc3' }], ['open-tx-sheet', { date: '2026-12-01' }],
  ['open-transfer'], ['open-transfer', { id: 'trf1' }], ['tx-check', { id: 'acc1' }], ['tx-check', { id: 'acc2' }], ['tx-repeat', { id: taxi.id }], ['tx-filters'], ['tx-daily'],
  ['open-accounts-sheet'], ['open-account-sheet'], ['open-account-sheet', { id: 'acc2' }], ['open-categories-sheet'], ['open-category-sheet', { type: 'expense' }], ['open-category-sheet', { type: 'income' }], ['open-category-sheet', { id: cat.id }],
  ['open-recurring-form'], ['open-recurring-form', { id: 'rRenda' }], ['rec-idea', { type: 'income', name: 'Salário' }], ['rec-all'], ['rec-balance'], ['rec-next'],
  ['pp-register', {}], ['pp-register', { kind: 'lend', personId: 'p1' }], ['pp-register', { kind: 'borrow', personId: 'p1' }], ['pp-register', { kind: 'support', personId: 'p6' }], ['pp-settle', { id: 'p1' }], ['pp-settle', { id: 'p2' }], ['pp-forgive', { id: 'p3' }], ['pp-remind', { id: 'p3' }], ['pp-statement', { id: 'p2' }], ['pp-new-person'], ['edit-person', { id: 'p2' }], ['pp-menu', { id: 'p2' }], ['pp-support'], ['edit-kilape-entry', { id: lend.id }], ['loan-terms', { id: lend.id }], ['delete-person', { id: 'p2' }],
  ['new-goal'], ['new-emergency', { amount: '5000' }], ['edit-goal', { id: 'g2' }], ['goal-save', { id: 'g1' }], ['goal-link-pot', { id: 'g3' }], ['new-pot'], ['new-pot', { goalId: 'g2' }], ['edit-pot', { id: 's3' }], ['pot-goal', { id: 's4' }], ['pot-move', { id: 's1', kind: 'in' }], ['pot-move', { id: 's1', kind: 'out' }], ['pot-move', { id: 's8', kind: 'value' }], ['edit-pot-move', { id: move.id }], ['edit-pot-move', { id: val.id }], ['sv-menu', { kind: 'goal', id: 'g2' }], ['sv-menu', { kind: 'pot', id: 's3' }], ['delete-pot', { id: 's1' }], ['delete-goal', { id: 'g2' }],
  ['budget-plan'], ['budget-cats'], ['bi-cat-plan', { cat: 'Alimentação' }], ['bi-cat-menu', { cat: 'Alimentação' }], ['bi-cats-more', { month: '2026-12' }], ['bi-flow', { month: '2026-12' }], ['todo-all'], ['month-ahead'], ['cat-notice'],
  ['open-security-sheet'], ['open-pin-form', { mode: 'create' }], ['open-profile-sheet'], ['open-theme-sheet'], ['install-app'], ['wipe-data'], ['delete-tx', { id: taxi.id }], ['delete-transfer', { id: 'trf1' }], ['delete-recurring', { id: 'rRenda' }], ['delete-category', { id: cat.id }], ['delete-account', { id: 'acc1' }]
];
if (does('folhas')) for (const [a, d = {}] of SHEETS) { await A.act(a, d); keep(`folha: ${a} ${JSON.stringify(d).replace(/"id":"mj[^"]*"/, '"id"')}#${Object.keys(shots).length}`, layer()); await A.close(); document.querySelectorAll('.toast').forEach((t) => t.remove()); }
await data('sem gravar nada');

// 3. Gravar: cada formulário, desfazer e apagar
const flow = async (name, run) => { try { await run(); } catch (e) { keep('ERRO: ' + name, String(e.stack || e).split('\n')[0]); } keep('aviso: ' + name, A.$('.toast')?.textContent || ''); await A.close(); await data(name); };
if (does('gravar')) {
const undo = async () => { await A.click('.toast__undo', 80); };
await flow('gasto', async () => { await A.act('open-tx-sheet'); A.set('amount', '1234.5'); A.set('description', 'Almoço'); await A.submit(); });
await flow('gasto com subcategoria e nota', async () => { await A.act('open-tx-sheet'); await A.click('#txCatChips [data-cat="Alimentação"]'); await A.click('#txSubChips [data-sub]'); A.set('amount', '900'); A.set('note', 'uma nota'); await A.submit(); });
await flow('compra com produtos', async () => { await A.act('open-tx-sheet'); await A.click('#txItemsOpen'); const r = () => [...document.querySelectorAll('#txItems .it-row')].at(-1); const put = (sel, v) => { const i = r().querySelector(sel); i.value = v; i.dispatchEvent(new window.Event('input', { bubbles: true })); }; put('.it-name', 'Pão'); put('.it-qty', '4'); put('.it-amt', '800'); await A.click('#txItemAdd'); put('.it-name', 'Ovos'); put('.it-amt', '1000'); await A.submit(); });
await flow('apoio a uma pessoa nova', async () => { await A.act('open-tx-sheet'); await A.click('#txCatChips [data-cat="Apoio a pessoas"]'); await A.click('#txWho [data-who="new"]'); A.set('newPerson', 'Zeferino'); A.set('amount', '700'); await A.submit(); });
await flow('entrada que se repete', async () => { await A.act('open-tx-sheet'); await A.click('#txTypeSeg [data-type="income"]'); A.set('amount', '5000'); A.set('description', 'Biscate'); A.form().elements.repeat.click(); await A.submit(); });
await flow('duas entradas de uma vez', async () => { await A.act('open-tx-sheet'); await A.click('#txTypeSeg [data-type="income"]'); A.set('amount', '100'); await A.click('#txAddIn'); const i = document.querySelector('#txInRows .it-amt'); i.value = '200'; i.dispatchEvent(new window.Event('input', { bubbles: true })); await A.submit(); });
await flow('sem valor não grava', async () => { await A.act('open-tx-sheet'); A.set('amount', '0'); await A.submit(); });
await flow('editar movimento', async () => { await A.act('open-tx-sheet', { id: taxi.id }); A.set('amount', '1750'); await A.submit(); });
await flow('editar movimento conferido', async () => { await A.act('open-tx-sheet', { id: renda.id }); A.set('amount', '181000'); await A.submit(); });
await flow('apagar movimento', async () => { await A.act('delete-tx', { id: taxi.id }); await A.confirm(); });
await flow('desfazer apagar', undo);
await flow('transferência', async () => { await A.act('open-transfer'); A.set('amount', '2500'); await A.submit(); });
await flow('editar transferência', async () => { await A.act('open-transfer', { id: 'trf1' }); A.set('amount', '21000'); await A.submit(); });
await flow('apagar transferência', async () => { await A.act('delete-transfer', { id: 'trf2' }); await A.confirm(); });
await flow('desfazer transferência', undo);
await flow('conferir conta com diferença', async () => { await A.act('tx-check', { id: 'acc3' }); const i = A.form().querySelector('input[inputmode="decimal"]'); i.value = '1000'; i.dispatchEvent(new window.Event('input', { bubbles: true })); await A.submit(); });
for (const kind of ['lend', 'borrow', 'support']) await flow('registar ' + kind, async () => { await A.act('pp-register', { kind, personId: 'p4' }); A.set('amount', '3000'); await A.submit(); });
await flow('acertar contas', async () => { await A.act('pp-settle', { id: 'p2' }); await A.submit(); });
await flow('perdoar', async () => { await A.act('pp-forgive', { id: 'p3' }); await A.submit(); });
await flow('editar kilape', async () => { await A.act('edit-kilape-entry', { id: lend.id }); A.set('amount', '4321'); await A.submit(); });
await flow('apagar kilape', async () => { await A.act('delete-kilape-entry', { id: (await first('kilapes', (k) => k.personId === 'p1')).id }); await A.confirm(); });
await flow('pessoa nova', async () => { await A.act('pp-new-person'); A.set('name', 'Domingas'); await A.submit(); });
await flow('apagar pessoa', async () => { await A.act('delete-person', { id: 'p7' }); await A.confirm(); });
await flow('meta nova', async () => { await A.act('new-goal'); A.set('name', 'Bicicleta'); A.set('target', '90000'); await A.submit(); });
await flow('guardar na meta', async () => { await A.act('goal-save', { id: 'g1' }); A.set('amount', '4000'); await A.submit(); });
await flow('aplicação nova', async () => { await A.act('new-pot'); A.set('name', 'Lata'); await A.submit(); });
for (const kind of ['in', 'out', 'value']) await flow('aplicação ' + kind, async () => { await A.act('pot-move', { id: 's1', kind }); A.set('amount', '6000'); await A.submit(); });
await flow('editar movimento da aplicação', async () => { await A.act('edit-pot-move', { id: move.id }); A.set('amount', '140000'); await A.submit(); });
await flow('ligar aplicação a uma meta', async () => { await A.act('pot-set-goal', { id: 's4', goal: 'g3' }); });
await flow('apagar aplicação', async () => { await A.act('delete-pot', { id: 's8' }); await A.confirm(); });
await flow('apagar meta', async () => { await A.act('delete-goal', { id: 'g4' }); await A.confirm(); });
await flow('recorrente nova', async () => { await A.act('open-recurring-form'); A.set('amount', '8000'); A.set('description', 'Água'); await A.submit(); });
await flow('marcar recorrente', async () => { await A.act('pay-occurrence', { id: 'rMae', date: '2026-12-05' }); await A.confirm(); });
await flow('desfazer marcar', undo);
await flow('receber recorrente que vem aí', async () => { await A.act('pay-occurrence', { id: 'rAv', date: '2026-12-20' }); await A.confirm(); });
await flow('desfazer receber', undo);
await flow('esta vez não', async () => { await A.act('rec-skip', { id: 'rAv', date: '2026-12-20' }); });
await flow('desfazer esta vez não', undo);
await flow('pausar', async () => { await A.act('rec-toggle', { id: 'rGin' }); });
await flow('retomar', async () => { await A.act('rec-toggle', { id: 'rGin' }); });
await flow('usar o valor novo', async () => { await A.act('rec-use-amount', { id: 'rGin', amount: '18000' }); });
await flow('dispensar sugestão', async () => { await A.act('rec-suggest-no', { key: 'netflix' }); });
await flow('desligar movimento', async () => { await A.act('tx-unlink', { id: (await first('transactions', (t) => t.recurringId === 'rGin')).id }); });
await flow('apagar recorrente', async () => { await A.act('delete-recurring', { id: 'rSeg' }); await A.confirm(); });
await flow('conta nova', async () => { await A.act('open-account-sheet'); A.set('name', 'BFA'); await A.submit(); });
await flow('apagar conta', async () => { await A.act('delete-account', { id: (await first('accounts', (a) => a.name === 'BFA')).id }); const w = A.$('#confirmWord'); w.value = 'BFA'; w.dispatchEvent(new window.Event('input', { bubbles: true })); await A.confirm(); });
await flow('apagar conta em uso', async () => { await A.act('delete-account', { id: 'acc1' }); });
await flow('categoria nova', async () => { await A.act('open-category-sheet', { type: 'expense' }); A.set('name', 'Animais'); await A.submit(); });
await flow('mudar o nome de uma categoria', async () => { await A.act('open-category-sheet', { id: (await first('categories', (c) => c.name === 'Alimentação')).id }); A.set('name', 'Comida'); await A.submit(); });
const catId = async (n) => (await first('categories', (c) => c.name === n)).id;
await flow('subcategorias: juntar, mudar o nome e tirar', async () => { await A.act('open-category-sheet', { id: await catId('Comida') }); keep('folha: categoria com subcategorias', layer());
  await A.click('#catSubs [data-edit="0"]'); A.set('subName', 'Mercado grande'); await A.click('#catSubOk'); await A.click('#catSubs [data-edit="1"]'); await A.click('#catSubDel'); await A.confirm();
  await A.click('#catSubs [data-edit="new"]'); A.set('subName', 'Padaria'); await A.click('#catSubOk'); await A.submit(); });
await flow('subcategoria repetida não grava', async () => { await A.act('open-category-sheet', { id: await catId('Comida') }); await A.click('#catSubs [data-edit="new"]'); A.set('subName', 'Padaria'); await A.submit(); });
await flow('juntar categorias', async () => { await A.act('open-category-sheet', { id: await catId('Donativos e contribuições') }); A.form().elements.mergeInto.value = await catId('Comida'); await A.click('#mergeBtn', 80); await A.confirm(); });
await flow('mudar uma conta', async () => { await A.act('open-account-sheet', { id: 'acc1' }); A.set('opening', '123456'); await A.submit(); });
await flow('acerto: outro valor', async () => { await A.act('open-tx-sheet', { id: adj.id }); A.set('amount', '-321'); await A.submit(); });
await flow('acerto: afinal foi um gasto', async () => { await A.act('open-tx-sheet', { id: adj.id }); await A.click('#adjMode [data-m="real"]'); await A.submit(); });
await flow('conferir e registar o que falta', async () => { await A.act('tx-check', { id: 'acc1' }); const i = A.form().elements.real; i.value = '1000'; i.dispatchEvent(new window.Event('input', { bubbles: true })); const o = A.$('[data-ck-opt]:not(.is-on)'); if (o) o.click(); await A.submit(); });
await flow('apoio que se repete', async () => { await A.act('pp-register', { kind: 'support', personId: 'p6' }); A.set('amount', '2000'); A.set('note', 'renda'); A.form().elements.monthly.click(); await A.submit(); });
await flow('emprestar em prestações', async () => { await A.act('pp-register', { kind: 'lend', personId: 'p6' }); A.set('amount', '9000'); const b = [...A.form().querySelectorAll('button')].find((x) => /presta/i.test(x.textContent)); if (b) b.click(); A.set('inst', '3000'); await A.submit(); });
await flow('mudar o prazo', async () => { await A.act('loan-terms', { id: lend.id }); const b = [...A.form().querySelectorAll('button')].find((x) => /sem prazo/i.test(x.textContent)); if (b) b.click(); await A.submit(); });
await flow('lembrar', async () => { await A.act('pp-remind', { id: 'p3' }); A.$('#ppWa')?.addEventListener('click', (e) => e.preventDefault()); await A.click('#ppWa', 420); });
await flow('editar pessoa', async () => { await A.act('edit-person', { id: 'p2' }); A.set('phone', '900 000 000'); await A.submit(); });
await flow('editar meta', async () => { await A.act('edit-goal', { id: 'g2' }); A.set('target', '777000'); await A.submit(); });
await flow('editar aplicação', async () => { await A.act('edit-pot', { id: 's3' }); A.set('name', 'Prazo'); await A.submit(); });
await flow('aplicação nova com valor', async () => { await A.act('new-pot'); A.set('name', 'Bilhetes'); A.set('opening', '5000'); await A.submit(); });
await flow('apagar movimento da aplicação', async () => { await A.act('edit-pot-move', { id: move.id }); await A.click('#svMoveDel', 80); await A.confirm(); });
await flow('editar recorrente: outro dia', async () => { await A.act('open-recurring-form', { id: 'rRenda' }); A.set('start', '2026-01-09'); await A.submit(); });
await flow('plano', async () => { await A.act('budget-plan'); await A.submit(); });
await flow('apagar categoria', async () => { await A.act('delete-category', { id: (await first('categories', (c) => c.name === 'Animais')).id }); await A.confirm(); });
await flow('limite de uma categoria', async () => { await A.act('bi-cat-plan', { cat: 'Transporte' }); await A.submit(); });
await flow('perfil', async () => { await A.act('open-profile-sheet'); A.set('name', 'Nelo'); await A.submit(); });
await flow('registar o que já passou', async () => { await A.act('past-start'); });
await flow('terminar o que já passou', async () => { await A.act('past-end'); await A.confirm(); });
await flow('ligar o código', async () => { await A.act('open-pin-form', { mode: 'create' }); A.set('pin1', '1234'); A.set('pin2', '1234'); await A.submit(); shots['dados: '] = ''; await A.act('lock-now'); keep('bloqueio', layer()); document.querySelector('#lockScreen')?.remove(); });
for (const t of ['dashboard', 'transacoes', 'analises', 'recorrentes', 'futuro', 'pessoas', 'ajustes']) { await A.tab(t); keep('ecrã no fim: ' + t, page()); }
}
}
keep('problemas', A.problems.join('\n'));
for (const k of Object.keys(shots)) shots[k] = shots[k].replace(/"pin(Hash|Salt)": "[^"]*"/g, '"pin$1": ""');
return { shots, problems: A.problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [root, out, part] = process.argv.slice(2);
  const { shots, problems } = await shoot(root, part);
  fs.writeFileSync(out, JSON.stringify(shots, null, 1));
  console.log(Object.keys(shots).length + ' retratos; problemas: ' + (problems.length ? problems.join('\n').slice(0, 1500) : 'nenhum'));
  process.exit(0);
}
