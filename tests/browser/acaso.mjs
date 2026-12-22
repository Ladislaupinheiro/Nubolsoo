// Ações aleatórias pelos ecrãs, a conferir as contas depois de cada uma. Uso: node tests/browser/acaso.mjs [semente] [quantas]
import { start } from '../lib/app.mjs';
const SEED = Number(process.argv[2] || 1), TOTAL = Number(process.argv[3] || 150); const T = await start({ quiet: true }); const { ev, ok, go, seed, exc, log } = T;
await seed(); await go('dashboard');
const LIB = `const [{STATE,UI,WRITES,loadState},{render},R,I,K,L,X,SV,FS]=await Promise.all(['core/state','router','core/recurring','core/rec-insights','core/kilapes','core/ledger','core/format','core/savings','core/finance-selectors'].map(m=>import('/__app.js')));
let s=window.__s||${SEED * 7919};const rnd=()=>{s=(s*1103515245+12345)%2147483648;window.__s=s;return s/2147483648;};const int=(n)=>Math.floor(rnd()*n);const pick=(l)=>l[int(l.length)];const maybe=(p)=>rnd()<p;
const until=async(f,ms=1500)=>{for(let i=0;i<ms/15;i++){if(f())return true;await S(15);}return false;};
const conf=()=>$('#confirmOverlay:not(.is-closing)');
const settleConf=async()=>{for(let k=0;k<3;k++){await S(40);const c=conf();if(!c)return;const b=c.querySelector(maybe(.8)?'[data-ok]':'[data-cancel]');(b||c.querySelector('button')).click();await S(230);}};
const r2=(v)=>Math.round(v*100)/100;const near=(a,b)=>Math.abs(a-b)<0.011;
const fill=async()=>{const f=F();if(!f)return;
 const chips=[...f.querySelectorAll('.chip:not(.hidden):not(.chip--more),.segmented button,input[type=checkbox]')].filter(c=>!c.dataset.action&&c.offsetParent);
 for(let i=int(4);i>0&&chips.length;i--){pick(chips).click();await S(8);}
 const g=F();if(!g)return;
 for(const i of g.querySelectorAll('input')){if(i.type==='date'){if(maybe(.5)&&i.offsetParent)i.value=day(-int(75));}else if(i.inputMode==='decimal'){if(i.value===''||maybe(.5))i.value=String(pick([500,1250.5,7000,33333.33,120000,0.01,int(90000)+1]));}else if((i.type==='text'||i.type==='search')&&!i.value&&i.required)i.value='N'+int(40);else continue;i.dispatchEvent(new Event('input',{bubbles:true}));i.dispatchEvent(new Event('change',{bubbles:true}));}
};
const form=async(a,d={})=>{act(a,d);await until(F,500);await fill();const f=F();if(!f)return;if(f.requestSubmit){const b=f.querySelector('[type=submit]:not(.hidden)');if(b)b.click();else return;}await S(30);await settleConf();await until(()=>!F()||F()!==f,900);};
const del=async(a,d)=>{act(a,d);await settleConf();await S(40);};
const inner=async(a,d)=>{act(a,d);await until(F,500);const b=F()&&F().querySelector('.btn-danger');if(b){b.click();await settleConf();await S(60);}};
const id=(st)=>{const x=pick(STATE[st]);return x?{id:x.id}:null;};
const OPS={
 tx:()=>form('open-tx-sheet'),tx2:()=>form('open-tx-sheet'),editTx:()=>form('open-tx-sheet',id('transactions')),delTx:()=>del('delete-tx',id('transactions')),
 transf:()=>form('open-transfer'),editTransf:()=>STATE.transfers.length&&form('open-transfer',id('transfers')),
 lend:()=>form('pp-register',{kind:'lend',...(maybe(.8)?{personId:(id('people')||{}).id}:{})}),borrow:()=>form('pp-register',{kind:'borrow',personId:(id('people')||{}).id}),support:()=>form('pp-register',{kind:'support',personId:(id('people')||{}).id}),
 settle:()=>form('pp-settle',{...id('people'),...(maybe(.2)?{kind:pick(['lend','borrow'])}:{})}),settle2:()=>form('pp-settle',id('people')),forgive:()=>maybe(.4)&&form('pp-forgive',id('people')),editK:()=>form('edit-kilape-entry',id('kilapes')),delK:()=>del('delete-kilape-entry',id('kilapes')),delP:()=>maybe(.15)&&del('delete-person',id('people')),
 rec:()=>form('open-recurring-form'),editRec:()=>form('open-recurring-form',id('recurring')),editRec2:()=>form('open-recurring-form',id('recurring')),togRec:()=>del('rec-toggle',id('recurring')),delRec:()=>maybe(.2)&&del('delete-recurring',id('recurring')),
 pay:async()=>{const l=I.recItems(X.shiftMonth(X.currentMonthKey(),pick([-1,0,0,0,1])));if(!l.length)return;const i=pick(l);await S(400);act('pay-occurrence',{id:i.rule.id,date:i.date});await S(60);const ln=$('[data-link="'+pick(['yes','no'])+'"]');if(ln){ln.click();await S(60);}await settleConf();if(F()){await fill();F()&&F().requestSubmit();await settleConf();await until(()=>!F(),600);}if(maybe(.3)){const u=$('.toast__undo');if(u){u.click();await S(80);}}},
 skip:async()=>{const l=I.openItems?I.openItems():[];if(l.length){const i=pick(l);act('rec-skip',{id:i.rule.id,date:i.date});await S(60);}},
 potIn:()=>form('pot-move',{...id('savings'),kind:'in'}),potOut:()=>form('pot-move',{...id('savings'),kind:'out'}),potVal:()=>form('pot-move',{...id('savings'),kind:'value'}),editMove:()=>form('edit-pot-move',id('savingMoves')),delMove:()=>inner('edit-pot-move',id('savingMoves')),save:()=>form('goal-save',id('goals')),newPot:()=>maybe(.3)&&form('new-pot'),delTransf:()=>del('delete-transfer',id('transfers')),delPot:()=>maybe(.15)&&del('delete-pot',id('savings')),delGoal:()=>maybe(.15)&&del('delete-goal',id('goals')),
 check:()=>form('tx-check',id('accounts')),acc:()=>form('open-account-sheet',id('accounts')),cat:()=>form('open-category-sheet',id('categories')),delCat:()=>maybe(.2)&&del('delete-category',id('categories')),
 unlink:async()=>{const l=STATE.transactions.filter(t=>t.recurringId);if(l.length)await del('tx-unlink',{id:pick(l).id});}
};
const check=async()=>{const e=[];const sum=(l,f)=>l.reduce((a,x)=>a+f(x),0);
 const tot=FS.totalBalance(),opens=sum(STATE.accounts,a=>a.openingBalance||0);
 if(!near(tot,sum(STATE.accounts,a=>FS.accountBalance(a.id))))e.push('total != soma das contas');
 const lost=sum(L.ledger(),x=>x.cash);if(!near(tot,opens+lost))e.push('total '+tot+' != iniciais+movimentos '+(opens+lost));
 STATE.accounts.forEach(a=>{const b=(a.openingBalance||0)+sum(L.ledger(a.id),x=>x.cash);if(!near(b,FS.accountBalance(a.id)))e.push('conta '+a.name+' '+b+' != '+FS.accountBalance(a.id));});
 STATE.people.forEach(p=>{const l=K.loansFor(p.id),rem=(k)=>sum(l.filter(x=>x.entry.kind===k),x=>x.remaining),a=rem('lend'),b=rem('borrow'),d=r2(a-b-K.personBalance(p.id));if(l.some(x=>x.remaining<0))e.push('kilape negativo');if((d>0.01&&a>0.01)||(d<-0.01&&b>0.01))e.push('kilapes de '+p.name+': '+a+'-'+b+' != '+K.personBalance(p.id));});
 const ids=(st)=>new Set(STATE[st].map(x=>x.id)),A=ids('accounts'),P=ids('people'),Rr=ids('recurring'),V=ids('savings'),G=ids('goals'),Kk=ids('kilapes'),Tt=ids('transactions');
 STATE.transactions.forEach(t=>{if(t.accountId&&!A.has(t.accountId))e.push('mov sem conta');if(!t.accountId&&!t.offBook)e.push('mov com conta vazia '+JSON.stringify(t));if(t.personId&&!P.has(t.personId))e.push('mov sem pessoa');if(t.forgiveId&&!Kk.has(t.forgiveId))e.push('perdão solto');if(!(t.amount>0))e.push('valor '+t.amount);if(!/^\\d{4}-\\d\\d-\\d\\d$/.test(t.date))e.push('data '+t.date);});
 STATE.kilapes.forEach(k=>{if(!P.has(k.personId))e.push('kilape sem pessoa');if(k.txId&&!Tt.has(k.txId))e.push('perdão sem apoio');if(k.accountId&&!A.has(k.accountId))e.push('kilape sem conta');});
 STATE.savingMoves.forEach(m=>{if(!V.has(m.potId))e.push('move sem aplicação');});STATE.savings.forEach(v=>{if(v.goalId&&!G.has(v.goalId))e.push('aplicação sem meta');if(SV.potValue(v.id)<-0.01)e.push('aplicação negativa '+v.name+' '+SV.potValue(v.id));});
 const occ=STATE.transactions.filter(t=>t.recurringId).map(t=>t.recurringId+'|'+t.recurringDate);if(new Set(occ).size!==occ.length)e.push('a mesma vez paga duas vezes');
 STATE.recurring.forEach(r=>{if(r.amount<=0||!r.startDate)e.push('regra má');});
 const mk=X.currentMonthKey();const mem=JSON.stringify([STATE.transactions,STATE.kilapes,STATE.savingMoves,STATE.recurring,STATE.transfers].map(l=>l.map(x=>JSON.stringify(x)).sort()));await loadState();if(mem!==JSON.stringify([STATE.transactions,STATE.kilapes,STATE.savingMoves,STATE.recurring,STATE.transfers].map(l=>l.map(x=>JSON.stringify(x)).sort())))e.push('ecrã diferente do guardado');
 return e;};
`;
const known = new Set(), all = {}; let done = 0, ops = 0;
while (done < TOTAL) {
  const n = Math.min(12, TOTAL - done);
  const r = await ev(LIB + `const out=[];const seen=${JSON.stringify(all)};for(let i=0;i<${n};i++){const k=pick(Object.keys(OPS));let err='';const before=WRITES.done;try{await OPS[k]();}catch(x){err=String(x.stack||x).slice(0,300);}if(F()||$('#sheetOverlay'))act('close-sheet');const c=conf();if(c){const b=c.querySelector('[data-cancel]');b&&b.click();}await until(()=>!$('#sheetOverlay'),500);
 location.hash='#/'+pick(['dashboard','transacoes','analises','orcamento','recorrentes','pessoas','futuro']);await S(25);const e=await check();if(/não abriu/.test($('#main').innerText))e.push('ecrã não abriu '+location.hash);out.push({k,e,err,w:(WRITES.done)-before});}return out;`);
  if (typeof r === 'string') { log('PAROU ' + r.slice(0, 500)); break; }
  r.forEach((x) => { done++; all[x.k] = (all[x.k] || 0) + (x.w ? 1 : 0); if (x.w) ops++; [...x.e, x.err].filter(Boolean).forEach((m) => { const key = m.replace(/[\d.]+/g, '#').slice(0, 60); if (!known.has(key)) { known.add(key); log(`  passo ${done} (${x.k}): ${m}`); } }); });
}
log(`  ${done} ações, ${ops} gravaram: ${JSON.stringify(all)}`);
ok(`${done} ações seguidas: as contas batem sempre`, known.size === 0 && done >= TOTAL, [...known]);
const r = await ev(`const {backupData,importDataFromFile}=await import('/__app.js');if(!backupData)return 'sem';const a=await DB.exportAll();const f=new File([JSON.stringify(await backupData())],'x.json');await DB.clearAll();const p=importDataFromFile(f);await S(400);$('#confirmOverlay [data-ok]').click();await p;const b=await DB.exportAll();delete a.settings;delete b.settings;return JSON.stringify(a)===JSON.stringify(b)||Object.keys(a).filter(k=>JSON.stringify(a[k])!==JSON.stringify(b[k]));`);
ok('no fim: cópia → apagar → restaurar dá o mesmo', r === true, r);
ok('nenhum erro solto na página', exc.length === 0, exc.slice(0, 5));
await T.end();
