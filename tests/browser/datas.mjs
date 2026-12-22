// Lançamentos com datas passadas, pelo formulário.
import { start } from '../lib/app.mjs';
const T = await start({ quiet: true }); const { ev, ok, go, clock, send } = T;
const MOD = `const [{STATE,UI,loadState},{render},L,F2]=await Promise.all(['core/state','router','core/ledger','core/finance-selectors'].map(m=>import('/__app.js')));
const novo=async(type,amount,date,desc)=>{act('open-tx-sheet');await S(350);if(type==='income'){const b=[...document.querySelectorAll('#sheetOverlay .segmented button')].find(b=>/Entrada|Recebi/.test(b.innerText));b.click();await S(350);}set('amount',amount);if(F().elements.description)set('description',desc);const d=F().elements.date;d.value=date;d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}));F().requestSubmit();await S(450);const c=$('#confirmOverlay [data-ok]');const asked=!!c;if(c){c.click();await S(400);}return asked;};
const base=async(x=0)=>{await DB.put('accounts',{id:'a1',name:'BAI',type:'bank',openingBalance:x,color:'c1'});await DB.delete('accounts','a2');await loadState();render();};
const B=(d)=>L.balanceOn('a1',d);
`;
for (const tz of ['Africa/Luanda', 'America/Los_Angeles', 'Pacific/Auckland']) {
  await send('Emulation.setTimezoneOverride', { timezoneId: tz });
  for (const h of ['00:05:00', '23:50:00']) {
    await clock('2026-12-16T' + h); await T.blank(); await go('dashboard');
    const r = await ev(MOD + `await base();await novo('income',1000,'2026-12-01','Salário');await novo('expense',200,'2026-12-03','Táxi');const dias=STATE.transactions.map(t=>t.date+t.type).join();location.hash='#/transacoes';UI.txAccount='a1';await S(200);render();await S(200);return {dias,s:[B('2026-11-30'),B('2026-12-01'),B('2026-12-02'),B('2026-12-03'),B('2026-12-16')],txt:[...document.querySelectorAll('.day-head')].map(x=>x.innerText.replace(/\\n/g,' '))};`);
    ok(`caso 1 e 4 (${tz} ${h})`, r.dias === '2026-12-03expense,2026-12-01income' && r.s.join() === '0,1000,1000,800,800' && r.txt.length === 2, r);
  }
}
await send('Emulation.setTimezoneOverride', { timezoneId: 'Africa/Luanda' });
await clock('2026-12-16T17:00:00'); await T.blank(); await go('dashboard');
let r = await ev(MOD + `await base();await novo('income',1000,'2026-12-01','Salário');await novo('expense',100,'2026-12-10','Rancho');await novo('expense',300,'2026-12-05','Atrasado');return [B('2026-12-04'),B('2026-12-05'),B('2026-12-10'),B('2026-12-16')];`);
ok('caso 2: fora de ordem', r.join?.() === '1000,700,600,600', r);
r = await ev(MOD + `await novo('expense',50,'2026-12-16','Mudar');const t=STATE.transactions.find(x=>x.description==='Mudar');const a=[B('2026-12-03'),B('2026-12-15'),B('2026-12-16')];act('open-tx-sheet',{id:t.id});await S(400);const d=F().elements.date;const antes=d.value;d.value='2026-12-03';d.dispatchEvent(new Event('input',{bubbles:true}));F().requestSubmit();await S(500);return {antes,a,b:[B('2026-12-03'),B('2026-12-15'),B('2026-12-16')],d:(await DB.get('transactions',t.id)).date};`);
ok('caso 3: mudar a data', r.d === '2026-12-03' && r.a.join() === '1000,600,550' && r.b.join() === '950,550,550', r);
// O caso real: o salário vem das recorrentes, marcado a 16, e o gasto de dia 3 regista-se depois
const REC = `await base();await DB.put('recurring',{id:'s',type:'income',category:'Salário',amount:1000,description:'Salário',frequency:'monthly',accountId:'a1',startDate:'2026-12-01',endDate:null,active:true,autoPost:false,nextIndex:0,createdAt:'2026-12-01'});await loadState();act('pay-occurrence',{id:'s',date:'2026-12-01'});await S(450);`;
await T.blank(); await go('dashboard');
r = await ev(MOD + REC + `const f=F();if(f){f.requestSubmit();await S(500);}await novo('expense',200,'2026-12-03','Táxi');return [B('2026-12-01'),B('2026-12-03'),B('2026-12-16'),$('.toast')?.innerText];`);
ok('"Recebi" a 16 o salário de dia 1: entra a dia 1, e o gasto de dia 3 deixa 800', r.slice?.(0, 3).join() === '1000,800,800' && /3 dez/.test(r[3]), r);
await T.blank(); await go('dashboard');
r = await ev(MOD + REC + `if(!F())return 'não pergunta o dia';const b=[...document.querySelectorAll('#sheetOverlay [data-quickdate]')].find(x=>x.innerText==='Hoje');b.click();F().requestSubmit();await S(500);return STATE.transactions[0].date;`);
ok('e dá para dizer que só entrou hoje', r === '2026-12-16', r);
await T.blank(); await go('dashboard');
r = await ev(MOD + `await base();act('open-tx-sheet');await S(350);set('amount',200);const d=F().elements.date;const v=async(x)=>{d.value=x;d.dispatchEvent(new Event('input',{bubbles:true}));d.dispatchEvent(new Event('change',{bubbles:true}));await S(30);};await v('2026-12-03');await v('');F().requestSubmit();await S(500);return STATE.transactions.map(t=>t.date).join();`);
ok('limpar a data no calendário não a troca pela de hoje', r === '2026-12-03', r);
await T.end();
