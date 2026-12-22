// O app inteiro no Node, sem browser (jsdom e uma base de dados em memória). Rápido, mas sem CSS nem medidas:
// serve para provar que os ecrãs, as folhas e os dados saem iguais. O que depende do ecrã testa-se em tests/browser.
import 'fake-indexeddb/auto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { pathToFileURL } from 'node:url';
import { JSDOM } from 'jsdom';
import { ROOT, sleep } from './chrome.mjs';

const NOON = '2026-12-16T12:00:00';

/** Arranca a versão do app que está em `root`, com os dados inventados. O relógio está parado num dia fixo. */
export async function boot(root = ROOT, { seed = true, fill = null } = {}) {
  process.env.TZ = 'Africa/Luanda';
  // Relógio e acaso repetíveis: cada leitura do relógio avança 1 ms, para a ordem dos registos ser sempre a mesma.
  const Real = Date;
  let now = new Real(NOON).getTime();
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(now++); } static now() { return now++; } };
  let s = 7;
  Math.random = () => { s = (s * 1103515245 + 12345) % 2147483648; return s / 2147483648; };

  const dom = new JSDOM(fs.readFileSync(path.join(root, 'index.html'), 'utf8').replace(/<script[\s\S]*?<\/script>/g, ''), { url: 'http://localhost/index.html', pretendToBeVisual: true });
  const w = dom.window, problems = [];
  const own = new Set(['undefined', 'NaN', 'Infinity', 'globalThis', 'Object', 'Array', 'Date', 'Math', 'Promise', 'Map', 'Set', 'JSON', 'Error', 'TypeError', 'indexedDB', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'performance', 'crypto', 'console', 'fetch', 'TextEncoder', 'TextDecoder', 'structuredClone']);
  for (const k of Object.getOwnPropertyNames(w)) {
    if (own.has(k) || /^(IDB|Uint|Int|Float|Big|Weak|Array|String|Number|Boolean|Symbol|RegExp|Function|Proxy|Reflect|Intl|Atomics|Shared|DataView|eval|parse|is|encode|decode|escape|unescape)/.test(k)) continue;
    try { Object.defineProperty(globalThis, k, { value: w[k], configurable: true, writable: true }); } catch { /* do próprio Node */ }
  }
  globalThis.window = w;
  w.indexedDB = globalThis.indexedDB;
  globalThis.matchMedia = w.matchMedia = (q) => ({ matches: /reduced-motion/.test(q), addEventListener() {}, removeEventListener() {} });
  globalThis.scrollTo = w.scrollTo = () => {};
  globalThis.CSS = w.CSS = { escape: (t) => String(t).replace(/[^\w-]/g, '\\$&') };
  globalThis.reportError = w.reportError = (e) => problems.push(String((e && e.stack) || e));
  w.HTMLElement.prototype.scrollIntoView = () => {};
  w.HTMLCanvasElement.prototype.getContext = () => ({ measureText: (t) => ({ width: String(t).length * 10 }) });
  // O jsdom não tem form.campo (só form.elements.campo), que o app usa.
  const names = new Set(fs.readdirSync(path.join(root, 'js'), { recursive: true }).filter((f) => f.endsWith('.js'))
    .flatMap((f) => [...fs.readFileSync(path.join(root, 'js', f), 'utf8').matchAll(/ name="([a-zA-Z]\w*)"/g)].map((m) => m[1])));
  names.forEach((n) => Object.defineProperty(w.HTMLFormElement.prototype, n, { configurable: true, get() { return this.elements.namedItem(n) || undefined; } }));
  process.on('unhandledRejection', (e) => problems.push('por tratar: ' + ((e && e.stack) || e)));

  const at = (p) => import(pathToFileURL(path.join(root, p)).href);
  const has = (p) => fs.existsSync(path.join(root, p));
  // A base de dados foi um script solto e passou a módulo.
  if (has('js/db.js')) vm.runInThisContext(fs.readFileSync(path.join(root, 'js/db.js'), 'utf8') + '\nglobalThis.DB = DB;');
  else globalThis.DB = (await at('js/data/db.js')).DB;
  w.DB = globalThis.DB;
  if (seed) {
    const code = fs.readFileSync(path.join(ROOT, 'tests/fixtures/seed.html'), 'utf8').match(/<script type="module">([\s\S]*)<\/script>/)[1].replace(/^import .*$/m, '').replace(/location\.replace\([^;]*;/, '');
    await vm.runInThisContext(code.trim().replace(/;$/, ''));
  }
  if (fill) await fill(globalThis.DB);
  await at(has('js/app/main.js') ? 'js/app/main.js' : 'js/main.js');
  // Pronto quando o ecrã está desenhado e, num app vazio, com as boas-vindas à vista.
  for (let i = 0; i < 200 && !document.querySelector(seed ? '#main > *' : '#onboarding'); i++) await sleep(20);
  await sleep(100);

  const $ = (sel) => document.querySelector(sel);
  const form = () => $('#sheetOverlay form');
  const api = {
    $, form, problems, sleep, DB: globalThis.DB,
    /** Toca numa ação do app, como um botão com data-action. */
    async act(action, data = {}, wait = 40) {
      now += 1000;
      const b = document.createElement('button');
      b.dataset.action = action;
      Object.assign(b.dataset, data);
      document.body.appendChild(b);
      b.click();
      b.remove();
      await sleep(wait);
    },
    async tab(hash) { location.hash = '#/' + hash; await sleep(40); },
    set(name, value) { const i = form().elements[name]; i.value = value; i.dispatchEvent(new w.Event('input', { bubbles: true })); },
    async click(sel, wait = 40) { const n = $(sel); if (!n) throw new Error('não há ' + sel); n.click(); await sleep(wait); },
    /** Envia o formulário aberto e confirma o que for perguntado. */
    async submit() { now += 1000; form().requestSubmit(); await sleep(60); await api.confirm(); await sleep(60); },
    async confirm() { const b = $('#confirmOverlay:not(.is-closing) [data-ok]'); if (b) { b.click(); await sleep(60); } return !!b; },
    async close() { document.querySelectorAll('#confirmOverlay [data-cancel]').forEach((b) => b.click()); await sleep(5); await api.act('close-sheet', {}, 5); document.querySelectorAll('.sheet-overlay').forEach((n) => n.remove()); },
    async records(store) { return globalThis.DB.getAll(store); }
  };
  return api;
}

/** Tira do texto o que muda de corrida para corrida: ids novos, horas e ids de rótulos. */
export const steady = (t) => t.replace(/\n\s*/g, '\n').replace(/\bm[jx][a-z0-9]{8,14}\b/g, 'ID').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'HORA').replace(/"a\d+"/g, '"aN"').replace(/(pp-av [^"]*" style="--tc:var\(--)c\d/g, '$1c').replace(/"(lastAt|at)": ?\d+/g, '"$1":0');
