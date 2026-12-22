// Service worker: primeira instalação, aviso de versão nova (Atualizar ou Depois, sem sair do app) e sem rede.
import { sleep, start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok, value } = T;
const NOTICE = "document.querySelector('#updateNotice')";
/* Uma versão nova no servidor: mudam o sw.js e um módulo, que deixa a sua marca. */
const publish = (n) => { T.ctl.patch = (u, d) => (u === '/sw.js' ? Buffer.from(String(d).replace(/'v[\w-]+'/, `'v${n}'`)) : u === '/js/shared/toast.js' ? Buffer.from(String(d) + `\nwindow.NOVA=${n};`) : null); };
const back = () => ev("document.dispatchEvent(new Event('visibilitychange'))"); // voltar ao app

await T.nav('index.html', "!!document.querySelector('#onboarding')");
await ev('window.marca=1;');
await sleep(4000);
let r = await ev(`return {marca:window.marca,onb:!!document.querySelector('#onboarding'),ctl:!!navigator.serviceWorker.controller,aviso:!!${NOTICE}}`);
ok('primeira instalação não recarrega nem avisa', r.marca === 1 && r.onb && r.ctl && !r.aviso, r);
await ev("await DB.put('settings',{key:'onboarding',done:true})");
await T.go('transacoes'); await sleep(1500);

// Com uma folha aberta, a versão nova chega mas não interrompe.
await ev("window.marca=2;act('open-tx-sheet')"); await sleep(500);
publish(901); await back();
await ev("await (async()=>{for(let i=0;i<150;i++){if((await navigator.serviceWorker.getRegistration()).waiting)return;await S(100);}})()"); await sleep(2500);
r = await ev(`return {sw:!!(await navigator.serviceWorker.getRegistration()).waiting,sheet:!!document.querySelector('#sheetOverlay form'),aviso:!!${NOTICE},marca:window.marca}`);
ok('com uma folha aberta: descarrega, espera e não avisa', r.sw && r.sheet && !r.aviso && r.marca === 2, r);
await ev("document.activeElement.blur();act('close-sheet')");
ok('ao fechar a folha, o aviso aparece sozinho', await T.until(NOTICE, 100));
await sleep(500);
r = await ev(`const b=${NOTICE}.getBoundingClientRect(),n=document.querySelector('#bottomnav').getBoundingClientRect(),f=document.querySelector('.fab');return {txt:${NOTICE}.innerText,nav:b.bottom<=n.top,fab:!f||f.getBoundingClientRect().bottom<=b.top,larg:b.left>=0&&b.right<=innerWidth,alto:[...${NOTICE}.querySelectorAll('button')].every(x=>x.offsetHeight>=44)}`);
ok('não tapa a barra nem o +', r.nav && r.fab && r.larg && r.alto && /Depois/.test(r.txt) && /Atualizar/.test(r.txt), r);
await sleep(35000);
r = await ev(`return {marca:window.marca,nova:window.NOVA||0,aviso:!!${NOTICE}}`);
ok('sem lhe tocares, não instala nada e o aviso fica', r.marca === 2 && !r.nova && r.aviso, r);
await ev("Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'))"); await sleep(1500);
await ev("delete document.visibilityState;document.dispatchEvent(new Event('visibilitychange'))"); await sleep(500);
ok('sair e voltar também não instala', await value('window.marca') === 2);

// Depois
await ev(`${NOTICE}.querySelector('[data-action="update-later"]').click()`); await sleep(400);
r = await ev(`return {aviso:!!${NOTICE},t:toast(),has:document.body.classList.contains('has-update')}`);
ok('"Depois" tira o aviso e diz onde fica', !r.aviso && !r.has && /Ajustes/.test(r.t), r);
await back(); await sleep(1500);
ok('não volta a insistir logo', await value(`!${NOTICE}`));
await ev("location.hash='#/ajustes'"); await sleep(500);
ok('nos Ajustes fica "Atualizar o Nubolso"', await value("!!document.querySelector('#main [data-action=\"update-now\"]')"));
// Outra versão a seguir: avisa outra vez.
publish(902); await back();
ok('uma versão mais nova volta a avisar', await T.until(NOTICE, 400));
await ev(`${NOTICE}.querySelector('[data-action="update-now"]').click()`);
let toast = '';
for (let i = 0; i < 80 && !toast; i++) { await sleep(150); const x = await value("({n:window.NOVA,t:(document.querySelector('.toast')||{}).innerText||''})"); if (x && x.n === 902 && /atualizado/.test(x.t)) toast = x.t; }
r = await value(`(async()=>({nova:window.NOVA,c:(await caches.keys()).length,h:location.hash,aviso:!!${NOTICE},w:!!(await navigator.serviceWorker.getRegistration()).waiting,l:!!document.querySelector('#lockScreen')}))()`);
ok('"Atualizar" passa para a mais nova, no mesmo ecrã', r.nova === 902 && r.c === 1 && r.h === '#/ajustes' && !r.aviso && !r.w && !r.l, r);
ok('avisa "Nubolso atualizado"', /Nubolso atualizado/.test(toast), toast);

// Adiar e fechar o app por completo: ao abrir já é a nova.
await T.go('dashboard'); publish(903); await back();
await T.until(NOTICE, 400);
await ev(`${NOTICE}.querySelector('[data-action="update-later"]').click()`);
await T.send('Page.navigate', { url: 'about:blank' }); await sleep(2500);
await T.go('dashboard'); await T.go('dashboard');
r = await value(`({nova:window.NOVA,aviso:!!${NOTICE}})`);
ok('adiada e com o app fechado: ao abrir já é a nova, sem aviso', r.nova === 903 && !r.aviso, r);

T.ctl.down = true; await T.go('dashboard');
r = await ev("return {nav:document.querySelectorAll('#bottomnav button').length,main:document.querySelector('#main').innerText.length}");
ok('abre sem rede', r.nav >= 4 && r.main > 20, r);
await T.nav('?action=new-tx', "!!document.querySelector('#sheetOverlay form')"); r = await ev("return !!document.querySelector('#sheetOverlay form')"); ok('o atalho abre sem rede', r === true, r);
ok('sem erros', !T.exc.length, T.exc);
await T.end();
