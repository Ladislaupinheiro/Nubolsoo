/* =========================================================
   features/movimentos/search.js — A pesquisa: quanto gasto em…?
   ========================================================= */

import { currentMonthKey, mon3, monthName, monthText, todayISO } from '../../core/dates.js';
import { formatKz, formatNum } from '../../core/format.js';
import { habits, searchLedger, searchSummary } from '../../core/ledger.js';
import { UI } from '../../core/state.js';
import { el, escapeHtml, qs, qsa } from '../../shared/dom.js';
import { money, plural } from '../../shared/text.js';
import { wireTips } from '../../shared/viz.js';
import { emptyArtHtml } from '../../shared/widgets.js';
import { groupsHtml, monthHead, moreButton } from './entries.js';

const SEARCH_FROM = [['all', 'Sempre'], ['year', 'Este ano'], ['month', 'Este mês']];
function answerCard(q, s) {
  const Q = escapeHtml(q);
  const cur = currentMonthKey();
  const title = s.measure === 'spend' ? `Quanto gastas em “${Q}”?` : `Quanto recebes de “${Q}”?`;
  const avg = s.months > 1 ? ` · em média <b>${money(formatKz(s.perMonth))}</b> por mês` : '';
  let chart = '';
  if (s.bars.length >= 2) {
    const max = Math.max(...s.bars.map((b) => b.value)) || 1;
    const now = s.bars.find((b) => b.key === cur);
    const aria = `${s.measure === 'spend' ? 'Gasto' : 'Recebido'} por mês. O mês mais alto foi ${monthName(s.top.key).toLowerCase()}, com ${formatKz(s.top.value)}.`;
    chart = `
      <div class="viz mv-mbars" data-viz role="img" aria-label="${aria}">
        ${s.bars.map((b) => `<i class="mv-mbar${b.key === s.top.key ? ' is-top' : ''}${b.key === cur ? ' is-now' : ''}" style="height:${Math.max(3, Math.round((b.value / max) * 64))}px" data-tip="${monthHead(b.key)}: ${formatKz(b.value)}"></i>`).join('')}
      </div>
      <div class="mv-mlabels">${s.bars.map((b) => `<span${b.key === cur ? ' class="is-now"' : ''}>${mon3(b.key)}</span>`).join('')}</div>
      <p class="mv-note"><span>${s.top.key === cur ? `Este mês é o mais alto, com <b>${money(formatKz(s.top.value))}</b>.`
        : `O mês mais alto foi ${monthName(s.top.key).toLowerCase()}, com <b>${money(formatKz(s.top.value))}</b>.${now ? ` ${monthName(cur)} vai em <b>${money(formatKz(now.value))}</b>.` : ''}`}</span></p>`;
  }
  return `
    <section class="card mv-ans" aria-label="Resumo da pesquisa">
      <h2 class="mv-ans__q">${title}</h2>
      <p class="mv-ans__total"><span class="cur">Kz</span>${money(formatNum(s.total))}</p>
      <p class="mv-ans__sub">${plural(s.count, 'vez', 'vezes')} desde ${monthText(s.first.slice(0, 7))}${avg}</p>
      ${chart}
    </section>`;
}

function suggestionsHtml() {
  const tips = [...new Set(habits('expense').map((h) => h.description))].slice(0, 6);
  return `
    <div class="mv-hint">
      <p>Procura pela descrição, produto, categoria, subcategoria, nota, pessoa, conta ou valor, em todos os meses.</p>
      ${tips.length ? `<h3 class="mv-hint__h">Os teus habituais</h3><div class="chip-group">${tips.map((d) => `<button type="button" class="chip" data-q="${escapeHtml(d)}">${escapeHtml(d)}</button>`).join('')}</div>` : ''}
    </div>`;
}

export function renderSearch(main) {
  const wrap = el(`
    <div class="stack mv">
      <div class="searchbar"><input type="search" id="txSearch" class="input" placeholder="Táxi, pão, renda, o nome de alguém…" value="${escapeHtml(UI.txQuery)}" autocomplete="off" enterkeyhint="search" aria-label="Pesquisar movimentos"></div>
      <div class="chip-group" id="mvFrom">${SEARCH_FROM.map(([k, l]) => `<button type="button" class="chip${UI.txSearchFrom === k ? ' active' : ''}" data-from="${k}" aria-pressed="${UI.txSearchFrom === k}">${l}</button>`).join('')}</div>
      <div class="stack" id="mvOut"></div>
    </div>`);
  const out = qs('#mvOut', wrap);
  const input = qs('#txSearch', wrap);
  // Só os resultados são refeitos ao escrever: o campo mantém o foco e o teclado aberto.
  const fill = () => {
    const today = todayISO();
    const from = UI.txSearchFrom === 'year' ? `${today.slice(0, 4)}-01-01` : UI.txSearchFrom === 'month' ? `${today.slice(0, 7)}-01` : '';
    const q = UI.txQuery.trim();
    if (!q) { out.innerHTML = suggestionsHtml(); return; }
    const res = searchLedger(q, from);
    if (!res.length) {
      out.innerHTML = `<div class="empty card">${emptyArtHtml('search')}<p class="display">Nada encontrado</p><p>Nenhum movimento com “${escapeHtml(q)}”${from ? ' neste período' : ''}.</p></div>`;
      return;
    }
    const s = searchSummary(res);
    out.innerHTML = (s ? answerCard(q, s) : '') + groupsHtml(res.slice(0, UI.txLimit), null, true, q) + moreButton(res.length);
    qsa('[data-viz]', out).forEach(wireTips);
  };
  input.addEventListener('input', () => { UI.txQuery = input.value; UI.txLimit = 80; fill(); });
  qsa('#mvFrom .chip', wrap).forEach((c) => c.addEventListener('click', () => {
    UI.txSearchFrom = c.dataset.from;
    qsa('#mvFrom .chip', wrap).forEach((x) => { x.classList.toggle('active', x === c); x.setAttribute('aria-pressed', x === c); });
    fill();
  }));
  out.addEventListener('click', (e) => {
    const b = e.target.closest('[data-q]');
    if (!b) return;
    input.value = b.dataset.q;
    UI.txQuery = b.dataset.q;
    fill();
  });
  main.appendChild(wrap);
  fill();
  if (!UI.txQuery) setTimeout(() => input.focus(), 60);
}
