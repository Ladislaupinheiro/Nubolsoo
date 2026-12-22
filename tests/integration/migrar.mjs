// Dados de uma versão antiga do app passam à de agora sem se perder nada. Os dados daqui são inventados.
// Com uma cópia real, só na tua máquina: COPIA=<caminho do .json> node tests/integration/migrar.mjs (nunca a ponhas no repo).
import fs from 'node:fs';
import { app, end, ok } from '../lib/unit.mjs';

const N = await app();
const tx = (id, category, sub, amount, description = '', more = {}) => ({ id, type: 'expense', category, ...(sub ? { sub } : {}), amount, description, date: '2025-03-10', accountId: 'a', ...more });
const INVENTED = {
  accounts: [{ id: 'a', name: 'Banco', type: 'bank', openingBalance: 50000 }],
  categories: [['Moradia', ['Internet', 'Luz']], ['Bebida', ['Sumo']], ['Bebidas', []], ['Alimentação', ['Restaurantes', 'Roulote']], ['Coleção', ['Selos']]]
    .map(([name, subs], i) => ({ id: 'c' + i, name, type: 'expense', color: 'c' + (i + 1), icon: 'tag', subs })).concat([{ id: 'ci', name: 'Salário', type: 'income', color: 'c6', icon: 'gift' }]),
  transactions: [
    tx('1', 'Moradia', 'Luz', 1000), tx('2', 'Moradia', 'Internet', 2000, 'Recarga de megas'), tx('3', 'Moradia', 'Internet', 3000, 'Fibra'),
    tx('4', 'Bebida', 'Sumo', 400), tx('5', 'Alimentação', 'Restaurantes', 500), tx('6', 'Alimentação', 'Roulote', 600), tx('7', 'Coleção', 'Selos', 700),
    tx('8', 'Moradia', '', 800, 'Velas', { tags: ['corte de luz'], note: 'para a sala' }), tx('9', 'Outros', '', 900, 'algo', { tags: [] }),
    { id: '10', type: 'income', category: 'Salário', amount: 90000, date: '2025-03-01', accountId: 'a' }
  ],
  recurring: [{ id: 'r', type: 'expense', category: 'Moradia', sub: 'Luz', amount: 1000, startDate: '2025-01-05', frequency: 'monthly', tags: ['casa'] }],
  budgetPlans: [{ month: '2025-03', limits: { Bebida: 1000, Bebidas: 500, Alimentação: 9000, Coleção: 700 } }],
  settings: [{ key: 'profile', name: 'Teste' }]
};
const sum = (l) => N.r2(l.reduce((s, x) => s + x.amount, 0));
const bare = (t) => JSON.stringify([t.id, t.type, t.amount, t.date, t.accountId]);

/** O que tem de ser verdade com quaisquer dados. */
function safe(name, old) {
  const frozen = JSON.stringify(old), { data, ops, changed } = N.migrate(old);
  ok(`${name}: não estraga os dados de partida`, JSON.stringify(old) === frozen);
  ok(`${name}: nenhum movimento muda de valor, dia ou conta`, data.transactions.map(bare).join() === old.transactions.map(bare).join() && sum(data.transactions) === sum(old.transactions));
  ok(`${name}: as outras tabelas ficam iguais`, Object.keys(old).filter((k) => !['transactions', 'recurring', 'categories', 'budgetPlans', 'settings'].includes(k)).every((k) => JSON.stringify(data[k]) === JSON.stringify(old[k])));
  ok(`${name}: os limites somam o mesmo`, data.budgetPlans.every((p, i) => Math.abs(Object.values(p.limits).reduce((s, v) => s + v, 0) - Object.values(old.budgetPlans[i].limits).reduce((s, v) => s + v, 0)) < 0.01));
  ok(`${name}: cada movimento fica com uma categoria que existe`, data.transactions.every((t) => t.kind === 'adjust' || !old.categories.some((c) => c.type === t.type && c.name === t.category) || data.categories.some((c) => c.type === t.type && c.name === t.category)));
  ok(`${name}: correr outra vez não muda nada`, !N.migrate(data).changed && !N.migrate(data).ops.length);
  // As gravações pedidas levam mesmo a base de dados ao resultado.
  const db = Object.fromEntries(Object.entries(old).map(([k, l]) => [k, new Map((Array.isArray(l) ? l : []).map((x) => [x.key || x.month || x.id, x]))]));
  ops.forEach(([op, store, x]) => { db[store] ||= new Map(); if (op === 'put') db[store].set(x.key || x.month || x.id, x); else db[store].delete(x); });
  const flat = (l) => [...l].map((x) => JSON.stringify(x)).sort().join('\n');
  ok(`${name}: o que se grava é o que se mostra`, ['transactions', 'recurring', 'categories', 'budgetPlans', 'settings'].every((k) => flat((db[k] || new Map()).values()) === flat(data[k])));
  return { data, changed };
}

const { data, changed } = safe('inventados', INVENTED);
const at = (id) => { const t = data.transactions.find((x) => x.id === id); return [t.category, t.sub || ''].join(' › '); };
ok('versão antiga: há o que migrar', changed && data.settings.some((s) => s.key === 'schema' && s.v === 3));
ok('luz → Electricidade', at('1') === 'Habitação › Electricidade', at('1'));
ok('internet do telemóvel e de casa separam-se', at('2') === 'Comunicação › Dados móveis' && at('3') === 'Comunicação › Internet fixa', [at('2'), at('3')]);
ok('a subcategoria antiga fica escrita na descrição', at('4') === 'Alimentação › Bebidas' && data.transactions.find((t) => t.id === '4').description === 'Sumo');
ok('uma subcategoria e uma categoria tuas continuam', at('6') === 'Alimentação › Roulote' && at('7') === 'Coleção › Selos' && data.categories.some((c) => c.name === 'Alimentação' && c.subs.includes('Roulote')));
ok('as etiquetas passam para a nota', data.transactions.find((t) => t.id === '8').note === 'para a sala · #corte de luz' && data.transactions.concat(data.recurring).every((t) => !('tags' in t)));
ok('os limites de categorias que se juntam somam-se', data.budgetPlans[0].limits.Alimentação === 10500, data.budgetPlans[0].limits);
if (process.env.COPIA) { const { _meta, ...real } = JSON.parse(fs.readFileSync(process.env.COPIA, 'utf8')); safe('cópia real', real); }
end();
