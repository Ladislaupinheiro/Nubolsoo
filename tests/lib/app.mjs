// O app aberto num Chrome a sério, a 390 px, com os atalhos que os testes usam.
import { chrome, serve, sleep } from './chrome.mjs';
import { end, log, ok } from './report.mjs';

export { sleep };

/* Atalhos dentro da página: DB é a base de dados do app, S espera, $ procura, F é o formulário aberto, act toca numa ação, set escreve num campo,
   N conta registos, yes confirma, toast lê o aviso, day dá uma data a n dias de hoje. */
const LIB = `try{window.DB=(await import('/__app.js')).DB;}catch(e){/* sem rede */}window.S=(n)=>new Promise(r=>setTimeout(r,n));window.$=(s)=>document.querySelector(s);window.F=()=>document.querySelector('#sheetOverlay form');
window.act=(a,d={})=>{const b=document.createElement('button');b.dataset.action=a;Object.assign(b.dataset,d);document.body.appendChild(b);b.click();b.remove();};
window.set=(n,v)=>{const i=F().elements[n];i.value=v;i.dispatchEvent(new Event('input',{bubbles:true}));};
window.N=async(s)=>(await DB.getAll(s)).length;window.yes=async()=>{await S(120);const b=$('#confirmOverlay:not(.is-closing) [data-ok]');if(b){b.click();await S(250);return true;}return false;};
window.txt=()=>document.body.innerText;window.toast=()=>($('.toast')||{}).innerText||'';window.day=(n)=>{const d=new Date();d.setDate(d.getDate()+n);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');};`;

const DRAWN = "document.readyState==='complete'&&!!document.querySelector('#main > *')";
const SEEDED = "location.pathname.endsWith('index.html')&&!!document.querySelector('#main > *')";

/**
 * Abre o app. `quiet`: um erro na página não é logo uma falha (o teste conta-os em `exc` ou provoca-os de propósito).
 * `root`: a pasta de outra versão do app, para comparar.
 */
export async function start({ quiet = false, on = () => {}, root } = {}) {
  const ctl = {}, exc = [];
  const { base, close } = await serve(ctl, 0, root);
  const browser = await chrome();
  const page = await browser.connect(null, (method, params) => {
    if (method === 'Runtime.exceptionThrown') {
      const text = params.exceptionDetails.exception?.description || params.exceptionDetails.text;
      exc.push(text);
      if (!quiet) ok('sem erros na página', false, text.slice(0, 400));
    }
    on(method, params, page);
  });
  const { send } = page;
  /** Avalia uma expressão na página. */
  const value = async (expression) => {
    const { result } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true });
    return result?.exceptionDetails ? 'EXC ' + (result.exceptionDetails.exception?.description || result.exceptionDetails.text) : result?.result?.value;
  };
  /** Corre código na página (com await e return). */
  const ev = (code) => value(`(async()=>{${code}})()`);
  const until = async (expression, tries = 200) => { for (let i = 0; i < tries; i++) { if (await value(`!!(${expression})`) === true) return true; await sleep(60); } return false; };
  const nav = async (url, wait = DRAWN) => { await send('Page.navigate', { url: base + url }); await until(wait); await sleep(250); await ev(LIB); };
  const go = (hash, query = '') => nav(`index.html?r=${Math.random().toString(36).slice(2)}${query}#/${hash}`);
  const bypass = (on2) => send('Network.setBypassServiceWorker', { bypass: on2 });
  let clockId = null;

  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });

  return {
    send, value, ev, exc, ctl, base, nav, go, until, sleep, ok, log, bypass,
    /** Enche o app com os dados inventados de fixtures/seed.html. */
    async seed(keepBypass = false) { await bypass(true); await send('Page.navigate', { url: base + '__seed.html' }); await until(SEEDED); await sleep(300); if (!keepBypass) await bypass(false); },
    /** Só duas contas, sem boas-vindas. */
    async blank() { await nav('index.html', 'true'); await sleep(900); await ev("await DB.clearAll();await DB.put('settings',{key:'onboarding',done:true});await DB.put('accounts',{id:'a1',name:'BAI',type:'bank',openingBalance:100000,color:'c1'});await DB.put('accounts',{id:'a2',name:'Carteira',type:'cash',openingBalance:5000,color:'c6'});"); },
    /** Relógio falso nas próximas páginas: anda a partir da hora dada; sem hora, volta ao normal. window.__at('…') muda-a na própria página. */
    async clock(iso) {
      if (clockId) await send('Page.removeScriptToEvaluateOnNewDocument', { identifier: clockId });
      clockId = null;
      if (!iso) return;
      const r = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const R=Date;let off=new R('${iso}').getTime()-R.now();window.__at=(s)=>{off=new R(s).getTime()-R.now();};class D extends R{constructor(...a){if(a.length)super(...a);else super(R.now()+off);}static now(){return R.now()+off;}}window.Date=D;})();` });
      clockId = r.result.identifier;
    },
    async end() { page.close(); await browser.quit(); close(); end(); }
  };
}
