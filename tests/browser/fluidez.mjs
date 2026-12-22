// O app num Chrome com o processador abrandado, para imitar um telemóvel modesto, e muitos movimentos: quanto demora a
// abrir, a mudar de ecrã, a abrir uma folha e a gravar, e se desliza sem prender.
// Uso: node tests/browser/fluidez.mjs [movimentos] [vezes mais lento] [pasta de outra versão do app, para comparar]
import { sleep, start } from '../lib/app.mjs';

const [n = '3000', slow = '6', root] = process.argv.slice(2);
const T = await start({ quiet: true, root }), { ev, ok, send, base, until, log } = T;
const median = (l) => [...l].sort((a, b) => a - b)[l.length >> 1];
const goto = async (hash) => { await send('Page.navigate', { url: `${base}index.html?r=${Math.random()}#/${hash}` }); await until("document.readyState==='complete'&&document.querySelector('#main > *')"); };
/** Só o app abre: o service worker instala-se, e as aberturas seguintes já vêm dele. */
await goto('dashboard');
await sleep(2500);
// Direto na base de dados, para servir a qualquer versão do app.
const put = await ev(`const db=await new Promise((r,x)=>{const q=indexedDB.open('financas-db');q.onsuccess=()=>r(q.result);q.onerror=x;});
  const t=db.transaction(['transactions','accounts','settings'],'readwrite'),acc=['a1','a2','a3'];
  acc.forEach((id,i)=>t.objectStore('accounts').put({id,name:'Conta '+i,type:'bank',openingBalance:1e6,color:'c1'}));
  t.objectStore('settings').put({key:'onboarding',done:true});t.objectStore('settings').put({key:'schema',v:3});
  const cats=['Alimentação','Transporte','Lazer','Saúde'],names=['Táxi','Pão','Mercado','Recarga','Almoço'];
  for(let i=0;i<${n};i++){const d=new Date(Date.now()-Math.floor(i/6)*864e5).toISOString().slice(0,10);
    t.objectStore('transactions').put({id:'mx'+String(i).padStart(9,'0'),type:i%40?'expense':'income',category:i%40?cats[i%4]:'Salário',amount:500+i*37%9000,description:names[i%5],date:d,accountId:acc[i%3],createdAt:d+'T10:00:00.000Z'});}
  await new Promise((r,x)=>{t.oncomplete=r;t.onabort=x;});db.close();return 1;`);
ok('dados prontos', put === 1, put);
await send('Emulation.setCPUThrottlingRate', { rate: Number(slow) });

const opens = [];
for (let i = 0; i < 5; i++) {
  await send('Page.addScriptToEvaluateOnNewDocument', { source: "new MutationObserver((_,o)=>{const m=document.querySelector('#main > *');if(m&&!window.__drawn){o.disconnect();requestAnimationFrame(()=>setTimeout(()=>{window.__drawn=performance.now();}));}}).observe(document,{childList:true,subtree:true});" });
  await goto('dashboard');
  await until('window.__drawn');
  opens.push(await ev('return window.__drawn'));
}
/** Do toque até ao ecrã pintado (a mediana de 5). */
const tap = async (before, act, done = 'true') => {
  const all = [];
  for (let i = 0; i < 5; i++) {
    await ev(before);
    await sleep(250);
    all.push(await ev(`const t=performance.now();${act};while(!(${done}))await new Promise(r=>setTimeout(r));await new Promise(r=>requestAnimationFrame(()=>setTimeout(r)));return performance.now()-t;`));
  }
  return median(all);
};
await ev("window.act=(a,d={})=>{const b=document.createElement('button');b.dataset.action=a;Object.assign(b.dataset,d);document.body.appendChild(b);b.click();b.remove();};window.closeAll=()=>act('close-sheet')");
const tab = (t) => tap("closeAll();act('nav',{tab:'ajustes'})", `act('nav',{tab:'${t}'})`);
const times = { 'abrir o app': median(opens) };
for (const t of ['dashboard', 'transacoes', 'analises', 'futuro', 'pessoas']) times['ecrã ' + t] = await tab(t);
times['abrir o registo'] = await tap("closeAll();act('nav',{tab:'transacoes'})", "act('open-tx-sheet')", "document.querySelector('#sheetOverlay form')");
times.gravar = await tap("closeAll();document.querySelectorAll('.toast').forEach(t=>t.remove());await new Promise(r=>setTimeout(r,900));act('open-tx-sheet');await new Promise(r=>setTimeout(r,700));const f=document.querySelector('#sheetOverlay form');f.elements.amount.value='500';f.elements.amount.dispatchEvent(new Event('input',{bubbles:true}));f.elements.description.value='Pão'",
  "document.querySelector('#sheetOverlay form').requestSubmit()", "document.querySelector('.toast')||document.querySelector('.sheet-overlay.is-closing')");

// Deslizar a lista de cima a baixo: quantos passos demoraram mais do que dois ecrãs (33 ms).
await ev("closeAll();act('nav',{tab:'transacoes'});await new Promise(r=>setTimeout(r,900))");
const steps = await ev(`const out=[];let last=performance.now();for(let i=0;i<90;i++){window.scrollBy(0,40);await new Promise(r=>requestAnimationFrame(r));const now=performance.now();out.push(now-last);last=now;}return out;`);
const late = steps.filter((x) => x > 34).length;
await send('Emulation.setCPUThrottlingRate', { rate: 1 });
Object.entries(times).forEach(([k, v]) => log(`… ${String(Math.round(v)).padStart(6)} ms  ${k}`));
log(`… ${String(late).padStart(6)} de ${steps.length} passos presos ao deslizar (o pior: ${Math.round(Math.max(...steps))} ms)`);
if (!root) {
  ok('abre em menos de 2,5 s', times['abrir o app'] < 2500, times['abrir o app']);
  const worst = Object.entries(times).filter(([k]) => k !== 'abrir o app').sort((a, b) => b[1] - a[1])[0];
  ok('cada toque responde em menos de 500 ms', worst[1] < 500, worst);
  ok('desliza sem prender', late <= steps.length * 0.1, late);
}
await T.end();
