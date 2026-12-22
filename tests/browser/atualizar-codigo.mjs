// Atualização automática com código: aberto continua aberto; bloqueado continua bloqueado.
import { sleep, start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok } = T;
await T.nav('index.html', "!!document.querySelector('#onboarding')"); await sleep(4000);
await ev("const m=await import('/__app.js');const salt=m.randomSalt();await DB.put('settings',{key:'onboarding',done:true});await DB.put('settings',{key:'security',pinHash:await m.hashPin('1234',salt),pinSalt:salt,pinLength:4,lockAfterMs:60000});");
const unlock = async () => { await ev("for(const k of '1234'){document.querySelector('#lockKeypad [data-key=\"'+k+'\"]').click();await S(80);}"); await sleep(900); };
await T.go('dashboard'); let r = await ev("return !!document.querySelector('#lockScreen')"); ok('com código, abre bloqueado', r === true, r);
T.ctl.patch = (u, d) => (u === '/sw.js' ? Buffer.from(String(d).replace(/'v[\w-]+'/, "'v999'")) : u === '/js/shared/toast.js' ? Buffer.from(String(d) + '\nwindow.NOVA_TOAST=1;') : null);
await T.go('dashboard'); await unlock();
r = await ev("return !!document.querySelector('#lockScreen')"); ok('desbloqueia com o código', r === false, r);
let t = ''; for (let i = 0; i < 180 && !t; i++) { await sleep(300); const x = await ev("return {n:!!window.NOVA_TOAST,t:(document.querySelector('.toast')||{}).innerText||'',l:!!document.querySelector('#lockScreen')}"); if (x && x.n) { if (/atualizado/.test(x.t)) t = x.t; if (x.l) { t = 'BLOQUEOU'; } } }
ok('aberto: atualiza sem pedir o código e avisa', /atualizado/.test(t), t);
// segunda versão com o app bloqueado: continua bloqueado depois
T.ctl.patch = (u, d) => (u === '/sw.js' ? Buffer.from(String(d).replace(/'v[\w-]+'/, "'v998'")) : u === '/js/shared/toast.js' ? Buffer.from(String(d) + '\nwindow.NOVA2=1;') : null);
await T.go('dashboard');
let l = null; for (let i = 0; i < 180; i++) { await sleep(300); const x = await ev("return {n:!!window.NOVA2,l:!!document.querySelector('#lockScreen')}"); if (x && x.n) { await sleep(600); l = await ev("return !!document.querySelector('#lockScreen')"); break; } }
ok('bloqueado: atualiza e continua bloqueado', l === true, l);
await T.end();
