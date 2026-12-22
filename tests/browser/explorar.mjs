// Explorador: toca em todos os botões de todos os ecrãs e folhas (2 níveis) e regista o que está mal.
// Uso: node tests/browser/explorar.mjs <vazio|dados> [ecrã,ecrã…]
import { sleep, start } from '../lib/app.mjs';
const mode = process.argv[2] || 'vazio', only = process.argv[3] ? process.argv[3].split(',') : null;
let where = ''; const found = new Map();
const hit = (k) => { if (!found.has(k)) found.set(k, []); const a = found.get(k); if (!a.includes(where)) a.push(where); };
const T = await start({ quiet: true, on(method, params, page) {
  if (method === 'Runtime.exceptionThrown') hit('ERRO ' + (params.exceptionDetails.exception?.description || params.exceptionDetails.text).split('\n').slice(0, 2).join(' '));
  if (method === 'Page.javascriptDialogOpening') { hit('DIÁLOGO NATIVO ' + params.message); page.send('Page.handleJavaScriptDialog', { accept: false }); }
} });
const { send, value: ev, log: L } = T;
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
const LIB = `window.__x=(()=>{
const vis=(e)=>{if(!e.getClientRects().length)return false;const s=getComputedStyle(e);if(s.visibility==='hidden')return false;const d=e.closest('details');return !(d&&!d.open&&!e.closest('summary'));};
const root=()=>document.querySelector('#confirmOverlay .sheet')||document.querySelector('.sheet-overlay:not(.is-closing) .sheet')||document.querySelector('#app');
const sig=(e)=>{const d={...e.dataset};for(const k of ['id','key','date','cat','tag','account','amount','from','to','month','acc','color','icon','person','v','fill','goal','pick','quickdate','d','name','sub','i','h'])if(k in d)d[k]='*';return e.tagName+'.'+[...e.classList].filter(c=>!/^(active|is-|expense|income)/.test(c)).join('.')+JSON.stringify(d)+(Object.keys(e.dataset).length?'':e.id||e.textContent.trim().slice(0,14));};
const items=()=>{const seen=new Map();[...root().querySelectorAll('button,[role=button],summary')].filter(vis).filter(e=>!e.disabled&&!e.matches('.sheet__close,[type=submit],[data-cancel]')).forEach(e=>{const s=sig(e);if(!seen.has(s))seen.set(s,e);});return [...seen.keys()];};
const on=(e)=>e.matches('.active,.is-on,[aria-pressed="true"],[aria-selected="true"],[aria-checked="true"]');
const click=(s)=>{const same=[...root().querySelectorAll('button,[role=button],summary')].filter(vis).filter(x=>sig(x)===s),e=same.find(x=>!on(x))||same[0];if(!e)return null;window.__was=on(e);e.click();return (e.getAttribute('aria-label')||e.textContent).trim().replace(/\\s+/g,' ').slice(0,30);};
const snap=()=>document.body.innerHTML.length+'|'+location.hash+'|'+document.body.innerHTML.split('').reduce((a,c)=>(a*31+c.charCodeAt(0))|0,7)+'|'+[...document.querySelectorAll('input,select,textarea')].map(i=>i.value+i.checked).join()+'|'+(document.activeElement.name||'');
/* Texto que não se lê: a cor quase igual ao fundo, em qualquer dos temas (uma cor que falta deixa o cartão transparente). */
const cv=document.createElement('canvas').getContext('2d',{willReadFrequently:true}),memo=new Map();
const rgba=(c)=>{if(!memo.has(c)){cv.clearRect(0,0,1,1);cv.fillStyle='#000';cv.fillStyle=c;cv.fillRect(0,0,1,1);const d=cv.getImageData(0,0,1,1).data;memo.set(c,[d[0],d[1],d[2],d[3]/255]);}return memo.get(c);};
const lum=(c)=>{const f=(v)=>(v/=255)<=0.03928?v/12.92:((v+0.055)/1.055)**2.4;return 0.2126*f(c[0])+0.7152*f(c[1])+0.0722*f(c[2]);};
const over=(a,b)=>[0,1,2].map(i=>a[i]*a[3]+b[i]*(1-a[3]));
const faint=(r)=>{const out=[],html=document.documentElement,was=html.dataset.theme,st=document.createElement('style');st.textContent='*,*::before,*::after{transition:none!important;animation:none!important}';document.head.append(st);
for(const theme of ['dark','light']){html.dataset.theme=theme;[...r.querySelectorAll('*')].filter(e=>[...e.childNodes].some(n=>n.nodeType===3&&n.textContent.trim())&&vis(e)&&!e.closest(':disabled,svg,.sr-only,[aria-hidden="true"]')).forEach(e=>{
const under=[];let p=e;for(;p;p=p.parentElement){const s=getComputedStyle(p);if(s.backgroundImage!=='none')return;const c=rgba(s.backgroundColor);if(c[3]>0)under.unshift(c);if(c[3]===1)break;}
let bg=[255,255,255];under.forEach(c=>{bg=over(c,bg);});const fg=over(rgba(getComputedStyle(e).color),bg),[a,b]=[lum(fg),lum(bg)].sort((x,y)=>y-x),q=(a+0.05)/(b+0.05);
if(q<2.5)out.push('ILEGÍVEL ('+theme+', '+q.toFixed(1)+') .'+String(e.className).split(' ')[0]+' «'+e.textContent.trim().slice(0,30)+'»');});}
html.dataset.theme=was;st.remove();return out;};
const check=()=>{const o=[],r=root();const w=document.createTreeWalker(r,NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const t=n.textContent;if(/undefined|\\bNaN\\b|\\[object|\\bnull\\b|Infinity|Invalid/.test(t))o.push('TEXTO PARTIDO «'+t.trim().slice(0,60)+'»');}
[...r.querySelectorAll('*')].forEach(p=>{const ks=[...p.children].filter(c=>c.matches('.chip,button,.list-item,.menu-row,.rc-row,.pp-row,.kp-row')&&!c.matches('.btn')&&vis(c)).map(c=>{const q=c.querySelector('.list-item__title,.rc-row__name,.pp-row__name,.kp-row__name');return c.matches('.list-item')&&c.querySelector('.mv-amt')?null:(q||c).textContent.trim().replace(/\\s+/g,' ')||null;}).filter(Boolean);const dup=ks.filter((k,i)=>ks.indexOf(k)!==i);if(dup.length)o.push('REPETIDO em '+(p.id?'#'+p.id:'.'+p.className)+': '+[...new Set(dup)].join(', ').slice(0,90));});
[...r.querySelectorAll('*')].filter(vis).forEach(e=>{const s=getComputedStyle(e);if(e.scrollWidth>e.clientWidth+1&&e.clientWidth>0&&/hidden|clip/.test(s.overflowX)&&s.textOverflow!=='ellipsis'&&!e.matches('.sr-only,.hero')&&e.textContent.trim())o.push('CORTADO .'+e.className+' «'+e.textContent.trim().slice(0,30)+'»');if(s.textOverflow==='ellipsis'&&e.scrollWidth>e.clientWidth+1)o.push('RETICÊNCIAS .'+String(e.className).split(' ')[0]+' «'+e.textContent.trim().slice(0,50)+'»');});
o.push(...faint(r));
if(document.documentElement.scrollWidth>innerWidth+1)o.push('ECRÃ TRANSBORDA '+document.documentElement.scrollWidth);
const sh=r.matches('.sheet')?r:null;if(sh){const b=sh.getBoundingClientRect();[...sh.querySelectorAll('.btn,.input,p,.field')].filter(vis).forEach(e=>{const x=e.getBoundingClientRect();if(x.right>b.right+1||x.left<b.left-1)if(!e.closest('.hscroll'))o.push('FORA DA FOLHA .'+e.className);});}
return [...new Set(o)];};
return {items,click,snap,check};})()`;
const load = async (tab) => { await T.go(tab); await ev(LIB); };
const step = async (s, depth) => { const a = await ev('__x.snap()'); const name = await ev(`__x.click(${JSON.stringify(s)})`); await sleep(170); if (name === null || name === undefined) return null; const b = await ev('__x.snap()'); where = where + ' › ' + name; if (a === b && !(await ev('window.__was'))) hit('BOTÃO SEM EFEITO ' + s.slice(0, 110)); const c = await ev('__x.check()'); if (Array.isArray(c)) c.forEach(hit); else hit('ERRO ' + c); return name; };
if (mode === 'dados') await T.seed(true);
else { await load('dashboard'); await ev("DB.put('settings',{key:'onboarding',done:true})"); }
const tabs = ['dashboard', 'transacoes', 'analises', 'orcamento', 'recorrentes', 'futuro', 'pessoas', 'ajustes'].filter((x) => !only || only.includes(x));
const DANGER = /install-app|aj-grip|photoPick|wipe-data|export-data|trigger-import|data-ok|"ok"|rec-suggest-no|rec-toggle|pay-occurrence|rec-use-amount|tx-unlink|set-theme|data-photo|pp-remind/i; const doneL2 = new Set(); let n = 0;
for (const tab of tabs) {
  await load(tab); where = tab; (await ev('__x.check()')).forEach(hit); const l1 = await ev('__x.items()');
  for (const s of l1) {
    if (DANGER.test(s) || /data-action|"action":"nav"/.test(s) && /"action":"nav"/.test(s)) continue;
    await load(tab); where = tab; if (!(await step(s))) continue; n++; const l2 = await ev('__x.items()'); const base = where; if (!Array.isArray(l2)) continue;
    const ctx = await ev("(document.querySelector('#sheetTitle')||document.querySelector('h1')).textContent");
    for (const s2 of l2) { const k = ctx + s2; if (doneL2.has(k) || l1.includes(s2) || DANGER.test(s2) || /"action":"nav"/.test(s2)) continue; doneL2.add(k); await load(tab); where = tab; if (!(await step(s))) continue; where = base; await step(s2); n++; }
  }
  L('… ' + tab + ' feito, ' + n + ' toques');
}
for (const [k, w] of [...found].sort()) L(k + '   ← ' + w.slice(0, 2).join(' | ') + (w.length > 2 ? ` (+${w.length - 2})` : ''));
// Um texto comprido que acaba em reticências ou um nome repetido são para ver, não uma avaria.
const broken = [...found.keys()].filter((k) => !/^(RETICÊNCIAS|REPETIDO)/.test(k));
T.ok(`${n} toques sem nada partido`, !broken.length && n > 0, broken.length + ' achados');
await T.end();
