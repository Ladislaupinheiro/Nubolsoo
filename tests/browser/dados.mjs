// Dados iniciais: abre o app vazio de várias maneiras e conta categorias e contas (nunca repetidas nem incompletas).
import { chrome, serve, sleep } from '../lib/chrome.mjs';
import { end, log as L, ok } from '../lib/report.mjs';
const { base, close } = await serve(); const APP = base + 'index.html';
let browser = null;
async function tab(url) {
  const page = await browser.connect(await browser.api('new?about:blank', 'PUT'), (method, params) => { if (method === 'Runtime.exceptionThrown') ok('sem erros na página', false, params.exceptionDetails.exception?.description || params.exceptionDetails.text); });
  await page.send('Page.enable'); await page.send('Runtime.enable');
  const go = (u) => page.send('Page.navigate', { url: u });
  if (url) go(url);
  return { go, ev: async (expression) => { const { result } = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); return result?.exceptionDetails ? 'EXC ' + result.exceptionDetails.exception?.description : result?.result?.value; } };
}
const COUNT = "(async()=>{const {DB}=await import('/js/data/db.js');const c=await DB.getAll('categories'),a=await DB.getAll('accounts');const k=c.map(x=>x.type+'|'+x.name);return {categorias:c.length,repetidas:k.length-new Set(k).size,contas:a.length,nomes:a.map(x=>x.name).join(',')};})()";
async function fresh(name, fn) {
  browser = await chrome();
  try { const r = await fn(); ok(name, r && r.categorias === 19 && !r.repetidas && r.contas === 1, r); } catch (e) { ok(name, false, String(e)); }
  await browser.quit();
}
await fresh('uma janela, primeira vez', async () => { const t = await tab(APP); await sleep(4000); return t.ev(COUNT); });
await fresh('uma janela, recarregada 3 vezes a meio do arranque', async () => { const t = await tab(APP); for (const w of [60, 90, 120]) { await sleep(w); await t.go(APP + '?r=' + w); } await sleep(4000); return t.ev(COUNT); });
await fresh('4 janelas ao mesmo tempo', async () => { const ts = await Promise.all([0, 1, 2, 3].map(() => tab())); ts.forEach((t) => t.go(APP)); await sleep(5000); return ts[0].ev(COUNT); });
await fresh('4 cópias a arrancar no mesmo instante', async () => { const t = await tab(base + '__quatro.html'); await sleep(7000); return t.ev(COUNT); });
await fresh('4 leituras ao mesmo tempo numa janela vazia', async () => { const t = await tab(APP); await sleep(3000); await t.ev("(async()=>{const {loadState,DB}=await import('/__app.js');await DB.clearAll();await Promise.all([1,2,3,4].map(()=>loadState()));})()"); return t.ev(COUNT); });
await fresh('apagar todos os dados (um toque)', async () => { const t = await tab(APP); await sleep(3000); await t.ev("(async()=>{const m=await import('/__app.js');const T=(w)=>{const i=document.querySelector('#confirmOverlay #confirmWord');i.value=w;i.dispatchEvent(new Event('input',{bubbles:true}));};const p=m.wipeAllData();await new Promise(r=>setTimeout(r,400));T('apag');const off=document.querySelector('[data-ok]').disabled;T('Apagar tudo');if(document.querySelector('[data-ok]').disabled||!off)throw new Error('botão: '+off);document.querySelector('[data-ok]').click();await p;await new Promise(r=>setTimeout(r,800));})()"); return t.ev(COUNT); });
await fresh('apagar todos os dados (toque repetido no botão)', async () => { const t = await tab(APP); await sleep(3000); await t.ev("(async()=>{const m=await import('/__app.js');const T=(w)=>{const i=document.querySelector('#confirmOverlay #confirmWord');i.value=w;i.dispatchEvent(new Event('input',{bubbles:true}));};const ps=[m.wipeAllData(),m.wipeAllData()];await new Promise(r=>setTimeout(r,400));T('apagar tudo');document.querySelectorAll('[data-ok]').forEach(b=>b.click());await Promise.race([Promise.all(ps),new Promise(r=>setTimeout(r,1500))]);await new Promise(r=>setTimeout(r,800));})()"); return t.ev(COUNT); });
await fresh('boas-vindas até ao fim', async () => { const t = await tab(APP); await sleep(3000); const r = await t.ev("(async()=>{const S=(n)=>new Promise(r=>setTimeout(r,n));const q=(s)=>document.querySelector('#onboarding '+s);q('[data-go=\"1\"]').click();await S(200);q('form').requestSubmit();await S(200);q('form').requestSubmit();await S(200);q('form').requestSubmit();q('form')&&q('form').requestSubmit();await S(800);q('[data-finish]').click();await S(500);q('[data-later]')&&q('[data-later]').click();await S(500);return !document.querySelector('#onboarding');})()"); if (r !== true) L('  boas-vindas: ' + r); await t.go(APP + '?r=2'); await sleep(2500); return t.ev(COUNT); });
close(); end();
