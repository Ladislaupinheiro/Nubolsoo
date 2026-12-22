// Versão nova com código: bloqueado, o aviso espera; aberto, atualizar não volta a pedir o código.
import { sleep, start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok, value } = T;
const NOTICE = "document.querySelector('#updateNotice')", LOCK = "document.querySelector('#lockScreen')";
await T.nav('index.html', "!!document.querySelector('#onboarding')"); await sleep(4000);
await ev("const m=await import('/__app.js');const salt=m.randomSalt();await DB.put('settings',{key:'onboarding',done:true});await DB.put('settings',{key:'security',pinHash:await m.hashPin('1234',salt),pinSalt:salt,pinLength:4,lockAfterMs:60000});");
const unlock = async () => { await ev("for(const k of '1234'){document.querySelector('#lockKeypad [data-key=\"'+k+'\"]').click();await S(80);}"); await sleep(900); };
await T.go('dashboard'); ok('com código, abre bloqueado', await value(`!!${LOCK}`));
T.ctl.patch = (u, d) => (u === '/sw.js' ? Buffer.from(String(d).replace(/'v[\w-]+'/, "'v999'")) : u === '/js/shared/toast.js' ? Buffer.from(String(d) + '\nwindow.NOVA=1;') : null);
await T.go('dashboard');
await ev("for(let i=0;i<150;i++){if((await navigator.serviceWorker.getRegistration()).waiting)break;await S(100);}"); await sleep(2000);
let r = await ev(`return {w:!!(await navigator.serviceWorker.getRegistration()).waiting,l:!!${LOCK},a:!!${NOTICE}}`);
ok('bloqueado: a versão nova espera, sem aviso', r.w && r.l && !r.a, r);
await unlock();
ok('desbloqueado: o aviso aparece', await T.until(NOTICE, 100) && await value(`!${LOCK}`));
await ev(`${NOTICE}.querySelector('[data-action="update-now"]').click()`);
let t = ''; for (let i = 0; i < 80 && !t; i++) { await sleep(150); const x = await value(`({n:!!window.NOVA,t:(document.querySelector('.toast')||{}).innerText||'',l:!!${LOCK}})`); if (x && x.n) t = x.l ? 'BLOQUEOU' : /atualizado/.test(x.t) ? x.t : ''; }
ok('atualiza sem pedir o código e avisa', /atualizado/.test(t), t);
await T.go('dashboard'); ok('ao abrir de novo, volta a pedir o código', await value(`!!${LOCK}`));
await T.end();
