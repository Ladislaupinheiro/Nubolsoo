/* =========================================================
   features/boas-vindas/benefits.js — O que ganhas: 3 ecrãs com o próprio app. Os exemplos são inventados (ainda não há dados).
   ========================================================= */

import { tintStyle } from '../../core/colors.js';
import { catIconSvg } from '../../shared/cat-icons.js';
import { iconAlert, iconLock, iconRepeat, iconShield, iconUsers } from '../../shared/icons.js';
import { heroMonthHtml } from '../../shared/viz.js';

export const CHECK = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
const TARGET = '<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/></svg>';
function demoMonth() {
  const real = [1950, 1950, 1925, 1905, 1868, 1690, 1676, 1668, 1640, 1622, 1612, 1610, 1602, 1600, 1720, 1716, 1712, 1706, 1700, 1698, 1772].map((x) => x * 1000);
  const fc = [[20, 1772], [22, 1758], [25, 1744], [27, 1712], [29, 1676], [31, 1650]];
  const future = [];
  for (let d = 21; d <= 31; d++) {
    const i = fc.findIndex(([day]) => day >= d);
    const [d0, v0] = fc[i - 1], [d1, v1] = fc[i];
    future.push({ day: d, value: Math.round((v0 + ((v1 - v0) * (d - d0)) / (d1 - d0)) * 1000) });
  }
  const marks = [22, 25].map((day) => future.find((f) => f.day === day));
  return heroMonthHtml(real, future, marks, { days: 31, ink: 'var(--ink)', fill: 'var(--accent-fill)', aria: 'Exemplo: o saldo do mês e a previsão até dia 31' });
}

export const BENEFITS = [
  {
    title: 'Sabes hoje se o dinheiro chega ao fim do mês.',
    text: 'Juntas o que entra, o que sai e o que se repete. O app faz as contas e mostra-te o dia 31 antes de lá chegares.',
    visual: () => `
      <div class="hero hero--accent onb-demo" aria-hidden="true">
        <div class="hero__top"><span>Tens agora</span></div>
        <div class="hero__value"><span class="cur">Kz</span>1.772.300</div>
        <div class="in-chart">${demoMonth()}</div>
        <div class="in-axis"><span>1 dez</span><span class="in-axis__today" style="left:64.5%">hoje</span><span>31 dez</span></div>
        <p class="in-hero__answer">${CHECK}<span>Chega ao dia 31 com <b>~1,65 M</b></span></p>
        <div class="onb-demo__chips">${['Salário dia 25', 'Renda dia 5', 'Internet dia 12'].map((s) => `<span>${iconRepeat}${s}</span>`).join('')}</div>
      </div>`
  },
  {
    title: 'Vês para onde vai cada kwanza.',
    text: 'Cada gasto ganha cor e categoria. Num olhar percebes o que pesa e o que mudou face ao normal.',
    visual: () => `
      <div class="card onb-demo" aria-hidden="true">
        <div class="in-head"><p class="in-head__q">Para onde foi em dezembro</p><b>481 mil</b></div>
        <div class="segbar onb-demo__bar">${[[215, 'c1'], [65, 'c7'], [52, 'c4'], [36, 'c8'], [113, 'c0']].map(([x, c]) => `<span style="flex:${x} 1 0;background:var(--${c})"></span>`).join('')}</div>
        <div class="in-rows">
          ${[['home', 'c1', 'Moradia', 'como sempre', '215 mil'], ['heart', 'c7', 'Apoio a pessoas', `<span class="in-todo__when--warn">${iconAlert}o dobro do normal</span>`, '65 mil'], ['cart', 'c4', 'Alimentação', 'um pouco menos', '52 mil']]
            .map(([ic, c, n, s, x]) => `<div class="list-item"><span class="cat-dot" style="${tintStyle(c)}">${catIconSvg(ic)}</span><span class="list-item__body"><b class="list-item__title">${n}</b><span class="list-item__sub">${s}</span></span><b class="list-item__amount">${x}</b></div>`).join('')}
        </div>
      </div>`
  },
  {
    title: 'Guardas para o que importa e nada fica esquecido.',
    text: 'Reserva, metas e investimentos num só sítio. Kilapes e apoio com datas e lembretes.',
    visual: () => `
      <div class="onb-demo onb-demo--grid" aria-hidden="true">
        <div class="tile tile--res onb-demo__res">${iconShield}
          <svg class="in-ring" width="64" height="64" viewBox="0 0 64 64"><circle cx="32" cy="32" r="28" fill="none" stroke="var(--ink)" stroke-opacity=".2" stroke-width="8"/><circle cx="32" cy="32" r="28" fill="none" stroke="var(--ink)" stroke-width="8" stroke-linecap="round" stroke-dasharray="123 176" transform="rotate(-90 32 32)"/></svg>
          <b class="tile__value">2,8 meses</b><span class="tile__sub">de reserva para imprevistos</span></div>
        <div class="onb-demo__col">
          <div class="tile tile--pou">${TARGET}<b>Viagem</b><span class="bar"><i style="--w:34%"></i></span><span class="tile__sub">304 de 900 mil</span></div>
          <div class="tile tile--out">${iconUsers}<b>Sr. Kiala deve-te 12 mil</b><span class="tile__sub">lembrar no dia 13</span></div>
        </div>
      </div>
      <p class="onb-demo__lock">${iconLock}<span>Sem conta nem internet. Os dados ficam só neste telemóvel.</span></p>`
  }
];
