// Service worker: primeira instalação, atualização automática (sem fechar o app) e sem rede.
import { sleep, start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok } = T;
await T.nav('index.html', "!!document.querySelector('#onboarding')");
await ev("window.marca=1;");
await sleep(5000);
let r = await ev("return {marca:window.marca,onb:!!document.querySelector('#onboarding'),ctl:!!navigator.serviceWorker.controller}");
ok('primeira instalação não recarrega as boas-vindas', r.marca === 1 && r.onb && r.ctl, r);
await ev("await DB.put('settings',{key:'onboarding',done:true})");
await T.go('dashboard'); await T.go('dashboard');
// versão nova no servidor: sw.js e um módulo mudam
T.ctl.patch = (u, d) => (u === '/sw.js' ? Buffer.from(String(d).replace(/'v[\w-]+'/, "'v999'")) : u === '/js/shared/toast.js' ? Buffer.from(String(d) + '\nwindow.NOVA_TOAST=1;') : null);
await T.go('dashboard'); await sleep(2500);
await ev("act('open-tx-sheet')"); await sleep(400);
r = await ev("return {sheet:!!document.querySelector('#sheetOverlay form'),banner:!!document.querySelector('#updateBanner')}");
ok('sem botão "Atualizar" e a folha abre', r.sheet && !r.banner, r);
await ev("window.marca=2;"); await sleep(40000);
r = await ev("return {nova:!!window.NOVA_TOAST,marca:window.marca,sheet:!!document.querySelector('#sheetOverlay form')}");
ok('com uma folha aberta não recarrega (nada se perde a meio)', !r.nova && r.marca === 2 && r.sheet, r);
await ev("document.activeElement&&document.activeElement.blur();act('close-sheet');"); await sleep(600);
r = await ev("return !!document.querySelector('#sheetOverlay')"); if (r) { await ev("document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await sleep(600); }
let seen = null, toastTxt = '';
for (let i = 0; i < 160 && !(seen && toastTxt); i++) { await sleep(300); const x = await ev("return {nova:!!window.NOVA_TOAST,t:(document.querySelector('.toast')||{}).innerText||''}"); if (x && x.nova) { seen = seen || Date.now(); if (/atualizado/.test(x.t)) toastTxt = x.t; } }
r = await ev("return {nova:!!window.NOVA_TOAST,c:await caches.keys()}");
ok('parado 30 s sem nada a meio: aplica sozinha, corre só a nova', r.nova && r.c.length === 1, r);
ok('avisa "Nubolso atualizado"', /Nubolso atualizado/.test(toastTxt), toastTxt);
r = await ev("return !!document.querySelector('#lockScreen')"); ok('sem código, nada de bloqueio', r === false, r);
T.ctl.down = true; await T.go('dashboard');
r = await ev("return {nav:document.querySelectorAll('#bottomnav button').length,main:document.querySelector('#main').innerText.length}");
ok('abre sem rede', r.nav >= 4 && r.main > 20, r);
await T.nav('?action=new-tx', "!!document.querySelector('#sheetOverlay form')"); r = await ev("return !!document.querySelector('#sheetOverlay form')"); ok('o atalho abre sem rede', r === true, r);
await T.end();
