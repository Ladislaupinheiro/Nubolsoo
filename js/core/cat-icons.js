/* =========================================================
   core/cat-icons.js — Ícones das categorias e contas.
   Cada categoria pode ter `icon` escolhido pelo utilizador; sem isso, o ícone
   é deduzido do nome (ex.: "Alimentação" → carrinho). Traço 24×24, igual a icons.js.
   ========================================================= */

import { icon } from './icons.js';

export const CAT_ICONS = {
  cart: '<circle cx="9" cy="20" r="1.4"/><circle cx="17" cy="20" r="1.4"/><path d="M3 4h2l2.4 11.2a1 1 0 0 0 1 .8h8.9a1 1 0 0 0 1-.8L20 8H6.2"/>',
  utensils: '<path d="M7 3v8M5 3v5a2 2 0 0 0 4 0V3M7 11v10"/><path d="M17 21V3c-2 1-3 3.5-3 7h3"/>',
  coffee: '<path d="M4 9h13v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17"/><path d="M8 3v3M12 3v3"/>',
  car: '<path d="M4.5 12.5l1.8-5.2A2 2 0 0 1 8.2 6h7.6a2 2 0 0 1 1.9 1.3l1.8 5.2"/><rect x="3" y="12.5" width="18" height="5.5" rx="1.8"/><path d="M6 18v2M18 18v2"/><circle cx="7.5" cy="15.3" r=".7"/><circle cx="16.5" cy="15.3" r=".7"/>',
  bus: '<rect x="5" y="3" width="14" height="15" rx="2.5"/><path d="M5 11h14M8 18v2.5M16 18v2.5"/><circle cx="8.5" cy="14.5" r=".7"/><circle cx="15.5" cy="14.5" r=".7"/>',
  fuel: '<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h14M5 10h10"/><path d="M15 8l3 3v6a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  home: '<path d="M3 11l9-7 9 7"/><path d="M5 9.8V20h14V9.8"/><path d="M10 20v-5h4v5"/>',
  bolt: '<path d="M13 2L4.5 13.5H11L10 22l8.5-11.5H12z"/>',
  droplet: '<path d="M12 3c3.5 4.2 6 7.6 6 11a6 6 0 0 1-12 0c0-3.4 2.5-6.8 6-11z"/>',
  wifi: '<path d="M2.5 8.8a14 14 0 0 1 19 0M5.5 12.3a9.5 9.5 0 0 1 13 0M8.8 15.7a5 5 0 0 1 6.4 0"/><circle cx="12" cy="19" r=".9"/>',
  phone: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18h2"/>',
  heart: '<path d="M12 20s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 9c0 5.8-8 11-8 11z"/><path d="M4.5 12H8l1.5-2.5 3 5L14 12h5.5"/>',
  pill: '<path d="M10.5 20.5a5 5 0 0 1-7-7l6-6a5 5 0 0 1 7 7z"/><path d="M8.5 8.5l7 7"/>',
  cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2.2 9 2.2 12 0v-5"/><path d="M22 9v6"/>',
  book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V3H6.5A2.5 2.5 0 0 0 4 5.5z"/><path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5"/>',
  ticket: '<path d="M3 7h18v3a2 2 0 0 0 0 4v3H3v-3a2 2 0 0 0 0-4z"/><path d="M14 7v2M14 11v2M14 15v2"/>',
  music: '<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>',
  game: '<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="15.5" cy="11.5" r=".8"/><circle cx="18" cy="13.8" r=".8"/>',
  shirt: '<path d="M8.5 3L3 6l2 4.5 2.5-1.2V21h9V9.3l2.5 1.2L21 6l-5.5-3a3.5 3.5 0 0 1-7 0z"/>',
  care: '<path d="M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>',
  baby: '<circle cx="12" cy="12" r="9"/><path d="M9 10h.01M15 10h.01"/><path d="M9.5 14.5a3.5 3.5 0 0 0 5 0"/>',
  paw: '<circle cx="6.5" cy="10.5" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="15" cy="6" r="1.8"/><circle cx="18.5" cy="10.5" r="1.8"/><path d="M8.5 17.2c0-3 2.2-5.2 4-5.2s4 2.2 4 5.2a2.5 2.5 0 0 1-4 2 2.5 2.5 0 0 1-4-2z"/>',
  dumbbell: '<path d="M6.5 6.5v11M17.5 6.5v11M3.5 9.5v5M20.5 9.5v5M6.5 12h11"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7z"/>',
  gift: '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13"/><path d="M12 8c-1.5-3-5-3.5-5-1.5S10 8 12 8zM12 8c1.5-3 5-3.5 5-1.5S14 8 12 8z"/>',
  plane: '<path d="M17.8 19.2L16 11l3.5-3.5A2.1 2.1 0 0 0 16.5 4.5L13 8 4.8 6.2 3.5 7.5l6.5 3.8L7 14.3l-2.5-.3-1 1 3.5 2 2 3.5 1-1-.3-2.5 3-3 3.8 6.5z"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  bank: '<path d="M3 10l9-6 9 6"/><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18"/>',
  briefcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M3 13h18"/>',
  laptop: '<rect x="4" y="5" width="16" height="11" rx="1.5"/><path d="M2 19h20"/>',
  trend: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  coins: '<ellipse cx="9" cy="7" rx="6" ry="3"/><path d="M3 7v5c0 1.7 2.7 3 6 3s6-1.3 6-3V7"/><path d="M9 15v2c0 1.7 2.7 3 6 3s6-1.3 6-3v-5c0-1.7-2.7-3-6-3"/>',
  sprout: '<path d="M12 21v-9"/><path d="M12 12c0-4.4-3-7-8-7 0 4.4 3 7 8 7z"/><path d="M12 14.5c0-3.6 2.4-6 7-6 0 3.6-2.4 6-7 6z"/>',
  piggy: '<path d="M19 11c0-3.9-3.6-7-8-7S3 7.1 3 11c0 2.2 1.2 4.2 3 5.5V20h3v-2h4v2h3v-3.5c1-.7 1.8-1.6 2.3-2.5H21v-3z"/><circle cx="15.5" cy="10" r=".7"/>',
  church: '<path d="M12 2v6M9.5 4.5h5"/><path d="M5 22V12l7-4 7 4v10M10 22v-5h4v5"/>',
  wallet: '<path d="M3 7a2 2 0 0 1 2-2h13v4"/><path d="M3 7v11a2 2 0 0 0 2 2h15V9H5a2 2 0 0 1-2-2z"/><circle cx="16.5" cy="14.5" r="1"/>',
  card: '<rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6 15h4"/>',
  cash: '<rect x="2.5" y="6" width="19" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9.5v.01M18 14.5v.01"/>',
  adjust: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.3"/>',
  dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'
};

/** O nome de cada ícone (lido em voz alta), pela ordem do seletor: os mais comuns primeiro. */
export const CAT_ICON_NAMES = {
  cart: 'Carrinho de compras', utensils: 'Talheres', coffee: 'Café', car: 'Carro', bus: 'Autocarro',
  fuel: 'Combustível', home: 'Casa', bolt: 'Luz', droplet: 'Água', wifi: 'Internet', phone: 'Telemóvel',
  heart: 'Saúde', pill: 'Comprimido', cap: 'Estudos', book: 'Livro', ticket: 'Bilhete', music: 'Música',
  game: 'Jogos', shirt: 'Roupa', care: 'Coração', users: 'Pessoas', baby: 'Bebé', paw: 'Animais',
  dumbbell: 'Ginásio', sparkle: 'Brilho', gift: 'Presente', plane: 'Avião', tools: 'Ferramentas',
  receipt: 'Recibo', bank: 'Banco', briefcase: 'Pasta de trabalho', laptop: 'Computador',
  trend: 'Gráfico a subir', coins: 'Moedas', piggy: 'Mealheiro', sprout: 'Planta', church: 'Igreja',
  wallet: 'Carteira', card: 'Cartão', cash: 'Notas', tag: 'Etiqueta', dots: 'Outros'
};
export const CAT_ICON_ORDER = Object.keys(CAT_ICON_NAMES);

const RULES = [
  [/acerto/, 'adjust'],
  [/aliment|comida|supermerc|mercado|mercearia|cantina/, 'cart'],
  [/restaur|almoco|jantar|refeic|take.?away|fast/, 'utensils'],
  [/cafe|pastelaria|padaria|lanche/, 'coffee'],
  [/combust|gasolina|gasoleo|bomba/, 'fuel'],
  [/autocarro|bus|candongueiro|metro|comboio/, 'bus'],
  [/transport|uber|taxi|yango|heetch|carro|viatura|estaciona|portagem/, 'car'],
  [/moradia|renda|casa|aluguel|arrendamento|condominio|habita/, 'home'],
  [/luz|energia|eletric|ende|gerador/, 'bolt'],
  [/agua|epal/, 'droplet'],
  [/internet|wifi|net|tv|zap|dstv|streaming|netflix/, 'wifi'],
  [/telefon|telemovel|saldo|unitel|africell|movicel|recarga/, 'phone'],
  [/farmac|medicament|remedio/, 'pill'],
  [/saude|medic|hospital|clinica|consulta|dentista/, 'heart'],
  [/educa|escola|propina|curso|universidade|faculdade|explica/, 'cap'],
  [/livro|papelaria|material escolar/, 'book'],
  [/musica|spotify|concerto/, 'music'],
  [/jogo|game|playstation|xbox|aposta/, 'game'],
  [/lazer|diversao|cinema|festa|saida|passeio|entretenimento/, 'ticket'],
  [/roupa|calcad|moda|vestu/, 'shirt'],
  [/filho|crianca|bebe|creche/, 'baby'],
  [/apoio|ajuda/, 'care'],
  [/familia|pais|mae|pai|irmao/, 'users'],
  [/pet|animal|cao|gato|veterin/, 'paw'],
  [/ginasio|desporto|fitness|futebol|treino/, 'dumbbell'],
  [/beleza|cabelo|salao|barbe|cuidado|cosmet|unhas/, 'sparkle'],
  [/presente|oferta|prenda|doacao/, 'gift'],
  [/igreja|dizimo|culto/, 'church'],
  [/viage|ferias|hotel|voo|passagem/, 'plane'],
  [/manuten|repara|oficina|mecanic|obra/, 'tools'],
  [/imposto|taxa|fatura|multa|agt/, 'receipt'],
  [/banco|juro|comiss|credito|emprestimo|prestac/, 'bank'],
  [/salario|ordenado|vencimento|subsidio/, 'briefcase'],
  [/freelance|trabalho|biscato|projeto|servico|consultoria/, 'laptop'],
  [/investiment|rendiment|dividend|lucro|acoes|bolsa|fundos?\b|obrigac|titulos/, 'trend'],
  [/cripto|bitcoin/, 'coins'],
  [/imove|terreno/, 'home'],
  [/venda|negocio|comercio|loja|kitanda|revenda/, 'coins'],
  [/poupanc|reserva|mealheiro/, 'piggy'],
  [/outro|divers|geral/, 'dots']
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

/** Ícone sugerido para um nome de categoria. */
export function guessCatIcon(name) {
  const n = norm(name);
  const hit = RULES.find(([re]) => re.test(n));
  return hit ? hit[1] : 'tag';
}

export function catIconSvg(key) { return icon(CAT_ICONS[key] || CAT_ICONS.tag); }

/** Ícone de uma conta pelo tipo (banco, carteira digital, dinheiro). */
export function accountIconKey(type) { return { bank: 'bank', wallet: 'card', cash: 'cash', savings: 'piggy' }[type] || 'wallet'; }
