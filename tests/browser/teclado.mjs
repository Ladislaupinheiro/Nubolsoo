// O app só com o teclado: foco, Esc, devolução do foco, anúncios, movimento e arrasto.
import { sleep, start } from '../lib/app.mjs';
const T = await start(); const { send, value: ev, ok, log: L } = T;
const VK = { Tab: 9, Enter: 13, Escape: 27, ArrowRight: 39, ArrowLeft: 37, Backspace: 8, ' ': 32 };
const key = async (k, mod = 0) => { const p = { key: k, code: k.length === 1 ? 'Digit' + k : k, windowsVirtualKeyCode: VK[k] || k.charCodeAt(0), modifiers: mod, ...(k === 'Enter' ? { text: '\r' } : k.length === 1 ? { text: k } : {}) }; await send('Input.dispatchKeyEvent', { type: 'keyDown', ...p }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...p }); await sleep(60); };
const A = "(()=>{const a=document.activeElement;return a===document.body?'body':a.tagName+(a.id?'#'+a.id:'')+(a.dataset.action?'['+a.dataset.action+']':'')+'.'+a.className;})()";
const go = async (tab) => { await T.go(tab); await sleep(450); };
const tabTo = async (sel, max = 60) => { for (let i = 0; i < max; i++) { await key('Tab'); if (await ev(`!!document.activeElement.matches(${JSON.stringify(sel)})`)) return true; } return false; };
await T.seed(true);

await go('transacoes');
ok('ao abrir, o foco não salta', await ev(A) === 'body', await ev(A));
ok('chega ao + com Tab', await tabTo('.fab'), await ev(A));
ok('o + tem contorno de foco', await ev("getComputedStyle(document.activeElement).outlineStyle") === 'solid');
await key('Enter'); await sleep(700);
ok('Enter abre a folha e o foco entra nela', await ev("!!document.activeElement.closest('.sheet')"), await ev(A));
ok('o resto da página fica inerte', await ev("document.querySelector('#app').inert && document.querySelector('#bottomnav').inert"));
let inside = true; for (let i = 0; i < 70; i++) { await key('Tab'); if (!(await ev("!!document.activeElement.closest('.sheet')"))) { inside = await ev(A); break; } }
ok('70 Tabs: o foco não sai da folha', inside === true, inside);
await key('Tab', 8); ok('Shift+Tab também não sai', await ev("!!document.activeElement.closest('.sheet')"), await ev(A));
await key('Escape'); await sleep(50);
ok('Esc fecha e o foco volta ao +', await ev("document.activeElement.matches('.fab')"), await ev(A));
await sleep(450); ok('a folha sai do DOM', await ev("!document.querySelector('.sheet-overlay')"));
ok('a página volta a responder', await ev("!document.querySelector('#app').inert"));

await ev("document.querySelector('#bottomnav [data-tab=futuro]').focus()"); await key('Enter'); await sleep(50);
ok('mudar de ecrã leva o foco ao título', await ev("document.activeElement.matches('#topbar h1')"), await ev(A));
ok('o ecrã novo entra com movimento (não é redesenhado a meio)', await ev("document.querySelector('#main').className.includes('view-enter')"), await ev("document.querySelector('#main').className"));
ok('o título do separador muda', await ev('document.title') === 'Futuro · Nubolso', await ev('document.title'));
await sleep(400);
await go('transacoes'); await ev("document.querySelector('.tab-seg .active').focus()"); await key('ArrowRight'); await sleep(300);
ok('seta: Lista → Análises', await ev('location.hash') === '#/analises', await ev('location.hash'));
await go('analises'); await ev("document.querySelector('[data-action=bi-cat]').focus()"); await key('Enter'); await sleep(40);
ok('detalhe entra da direita', await ev("document.querySelector('#main').classList.contains('view-enter--in')"));
await sleep(400); await ev("document.querySelector('.topbar__back').click()"); ok('voltar entra da esquerda', await ev("document.querySelector('#main').classList.contains('view-enter--back')"));

await go('transacoes'); await ev("document.querySelector('[data-action=tx-quick]').focus()"); await key('Enter'); await sleep(200);
ok('filtrar redesenha sem perder o foco', await ev("document.activeElement.matches('[data-action=tx-quick]')"), await ev(A));
await go('transacoes'); await ev("document.querySelector('.day-group [data-action=open-tx-sheet]').focus()"); await key('Enter'); await sleep(700);
await ev("document.querySelector('.sheet .sheet__more').click()"); await sleep(200); // o apagar está no ⋮
await ev("[...document.querySelectorAll('.sheet button')].find(b=>/^Apagar/.test(b.textContent.trim())).focus()"); await key('Enter'); await sleep(500);
const conf = await ev("!!document.querySelector('#confirmOverlay')");
if (conf) {
  ok('a confirmação recebe o foco', await ev("!!document.activeElement.closest('#confirmOverlay')"), await ev(A));
  ok('a folha por baixo fica inerte', await ev("document.querySelector('#sheetOverlay').inert"));
  await key('Escape'); await sleep(80);
  ok('Esc fecha só a confirmação e volta ao botão', await ev("!!document.querySelector('#sheetOverlay') && /^Apagar/.test(document.activeElement.textContent.trim())"), await ev(A));
} else L('NOTA apagar não pediu confirmação');

await go('transacoes'); await ev("document.querySelector('.fab').click()"); await sleep(600);
await ev("(()=>{const f=document.querySelector('.sheet form');f.amount.value='0';f.noValidate=true;f.requestSubmit();})()"); await sleep(400);
ok('o aviso é anunciado (urgente)', (await ev("document.querySelector('#sayNow').textContent")) === 'Indica o valor', await ev("document.querySelector('#sayNow').textContent"));
// Arrastar a folha
await go('transacoes'); await ev("document.querySelector('.fab').click()"); await sleep(700);
const b = await ev("(()=>{const r=document.querySelector('.sheet__grab').getBoundingClientRect();return {x:r.left+60,y:r.top+12,top:r.top};})()");
await send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x, y: b.y }] });
for (let i = 1; i <= 6; i++) { await send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: b.x, y: b.y + i * 30 }] }); await sleep(16); }
const moved = await ev("document.querySelector('.sheet').getBoundingClientRect().top") - b.top;
ok('a folha segue o dedo', moved > 120, moved);
await send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); const after = await ev("(()=>{const s=document.querySelector('.sheet');return s?s.getBoundingClientRect().top:9999;})()");
ok('sai de onde o dedo a deixou (não salta para cima)', after - b.top > 120, after - b.top);
// Menos movimento
await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
await go('dashboard'); await ev("document.querySelector('#bottomnav [data-tab=transacoes]').click()"); await sleep(30);
ok('menos movimento: o ecrã não desliza', await ev("[...document.querySelectorAll('#main > *')].every(n=>getComputedStyle(n).transform==='none')"));
await ev("document.querySelector('.fab').click()"); await sleep(40);
ok('menos movimento: a folha não desliza', await ev("getComputedStyle(document.querySelector('.sheet')).transform") === 'none', await ev("getComputedStyle(document.querySelector('.sheet')).transform"));
await send('Emulation.setEmulatedMedia', { features: [] });
// Largura dos gráficos: as colunas batem com os rótulos
for (const w of [360, 390, 430]) {
  await send('Emulation.setDeviceMetricsOverride', { width: w, height: 844, deviceScaleFactor: 1, mobile: w < 700 }); await go('analises'); await ev("document.querySelector('[data-action=bi-section][data-value=ano]').click()"); await sleep(500);
  const d = await ev("(()=>{let m=0,n=0;document.querySelectorAll('.viz').forEach(v=>{const g=[...v.querySelectorAll('svg > g[data-tip] > rect')],l=[...v.querySelectorAll('.viz-x > span')];if(!g.length||g.length!==l.length)return;n++;g.forEach((x,i)=>{const a=x.getBoundingClientRect(),b=l[i].getBoundingClientRect();m=Math.max(m,Math.abs(a.left+a.width/2-b.left-b.width/2));});});return [n,m];})()");
  ok(`gráficos a ${w} px: colunas e meses alinhados`, d[0] > 0 && d[1] < 2, d);
}
await T.end();
