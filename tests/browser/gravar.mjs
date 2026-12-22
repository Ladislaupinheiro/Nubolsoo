// Fase 1: nunca perder dados.
import { sleep, start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok, go, seed } = T;
await seed();
// 1. ligação perdida
await go('transacoes');
let r = await ev(`const real=IDBDatabase.prototype.transaction;let n=0;IDBDatabase.prototype.transaction=function(...a){if(n<1){n++;throw new DOMException('Connection to Indexed Database server lost. Refresh the page to try again','UnknownError');}return real.apply(this,a);};const a=await (async()=>{try{return await N('transactions');}catch(e){n=9;return await N('transactions');}})();n=0;act('open-tx-sheet');await S(400);set('amount','4321');F().requestSubmit();await S(1200);IDBDatabase.prototype.transaction=real;return (await N('transactions'))-a;`);
ok('guardar com a ligação à base de dados cortada', r === 1, r);
// 2. falha definitiva: folha aberta, com aviso
await go('transacoes');
r = await ev(`const real=IDBDatabase.prototype.transaction;act('open-tx-sheet');await S(400);set('amount','999');set('description','Fica aqui');IDBDatabase.prototype.transaction=function(s,m){if(m==='readwrite')throw new DOMException('cheio','QuotaExceededError');return real.apply(this,arguments);};F().requestSubmit();await S(900);IDBDatabase.prototype.transaction=real;const o={aberta:!!F(),texto:F()&&F().description.value,aviso:toast()};F()&&F().requestSubmit();await S(600);o.depois=(await DB.getAll('transactions')).filter(t=>t.description==='Fica aqui').length;return o;`);
ok('gravação falhada: avisa, mantém o que escreveste e depois deixa guardar', r.aberta && r.texto === 'Fica aqui' && /Não ficou guardado/.test(r.aviso) && r.depois === 1, r);
// 3. gravação lenta + 2.º toque
await go('transacoes');
r = await ev(`const put=DB.put,batch=DB.batch;const slow=(f)=>async function(...a){await S(1100);return f.apply(DB,a);};const a=await N('transactions');DB.put=slow(put);if(batch)DB.batch=slow(batch);act('open-tx-sheet');await S(400);set('amount','77');const f=F();f.requestSubmit();await S(850);if(f.isConnected)f.requestSubmit();await S(2600);DB.put=put;if(batch)DB.batch=batch;return (await N('transactions'))-a;`);
ok('gravação lenta com dois toques guarda uma vez', r === 1, r);
// 4. tudo ou nada: perdoar com falha a meio
await go('pessoas');
r = await ev(`const {personBalance}=await import('/__app.js');const {STATE}=await import('/__app.js');const p=STATE.people.find(x=>personBalance(x.id)>0);const k=await N('kilapes'),t=await N('transactions');act('pp-forgive',{id:p.id});await S(400);const real=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(v){if(this.name==='transactions')throw new DOMException('x','DataError');return real.apply(this,arguments);};F().requestSubmit();await S(800);IDBObjectStore.prototype.put=real;return [(await N('kilapes'))-k,(await N('transactions'))-t];`);
ok('perdoar que falha a meio não deixa metade gravada', r[0] === 0 && r[1] === 0, r);
// 5. desfazer não apaga o que foi escrito à mão
await seed(); await go('recorrentes');
r = await ev(`await DB.put('recurring',{id:'rx',type:'expense',category:'Lazer',amount:500,description:'Ginásio X',frequency:'monthly',accountId:'acc2',startDate:day(0),endDate:null,active:true,autoPost:false,nextIndex:0});await DB.put('transactions',{id:'tx-mao',type:'expense',category:'Lazer',amount:500,description:'Ginásio X',date:day(0),accountId:'acc2',note:'à mão',recurringId:'rx',recurringDate:day(0)});const {loadState}=await import('/__app.js');await loadState();act('pay-occurrence',{id:'rx',date:day(0)});await S(500);const t=await DB.get('transactions','tx-mao');return {fica:!!t,ligado:t&&t.recurringId};`);
ok('desmarcar uma recorrente não apaga o movimento escrito à mão', r.fica && !r.ligado, r);
r = await ev(`act('pay-occurrence',{id:'rx',date:day(0)});await S(500);const no=$('[data-link="no"]');if(no)no.click();await S(900);const a=(await DB.getAll('transactions')).filter(t=>t.recurringId==='rx').length;act('pay-occurrence',{id:'rx',date:day(0)});await S(600);const b=(await DB.getAll('transactions')).filter(t=>t.recurringId==='rx').length;const u=$('.toast__undo');if(u)u.click();await S(500);const c=(await DB.getAll('transactions')).filter(t=>t.recurringId==='rx').length;return [a,b,c];`);
ok('desmarcar o que a recorrente criou apaga, e dá para voltar atrás', r[0] === 1 && r[1] === 0 && r[2] === 1, r);
// 6. cópia
await seed(); await go('ajustes');
r = await ev(`await DB.put('settings',{key:'security',pinHash:'h',pinSalt:'s'});let file=null;navigator.canShare=()=>true;navigator.share=async({files})=>{file=files[0];};act('export-data');await S(700);const d=JSON.parse(await file.text());return {pin:(d.settings||[]).some(s=>s.key==='security'),toast:toast()};`);
ok('a cópia não leva o PIN', !r.pin && /guardada/.test(r.toast), r);
r = await ev(`await DB.delete('settings','security');await DB.delete('settings','backup');let n=0;navigator.share=async()=>{n++;throw new DOMException('x','NotAllowedError');};const u=URL.revokeObjectURL;let cedo=0;URL.revokeObjectURL=()=>{cedo++;};act('export-data');await S(500);const perguntou=!!$('#confirmOverlay');for(let i=0;i<3;i++){const c=$('#confirmOverlay:not(.is-closing) [data-cancel]');if(c)c.click();await S(300);}URL.revokeObjectURL=u;return {perguntou,cedo,marcada:!!(await DB.get('settings','backup'))};`);
ok('partilha recusada não conta como cópia feita', r.perguntou && !r.cedo && !r.marcada, r);
const imp = (mod) => `const {importDataFromFile}=await import('/__app.js');const a=await DB.exportAll();const c=JSON.parse(JSON.stringify(a));${mod};const p=importDataFromFile(new File([JSON.stringify(c)],'x.json'));await S(400);const b=$('#confirmOverlay [data-ok]');if(b)b.click();await p;await S(300);const d=await DB.exportAll();`;
r = await ev(imp("c.people[0].name=undefined;c.transactions[0].amount='12'") + "return JSON.stringify(d.people)===JSON.stringify(a.people)&&JSON.stringify(d.transactions)===JSON.stringify(a.transactions);");
ok('cópia estragada é recusada e nada muda', r === true, r);
await go('ajustes');
r = await ev(imp("delete c.kilapes;delete c.people") + "const u=$('.toast__undo');const meio=[d.kilapes.length,d.people.length];if(u)u.click();await S(900);const e=await DB.exportAll();return {meio,volta:JSON.stringify(e)===JSON.stringify(a)};");
ok('restaurar substitui tudo e dá para desfazer', r.meio && r.meio[0] === 0 && r.meio[1] === 0 && r.volta, r);
await seed(); await go('ajustes');
r = await ev(imp("c.accounts=c.accounts.filter(x=>x.id!=='acc2')") + "return {contas:d.accounts.map(x=>x.name),mov:d.transactions.length===a.transactions.length};");
ok('cópia sem uma conta recupera-a em vez de perder o dinheiro', r.contas && r.contas.includes('Conta recuperada') && r.mov, r);
await seed(); await go('ajustes');
r = await ev("const {backupData}=await import('/__app.js');if(!backupData)return 'sem';const d=await backupData();const f=new File([JSON.stringify(d)],'x.json');const a=await DB.exportAll();await DB.clearAll();const {importDataFromFile}=await import('/__app.js');const p=importDataFromFile(f);await S(400);$('#confirmOverlay [data-ok]').click();await p;const b=await DB.exportAll();delete a.settings;delete b.settings;return JSON.stringify(a)===JSON.stringify(b);");
ok('cópia → apagar → restaurar dá exatamente o mesmo', r === true, r);
// 7. arranque que falha
await ev("await DB.put('settings',{key:'profile',name:'Ana'})");
T.ctl.patch = (u, d) => (u === '/js/data/db.js' ? Buffer.from(String(d) + "\n;(()=>{const r=IDBFactory.prototype.open;if(!sessionStorage.x)IDBFactory.prototype.open=function(){throw new DOMException('x','UnknownError');};})();") : null);
await T.send('Network.enable'); await T.send('Network.setBypassServiceWorker', { bypass: true });
await T.nav('index.html?f=1', 'document.readyState==="complete"'); await sleep(1500);
r = await ev("return {t:document.querySelector('#main').innerText,b:document.querySelectorAll('#main button').length}");
ok('arranque falhado mostra o que fazer, não um ecrã vazio', /não abriu/.test(r.t) && r.b >= 2, r);
T.ctl.patch = null;
// 8. PIN
const pin = "const {hashPin}=await import('/__app.js');await DB.put('settings',{key:'security',pinHash:await hashPin('1234','s'),pinSalt:'s',pinLength:4,lockAfterMs:0});";
const tap = "for(const k of '1234'){document.querySelector('#lockKeypad [data-key=\"'+k+'\"]').click();await S(60);}await S(600);";
await go('dashboard'); await ev(pin);
await go('dashboard', '&action=new-tx');
r = await ev(`const l=!!$('#lockScreen');const antes=!!F();${tap}return {l,antes,folha:!!F(),aberto:!$('#lockScreen')};`);
ok('atalho "Novo movimento" abre depois do PIN', r.l && !r.antes && r.folha && r.aberto, r);
r = await ev(`set('amount','555');set('description','a meio');Object.defineProperty(document,'visibilityState',{value:'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));await S(50);Object.defineProperty(document,'visibilityState',{value:'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'));await S(400);const l=!!$('#lockScreen');const by=F()&&F().closest('.sheet-overlay').inert;${tap}return {l,by,desc:F()&&F().description.value};`);
ok('formulário a meio sobrevive ao bloqueio', r.l && r.by && r.desc === 'a meio', r);
await ev("await DB.delete('settings','security')");
// 9. ecrã que falha a desenhar
await go('dashboard');
r = await ev("const {STATE}=await import('/__app.js');const {render}=await import('/__app.js');STATE.transactions.push({id:'mau',type:'expense',category:'x',amount:1});try{render();}catch(e){}return $('#main').innerText;");
ok('um ecrã que falha diz o que fazer', /não abriu/.test(r), String(r).slice(0, 80));
await T.end();
