// Cada falha possível dá uma mensagem simples e um caminho para sair, e nunca perde o que está escrito ou guardado.
// Uso: node tests/integration/falhas.mjs pagina|abrir|usar  (um processo para cada: o app arranca uma vez)
import fs from 'node:fs';
import { JSDOM } from 'jsdom';
import { boot } from '../lib/dom.mjs';
import { ROOT } from '../lib/chrome.mjs';
import { end, ok } from '../lib/report.mjs';

const part = process.argv[2], text = (n) => (n ? n.textContent.replace(/\s+/g, ' ') : '');

/* ---- Um ficheiro do app não carrega: só há a página ---- */
if (part === 'pagina') {
  const html = fs.readFileSync(ROOT + '/index.html', 'utf8');
  const open = (more) => {
    const w = new JSDOM(html, { url: 'http://localhost/', runScripts: 'dangerously', beforeParse(x) { x.matchMedia = () => ({ matches: false }); x.HTMLScriptElement.prototype.noModule = false; more?.(x); } }).window;
    return { w, main: w.document.getElementById('main'), fail: () => w.document.querySelector('script[type="module"]').dispatchEvent(new w.Event('error')) };
  };
  let p = open();
  p.main.innerHTML = '';
  p.fail();
  ok('falta um ficheiro: diz-se, com um botão para tentar outra vez', /não abriu.*Tenta outra vez.*continua guardado/.test(text(p.main)) && !!p.main.querySelector('button'), text(p.main));
  p = open((x) => Object.defineProperty(x.navigator, 'onLine', { value: false }));
  p.main.innerHTML = '';
  p.fail();
  ok('sem internet: diz para a ligar', /Liga a internet/.test(text(p.main)), text(p.main));
  p = open();
  p.main.innerHTML = '<p>Início</p>';
  p.fail();
  ok('com o app já à vista, não o tapa', text(p.main) === 'Início');
  p = open((x) => Object.defineProperty(x.navigator, 'deviceMemory', { value: 2 }));
  ok('num telemóvel com pouca memória, sem efeitos pesados', p.w.document.documentElement.hasAttribute('data-lite') && !open().w.document.documentElement.hasAttribute('data-lite'));
}

/* ---- A base de dados não abre ---- */
if (part === 'abrir') {
  const real = globalThis.indexedDB.open;
  const A = await boot(ROOT, { fill: async (DB) => {
    globalThis.indexedDB.open = () => { throw new DOMException('x', 'UnknownError'); };
    // A ligação que já estava aberta também cai.
    globalThis.IDBDatabase.prototype.transaction = new Proxy(globalThis.IDBDatabase.prototype.transaction, { apply(f, me, a) { if (globalThis.indexedDB.open !== real) throw new DOMException('x', 'InvalidStateError'); return Reflect.apply(f, me, a); } });
    await DB.getAll('accounts').catch(() => {});
  } });
  const main = A.$('#main');
  ok('os dados não abrem: diz-se que continuam guardados, com duas saídas', /não abriu os teus dados.*Continuam guardados/.test(text(main)) && !!A.$('[data-retry]') && !!A.$('[data-rescue]'), text(main));
  globalThis.indexedDB.open = real;
  let file = null;
  Object.assign(navigator, { canShare: () => true, share: async ({ files }) => { file = files[0]; } });
  await A.click('[data-rescue]', 300);
  ok('mesmo assim dá para levar uma cópia', !!file && /^nubolso-copia-/.test(file.name) && file.size > 1000, file && file.size);
}

/* ---- Falhas com o app a uso ---- */
if (part === 'usar') {
  const A = await boot();
  const { STATE } = await import('../../js/core/state.js'), { importDataFromFile } = await import('../../js/features/copia/index.js');
  const toast = () => text([...document.querySelectorAll('.toast:not(.is-leaving)')].pop()), count = async () => (await A.records('transactions')).length;
  const all = async () => JSON.stringify(await A.DB.exportAll());
  const store = globalThis.IDBObjectStore.prototype, put = store.put;
  const full = () => { store.put = () => { throw new DOMException('cheio', 'QuotaExceededError'); }; };
  const n = await count();

  await A.act('open-tx-sheet');
  A.set('amount', '750');
  A.set('description', 'Fica aqui');
  full();
  await A.submit();
  ok('sem espaço: diz porquê e a folha fica com o que escreveste', /sem espaço/.test(toast()) && A.form()?.elements.description.value === 'Fica aqui' && await count() === n, toast());
  store.put = put;
  await A.submit();
  ok('com espaço outra vez, guarda à primeira', await count() === n + 1);

  // Gravou e falhou a seguir: repetir criava um segundo registo.
  await A.close();
  await A.act('open-tx-sheet');
  A.set('amount', '751');
  const clone = globalThis.structuredClone;
  globalThis.structuredClone = (x) => { if (x && x.amount === 751 && new Error().stack.includes('applyOps')) throw new Error('de propósito'); return clone(x); };
  await A.submit();
  globalThis.structuredClone = clone;
  ok('uma falha depois de gravar diz que ficou guardado, uma só vez', /Ficou guardado/.test(toast()) && await count() === n + 2, [toast(), await count() - n]);
  await A.close();

  const people = STATE.people;
  STATE.people = null;
  await A.tab('pessoas');
  ok('um ecrã que não desenha diz-o e deixa sair', /Este ecrã não abriu/.test(text(A.$('#main'))) && !!A.$('#main [data-action="nav"]') && !!A.$('#main [data-action="export-data"]'), text(A.$('#main')).slice(0, 80));
  STATE.people = people;
  await A.click('#main [data-action="nav"]', 80);
  ok('… e o Início abre a seguir', !/não abriu/.test(text(A.$('#main'))) && !!A.$('#main').children.length);

  const before = await all(), data = JSON.parse(before);
  const restore = async (body) => { const done = importDataFromFile(new File([body], 'x.json')); done.catch(() => {}); await A.sleep(60); await A.confirm(); return done; };
  await restore('isto não é uma cópia');
  const a = toast();
  await restore('{"a":1}');
  const b = toast();
  await restore(JSON.stringify({ ...data, transactions: [{ id: 'x' }] }));
  ok('uma cópia que não presta: cada caso diz qual, e nada muda', /não abre/.test(a) && /não é uma cópia/.test(b) && /estragada/.test(toast()) && await all() === before, [a, b, toast()]);
  full();
  const { saving } = await import('../../js/shared/form.js');
  await saving(() => restore(before));
  store.put = put;
  ok('sem espaço a meio de restaurar: fica tudo como estava', /sem espaço/.test(toast()) && await all() === before, toast());

  const kept = STATE.transactions.length, getAll = store.getAll;
  store.getAll = () => { throw new DOMException('x', 'DataError'); };
  document.dispatchEvent(new window.Event('visibilitychange'));
  await A.sleep(200);
  store.getAll = getAll;
  ok('voltar ao app com a leitura a falhar mantém o que já se via', STATE.transactions.length === kept && !!A.$('#main').children.length);
}
end();
process.exit();
