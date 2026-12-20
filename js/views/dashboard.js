/* =========================================================
   views/dashboard.js — Início: o essencial, com a resposta primeiro (revelação progressiva).
   Quanto tens e se chega até ao fim do mês (herói; "Ver o mês" abre o gráfico e as recorrentes por marcar)
   → o que tens de tratar (até 3; "Ver todas" abre o resto por grupos)
   → como vai o teu mês (até 4 linhas: entrou, saiu, guardaste, quanto podes gastar; cada uma abre o seu ecrã).
   ========================================================= */

import { MONTH_NAMES } from '../core/constants.js';
import { duePeople } from '../core/people.js';
import { el, escapeHtml, qs, qsa } from '../core/dom.js';
import { monthBalanceSeries } from '../core/finance-selectors.js';
import { fullMonthsBefore, monthForecast, monthLine, monthTotals, totalBalanceOn } from '../core/analysis.js';
import { balanceOn } from '../core/ledger.js';
import { goalInfo, goalWarnings, maturityDays, potValue } from '../core/savings.js';
import { currentMonthKey, daysInMonth, formatKz, formatNum, localISO, shiftMonth } from '../core/format.js';
import { iconAlert, iconCheck, iconChevronRight, iconOver, iconShield } from '../core/icons.js';
import { daysBetween } from '../core/kilapes.js';
import { cashPlan, openItems, ruleName } from '../core/rec-insights.js';
import { backupAgeDays, backupLabel, backupReminderDue } from '../data-io.js';
import { STATE } from '../core/state.js';
import { catDotHtml, countUp } from '../ui/widgets.js';
import { heroMonthHtml, wireTips } from '../ui/viz.js';
import { openSheet } from '../ui/sheet.js';
import { accountDotHtml } from './accounts.js';
import { personAvatarHtml } from './people.js';
import { tileHtml } from './savings.js';
import { budgetOverview } from '../core/budget.js';
import { plural, ask, more, compact as short, monthAnswer, monthEmptyText } from '../ui/text.js';

const monthShort = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].slice(0, 3).toLowerCase();
const monthLow = (k) => MONTH_NAMES[Number(k.slice(5, 7)) - 1].toLowerCase();
const dayOf = (iso) => Number(iso.slice(8, 10));

/** Último saldo mostrado no herói — o próximo render anima a partir daqui. */
let lastHeroBalance = null;
/* ----------------------- Quanto tens? E chega até ao fim do mês? ----------------------- */

/**
 * O resto do mês dia a dia: as contas fixas por marcar (cashPlan) e o gasto do dia a dia ao ritmo de agora
 * (projVar, repartido pelos dias que faltam). Sem contas fixas, uma linha reta até à previsão.
 */
function monthAhead(mKey) {
  const days = daysInMonth(mKey);
  const today = dayOf(localISO());
  const f = monthForecast();
  const cp = cashPlan();
  const left = days - today;
  const share = (d) => (left > 0 ? (f.projVar * (d - today)) / left : 0);
  const future = [];
  for (let d = today + 1; d <= days; d++) {
    const base = cp ? cp.days[d - 1].value : f.balance + ((f.forecast + f.projVar - f.balance) * (d - today)) / Math.max(1, left);
    future.push({ day: d, value: Math.round(base - share(d)) });
  }
  const valueOn = (d) => (d <= today ? f.balance : future[d - today - 1].value);
  const bills = cp ? openItems().filter((it) => !it.income && (!it.auto || it.late)) : [];
  const marks = cp ? cp.marks.filter((m) => m.day > today).map((m) => ({ day: m.day, value: valueOn(m.day) })) : [];
  const end = future.length ? future[future.length - 1].value : f.balance;
  const low = future.reduce((m, x) => (x.value < m.value ? x : m), { day: today, value: f.balance });
  return { days, today, future, marks, end, low, bills, early: f.early, billsSum: bills.reduce((s, it) => s + it.amount, 0), cp, anchor: cp && cp.anchor };
}


/**
 * Chega até ao fim do mês? A resposta curta (herói) e a explicação (folha "Ver o mês").
 * Sem movimentos nem recorrentes ainda não há previsão: `quiet`.
 */
function forecastText(mKey) {
  const ahead = monthAhead(mKey);
  const quiet = !STATE.transactions.length && !STATE.recurring.length;
  const last = ahead.days;
  if (quiet) return { ahead, quiet, icon: '', title: '', text: 'Regista o que gastas e o que se repete: aqui vais saber se chega até ao fim do mês.', more: '' };
  const fixed = ahead.bills.length ? `Ainda saem ${formatKz(ahead.billsSum)} em ${plural(ahead.bills.length, 'recorrente por marcar', 'recorrentes por marcar')} (os pontos).` : 'Não há recorrentes por marcar.';
  const short1 = ahead.cp && ahead.cp.accounts.find((a) => a.short > 0);
  if (ahead.today >= last) {
    return { ahead, icon: iconCheck, title: 'Hoje é o último dia do mês.', text: `Amanhã começa ${monthLow(shiftMonth(mKey, 1))}.`, more: '' };
  }
  if (ahead.low.value < 0) {
    return {
      ahead, icon: iconAlert, title: 'Não chega ao fim do mês.', text: `Por volta do dia ${ahead.low.day} ficas em −${short(-ahead.low.value)}.`,
      more: `${fixed} Adiar um gasto ou juntar uma entrada antes do dia ${ahead.low.day} resolve.`
    };
  }
  if (short1) {
    const who = short1.culprit ? ` para ${escapeHtml(short1.culprit.rule.description || short1.culprit.rule.category)}` : '';
    return {
      ahead, icon: iconAlert, title: 'Chega, mas falta numa conta.', text: `${escapeHtml(short1.name)} fica sem ${short(short1.short)} no dia ${short1.minDay}.`,
      more: `No total chega, mas ${escapeHtml(short1.name)} não tem os ${formatKz(short1.short)}${who}. Passa dinheiro de outra conta antes do dia ${short1.minDay}.`
    };
  }
  if (ahead.early) {
    return {
      ahead, icon: '', title: 'Ainda é cedo para prever o mês.', text: 'Com mais uns dias de movimentos, digo-te se chega.',
      more: `${fixed} Sem contar com o dia a dia, ficas com <b>${formatKz(ahead.end)}</b> a ${last}.`
    };
  }
  let extra = '';
  if (ahead.anchor && ahead.low.day < ahead.anchor.day && ahead.low.value < ahead.end * 0.85) extra = ` O mais baixo é no dia ${ahead.low.day} (${short(ahead.low.value)}), antes de entrar ${escapeHtml(ahead.anchor.name)}.`;
  return { ahead, icon: iconCheck, title: 'Chega até ao fim do mês.', text: `Ficas com cerca de ${short(ahead.end)} a ${last}.`, more: `${fixed} Ao ritmo de agora, ficas com cerca de <b>${formatKz(ahead.end)}</b> a ${last}.${extra}` };
}

function heroEl(mKey) {
  const bal = totalBalanceOn();
  const nAcc = STATE.accounts.length;
  const f = forecastText(mKey);
  const hero = el(`
    <section class="hero hero--accent" aria-label="Quanto tens">
      <div class="hero__top"><span>Quanto tens</span><button type="button" class="hero__accs" data-action="open-accounts-sheet">em ${plural(nAcc, 'conta', 'contas')}${iconChevronRight}</button></div>
      <div class="hero__value"><span class="cur">Kz</span><span data-hero-value>${bal < 0 ? '−' : ''}${formatNum(Math.abs(bal))}</span></div>
      <p class="hero__answer">${f.icon}<span>${f.title ? `<b>${f.title}</b> ` : ''}${f.text}</span></p>
      ${f.quiet || f.ahead.today >= f.ahead.days ? '' : `<button type="button" class="hero__more" data-action="month-ahead">Ver o mês${iconChevronRight}</button>`}
    </section>`);

  // O saldo "conta" até ao valor novo (na primeira abertura parte de 0; depois, do último valor mostrado).
  const from = lastHeroBalance === null ? 0 : lastHeroBalance;
  if (from !== bal) countUp(qs('[data-hero-value]', hero), from, bal, (v) => formatNum(v === bal ? v : Math.round(v)));
  lastHeroBalance = bal;
  return hero;
}

/** O detalhe do herói: o saldo dia a dia até ao fim do mês e as recorrentes que ainda vão mexer nele. */
export function openMonthAheadSheet() {
  const mKey = currentMonthKey();
  const f = forecastText(mKey);
  const { ahead } = f;
  const bal = totalBalanceOn();
  const chart = `
    <div class="ah-chart">${heroMonthHtml(monthBalanceSeries(mKey), ahead.future, ahead.marks, {
      days: ahead.days, ink: 'var(--text)', fill: 'var(--sheet)',
      endLabel: ahead.future.length ? `≈ ${short(ahead.end)}` : '',
      aria: `Saldo de ${monthLow(mKey)}: ${formatKz(bal)} hoje${ahead.future.length ? `; previsto ${formatKz(ahead.end)} a ${ahead.days}` : ''}`
    })}</div>
    <div class="ah-axis">
      <span>1 ${monthShort(mKey)}</span>
      <span class="ah-axis__today" style="left:${((ahead.today / ahead.days) * 100).toFixed(1)}%">hoje</span>
      <span>${ahead.days} ${monthShort(mKey)}</span>
    </div>`;
  const bills = ahead.bills.slice(0, 5).map((it) => `
    <div class="kv-row"><span>${escapeHtml(ruleName(it.rule))}</span><small>${it.date.slice(0, 7) === mKey ? `dia ${dayOf(it.date)}` : `desde ${dayOf(it.date)} ${monthShort(it.date)}`}</small><b>−${formatNum(it.amount)}</b></div>`).join('');
  const body = el(`
    <div class="stack">
      <div><p class="card__a">${f.title}</p><p class="card__b">${f.more}</p></div>
      ${chart}
      ${bills ? `<div><p class="card__q">Ainda por marcar</p><div class="rows">${bills}</div>
        ${more(ahead.bills.length > 5 ? `Ver as ${ahead.bills.length} recorrentes` : 'Ver as recorrentes', 'data-action="nav-more" data-now="1" data-tab="recorrentes"')}</div>` : ''}
    </div>`);
  openSheet(`Até ${ahead.days} de ${monthLow(mKey)}`, body);
  qsa('[data-viz]', body).forEach(wireTips);
}

/* ----------------------- O que tens de tratar? ----------------------- */

const soft = (label, attrs) => `<button type="button" class="btn-soft" ${attrs} data-close-sheet>${label}</button>`;

/** Tudo o que pede ação, do mais urgente para o menos. days: < 0 em atraso, 0 hoje, null sem data. */
function todoItems() {
  const iso = localISO(), today = dayOf(iso);
  const items = [];
  openItems(iso, 7).filter((it) => !it.auto || it.late).forEach((it) => {
    const { rule, date, income, late } = it;
    const days = daysBetween(iso, date);
    items.push({
      rank: late ? 0 : 2 + days, days,
      tile: catDotHtml(rule.category || 'Outros', rule.type, '', rule.description),
      title: escapeHtml(rule.description || rule.category),
      when: late ? 'em atraso' : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `dia ${dayOf(date)}${date.slice(0, 7) === iso.slice(0, 7) ? '' : ` de ${monthLow(date)}`}`,
      tone: late ? 'bad' : '',
      value: `${rule.variable ? '≈ ' : ''}${income ? '+' : ''}${formatNum(it.amount)}`,
      button: soft(income ? 'Recebi' : 'Paguei', `data-action="pay-occurrence" data-id="${rule.id}" data-date="${date}"`)
    });
  });
  // Kilapes com prazo (ou prestação) nos próximos 7 dias, ou já em atraso
  duePeople(7).forEach(({ person: p, due }) => {
    const owesMe = due.entry.kind === 'lend';
    const days = due.days;
    const name = escapeHtml(p.name);
    items.push({
      rank: days < 0 ? 1 : 2 + days, days,
      tile: personAvatarHtml(p),
      title: due.plan ? (owesMe ? `Prestação de ${name}` : `A tua prestação a ${name}`) : owesMe ? `${name} deve-te` : `Deves a ${name}`,
      when: days < 0 ? 'em atraso' : days === 0 ? 'hoje' : days === 1 ? 'amanhã' : `daqui a ${days} dias`,
      tone: days < 0 ? 'bad' : '',
      value: formatNum(due.plan ? due.plan.nextAmount : due.remaining),
      button: soft(owesMe ? 'Recebi' : 'Paguei', `data-action="pp-settle" data-id="${p.id}" data-kind="${due.entry.kind}"`)
    });
  });
  // Dinheiro vivo e carteiras não ficam abaixo de zero: falta registar algo. Conferir resolve.
  STATE.accounts.forEach((a) => {
    const bal = balanceOn(a.id);
    if (bal >= 0 || (a.type !== 'cash' && a.type !== 'wallet')) return;
    items.push({
      rank: 1, days: null,
      tile: accountDotHtml(a),
      title: escapeHtml(a.name),
      when: 'abaixo de zero: falta registar algo?',
      tone: '',
      value: `−${formatNum(-bal)}`,
      button: soft('Conferir', `data-action="tx-check" data-id="${a.id}"`)
    });
  });
  // Uma conta que fica sem dinheiro antes do fim do mês (pelas recorrentes por marcar): passar de outra que chega.
  const cp = cashPlan();
  if (cp) cp.accounts.filter((x) => x.short).forEach((x) => {
    const acc = STATE.accounts.find((a) => a.id === x.id);
    if (!acc) return;
    const from = cp.accounts.filter((o) => o !== x && o.min >= x.short).sort((a, b) => b.min - a.min)[0]
      || STATE.accounts.find((a) => a.id !== x.id && !cp.accounts.some((o) => o.id === a.id) && balanceOn(a.id) >= x.short);
    const amount = Math.ceil(x.short / 100) * 100;
    items.push({
      rank: 1, days: x.minDay - today,
      tile: accountDotHtml(acc),
      title: escapeHtml(acc.name),
      when: `faltam ${formatNum(x.short)} no dia ${x.minDay}${x.culprit ? ` · ${escapeHtml(ruleName(x.culprit.rule))}` : ''}`,
      tone: 'warn',
      value: '',
      button: from
        ? soft('Passar', `data-action="rec-transfer" data-from="${from.id}" data-to="${x.id}" data-amount="${amount}"`)
        : soft('Ver', 'data-action="nav-more" data-now="1" data-tab="recorrentes"')
    });
  });
  // Aplicações a vencer (7 dias) ou vencidas há pouco
  STATE.savings.forEach((p) => {
    const days = maturityDays(p);
    if (days === null || days > 7 || days < -30 || potValue(p.id) <= 0) return;
    items.push({
      rank: days < 0 ? 1 : 3 + days, days: days < 0 ? null : days,
      tile: tileHtml(p),
      title: escapeHtml(p.name),
      when: days < 0 ? 'venceu: o que fazer?' : days === 0 ? 'vence hoje' : days === 1 ? 'vence amanhã' : `vence daqui a ${days} dias`,
      tone: '',
      value: formatNum(potValue(p.id)),
      button: soft('Decidir', `data-action="open-pot" data-id="${p.id}"`)
    });
  });
  // Metas: prazo passado há menos de um mês, ou dinheiro num sítio que não serve o prazo
  STATE.goals.forEach((goal) => {
    const g = goalInfo(goal);
    const late = goal.deadline && g.status === 'late' && g.daysLeft >= -30;
    const w = goalWarnings(goal);
    if (!late && !w.length) return;
    items.push({
      rank: 40, days: null,
      tile: tileHtml(goal),
      title: escapeHtml(goal.name),
      when: late ? `o prazo passou · faltam ${formatNum(g.remaining)}` : 'onde está o dinheiro não serve o prazo',
      tone: 'warn',
      value: '',
      button: soft('Ver', `data-action="open-goal" data-id="${goal.id}"`)
    });
  });
  // A cópia de segurança: os dados só existem neste aparelho. Fica no fim, sem pressa.
  if (backupReminderDue()) {
    const last = backupLabel();
    items.push({
      rank: 50, days: null,
      tile: `<span class="in-todo__ic">${iconShield}</span>`,
      title: 'Cópia de segurança',
      when: last === 'nunca' ? `${plural(STATE.transactions.length, 'movimento só existe', 'movimentos só existem')} neste aparelho` : (backupAgeDays() >= 30 ? `a última foi ${last}: já passou um mês` : `a última foi ${last}`),
      tone: '',
      value: '',
      button: soft('Guardar', 'data-action="export-data"')
    });
  }
  return items.sort((a, b) => a.rank - b.rank);
}

/** Um problema real leva ícone e palavra, nunca só a cor: em atraso (vermelho) ou a pedir atenção (âmbar). */
const WHEN = { bad: ['in-todo__when--bad', iconOver], warn: ['in-todo__when--warn', iconAlert] };

const todoRowHtml = (t) => {
  const [cls, ic] = WHEN[t.tone] || ['', ''];
  return `
  <div class="in-todo">
    ${t.tile}
    <span class="in-todo__body"><b>${t.title}</b><small>${t.value ? `<span class="in-todo__value">${t.value}</span> · ` : ''}<span class="${cls}">${ic}${t.when}</span></small></span>
    ${t.button}
  </div>`;
};

function todoCard(items) {
  if (!items.length) return null;
  const late = items.filter((t) => t.days !== null && t.days < 0).length;
  const soon = items.filter((t) => t.days !== null && t.days >= 0 && t.days <= 7).length;
  const text = late
    ? `${plural(late, 'coisa', 'coisas')} em atraso${soon ? ` e ${soon} para esta semana` : ''}.`
    : soon ? `Nada em atraso; ${plural(soon, 'coisa', 'coisas')} para esta semana.` : 'Nada em atraso nem para esta semana.';
  return el(`
    <section class="card" aria-label="O que tens de tratar">
      ${ask('O que tens de tratar?', text)}
      <div class="rows">${items.slice(0, 3).map(todoRowHtml).join('')}</div>
      ${items.length > 3 ? more(`Ver todas (${items.length})`, 'data-action="todo-all"') : ''}
    </section>`);
}

/** Tudo o que há para tratar, por grupos (abre por cima do Início). */
export function openTodoSheet() {
  const items = todoItems();
  const groups = [
    ['Em atraso', items.filter((t) => t.days !== null && t.days < 0)],
    ['Hoje e esta semana', items.filter((t) => t.days !== null && t.days >= 0 && t.days <= 7)],
    ['Mais tarde este mês', items.filter((t) => t.days !== null && t.days > 7)],
    ['Para rever', items.filter((t) => t.days === null)]
  ].filter(([, xs]) => xs.length);
  openSheet('O que tens de tratar', el(`
    <div class="stack">
      <p class="card__b">Marca quando acontecer: a previsão e o orçamento acertam-se sozinhos.</p>
      ${groups.map(([title, xs]) => `<div><p class="card__q">${title}</p><div class="rows">${xs.map(todoRowHtml).join('')}</div></div>`).join('')}
    </div>`));
}

/* ----------------------- Como vai o teu mês? ----------------------- */
/* A linha do mês em até 4 linhas: entrou, saiu, guardaste (os três pilares do Futuro juntos) e quanto o plano
   deixa gastar por dia. Cada linha abre o ecrã onde está o detalhe. */
function monthCard(mKey, withSteps) {
  const l = monthLine(mKey);
  const o = budgetOverview(mKey);
  const plan = o.hasPlan && o.total > 0;
  if (!l.count && !plan) return null;
  const row = (label, value, attrs, cls = '') => `
    <button type="button" class="in-line${cls}" ${attrs}><span>${label}</span><b>${value}</b>${iconChevronRight}</button>`;
  // Um mês normal: a média do que sobrou nos 5 meses inteiros anteriores com movimentos.
  const past = fullMonthsBefore(mKey, 5).map((k) => monthTotals(k)).filter((x) => x.in || x.out).map((x) => x.left);
  const avg = past.length ? Math.round(past.reduce((t, v) => t + v, 0) / past.length / 1000) * 1000 : null;
  const answerText = monthAnswer(l.left, formatKz(Math.abs(l.left)), mKey < currentMonthKey() ? 'past' : 'now');
  const normal = avg == null ? '' : avg >= 0 ? `Num mês normal sobram ${formatKz(avg)}.` : `Num mês normal faltam ${formatKz(-avg)}.`;
  const saved = l.saved.total;
  return el(`
    <section class="card" aria-label="Como vai o teu mês">
      ${ask('Como vai o teu mês?', l.count ? answerText : monthEmptyText(mKey < currentMonthKey() ? 'past' : 'now'), l.count ? normal : '')}
      <div class="in-lines">
        ${row('Entrou', `<span class="t-pos">+${formatNum(l.in.total)}</span>`, 'data-action="nav" data-now="1" data-tab="transacoes"')}
        ${row('Saiu', `${l.out.total ? '−' : ''}${formatNum(l.out.total)}`, 'data-action="nav" data-now="1" data-tab="analises"')}
        ${saved ? row(saved > 0 ? 'Guardaste' : 'Tiraste do Futuro', formatNum(Math.abs(saved)), 'data-action="nav" data-tab="futuro"') : ''}
        ${plan ? row('Podes gastar', `${formatNum(o.left < 0 ? 0 : o.perDay)} <small>por dia</small>`, 'data-action="nav" data-now="1" data-tab="orcamento"', o.left < 0 || o.status === 'ahead' ? ' in-line--warn' : '')
          : !withSteps && l.count && STATE.transactions.length < 20 ? row('Quanto podes gastar?', '<small>faz o plano</small>', 'data-action="nav" data-now="1" data-tab="orcamento"') : ''}
      </div>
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

/** Por onde começar: guia discreto até o essencial estar configurado (some quando tudo está feito). */
function firstStepsCard() {
  const steps = [
    { done: STATE.transactions.length > 0, title: 'Regista o primeiro movimento', sub: 'Um gasto de hoje, por exemplo.', attrs: 'data-action="open-tx-sheet"' },
    { done: STATE.recurring.length > 0, title: 'Junta o que se repete', sub: 'Salário, renda, internet: ficas a saber se chega até ao fim do mês.', attrs: 'data-action="nav" data-tab="recorrentes"' },
    { done: STATE.budgetPlans.length > 0, title: 'Planeia o mês', sub: 'Quanto podes gastar por dia, sem fazer contas.', attrs: 'data-action="nav" data-tab="orcamento"' }
  ];
  if (steps.every((s) => s.done) || STATE.transactions.length >= 15) return null;
  const left = steps.filter((s) => !s.done).length;
  return el(`
    <section class="card"${STATE.transactions.length ? '' : ' data-first-use'}>
      ${ask('Por onde começar?', `${left === 1 ? 'Falta 1 passo' : `Faltam ${left} passos`}: menos de 5 minutos.`)}
      <div class="rows">
      ${steps.map((s, i) => `
        <div class="todo-row step-row${s.done ? ' is-done' : ''}" ${s.done ? '' : `${s.attrs} role="button" tabindex="0"`}>
          <span class="step-num">${s.done ? iconCheck : i + 1}</span>
          <div class="todo-row__body"><div class="todo-row__title">${s.title}</div><div class="todo-row__sub">${s.sub}</div></div>
          ${s.done ? '' : iconChevronRight}
        </div>`).join('')}
      </div>
    </section>`);
}

export function renderDashboard(main) {
  const mKey = currentMonthKey();
  const wrap = el(`<div class="stack stack--home"></div>`);
  main.appendChild(wrap);
  wrap.appendChild(heroEl(mKey));
  const steps = firstStepsCard();
  [catNoticeCard(), steps, todoCard(todoItems()), monthCard(mKey, !!steps)].filter(Boolean).forEach((c) => wrap.appendChild(c));
}
