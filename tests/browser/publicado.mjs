// A versão que se publica (tools/site.mjs): quem tem a de agora passa para ela sem perder nada, e abre sem rede.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { ROOT } from '../lib/chrome.mjs';
import { sleep, start } from '../lib/app.mjs';

const site = fs.mkdtempSync(path.join(os.tmpdir(), 'nubolso-site-'));
execFileSync(process.execPath, [path.join(ROOT, 'tools/site.mjs'), site]);
const T = await start({ quiet: true }), { ev, ok, value } = T;
const read = `const db=await new Promise((r,x)=>{const q=indexedDB.open('financas-db');q.onsuccess=()=>r(q.result);q.onerror=x;});const t=db.transaction([...db.objectStoreNames]);const o={};for(const n of db.objectStoreNames)o[n]=await new Promise(r=>{t.objectStore(n).getAll().onsuccess=e=>r(e.target.result);});db.close();return JSON.stringify(o);`;
await T.seed();
await T.go('dashboard'); await sleep(2500);
const before = await ev(read), look = () => ev("await new Promise(r=>setTimeout(r,1200));return document.querySelector('#main').innerText"), tabs = ['dashboard', 'transacoes', 'analises', 'recorrentes', 'futuro', 'pessoas', 'ajustes'];
const old = {};
for (const t of tabs) { await T.go(t); old[t] = await look(); }
T.ctl.root = site;
await T.go('dashboard');
await sleep(3500);
await ev("Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))");
await T.until("!document.querySelector('link[href$=\"movimentos.css\"]')&&document.querySelector('#main > *')", 300);
const one = await value("document.styleSheets.length===1&&performance.getEntriesByType('resource').filter(r=>/\\.js$/.test(r.name)).length<=2");
ok('passa sozinha para a versão publicada, com um só ficheiro de cada', one === true, await value("performance.getEntriesByType('resource').map(r=>r.name).join()"));
ok('os dados ficam exatamente iguais', await ev(read) === before);
T.ctl.down = true;
const wrong = [];
for (const t of tabs) { await T.go(t); if (await look() !== old[t]) wrong.push(t); }
ok('sem rede, todos os ecrãs mostram o mesmo que antes', !wrong.length, wrong);
ok('sem erros', !T.exc.length, T.exc);
await T.end();
fs.rmSync(site, { recursive: true, force: true });
