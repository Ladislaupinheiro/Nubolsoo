// Quanto tempo o código do app ocupa o processador, por ecrã e por gesto, com muitos movimentos. Só conta o tempo passado
// nos ficheiros de js/ (o do jsdom não existe no telemóvel). Um telemóvel modesto é umas 10 vezes mais lento que um PC.
// Uso: node tests/perf/medir.mjs [movimentos] [pasta do app] [--funcoes] [--limite=ms]  (com limite, é um teste)
import { Session } from 'node:inspector/promises';
import { pathToFileURL } from 'node:url';
import { boot } from '../lib/dom.mjs';
import { ROOT } from '../lib/chrome.mjs';
import { end, ok } from '../lib/report.mjs';

const args = process.argv.slice(2), detail = args.includes('--funcoes'), limit = Number(args.find((a) => a.startsWith('--limite='))?.slice(9) || 0), [n = '5000', root = ROOT] = args.filter((a) => !a.startsWith('--'));
const N = Number(n), DAY = 864e5;
const CATS = ['Alimentação', 'Transporte', 'Lazer', 'Saúde', 'Moradia', 'Comunicação', 'Educação'];
const NAMES = ['Táxi', 'Pão', 'Mercado', 'Recarga', 'Almoço', 'Farmácia', 'Gasolina', 'Café', 'Livro', 'Água'];

/** Movimentos inventados, espalhados por tantos dias quantos os que 6 por dia pedem (no máximo 8 anos). */
async function fill(DB) {
  const accounts = (await DB.getAll('accounts')).map((a) => a.id), end = Date.parse('2026-12-16T12:00:00Z'), span = Math.min(2900, N / 6);
  const day = (i, of) => new Date(end - Math.floor(i * span / of) * DAY).toISOString().slice(0, 10);
  const id = (k, i) => 'm' + k + String(i).padStart(9, '0');
  const ops = Array.from({ length: N }, (_, i) => ['put', 'transactions', {
    id: id('x', i), type: i % 40 ? 'expense' : 'income', category: i % 40 ? CATS[i % 7] : 'Salário', amount: 500 + (i * 37) % 9000,
    description: NAMES[(i * 7) % 10], date: day(i, N), accountId: accounts[i % accounts.length], createdAt: day(i, N) + 'T10:00:00.000Z',
    ...(i % 9 ? {} : { items: [{ name: 'Arroz', qty: 1, amount: 300 }, { name: 'Óleo', qty: 2, amount: 200 }] })
  }]);
  const some = Math.ceil(N / 50);
  for (let i = 0; i < some; i++) ops.push(['put', 'transfers', { id: id('t', i), fromId: accounts[0], toId: accounts[1], amount: 100, date: day(i, some), createdAt: day(i, some) + 'T11:00:00.000Z' }]);
  await DB.batch(ops);
}

const A = await boot(root, { fill });
const session = new Session();
session.connect();
await session.post('Profiler.enable');
await session.post('Profiler.setSamplingInterval', { interval: 200 });
const js = pathToFileURL(root).href.replace(/\/$/, '') + '/js/';
const functions = new Map();

/** Corre `fn` e devolve os ms passados no código do app (o melhor de `times`, para o PC ocupado não contar). */
async function time(name, fn, before = async () => {}, times = 4) {
  const all = [];
  for (let k = 0; k < times; k++) {
    await before();
    await session.post('Profiler.start');
    await fn();
    const { profile } = await session.post('Profiler.stop');
    const nodes = new Map(profile.nodes.map((x) => [x.id, x])), up = new Map();
    profile.nodes.forEach((x) => (x.children || []).forEach((c) => up.set(c, x.id)));
    const ours = (x) => x.callFrame.url.startsWith(js);
    let sum = 0;
    profile.samples.forEach((sid, i) => {
      let x = nodes.get(sid);
      // O que é do motor (ordenar, comparar textos) e corre dentro de uma função nossa também conta.
      while (x && !x.callFrame.url && up.has(x.id) && !/^\((idle|program|root)/.test(x.callFrame.functionName)) x = nodes.get(up.get(x.id));
      if (!x || !ours(x)) return;
      const ms = profile.timeDeltas[i] / 1000, f = `${name}  ${x.callFrame.functionName || '(anónima)'} ${x.callFrame.url.slice(js.length)}:${x.callFrame.lineNumber + 1}`;
      sum += ms;
      functions.set(f, (functions.get(f) || 0) + ms / times);
    });
    all.push(sum);
  }
  if (limit) ok(`${name}: menos de ${limit} ms`, Math.min(...all) < limit, `${Math.min(...all).toFixed(0)} ms`);
  else console.log(`${Math.min(...all).toFixed(1).padStart(8)} ms  ${name}`);
}

console.log(`${N} movimentos`);
const { loadState } = await import(js + 'data/load.js');
// Com os dados acabados de ler, como depois de cada gravação: nada vem de uma conta já feita.
const away = async () => { await A.close(); await A.tab('ajustes/dados'); await loadState(); };
await time('ler os dados (ao abrir, ao voltar ao app e depois de gravar)', loadState);
for (const t of ['dashboard', 'transacoes', 'analises', 'recorrentes', 'futuro', 'pessoas', 'ajustes']) await time('ecrã ' + t, () => A.tab(t), away);
await time('Análises, ano', () => A.act('bi-section', { value: 'ano' }), async () => { await away(); await A.tab('analises'); await A.act('bi-section', { value: 'mes' }); });
await time('Análises, uma categoria', () => A.act('bi-cat', { cat: 'Alimentação' }), async () => { await away(); await A.tab('analises'); await A.act('bi-section', { value: 'mes' }); });
await A.act('bi-cat-close');
await time('Movimentos, mês anterior', () => A.act('tx-month-prev'), async () => { await away(); await A.tab('transacoes'); });
await time('Movimentos de uma conta', () => A.act('tx-account', { id: 'acc1' }), async () => { await away(); await A.tab('transacoes'); await A.act('tx-account'); });
await A.act('tx-account');
await time('pesquisa, uma letra', async () => { const i = A.$('.topbar input, #main input'); i.value = 'a'; i.dispatchEvent(new window.Event('input', { bubbles: true })); await A.sleep(60); }, async () => { await away(); await A.tab('transacoes'); await A.act('tx-search'); });
await time('abrir o registo de um gasto', () => A.act('open-tx-sheet'), away);
await time('uma letra na descrição', async () => { A.set('description', 'Al'); await A.sleep(60); }, async () => { await A.close(); await A.act('open-tx-sheet'); });
await time('folha das contas', () => A.act('open-accounts-sheet'), away);
await time('folha conferir', () => A.act('tx-check', { id: 'acc1' }), away);
let k = 0;
await time('gravar um gasto e voltar a desenhar', async () => { A.set('amount', String(100 + ++k)); A.set('description', 'Pão'); await A.submit(); }, async () => { await away(); await A.tab('transacoes'); await A.act('open-tx-sheet'); });
if (A.problems.length) { console.log('PROBLEMAS', A.problems.slice(0, 3)); process.exitCode = 1; }
if (detail) [...functions].sort((a, b) => b[1] - a[1]).slice(0, 45).forEach(([f, ms]) => console.log(ms.toFixed(1).padStart(8), f));
if (!limit) ok('medido', !A.problems.length);
end();
process.exit();
