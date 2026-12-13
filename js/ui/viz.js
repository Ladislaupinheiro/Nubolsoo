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
 * O mês no herói do Início: o saldo de cada dia até hoje (cheio) e o previsto até ao fim (tracejado), com um
 * ponto em cada conta fixa por marcar. Desenhado na cor de tinta do herói (lima), por isso as cores vêm em opts.
 * real: [saldo no início do mês, fim do dia 1, …, fim de hoje]; future: [{ day, value }] de amanhã até ao último dia;
 * marks: [{ day, value }]; opts: { days, ink, fill, aria, endLabel, lowLabel }.
 */
export function heroMonthHtml(real, future, marks, opts = {}) {
  const W = 318, H = 92, top = 18, bottom = 8;
  const days = opts.days;
  const all = real.concat(future.map((f) => f.value));
  let lo = Math.min(...all), hi = Math.max(...all);
  if (lo > 0 && hi > 0) lo = Math.min(lo, hi - (hi - lo) * 1.25); // um pouco de ar por baixo
  if (hi - lo < 1) { hi += 1; lo -= 1; }
  const x = (d) => Math.round((d / days) * W * 10) / 10;
  const y = (v) => Math.round((top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom)) * 10) / 10;
  const t = real.length - 1;
  const pts = real.map((v, d) => [x(d), y(v)]);
  const fut = future.length ? `M${x(t)} ${y(real[t])} ${future.map((f) => `L${x(f.day)} ${y(f.value)}`).join(' ')}` : '';
  const ink = opts.ink, fill = opts.fill;
  const zero = lo < 0 && hi > 0 ? `<line x1="0" y1="${y(0)}" x2="${W}" y2="${y(0)}" stroke="${ink}" stroke-opacity=".35" stroke-width="1" stroke-dasharray="2 3"/>` : '';
  const end = future.length ? future[future.length - 1] : null;
  const endLabel = end && opts.endLabel ? `<text x="${W}" y="${Math.max(11, y(end.value) - 9)}" text-anchor="end" fill="${ink}" font-size="11" font-weight="800">${opts.endLabel}</text>` : '';
  return `
    <svg class="viz-hero" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${opts.aria || ''}" style="overflow:visible">
      ${zero}
      ${t < days ? `<line x1="${x(t)}" y1="0" x2="${x(t)}" y2="${H}" stroke="${ink}" stroke-opacity=".22" stroke-width="1"/>` : ''}
      <path d="${smoothPath(pts)}" fill="none" stroke="${ink}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
      ${fut ? `<path d="${fut}" fill="none" stroke="${ink}" stroke-opacity=".6" stroke-width="2" stroke-dasharray="5 4" stroke-linejoin="round"/>` : ''}
      ${marks.map((m) => `<circle cx="${x(m.day)}" cy="${y(m.value)}" r="3.5" fill="${fill}" stroke="${ink}" stroke-width="2"/>`).join('')}
      <circle cx="${x(t)}" cy="${y(real[t])}" r="5" fill="${ink}" stroke="${fill}" stroke-width="2"/>
      ${endLabel}
    </svg>`;
}

/**
 * Colunas acima/abaixo de zero (ex.: "Quanto sobrou por mês?").
 * rows: [{ label, value, tip, current, bad }]. `fmt(v)` formata os rótulos curtos.
 * `bad` pinta a coluna como problema (ex.: mês acima do limite).
 * opts.ref = valor de uma linha de referência tracejada (ex.: o limite) — a legenda fica fora do gráfico.
 * opts.spend = são gastos: colunas na cor do texto (o verde fica para o que é bom).
 * opts.lines = outras linhas de referência [{ value, cls }] (ex.: o que as metas pedem) — legenda fora do gráfico.
 * row.proj = a coluna é uma previsão (ex.: como deve acabar o mês): contorno tracejado e rótulo com ≈.
 */
export function divergingColumnsHtml(rows, fmt, opts = {}) {
  const ref = opts.ref > 0 ? opts.ref : 0;
  const lines = (opts.lines || []).filter((l) => l.value > 0);
  const maxPos = Math.max(0, ref, ...lines.map((l) => l.value), ...rows.map((x) => x.value));
  const maxNeg = Math.max(0, ...rows.map((x) => -x.value));
  // Espaço por baixo da linha só quando há meses negativos (para a barra e o rótulo).
  const W = 318, H = maxNeg ? 150 : 128, top = 22, bottom = maxNeg ? 22 : 2, r = 4;
  const span = maxPos + maxNeg || 1;
  const scale = (H - top - bottom) / span;
  const base = top + maxPos * scale;
  const slot = W / rows.length;
  const bar = Math.min(22, slot * 0.62);
  // Rótulos: o mês atual, o maior e o menor (se for negativo) — nunca todos.
  const iCur = rows.findIndex((x) => x.current);
  const iMax = rows.reduce((b, x, i) => (x.value > rows[b].value ? i : b), 0);
  const iMin = rows.reduce((b, x, i) => (x.value < rows[b].value ? i : b), 0);
  const labelled = new Set([iCur, rows[iMax].value > 0 ? iMax : -1, rows[iMin].value < 0 ? iMin : -1]);
  const cols = rows.map((row, i) => {
    const h = Math.max(row.value ? 2 : 0, Math.abs(row.value) * scale);
    const x0 = slot * i + (slot - bar) / 2, x1 = x0 + bar, cx = x0 + bar / 2;
    const neg = row.value < 0;
    const rr = Math.min(r, h, bar / 2);
    const d = !h ? '' : neg
      ? `M${x0} ${base} H${x1} V${base + h - rr} Q${x1} ${base + h} ${x1 - rr} ${base + h} H${x0 + rr} Q${x0} ${base + h} ${x0} ${base + h - rr} Z`
      : `M${x0} ${base} V${base - h + rr} Q${x0} ${base - h} ${x0 + rr} ${base - h} H${x1 - rr} Q${x1} ${base - h} ${x1} ${base - h + rr} V${base} Z`;
    const cls = row.proj ? (neg ? 'viz-col viz-col--proj viz-col--proj-neg' : 'viz-col viz-col--proj') : neg || row.bad ? 'viz-col viz-col--neg' : row.current ? 'viz-col viz-col--now' : 'viz-col';
    const label = labelled.has(i) && row.value
      ? `<text x="${cx}" y="${neg ? base + h + 14 : base - h - 6}" text-anchor="middle" class="viz-label${row.current ? ' viz-label--strong' : ''}${ref || lines.length ? ' viz-halo' : ''}">${row.proj ? '≈ ' : ''}${fmt(row.value)}</text>`
      : '';
    // Alvo de toque: a faixa inteira do mês (maior que a barra).
    return `<g data-tip="${row.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>${d ? `<path class="${cls}" d="${d}"/>` : ''}${label}</g>`;
  }).join('');
  return `
    <div class="${opts.spend ? 'viz viz--spend' : 'viz'}" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((x) => x.tip).join('; ')}" style="overflow:visible">
        <line x1="0" y1="${base}" x2="${W}" y2="${base}" class="viz-axis"/>
        ${ref ? `<line x1="0" y1="${base - ref * scale}" x2="${W}" y2="${base - ref * scale}" class="viz-ref"/>` : ''}
        ${lines.map((l) => `<line x1="0" y1="${base - l.value * scale}" x2="${W}" y2="${base - l.value * scale}" class="${l.cls}"/>`).join('')}
        ${cols}
      </svg>
      ${xLabelsHtml(rows)}
    </div>`;
}

/** Rótulos do eixo x: com muitos meses, só um em cada n (e sempre o atual). */
function xLabelsHtml(rows) {
  const step = Math.ceil(rows.length / 8);
  const last = rows.length - 1;
  return `<div class="viz-x" style="grid-template-columns:repeat(${rows.length},1fr)">${rows.map((x, i) => `<span${x.current ? ' class="is-now"' : ''}>${x.current || (last - i) % step === 0 ? x.label : ''}</span>`).join('')}</div>`;
}

/** Caminho de uma coluna com cantos de 4 px só na ponta (base reta). */
function colPath(x0, w, yTop, yBase) {
  const h = yBase - yTop;
  if (h <= 0) return '';
  const r = Math.min(4, h, w / 2);
  return `M${x0} ${yBase} V${yTop + r} Q${x0} ${yTop} ${x0 + r} ${yTop} H${x0 + w - r} Q${x0 + w} ${yTop} ${x0 + w} ${yTop + r} V${yBase} Z`;
}

/**
 * Colunas empilhadas por mês (ex.: o custo de vida por tipo de gasto). rows: [{ label, parts: [v, …], tip, current }];
 * names = o nome de cada série, de baixo para cima (cores viz-s1, viz-s2, …). A legenda fica por cima, fora do gráfico;
 * 2 px de intervalo entre as partes; o mês atual (ainda a meio) fica mais claro.
 */
const SERIES = ['viz-s1', 'viz-s2', 'viz-s3'];
export function stackedColumnsHtml(rows, names) {
  const W = 318, H = 132, top = 6, gap = 2;
  const max = Math.max(1, ...rows.map((x) => x.parts.reduce((s, v) => s + v, 0)));
  const usable = H - top - gap * (names.length - 1);
  const slot = W / rows.length;
  const bar = Math.min(22, slot * 0.62);
  const cols = rows.map((row, i) => {
    const x0 = slot * i + (slot - bar) / 2;
    const shown = row.parts.map((v, j) => ({ v, j })).filter((p) => p.v > 0);
    let y = H;
    const segs = shown.map((p, n) => {
      const h = Math.max(1.5, (p.v / max) * usable);
      const d = n === shown.length - 1 ? colPath(x0, bar, y - h, y) : `M${x0} ${y} V${y - h} H${x0 + bar} V${y} Z`;
      y -= h + gap;
      return `<path class="${SERIES[p.j]}${row.current ? ' is-now' : ''}" d="${d}"/>`;
    }).join('');
    return `<g data-tip="${row.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>${segs}</g>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <div class="viz-legend">${names.map((n, j) => `<span><i class="${SERIES[j]}"></i>${n}</span>`).join('')}</div>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((x) => x.tip).join('; ')}" style="overflow:visible">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="viz-axis"/>
        ${cols}
      </svg>
      ${xLabelsHtml(rows)}
    </div>`;
}

/**
 * Linha ao longo dos meses (ex.: património). rows: [{ label, value, tip, current }].
 * Rótulos só no último ponto, no máximo e no mínimo; o resto aparece ao tocar.
 */
export function lineChartHtml(rows, fmt) {
  const W = 318, H = 132, top = 22, bottom = 18;
  const vals = rows.map((x) => x.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1) { hi += 1; lo -= 1; }
  const slot = W / rows.length;
  const px = (i) => slot * i + slot / 2;
  const py = (v) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);
  const pts = rows.map((x, i) => [px(i), py(x.value)]);
  const last = rows.length - 1;
  const iMax = vals.indexOf(Math.max(...vals)), iMin = vals.indexOf(Math.min(...vals));
  const labelled = new Set([last, iMax, iMin]);
  const area = `${smoothPath(pts)} L${pts[last][0]} ${H} L${pts[0][0]} ${H} Z`;
  const labels = [...labelled].map((i) => {
    const anchor = i === last ? 'end' : i === 0 ? 'start' : 'middle';
    const below = i === iMin && i !== iMax && i !== last && pts[i][1] + 14 <= H;
    const dy = below ? 14 : -10;
    return `<text x="${anchor === 'end' ? Math.min(W, pts[i][0] + 6) : pts[i][0]}" y="${pts[i][1] + dy}" text-anchor="${anchor}" class="viz-label${i === last ? ' viz-label--strong' : ''}">${fmt(rows[i].value)}</text>`;
  }).join('');
  const hits = rows.map((x, i) => `<g data-tip="${x.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/></g>`).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((x) => x.tip).join('; ')}" style="overflow:visible">
        <path d="${area}" class="viz-area"/>
        <path d="${smoothPath(pts)}" class="viz-stroke"/>
        <circle cx="${pts[last][0]}" cy="${pts[last][1]}" r="5" class="viz-dot"/>
        ${labels}
        ${hits}
      </svg>
      ${xLabelsHtml(rows)}
    </div>`;
}

/**
 * Cascata horizontal: do valor inicial ao final, passo a passo (ex.: "como vais acabar o mês").
 * steps: [{ label, value, kind }] — kind 'start' e 'end' são totais; os outros somam (+) ou tiram (−).
 */
export function waterfallHtml(steps, fmt) {
  let run = 0;
  const spans = steps.map((s) => {
    if (s.kind === 'start' || s.kind === 'end') { run = s.value; return [Math.min(0, s.value), Math.max(0, s.value)]; }
    const from = run; run += s.value;
    return [Math.min(from, run), Math.max(from, run)];
  });
  const lo = Math.min(0, ...spans.map((x) => x[0])), hi = Math.max(1, ...spans.map((x) => x[1]));
  const pct = (v) => ((v - lo) / (hi - lo)) * 100;
  return `
    <div class="wf">
      ${steps.map((s, i) => {
        const [a, b] = spans[i];
        const cls = s.kind === 'end' ? (s.value < 0 ? 'wf__bar--bad' : 'wf__bar--end') : s.kind === 'start' ? 'wf__bar--start' : s.value >= 0 ? 'wf__bar--up' : 'wf__bar--down';
        const sign = s.kind === 'start' || s.kind === 'end' ? '' : s.value >= 0 ? '+' : '−';
        return `
        <div class="wf__row${s.kind === 'end' ? ' wf__row--end' : ''}">
          <div class="wf__top"><span>${s.label}</span><b>${sign}${fmt(s.kind === 'start' || s.kind === 'end' ? s.value : Math.abs(s.value))}</b></div>
          <div class="wf__track"><i class="wf__bar ${cls}" style="left:${pct(a).toFixed(2)}%;width:${Math.max(0.8, pct(b) - pct(a)).toFixed(2)}%"></i></div>
        </div>`;
      }).join('')}
    </div>`;
}

/**
 * Saldo em degraus ao longo do mês (ex.: "Chega até o salário entrar?"): o real até hoje (cheio) e o previsto
 * a tracejado; pontos nos dias com recorrentes (lima = entra mais do que sai, cinzento = sai). Rótulos só no ponto
 * mais baixo daqui para a frente e no fim do mês; por baixo: 1, hoje, a entrada principal e o último dia.
 * days: [{ day, value }]; marks: [{ day, value, kind: 'in'|'out', tip }]; opts: { today, low: { day, value }, anchor: { day, label } }.
 */
export function stepLineHtml(days, marks, fmt, opts = {}) {
  const W = 318, H = 132, top = 22, bottom = 18;
  const vals = days.map((d) => d.value);
  let lo = Math.min(...vals), hi = Math.max(...vals);
  if (hi - lo < 1) { hi += 1; lo -= 1; }
  const n = days.length;
  const t = Math.min(n, opts.today || n);
  const x = (d) => Math.round(((d - 1) / (n - 1)) * W * 10) / 10;
  const y = (v) => Math.round((top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom)) * 10) / 10;
  const seg = (from, to) => {
    let p = `M${x(from)} ${y(days[from - 1].value)}`;
    for (let d = from + 1; d <= to; d++) p += ` H${x(d)} V${y(days[d - 1].value)}`;
    return p;
  };
  const end = days[n - 1];
  const low = opts.low && opts.low.day < n && opts.low.value < end.value ? opts.low : null;
  const lowLabel = low ? (() => {
    const below = y(low.value) + 15 <= H;
    const lx = Math.min(W - 40, Math.max(40, x(low.day)));
    return `<text x="${lx}" y="${y(low.value) + (below ? 15 : -8)}" text-anchor="middle" class="viz-label viz-label--strong viz-halo">${fmt(low.value)} · dia ${low.day}</text>`;
  })() : '';
  const dots = marks.map((m) => `<g data-tip="${m.tip}"><circle cx="${x(m.day)}" cy="${y(m.value)}" r="12" fill="transparent"/><circle cx="${x(m.day)}" cy="${y(m.value)}" r="4.5" class="${m.kind === 'in' ? 'viz-mk viz-mk--in' : 'viz-mk'}"/></g>`).join('');
  // Rótulos do eixo x, sem se sobreporem (fica o mais importante: hoje, depois a entrada principal).
  const ticks = [{ d: t, label: 'hoje', cls: 'is-now' }];
  if (opts.anchor && opts.anchor.day <= n) ticks.push({ d: opts.anchor.day, label: opts.anchor.label, cls: 'is-in' });
  ticks.push({ d: 1, label: '1' }, { d: n, label: String(n) });
  const kept = [];
  ticks.forEach((k) => { if (kept.every((o) => Math.abs(o.d - k.d) / n > 0.16)) kept.push(k); });
  const xl = kept.map((k) => {
    const pct = ((k.d - 1) / (n - 1)) * 100;
    const pos = pct < 4 ? 'left:0' : pct > 96 ? 'right:0' : `left:${pct.toFixed(1)}%;transform:translateX(-50%)`;
    return `<span class="${k.cls || ''}" style="${pos}">${k.label}</span>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${opts.aria || ''}" style="overflow:visible">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="viz-axis"/>
        <line x1="${x(t)}" y1="0" x2="${x(t)}" y2="${H}" class="viz-today"/>
        <path d="${seg(1, t)}" class="viz-step"/>
        ${t < n ? `<path d="${seg(t, n)}" class="viz-step viz-step--next"/>` : ''}
        ${dots}
        ${lowLabel}
        <text x="${W}" y="${y(end.value) - 9}" text-anchor="end" class="viz-label viz-label--strong">${fmt(end.value)}</text>
      </svg>
      <div class="viz-xpos">${xl}</div>
    </div>`;
}

/**
 * Meses com o que entra (por cima da linha, em lima) e o que sai (por baixo), na mesma escala; o número por cima
 * é o que sobra. As anuais ficam na ponta de baixo, mais claras. rows: [{ label, in, out, yearly, net, tip, current }].
 */
export function inOutColumnsHtml(rows, fmt) {
  const W = 318, top = 20, gap = 3;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.in, r.out)));
  const s = 88 / max;
  const mid = top + Math.max(...rows.map((r) => r.in)) * s;
  const H = Math.ceil(mid + gap + Math.max(...rows.map((r) => r.out)) * s + 2);
  const slot = W / rows.length;
  const bar = Math.min(24, slot * 0.55);
  const cols = rows.map((r, i) => {
    const x0 = slot * i + (slot - bar) / 2, cx = x0 + bar / 2;
    const hIn = r.in * s, hOut = r.out * s, hYr = Math.min(hOut, (r.yearly || 0) * s);
    const y0 = mid + gap, yEnd = y0 + hOut, rr = Math.min(4, hOut / 2, bar / 2);
    const bottomRound = (ya, yb) => `M${x0} ${ya} H${x0 + bar} V${yb - rr} Q${x0 + bar} ${yb} ${x0 + bar - rr} ${yb} H${x0 + rr} Q${x0} ${yb} ${x0} ${yb - rr} Z`;
    const outPaths = !hOut ? '' : hYr > 0
      ? `${hOut - hYr > 2 ? `<path class="viz-out" d="M${x0} ${y0} H${x0 + bar} V${yEnd - hYr - 2} H${x0} Z"/>` : ''}<path class="viz-out viz-out--yr" d="${bottomRound(yEnd - hYr, yEnd)}"/>`
      : `<path class="viz-out" d="${bottomRound(y0, yEnd)}"/>`;
    return `<g data-tip="${r.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>${hIn ? `<path class="viz-in" d="${colPath(x0, bar, mid - hIn, mid)}"/>` : ''}${outPaths}<text x="${cx}" y="${mid - hIn - 6}" text-anchor="middle" class="viz-label${r.current ? ' viz-label--strong' : ''}">${fmt(r.net)}</text></g>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((r) => r.tip).join('; ')}" style="overflow:visible">
        <line x1="0" y1="${mid + gap / 2}" x2="${W}" y2="${mid + gap / 2}" class="viz-axis"/>
        ${cols}
      </svg>
      ${xLabelsHtml(rows)}
    </div>`;
}

/**
 * Ritmo do mês (Orçamento): o gasto do dia a dia acumulado até hoje (linha), para onde vai a este ritmo
 * (tracejado), o ritmo certo para acabar no plano (pontilhado) e o plano (linha). Marca o dia em que passa o plano.
 * p = monthPace() de core/budget.js; plan = total do plano (0 = sem plano).
 */
export function burnupHtml(p, plan, fmt, opts = {}) {
  const W = 318, H = 140, top = 18, n = p.dim, t = p.tDay;
  const live = p.proj != null && t < n;
  const end = live ? p.proj : p.spent;
  // Uma projeção muito alta não pode esmagar o resto: acima de 1,6× o plano, a linha sai pelo topo.
  const hi = Math.max(1, p.spent * 1.08, plan * 1.12, Math.min(end, plan > 0 ? plan * 1.6 : end));
  const x = (d) => Math.round((d / n) * W * 10) / 10;
  const y = (v) => Math.round((H - (Math.min(v, hi) / hi) * (H - top)) * 10) / 10;
  let past = `M0 ${y(0)}`;
  p.cum.forEach((v, i) => { past += ` H${x(i)} V${y(v)}`; });
  past += ` H${x(t)}`;
  let proj = '', endLabel = '';
  if (live && p.rate > 0) {
    const dTop = end > hi ? t + (hi - p.spent) / p.rate : n;
    proj = `<path d="M${x(t)} ${y(p.spent)} L${x(dTop)} ${y(Math.min(end, hi))}" class="${plan && end > plan ? 'viz-proj viz-proj--bad' : 'viz-proj'}"/>`;
    endLabel = `<text x="${W}" y="${end > hi ? top - 6 : y(end) - 8}" text-anchor="end" class="viz-label">${fmt(end)}</text>`;
  }
  let mark = '';
  const crossAt = p.overDay ? p.overDay : p.crossDay ? t + (plan - p.spent) / p.rate : 0;
  if (plan && crossAt) {
    const cx = x(Math.min(n, crossAt)), bad = !!p.overDay;
    const day = p.overDay || p.crossDay;
    // Perto do início, o rótulo sobe para não tapar o do plano.
    mark = `<circle cx="${cx}" cy="${y(plan)}" r="5" class="${bad ? 'viz-cross viz-cross--neg' : 'viz-cross'}"/>` +
      `<text x="${Math.max(34, cx - 9)}" y="${y(plan) - (cx < 120 ? 26 : 9)}" text-anchor="end" class="viz-label viz-halo ${bad ? 'viz-label--neg' : 'viz-label--warn'}">dia ${day}</text>`;
  }
  const hits = p.cum.map((v, i) => `<g data-tip="Dia ${i + 1}: ${fmt(v)} até aqui"><rect x="${x(i)}" y="0" width="${Math.max(1, x(i + 1) - x(i))}" height="${H}" fill="transparent"/></g>`).join('');
  const ticks = [{ d: 1, label: '1' }];
  if (live) ticks.push({ d: t, label: 'hoje', cls: 'is-now' });
  ticks.push({ d: n, label: String(n) });
  const kept = ticks.filter((k, i) => !ticks.some((o, j) => j !== i && o.cls && !k.cls && Math.abs(o.d - k.d) / n < 0.12));
  const xl = kept.map((k) => {
    const pct = (k.d / n) * 100;
    const pos = k.d === 1 ? 'left:0' : k.d === n ? 'right:0' : `left:${pct.toFixed(1)}%;transform:translateX(-50%)`;
    return `<span class="${k.cls || ''}" style="${pos}">${k.label}</span>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${opts.aria || ''}" style="overflow:visible">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="viz-axis"/>
        ${plan ? `<path d="M0 ${y(0)} L${W} ${y(plan)}" class="viz-pace"/><line x1="0" y1="${y(plan)}" x2="${W}" y2="${y(plan)}" class="viz-plan"/><text x="0" y="${y(plan) - 8}" class="viz-label viz-label--plan viz-halo">plano ${fmt(plan)}</text>` : ''}
        ${live ? `<line x1="${x(t)}" y1="0" x2="${x(t)}" y2="${H}" class="viz-today"/>` : ''}
        ${proj}
        <path d="${past}" class="viz-step"/>
        ${live ? `<circle cx="${x(t)}" cy="${y(p.spent)}" r="4.5" class="viz-now"/>` : ''}
        ${mark}
        ${endLabel}
        ${hits}
      </svg>
      <div class="viz-xpos">${xl}</div>
    </div>`;
}

/**
 * Caminho de uma meta, mês a mês (Futuro): o valor no fim de cada mês até hoje (linha), o ritmo certo para
 * chegar ao prazo (pontilhado, da criação ao prazo), a meta (linha) e para onde vai ao ritmo de agora (tracejado).
 * d = { values: [v por mês até hoje], n: meses no eixo (≥ 2), cur: índice de hoje, target, deadline: índice|null,
 *       rate: por mês, tips: [texto por mês], start, end: rótulos do eixo }.
 * Marca o ponto em que chega à meta (lima a tempo, âmbar depois do prazo); se não chega no eixo, o valor no fim.
 */
export function goalPathHtml(d, fmt, opts = {}) {
  const W = 318, H = 140, top = 18, last = d.n - 1;
  const now = d.values[d.cur] || 0;
  const endProj = d.rate > 0 ? now + d.rate * (last - d.cur) : now;
  const hi = Math.max(1, d.target * 1.12, ...d.values, Math.min(endProj, d.target * 1.4));
  const x = (i) => Math.round((i / last) * W * 10) / 10;
  const y = (v) => Math.round((H - (Math.min(Math.max(v, 0), hi) / hi) * (H - top)) * 10) / 10;
  const past = d.values.map((v, i) => `${i ? 'L' : 'M'}${x(i)} ${y(v)}`).join(' ');
  const need = d.deadline != null ? `<path d="M0 ${y(0)} L${x(d.deadline)} ${y(d.target)}" class="viz-pace"/>` : '';
  let proj = '', mark = '', endLabel = '';
  if (d.rate > 0 && d.cur < last) {
    const reachAt = now >= d.target ? d.cur : d.cur + (d.target - now) / d.rate;
    const late = d.deadline != null && reachAt > d.deadline + 0.01;
    const stop = Math.min(last, reachAt);
    proj = `<path d="M${x(d.cur)} ${y(now)} L${x(stop)} ${y(now + d.rate * (stop - d.cur))}" class="${late ? 'viz-proj viz-proj--bad' : 'viz-proj'}"/>`;
    if (reachAt <= last) mark = `<circle cx="${x(reachAt)}" cy="${y(d.target)}" r="5" class="${late ? 'viz-cross' : 'viz-cross viz-cross--ok'}"/>`;
    else endLabel = `<text x="${W}" y="${y(endProj) + 18}" text-anchor="end" class="viz-label viz-halo${late ? ' viz-label--warn' : ''}">${fmt(endProj)}</text>`;
  }
  const slot = W / last;
  const hits = d.values.map((v, i) => `<g data-tip="${d.tips[i]}"><rect x="${Math.max(0, x(i) - slot / 2)}" y="0" width="${slot}" height="${H}" fill="transparent"/></g>`).join('');
  const ticks = [{ i: 0, label: d.start }];
  if (d.cur > 0 && d.cur < last) ticks.push({ i: d.cur, label: 'hoje', cls: 'is-now' });
  ticks.push({ i: last, label: d.end });
  const kept = ticks.filter((k, i) => !ticks.some((o, j) => j !== i && o.cls && !k.cls && Math.abs(o.i - k.i) / last < 0.16));
  const xl = kept.map((k) => {
    const pos = k.i === 0 ? 'left:0' : k.i === last ? 'right:0' : `left:${((k.i / last) * 100).toFixed(1)}%;transform:translateX(-50%)`;
    return `<span class="${k.cls || ''}" style="${pos}">${k.label}</span>`;
  }).join('');
  return `
    <div class="viz" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${opts.aria || ''}" style="overflow:visible">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="viz-axis"/>
        ${need}
        <line x1="0" y1="${y(d.target)}" x2="${W}" y2="${y(d.target)}" class="viz-plan"/>
        <text x="0" y="${y(d.target) - 8}" class="viz-label viz-label--plan viz-halo">meta ${fmt(d.target)}</text>
        ${d.cur < last ? `<line x1="${x(d.cur)}" y1="0" x2="${x(d.cur)}" y2="${H}" class="viz-today"/>` : ''}
        ${proj}
        <path d="${past}" class="viz-step"/>
        <circle cx="${x(d.cur)}" cy="${y(now)}" r="4.5" class="viz-now"/>
        ${mark}
        ${endLabel}
        ${hits}
      </svg>
      <div class="viz-xpos">${xl}</div>
    </div>`;
}

/** Colunas do gasto de cada mês, com o plano desse mês num traço; a vermelho, os meses que passaram o plano. */
export function planColumnsHtml(rows, fmt) {
  const W = 318, H = 128, top = 20;
  const max = Math.max(1, ...rows.map((r) => Math.max(r.value, r.plan || 0)));
  const s = (H - top) / max;
  const slot = W / rows.length;
  const bar = Math.min(24, slot * 0.55);
  const cols = rows.map((r, i) => {
    const x0 = slot * i + (slot - bar) / 2, cx = x0 + bar / 2;
    const h = r.value ? Math.max(2, r.value * s) : 0;
    const cls = r.bad ? 'viz-col viz-col--neg' : r.current ? 'viz-col viz-col--now' : 'viz-col';
    const tick = r.plan ? `<line x1="${x0 - 4}" y1="${H - r.plan * s}" x2="${x0 + bar + 4}" y2="${H - r.plan * s}" class="viz-plantick"/>` : '';
    const label = r.current || r.bad ? `<text x="${cx}" y="${Math.min(H - h, r.plan ? H - r.plan * s : H) - 7}" text-anchor="middle" class="viz-label${r.current ? ' viz-label--strong' : ''}">${fmt(r.value)}</text>` : '';
    return `<g data-tip="${r.tip}"><rect x="${slot * i}" y="0" width="${slot}" height="${H}" fill="transparent"/>${h ? `<path class="${cls}" d="${colPath(x0, bar, H - h, H)}"/>` : ''}${tick}${label}</g>`;
  }).join('');
  return `
    <div class="viz viz--spend" data-viz>
      <svg viewBox="0 0 ${W} ${H}" width="100%" height="${H}" role="img" aria-label="${rows.map((r) => r.tip).join('; ')}" style="overflow:visible">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" class="viz-axis"/>
        ${cols}
      </svg>
      ${xLabelsHtml(rows)}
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

/* ----------------------- Partes de um todo (substitui o gráfico de rosca) ----------------------- */
/**
 * Junta as partes num máximo de 6: as 5 maiores e "Outros" com o resto (a categoria "Outros",
 * se existir, entra sempre aí, no fim). parts = [{ key, label, value, color }], já sem zeros.
 * Devolve [{ key, label, value, color, pct, merged }] — `merged` = nº de categorias juntas em "Outros".
 */
export function foldParts(parts, max = 6) {
  const sorted = parts.filter((p) => p.value > 0).sort((a, b) => b.value - a.value);
  const total = sorted.reduce((s, p) => s + p.value, 0);
  if (!total) return [];
  const named = sorted.filter((p) => p.key !== 'Outros');
  const keep = named.length + (named.length < sorted.length ? 1 : 0) > max ? named.slice(0, max - 1) : named;
  const rest = sorted.filter((p) => !keep.includes(p));
  const out = keep.map((p) => ({ ...p, merged: 0 }));
  if (rest.length) {
    out.push({
      key: rest.length === 1 ? rest[0].key : null,
      label: rest.length === 1 ? rest[0].label : `Outros (${rest.length})`,
      value: rest.reduce((s, p) => s + p.value, 0),
      color: rest.length === 1 ? rest[0].color : 'var(--c0)',
      merged: rest.length > 1 ? rest.length : 0
    });
  }
  return out.map((p) => ({ ...p, pct: (p.value / total) * 100 }));
}

/** Percentagem para mostrar: "<1%" em vez de "0%", e sem casas decimais. */
export const pctLabel = (pct) => (pct > 0 && pct < 1 ? '<1%' : `${Math.round(pct)}%`);

/** Barra fina dividida pelas partes (2 px de intervalo entre elas). Toca numa parte para ver o valor. */
export function segmentBarHtml(parts, fmt) {
  const aria = parts.map((p) => `${p.label} ${pctLabel(p.pct)}`).join(', ');
  return `
    <div class="viz segbar-wrap" data-viz>
      <div class="segbar" role="img" aria-label="${aria}">
        ${parts.map((p) => `<span style="flex:${p.pct.toFixed(2)} 1 0;background:${p.color}" data-tip="${p.label}: ${fmt(p.value)} (${pctLabel(p.pct)})"></span>`).join('')}
      </div>
    </div>`;
}
