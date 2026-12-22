// Abrir e fechar as folhas e mudar de ecrã muitas vezes não pode ir deixando coisas para trás (eventos, relógios, elementos):
// num telemóvel com pouca memória, o sistema fechava o app.
import { boot } from '../lib/dom.mjs';
import { end, ok } from '../lib/report.mjs';

const live = { events: 0, timers: new Set() };
const A = await boot(undefined, { fill: async () => {
  // Só os eventos da janela e do documento: os dos elementos vão-se com eles.
  for (const t of [window, document]) {
    const add = t.addEventListener, off = t.removeEventListener;
    t.addEventListener = function (...a) { live.events += 1; return add.apply(this, a); };
    t.removeEventListener = function (...a) { live.events -= 1; return off.apply(this, a); };
  }
  const start = globalThis.setInterval, stop = globalThis.clearInterval;
  globalThis.setInterval = (...a) => { const id = start(...a); live.timers.add(id); return id; };
  globalThis.clearInterval = (id) => { live.timers.delete(id); stop(id); };
} });
const SHEETS = [['open-tx-sheet'], ['open-transfer'], ['tx-check', { id: 'acc1' }], ['tx-filters'], ['open-accounts-sheet'], ['open-categories-sheet'], ['open-recurring-form'], ['pp-register'], ['new-goal'], ['new-pot']];
const TABS = ['dashboard', 'transacoes', 'analises', 'recorrentes', 'futuro', 'pessoas', 'ajustes'];
async function round() {
  for (const [a, d] of SHEETS) { await A.act(a, d, 3); await A.close(); }
  for (const t of TABS) { location.hash = '#/' + t; await A.sleep(4); }
}
const now = () => ({ eventos: live.events, relogios: live.timers.size, elementos: document.querySelectorAll('body > *').length });
for (let i = 0; i < 3; i++) await round();
await A.sleep(500);
const first = now();
for (let i = 0; i < 20; i++) await round();
await A.sleep(500);
const last = now();
ok('20 voltas por 10 folhas e 7 ecrãs não deixam nada para trás', JSON.stringify(first) === JSON.stringify(last), [first, last]);
ok('sem erros pelo caminho', !A.problems.length, A.problems.slice(0, 2));
end();
process.exit();
