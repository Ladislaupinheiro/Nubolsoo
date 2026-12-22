/* =========================================================
   features/inicio/home.js — Início: o essencial, com a resposta primeiro (revelação progressiva).
   Os blocos e a ordem são da pessoa (Ajustes › O teu Início, shared/look.js → homeOrder()):
     saldo   — Tens agora: o saldo, a linha do mês com a previsão a tracejado e a resposta (abre "Ver o mês")
     tratar  — Para tratar: atrasos e o que vence (até 3; "Ver as N" abre o resto por grupos)
     mes     — Entrou e saiu: dois azulejos nas cores dos pilares
     onde    — Para onde foi: as categorias do mês numa barra
     futuro  — No Futuro: reserva, metas e investido
     pessoas — Kilapes por receber
     breve   — O que vem aí: os próximos 7 dias
   Avisos de passagem (categorias arrumadas, por onde começar) ficam logo a seguir ao saldo.
   ========================================================= */

import { monthEntries, monthLine, totalBalanceOn } from '../../core/analysis.js';
import { budgetOverview } from '../../core/budget.js';
import { catColor } from '../../core/categories.js';
import { colorVar } from '../../core/colors.js';
import { addDays, currentMonthKey, dayOf, daysBetween, localISO, mon3, monthLow } from '../../core/dates.js';
import { dec, formatKz, formatKzShort, formatNum, formatPct, kzShort, pctOf } from '../../core/format.js';
import { avgMonthlyExpense, emergencyCover, goalInfo, goalValue, investSummary, pillarTotals, savedInMonth } from '../../core/goals.js';
import { dueText, kilapeTotals, personBalance, personDue } from '../../core/kilapes.js';
import { pastOn, pastSummary } from '../../core/past.js';
import { openItems, ruleName } from '../../core/recurring.js';
import { STATE } from '../../core/state.js';
import { el, escapeHtml, qsa } from '../../shared/dom.js';
import { iconAlert, iconCalendar, iconCheck, iconLock, iconOver, iconPlus, iconRepeat, iconShield } from '../../shared/icons.js';
import { homeOrder } from '../../shared/look.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { openSheet } from '../../shared/sheet.js';
import { ask, compact, listText, money, more, plural } from '../../shared/text.js';
import { foldParts, ringHtml, segmentBarHtml, wireTips } from '../../shared/viz.js';
import { catDotHtml } from '../../shared/widgets.js';
import { installCardHtml } from '../boas-vindas/index.js';
import { ARROW_DOWN, ARROW_UP, heroEl } from './hero.js';
import { todoCard, todoItems } from './todo.js';

/* ----------------------- Entrou e saiu ----------------------- */
/* Dois azulejos nas cores dos pilares; cada um abre o ecrã onde está o detalhe. */
function monthTiles(mKey) {
  const l = monthLine(mKey);
  if (!l.count) return null;
  const from = l.names.inFixed.slice(0, 2).map(escapeHtml);
  const inSub = l.in.total ? (from.length ? listText(from) : 'este mês') : 'ainda nada';
  // "tudo" só quando é mesmo tudo: 99,7% mostra-se 99% (formatPct), nunca 100%.
  const pct = pctOf(l.out.total, l.in.total);
  const outSub = !l.out.total ? 'ainda nada' : pct === null ? 'sem entradas ainda'
    : l.out.total > l.in.total ? 'mais do que entrou' : l.out.total === l.in.total ? 'tudo o que entrou' : `${formatPct(pct)} do que entrou`;
  const tile = (cls, icon, label, value, sub, tab, aria) => `
    <button type="button" class="tile ${cls} in-tile" data-action="nav" data-now="1" data-tab="${tab}" aria-label="${aria}">
      <span class="in-tile__label">${icon}${label}</span>
      <span class="tile__value">${money(value)}</span>
      <span class="in-tile__sub">${sub}</span>
    </button>`;
  return el(`
    <div class="tiles in-mes" role="group" aria-label="Entrou e saiu em ${monthLow(mKey)}">
      ${tile('tile--in', ARROW_UP, 'Entrou', kzShort(l.in.total), inSub, 'transacoes', `Entrou ${formatKz(l.in.total)}: ver os movimentos`)}
      ${tile('tile--out', ARROW_DOWN, 'Saiu', kzShort(l.out.total), outSub, 'analises', `Saiu ${formatKz(l.out.total)}: ver as análises`)}
    </div>`);
}

/* ----------------------- Para onde foi ----------------------- */
function whereCard(mKey) {
  const by = {};
  monthEntries(mKey).forEach((e) => { if (e.spend) by[e.rec.category] = (by[e.rec.category] || 0) + e.spend; });
  const sorted = Object.entries(by).filter(([, x]) => x > 0).sort((a, b) => b[1] - a[1]);
  if (!sorted.length) return null;
  const keep = sorted.length > 4 ? sorted.slice(0, 3) : sorted;
  const rest = sorted.slice(keep.length);
  const legend = keep.map(([c, x]) => ({ key: c, label: escapeHtml(c), value: x, color: colorVar(catColor(c, 'expense')) }));
  if (rest.length) legend.push({ key: null, label: `Outras ${rest.length}`, value: rest.reduce((s, [, x]) => s + x, 0), color: 'var(--c0)' });
  const parts = foldParts(legend, 6);
  // O plano do mês (se houver): quanto ainda podes gastar por dia.
  const o = budgetOverview(mKey);
  const plan = o.hasPlan && o.total > 0;
  const tight = plan && (o.left < 0 || o.status === 'ahead');
  const pill = plan ? `<span class="badge${tight ? ' badge--warn' : ''}" aria-label="Podes gastar ${formatKz(o.left < 0 ? 0 : o.perDay)} por dia">${tight ? iconAlert : ''}${money(formatNum(o.left < 0 ? 0 : o.perDay))} por dia</span>` : '';
  return el(`
    <section class="card in-card" aria-label="Para onde foi o dinheiro em ${monthLow(mKey)}">
      <div class="in-head"><h2 class="in-head__q">Para onde foi</h2>${pill}</div>
      ${segmentBarHtml(parts, formatKz)}
      <div class="in-legend">
        ${legend.map((p) => `<span class="in-legend__item"><i style="background:${p.color}"></i><span>${p.label}</span><b>${money(compact(p.value))}</b></span>`).join('')}
      </div>
      ${more('Ver as análises', 'data-action="nav" data-now="1" data-tab="analises"')}
    </section>`);
}

/* ----------------------- No Futuro ----------------------- */
function futureCard() {
  if (!STATE.goals.length && !STATE.savings.length) return null;
  const t = pillarTotals();
  const saved = savedInMonth(currentMonthKey());
  // Reserva: meses de gastos que cobre (o anel é o caminho até ao alvo).
  const em = STATE.goals.find((g) => g.emergency);
  let res = { value: 'Sem reserva', pct: 0 };
  if (em) {
    const c = emergencyCover(em);
    const val = goalValue(em);
    res = { value: c ? `${dec(c.months)} ${c.months === 1 ? 'mês' : 'meses'}` : money(kzShort(val)), pct: em.target > 0 ? (val / em.target) * 100 : 0 };
  }
  // Metas: quantas vão a tempo (o anel é o que já juntaste de todas).
  const goals = STATE.goals.filter((g) => !g.emergency);
  let met = { value: 'Sem metas', pct: 0 };
  if (goals.length) {
    const infos = goals.map(goalInfo);
    const attention = infos.filter((g) => g.status === 'late' || g.status === 'behind').length;
    const ok = infos.filter((g) => g.status === 'ontrack' || g.status === 'done').length;
    const target = infos.reduce((s, g) => s + g.target, 0);
    met = {
      value: attention ? `${attention} ${attention === 1 ? 'atrasada' : 'atrasadas'}` : ok ? `${ok} a tempo` : plural(goals.length, 'meta', 'metas'),
      pct: target > 0 ? (infos.reduce((s, g) => s + Math.min(g.value, g.target), 0) / target) * 100 : 0
    };
  }
  // Investido: quanto rendeu (o anel é a parte do Futuro que está investida).
  const s = investSummary();
  const inv = !s.pots.length ? { value: 'Sem investir', pct: 0 } : {
    value: s.gainPct !== null && s.gain ? `${s.gainPct >= 0 ? '+' : '−'}${dec(Math.abs(s.gainPct).toFixed(1))}%` : money(kzShort(s.value)),
    pct: t.total > 0 ? (t.invest / t.total) * 100 : 0
  };
  const col = (color, name, x) => `
    <span class="in-fut__col">${ringHtml(x.pct, `${name}: ${formatPct(x.pct)}`, { cls: 'in-ring', size: 56, w: 7, color, track: '.28' })}<b>${x.value}</b><small>${name}</small></span>`;
  return el(`
    <section class="card in-card" data-action="nav" data-tab="futuro" role="button" tabindex="0" aria-label="No Futuro: ver reserva, metas e investimentos">
      <div class="in-head"><h2 class="in-head__q">No Futuro · ${money(kzShort(t.total))}</h2>${saved ? `<span class="in-head__aside">${money(formatKzShort(saved, true).replace('Kz ', ''))} este mês</span>` : ''}</div>
      <div class="in-fut">
        ${col('var(--p-res)', 'Reserva', res)}
        ${col('var(--p-pou)', 'Metas', met)}
        ${col('var(--p-inv)', 'Investido', inv)}
      </div>
    </section>`);
}

/* ----------------------- Pessoas: kilapes por receber ----------------------- */
function peopleCard() {
  const { toMe, byMe } = kilapeTotals();
  if (toMe <= 0 && byMe <= 0) return null;
  const rows = STATE.people
    .map((p) => ({ p, bal: personBalance(p.id), due: personDue(p.id, 'lend') }))
    .filter((x) => x.bal > 0)
    .sort((a, b) => (a.due ? a.due.days : 1e9) - (b.due ? b.due.days : 1e9) || b.bal - a.bal);
  const row = ({ p, bal, due }) => {
    const late = due && due.days < 0;
    return `
    <button type="button" class="list-item in-row" data-action="open-person" data-id="${p.id}">
      ${personAvatarHtml(p)}
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(p.name)}</b><span class="list-item__sub${late ? ' in-todo__when--bad' : ''}">${late ? iconOver : ''}${due ? dueText(due.days, due.nextDate) : 'sem data combinada'}</span></span>
      <b class="list-item__amount">${money(formatNum(bal))}</b>
    </button>`;
  };
  return el(`
    <section class="card in-card" aria-label="Kilapes por receber">
      <div class="in-head"><h2 class="in-head__q">Kilapes por receber</h2>${toMe > 0 ? `<b class="in-head__total">${money(kzShort(toMe))}</b>` : ''}</div>
      ${rows.length ? `<div class="in-rows">${rows.slice(0, 3).map(row).join('')}</div>` : '<p class="card__b">Ninguém te deve agora.</p>'}
      ${byMe > 0 ? `<p class="card-note">E tu deves ${money(formatKz(byMe))}.</p>` : ''}
      ${more(rows.length > 3 ? `Ver as ${rows.length} pessoas` : 'Ver as pessoas', 'data-action="nav" data-tab="pessoas"')}
    </section>`);
}

/* ----------------------- O que vem aí (7 dias) ----------------------- */
function soonCard() {
  if (!STATE.recurring.length) return null;
  const iso = localISO(), until = addDays(iso, 7);
  const items = openItems(iso, 7).filter((it) => !it.late && it.date >= iso && it.date <= until).sort((a, b) => a.date.localeCompare(b.date));
  const when = (d) => { const n = daysBetween(iso, d); return n === 0 ? 'hoje' : n === 1 ? 'amanhã' : `dia ${dayOf(d)}${d.slice(0, 7) === iso.slice(0, 7) ? '' : ` de ${monthLow(d)}`}`; };
  const row = (it) => `
    <div class="list-item">
      ${catDotHtml(it.rule.category || 'Outros', it.rule.type, '', it.rule.description)}
      <span class="list-item__body"><b class="list-item__title">${escapeHtml(ruleName(it.rule))}</b><span class="list-item__sub">${when(it.date)}${it.auto ? ' · automática' : ''}</span></span>
      <b class="list-item__amount${it.income ? ' pos' : ''}">${money(`${it.rule.variable ? '≈ ' : ''}${it.income ? '+' : '−'}${formatNum(it.amount)}`)}</b>
    </div>`;
  return el(`
    <section class="card in-card" aria-label="O que vem aí">
      <div class="in-head"><h2 class="in-head__q">O que vem aí</h2><span class="in-head__aside">${iconCalendar}7 dias</span></div>
      ${items.length ? `<div class="in-rows">${items.slice(0, 4).map(row).join('')}</div>` : '<p class="card__b">Nada marcado para os próximos 7 dias.</p>'}
      ${more(items.length > 4 ? `Ver as ${items.length}` : 'Ver as recorrentes', 'data-action="nav" data-now="1" data-tab="recorrentes"')}
    </section>`);
}

/* ----------------------- Categorias arrumadas (uma vez, depois da atualização) ----------------------- */
const noticeTotal = (n) => n.lines.reduce((s, l) => s + l.count, 0);

function catNoticeCard() {
  const n = STATE.catNotice;
  if (!n || !Array.isArray(n.lines) || !n.lines.length) return null;
  const total = noticeTotal(n);
  return el(`
    <section class="card" aria-label="Categorias arrumadas">
      ${ask('Arrumámos as tuas categorias', `${plural(total, 'movimento mudou', 'movimentos mudaram')} de categoria.`, 'Os valores, as datas e as contas ficam iguais.')}
      <div class="cn-acts">
        <button type="button" class="btn-soft" data-action="cat-notice">Ver o que mudou</button>
        <button type="button" class="btn-soft" data-action="cat-notice-ok">Percebi</button>
      </div>
    </section>`);
}

/** O que mudou de sítio, linha a linha. */
export function openCatNoticeSheet() {
  const n = STATE.catNotice;
  if (!n || !Array.isArray(n.lines)) return;
  openSheet('Arrumámos as tuas categorias', el(`
    <div class="stack">
      <p class="card__b">Os teus valores, datas e contas ficam iguais. Só mudou onde cada gasto está arrumado.</p>
      <div class="cn-list">${n.lines.map((l) => `
        <div class="cn-row">
          <b>${l.count > 1 ? `${l.count} × ` : ''}${escapeHtml(l.desc || l.from)}</b>
          <span>${l.desc ? `${escapeHtml(l.from)} → ` : '→ '}${escapeHtml(l.to)}</span>
        </div>`).join('')}</div>
      <p class="t-foot">Orçamentos e recorrentes acompanharam a mudança. Podes mudar tudo em Ajustes › Categorias.</p>
      <button type="button" class="btn btn-accent btn-block" data-action="cat-notice-ok" data-close-sheet>Percebi</button>
    </div>`));
}

/* ----------------------- O que já passou ----------------------- */
/** A registar os movimentos de antes de começar o app: o saldo do fim de ontem fica fixo (core/past.js). */
function pastCard() {
  if (!pastOn()) return null;
  const until = STATE.past.until;
  const { n, from } = pastSummary();
  const dm = (iso) => `${dayOf(iso)}&nbsp;${mon3(iso)}`;
  const first = !STATE.transactions.length;
  return el(`
    <section class="card in-card in-past"${first ? ' data-first-use' : ''} aria-labelledby="inPastT">
      <div class="in-head"><h2 class="in-head__q" id="inPastT">O que já passou</h2>${n ? `<span class="in-head__aside">${plural(n, 'registado', 'registados')}</span>` : ''}</div>
      <div class="in-past__track" aria-hidden="true">
        <span class="in-past__from">${from ? `desde ${dm(from)}` : 'antes'}</span>
        <i class="in-past__rail${n ? ' has-some' : ''}"></i>
        <span class="in-past__lock">${iconLock}${dm(until)}</span>
      </div>
      <p class="in-past__txt">Regista o que gastaste e recebeste antes de hoje. Entra nas análises, mas o saldo do fim de ${dm(until)} fica: <b class="v">${formatKz(totalBalanceOn(until))}</b>.</p>
      <button type="button" class="btn btn-accent btn-block" data-action="open-tx-sheet" data-date="${until}">${iconPlus}Registar um movimento de antes</button>
      <button type="button" class="btn btn-ghost btn-block in-past__end" data-action="past-end">${n ? 'Já registei tudo' : 'Afinal, começar só a partir de hoje'}</button>
    </section>`);
}

/* ----------------------- Por onde começar ----------------------- */
/** Guia discreto até o essencial estar feito: um passo de cada vez ("agora"), os outros esperam ("depois"). */
function firstStepsCard() {
  const reserve = Math.ceil((avgMonthlyExpense() * 3) / 1000) * 1000;
  const steps = [
    { done: STATE.transactions.length > 0, icon: iconPlus, tone: 'var(--p-in)', title: 'Regista um movimento', sub: 'Um gasto ou uma entrada de hoje', cta: 'Registar o primeiro', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, icon: iconRepeat, tone: 'var(--p-out)', title: 'Junta o que se repete', sub: 'Salário, renda, internet', cta: 'Juntar o que se repete', attrs: 'data-action="nav" data-tab="recorrentes"' },
    { done: STATE.goals.some((g) => g.emergency), icon: iconShield, tone: 'var(--p-res)', title: 'Começa a reserva', sub: 'Para um imprevisto', cta: 'Começar a reserva', attrs: `data-action="new-emergency" data-amount="${reserve}"` }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const nDone = steps.filter((s) => s.done).length;
  const now = steps.find((s) => !s.done);
  return el(`
    <section class="card in-card in-steps"${STATE.transactions.length ? '' : ' data-first-use'} aria-label="Por onde começar">
      <div class="in-head"><h2 class="in-head__q">Por onde começar</h2><span class="in-head__aside">${nDone} de ${steps.length}</span></div>
      <div class="bar in-steps__bar" role="img" aria-label="${nDone} de ${steps.length} passos feitos"><i style="--w:${Math.max(4, (nDone / steps.length) * 100)}%;--tc:var(--accent-fill)"></i></div>
      <div class="in-rows">
      ${steps.map((s) => {
        const state = s.done ? 'feito' : s === now ? 'agora' : 'depois';
        return `
        <div class="in-step is-${s.done ? 'done' : s === now ? 'now' : 'later'}" ${s.done ? '' : `${s.attrs} role="button" tabindex="0"`}>
          <span class="in-step__ic" style="--tc:${s.tone}">${s.done ? iconCheck : s.icon}</span>
          <span class="in-step__body"><b>${s.title}</b><small>${s.sub}</small></span>
          <span class="in-step__state">${state}</span>
        </div>`;
      }).join('')}
      </div>
      <button type="button" class="btn btn-accent btn-block" ${now.attrs}>${iconPlus}${now.cta}</button>
      ${!STATE.past && STATE.transactions.length ? more('Tens movimentos de antes de usares o app?', 'data-action="past-start"') : ''}
    </section>`);
}

/* ----------------------- O Início ----------------------- */
const BLOCKS = {
  tratar: () => todoCard(todoItems()),
  mes: (mKey) => monthTiles(mKey),
  onde: (mKey) => whereCard(mKey),
  futuro: () => futureCard(),
  pessoas: () => peopleCard(),
  breve: () => soonCard()
};

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack in-home"></div>`);
  main.appendChild(wrap);
  const add = (node) => { if (node) wrap.appendChild(node); };
  add(heroEl(mKey));
  // Avisos de passagem: logo a seguir ao saldo, até estarem resolvidos.
  add(catNoticeCard());
  // A registar o que já passou, sem movimentos ainda: é essa a única ação (o resto aparece quando houver dados).
  const past = pastCard();
  add(past);
  if (past && past.hasAttribute('data-first-use')) return;
  const steps = firstStepsCard();
  add(steps);
  // Na primeira utilização, só o passo de agora: os blocos aparecem quando houver o que mostrar.
  if (steps && steps.hasAttribute('data-first-use')) return;
  // Instalar no ecrã principal (só no navegador, até instalares ou dizeres "Agora não").
  const install = installCardHtml();
  if (install) add(el(install));
  homeOrder().forEach((id) => { if (BLOCKS[id]) add(BLOCKS[id](mKey)); });
  qsa('[data-viz]', wrap).forEach(wireTips);
}
