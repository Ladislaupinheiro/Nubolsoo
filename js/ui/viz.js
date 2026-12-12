/* =========================================================
   ui/viz.js — Gráficos próprios em SVG (sem bibliotecas: funcionam offline e seguem os tokens do app.css).
   Regras (base visual aprovada): linhas de 2 px, barras ≤ 24 px com 4 px de canto na ponta e base reta,
   grelha discreta, texto sempre na cor do texto (nunca na cor da série), rótulos só onde importam
   (o atual e os extremos); o resto aparece ao tocar (data-tip).
   ========================================================= */

/** Caminho suave que não "ultrapassa" os pontos (interpolação monótona — Fritsch–Carlson). */
function smoothPath(pts) {
  const n = pts.length;
  if (!n) return '';
  if (n === 1) return `M${pts[0][0]} ${pts[0][1]}`;
  const dx = [], dy = [], m = [];
  for (let i = 0; i < n - 1; i++) {
    dx[i] = pts[i + 1][0] - pts[i][0];
    dy[i] = pts[i + 1][1] - pts[i][1];
    m[i] = dx[i] ? dy[i] / dx[i] : 0;
  }
  const t = [m[0]];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  t[n - 1] = m[n - 2];
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
    const a = t[i] / m[i], b = t[i + 1] / m[i], s = a * a + b * b;
    if (s > 9) { const k = 3 / Math.sqrt(s); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
  }
  const f = (v) => Math.round(v * 10) / 10;
  let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${f(pts[i][0] + h)} ${f(pts[i][1] + t[i] * h)} ${f(pts[i + 1][0] - h)} ${f(pts[i + 1][1] - t[i + 1] * h)} ${f(pts[i + 1][0])} ${f(pts[i + 1][1])}`;
  }
  return d;
}

/**
 * Linha do saldo ao longo do mês (no herói em lima): o real até hoje e a previsão a tracejado até ao fim.
 * values[d] = saldo no fim do dia d (values[0] = fim do mês anterior); `days` = dias do mês.
 * Devolve { svg, todayPct } — todayPct posiciona o rótulo "Hoje" por baixo.
 */
export function monthLineSvg(values, days, forecast, opts = {}) {
  const W = 350, H = opts.height || 56, pad = 5;
  const all = values.concat(forecast == null ? [] : [forecast]);
  let lo = Math.min(...all), hi = Math.max(...all);
  if (hi - lo < 1) { hi += 1; lo -= 1; }
  const x = (d) => (d / days) * W;
  const y = (v) => pad + (1 - (v - lo) / (hi - lo)) * (H - pad * 2);
  const pts = values.map((v, d) => [x(d), y(v)]);
  const last = pts[pts.length - 1];
  const today = values.length - 1;
  const ink = opts.ink || 'currentColor';
  const ring = opts.ring || 'var(--surface)';
  const svg = `
    <svg class="viz-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="${H}" role="img" aria-label="${opts.label || 'Saldo ao longo do mês'}">
      ${forecast != null && today < days ? `<path d="M${last[0]} ${last[1]} L${W} ${y(forecast)}" stroke="${ink}" stroke-opacity=".45" stroke-width="2" stroke-dasharray="5 5" fill="none" stroke-linecap="round" vector-effect="non-scaling-stroke"/>` : ''}
      <path d="${smoothPath(pts)}" stroke="${ink}" stroke-width="2.5" fill="none" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <span class="viz-line__dot" style="left:${(last[0] / W) * 100}%;top:${last[1]}px;--ring:${ring};--ink:${ink}"></span>`;
  return { svg, todayPct: (last[0] / W) * 100 };
}

/**
 * Colunas acima/abaixo de zero (ex.: "Quanto sobrou por mês?").
 * rows: [{ label, value, tip, current }]. `fmt(v)` formata os rótulos curtos.
 */
export function divergingColumnsHtml(rows, fmt) {
  const maxPos = Math.max(0, ...rows.map((x) => x.value));
  const maxNeg = Math.max(0, ...rows.map((x) => -x.value));
  // Espaço por baixo da linha só quando há meses negativos (para a barra e o rótulo).
  const W = 318, H = maxNeg ? 150 : 128, top = 22, bottom = maxNeg ? 22 : 2, bar = 22, r = 4;
  const span = maxPos + maxNeg || 1;
  const scale = (H - top - bottom) / span;
  const base = top + maxPos * scale;
  const slot = W / rows.length;
  // Rótulos: o mês atual, o maior e o menor (se for negativo) — nunca todos.
  const iCur = rows.findIndex((x) => x.current);
  const iMax = rows.reduce((b, x, i) => (x.value > rows[b].value ? i : b), 0);
  const iMin = rows.reduce((b, x, i) => (x.value < rows[b].value ? i : b), 0);
  const labelled = new Set([iCur, rows[iMax].value > 0 ? iMax : -1, rows[iMin].value < 0 ? iMin : -1]);
  const cols = rows.map((row, i) => {
    const h = Math.max(row.value ? 2 : 0, Math.abs(row.value) * scale);
    const x0 = slot * i + (slot - bar) / 2, x1 = x0 + bar, cx = x0 + bar / 2;
    const neg = row.value < 0;
    const rr = Math.min(r, h);
    const d = !h ? '' : neg
      ? `M${x0} ${base} H${x1} V${base + h - rr} Q${x1} ${base + h} ${x1 - rr} ${base + h} H${x0 + rr} Q${x0} ${base + h} ${x0} ${base + h - rr} Z`
      : `M${x0} ${base} V${base - h + rr} Q${x0} ${base - h} ${x0 + rr} ${base - h} H${x1 - rr} Q${x1} ${base - h} ${x1} ${base - h + rr} V${base} Z`;
    const cls = neg ? 'viz-col viz-col--neg' : row.current ? 'viz-col viz-col--now' : 'viz-col';
    const label = labelled.has(i) && row.value
      ? `<text x="${cx}" y="${neg ? base + h + 14 : base - h - 6}" text-anchor="middle" class="viz-label${row.current ? ' viz-label--strong' : ''}">${fmt(row.value)}</text>`
      : '';
    // Alvo de toque: a faixa inteira do mês (maior que a barra).
    return `<g data-tip="${row.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>${d ? `<path class="${cls}" d="${d}"/>` : ''}${label}</g>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((x) => x.tip).join('; ')}" style="overflow:visible">
        <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="viz-axis"/>
        ${cols}
      </svg>
      <div class="viz-x" style="grid-template-columns:repeat(${rows.length},1fr)">${rows.map((x) => `<span${x.current ? ' class="is-now"' : ''}>${x.label}</span>`).join('')}</div>
    </div>`;
}

/* ----------------------- Toque / passagem do rato: mostra o valor ----------------------- */
let tipEl = null;
function hideTip() { if (tipEl) { tipEl.remove(); tipEl = null; } }

/** Liga as dicas dos elementos [data-tip] dentro de `root` (um gráfico). */
export function wireTips(root) {
  const show = (target) => {
    const host = target.closest('[data-viz]');
    if (!host) return;
    hideTip();
    const r = target.getBoundingClientRect(), hr = host.getBoundingClientRect();
    tipEl = document.createElement('div');
    tipEl.className = 'viz-tip';
    tipEl.textContent = target.dataset.tip;
    host.appendChild(tipEl);
    const left = Math.max(0, Math.min(hr.width - tipEl.offsetWidth, r.left - hr.left + r.width / 2 - tipEl.offsetWidth / 2));
    tipEl.style.left = `${left}px`;
  };
  root.addEventListener('pointerdown', (e) => { const t = e.target.closest('[data-tip]'); if (t) show(t); });
  root.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse') { const t = e.target.closest('[data-tip]'); if (t) show(t); } });
  root.addEventListener('pointerleave', hideTip);
}
