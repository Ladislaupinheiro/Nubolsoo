/* =========================================================
   features/movimentos/entries.js — As linhas do extrato, agrupadas por dia ou por mês.
   ========================================================= */

import { accountById } from '../../core/balances.js';
import { tintStyle } from '../../core/colors.js';
import { addDays, dayMon, mon3, monthName, todayISO } from '../../core/dates.js';
import { formatNum, norm } from '../../core/format.js';
import { totals } from '../../core/ledger.js';
import { personById, shortName } from '../../core/people.js';
import { potById } from '../../core/savings.js';
import { STATE, UI } from '../../core/state.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { escapeHtml } from '../../shared/dom.js';
import { iconCheck, iconSwap } from '../../shared/icons.js';
import { personAvatarHtml } from '../../shared/marks.js';
import { money } from '../../shared/text.js';
import { catDotHtml } from '../../shared/widgets.js';

export const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
function dayLabel(iso) {
  const today = todayISO();
  if (iso === today) return 'Hoje';
  if (iso === addDays(todayISO(), -1)) return 'Ontem';
  const [y, m, d] = iso.split('-').map(Number);
  return `${WEEKDAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${mon3(iso)}${String(y) !== today.slice(0, 4) ? ` ${y}` : ''}`;
}

export const monthHead = (k) =>`${monthName(k)}${k.slice(0, 4) !== todayISO().slice(0, 4) ? ` ${k.slice(0, 4)}` : ''}`;
/** O que fica a cinzento por baixo do valor: porque é que não é gasto nem receita. */
const NEUTRAL_NOTE = { transfer: 'entre contas', save: 'guardado', withdraw: 'retirado', lend: 'vai voltar', borrow: 'a devolver', receive: 'devolvido', pay: 'devolveste' };

/** Ícone, título, detalhe e ação de uma entrada (texto simples: escapa-se ao desenhar). */
function entryView(e, accountId) {
  const r = e.rec;
  const multi = !accountId && STATE.accounts.length > 1;
  const accName = (id) => (accountById(id) || {}).name || 'Conta';
  if (e.src === 'tx') {
    const who = r.personId ? personById(r.personId) : null;
    const adjust = e.kind === 'adjust';
    // Sem descrição, o título é a subcategoria (ou a categoria); com descrição, a linha diz "Categoria › Sub".
    const where = r.description ? (r.sub ? `${r.category} › ${r.sub}` : r.category) : r.sub ? r.category : '';
    return {
      icon: catDotHtml(r.category, r.type, '', r.sub),
      title: adjust ? 'Acerto de saldo' : r.description || r.sub || r.category,
      sub: [adjust ? '' : where, who ? `${r.type === 'income' ? 'de' : 'para'} ${shortName(who.name)}` : '', r.note,
        r.offBook ? 'antes do app' : multi && r.accountId ? accName(r.accountId) : '', STATE.recurring.some((x) => x.id === r.recurringId) ? '↻ repete-se' : ''],
      action: 'open-tx-sheet'
    };
  }
  if (e.src === 'transfer') {
    // Com nota, a nota é o título ("Levantamento no ATM") e o caminho passa para baixo.
    const path = !accountId ? `${accName(r.fromId)} → ${accName(r.toId)}` : e.cash > 0 ? `De ${accName(r.fromId)}` : `Para ${accName(r.toId)}`;
    return {
      icon: `<div class="cat-dot mv-ic" aria-hidden="true">${iconSwap}</div>`,
      title: r.note || path,
      sub: [r.note ? path : ''],
      action: 'open-transfer'
    };
  }
  if (e.src === 'move') {
    const pot = potById(r.potId);
    const name = pot ? pot.name : 'uma aplicação';
    return {
      icon: `<div class="cat-dot" style="${tintStyle(pot && pot.color)}">${catIconSvg('piggy')}</div>`,
      title: r.kind === 'value' ? (r.amount >= 0 ? `Rendeu em ${name}` : `${name} perdeu valor`) : e.kind === 'save' ? `Guardaste em ${name}` : `Tiraste de ${name}`,
      sub: ['Futuro', r.note, multi ? accName(r.accountId) : ''],
      action: 'edit-pot-move'
    };
  }
  const p = personById(r.personId);
  const n = p ? shortName(p.name) : 'alguém';
  const titles = { lend: `Emprestaste a ${n}`, borrow: `${n} emprestou-te`, receive: `${n} pagou-te`, pay: `Pagaste a ${n}` };
  return {
    icon: p ? personAvatarHtml(p) : `<div class="cat-dot mv-ic">${catIconSvg('users')}</div>`,
    title: titles[e.kind],
    sub: ['Kilape', r.note, multi ? accName(r.accountId) : ''],
    action: 'edit-kilape-entry'
  };
}

/** Escapa o texto e marca as palavras da pesquisa, sem ligar a acentos nem a maiúsculas ("taxi" marca "Táxi"). */
function markHtml(text, q) {
  const chars = [...String(text)];
  const words = q ? norm(q).split(/\s+/).filter(Boolean) : [];
  if (!words.length) return escapeHtml(chars.join(''));
  // Texto normalizado, letra a letra, com a posição de cada letra no original.
  let flat = '';
  const at = [];
  chars.forEach((ch, i) => { for (const n of norm(ch)) { flat += n; at.push(i); } });
  const on = chars.map(() => false);
  words.forEach((w) => {
    for (let k = flat.indexOf(w); k >= 0; k = flat.indexOf(w, k + w.length)) for (let j = k; j < k + w.length; j++) on[at[j]] = true;
  });
  let html = '';
  let run = '';
  chars.forEach((ch, i) => {
    run += ch;
    if (i === chars.length - 1 || on[i + 1] !== on[i]) { html += on[i] ? `<mark>${escapeHtml(run)}</mark>` : escapeHtml(run); run = ''; }
  });
  return html;
}

/** `withDate`: na lista por mês (pesquisa) cada linha diz o dia. `q`: as palavras pesquisadas ficam marcadas.
    O valor fica sozinho à direita; o que explica um valor a cinzento ("entre contas", "fica 152.300") vai para a linha de baixo. */
function entryRow(e, accountId, withDate = false, q = '') {
  const v = entryView(e, accountId);
  const amt = (text, cls = '') => `<span class="list-item__amount mv-amt${cls}">${money(text)}</span>`;
  let amount, tail = '';
  if (accountId) {
    // Numa conta: o efeito no saldo e com quanto a conta ficou (para comparar com o extrato). ✓ = dia já conferido.
    const acc = accountById(accountId);
    const ok = acc && acc.checkedAt && e.date <= acc.checkedAt ? `<i class="mv-ok" aria-label="conferido">${iconCheck}</i>` : '';
    if (e.cash === 0) { amount = amt(formatNum(e.amount), ' mv-amt--muted'); tail = 'não mexeu no saldo'; }
    else { amount = amt(`${e.cash > 0 ? '+' : '−'}${formatNum(Math.abs(e.cash))}`, e.cash > 0 ? ' pos' : ''); tail = `${ok}fica ${money(formatNum(e.after))}`; }
  } else if (e.kind === 'adjust') {
    // Um acerto mexe no saldo, mas não é gasto nem receita: fica a cinzento, como as transferências.
    amount = amt(`${e.cash > 0 ? '+' : '−'}${formatNum(e.amount)}`, ' mv-amt--muted');
    tail = 'acerto do saldo';
  } else if (e.src === 'tx' && !e.pillar) {
    // O apoio de antes do app e o kilape perdoado: ficam à vista, mas não saiu nada das contas.
    amount = amt(formatNum(e.amount), ' mv-amt--muted');
    tail = 'não mexeu no saldo';
  } else if (e.src === 'tx') {
    amount = amt(`${e.income ? '+' : '−'}${formatNum(e.amount)}`, e.income ? ' pos' : '');
  } else {
    amount = amt(formatNum(e.amount), ' mv-amt--muted');
    tail = NEUTRAL_NOTE[e.kind];
  }
  const sub = [...[withDate ? dayMon(e.date) : '', ...v.sub].filter(Boolean).map((s) => markHtml(s, q)), tail].filter(Boolean).join(' · ');
  return `
    <div class="list-item" role="button" tabindex="0" data-action="${v.action}" data-id="${e.id}">
      ${v.icon}
      <div class="list-item__body">
        <div class="list-item__title">${markHtml(v.title, q)}</div>
        ${sub ? `<div class="list-item__sub">${sub}</div>` : ''}
      </div>
      ${amount}
    </div>`;
}

/** O saldo de um dia: o que entrou menos o que saiu ("−6.300"); o que só muda de sítio não conta. */
const dayNet = (items) => {
  const t = totals(items);
  if (!t.in && !t.out) return '';
  const net = t.in - t.out;
  return money(`${net > 0 ? '+' : net < 0 ? '−' : ''}${formatNum(Math.abs(net))}`);
};

/** Na pesquisa (por mês): quantas vezes, o que entrou e o que saiu. */
export const monthTotalsHtml = (items) => {
  const t = totals(items);
  return [String(items.length), t.in ? `+${money(formatNum(t.in))}` : '', t.out ? `saiu ${money(formatNum(t.out))}` : ''].filter(Boolean).join(' · ');
};

/** Lista agrupada por dia (ou por mês, na pesquisa). As entradas já vêm da mais recente para a mais antiga. */
export function groupsHtml(entries, accountId, byMonth = false, q = '') {
  const groups = [];
  entries.forEach((e) => {
    const k = byMonth ? e.date.slice(0, 7) : e.date;
    const g = groups[groups.length - 1];
    if (g && g.k === k) g.items.push(e); else groups.push({ k, items: [e] });
  });
  return groups.map((g) => {
    const right = accountId ? `fim do dia ${money(formatNum(g.items[0].after))}` : byMonth ? monthTotalsHtml(g.items) : dayNet(g.items);
    const later = !byMonth && g.k > todayISO() ? ' · agendado' : '';
    return `<section class="mv-day" style="--n:${g.items.length}"${byMonth ? '' : ` data-day="${g.k}"`}><div class="day-head"><span>${byMonth ? monthHead(g.k) : dayLabel(g.k)}${later}</span><span>${right}</span></div>
      <div class="card day-group">${g.items.map((e) => entryRow(e, accountId, byMonth, q)).join('')}</div></section>`;
  }).join('');
}

export function moreButton(total) {
  const rest = total - UI.txLimit;
  return rest > 0 ? `<button type="button" class="btn btn-block mv-more" data-action="tx-more">Ver mais ${Math.min(80, rest)}</button>` : '';
}
