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
  /* Mais perto da vida real (subcategorias da lista aprovada): onde se compra, a casa, a comunicação, o corpo, os papéis. */
  basket: '<path d="M3.5 10h17l-1.7 9.2a1.5 1.5 0 0 1-1.5 1.3H6.7a1.5 1.5 0 0 1-1.5-1.3z"/><path d="M8 10l3-6M16 10l-3-6M9 14v3M12 14v3M15 14v3"/>',
  store: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0"/><path d="M5 11.5V20h14v-8.5M10 20v-5h4v5"/>',
  stall: '<path d="M3 9l2-5h14l2 5z"/><path d="M3 9a2.25 2.25 0 0 0 4.5 0 2.25 2.25 0 0 0 4.5 0 2.25 2.25 0 0 0 4.5 0 2.25 2.25 0 0 0 4.5 0"/><path d="M5 11.5V20M19 11.5V20M5 15h14M3 20h18"/>',
  burger: '<path d="M4 11a8 6.5 0 0 1 16 0z"/><path d="M3.5 14.5h17"/><path d="M4.5 17.5h15a2.5 2.5 0 0 1-2.5 2.5H7a2.5 2.5 0 0 1-2.5-2.5z"/>',
  bread: '<path d="M6 20v-8.6A3.5 3.5 0 0 1 7.5 4.5C9 3.8 10.4 3.5 12 3.5s3 .3 4.5 1A3.5 3.5 0 0 1 18 11.4V20z"/><path d="M10 9l-1.5 2.5M14.5 9L13 11.5"/>',
  glass: '<path d="M6.5 3h11l-1.3 15.3a2 2 0 0 1-2 1.7H9.8a2 2 0 0 1-2-1.7z"/><path d="M7 8.5h10"/>',
  cocktail: '<path d="M4 4h16l-8 9z"/><path d="M12 13v7M8 20h8M15 4l2.5-2"/>',
  key: '<circle cx="7.5" cy="15.5" r="4"/><path d="M10.5 12.5L20 3M16 7l3 3M13.5 9.5l2 2"/>',
  flame: '<path d="M12 21a6 6 0 0 0 6-6c0-3.6-2.5-5.6-3.5-9-1.5 2-2 3.5-2 5-1-1-1.5-2.5-1.5-4C8 8.6 6 11.6 6 15a6 6 0 0 0 6 6z"/>',
  spray: '<path d="M7.5 11h6v9a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z"/><path d="M8.5 11V8h4v3M12.5 8.5h2.5L16.5 7"/><path d="M19 5v.01M20.5 8v.01M19 11v.01"/>',
  box: '<path d="M3 7.5L12 3l9 4.5v9L12 21l-9-4.5z"/><path d="M3 7.5L12 12l9-4.5M12 12v9"/>',
  signal: '<path d="M5 20v-3M10 20v-7M15 20v-11M20 20V4"/>',
  chat: '<path d="M4 5h16v11H9.5L4 20z"/><path d="M8 9.5h8M8 12.5h5"/>',
  moto: '<circle cx="5.5" cy="16.5" r="3"/><circle cx="18.5" cy="16.5" r="3"/><path d="M5.5 16.5l4-6h5l4 6M14.5 10.5l-1.2-3.5H11M9.5 10.5H7"/>',
  scissors: '<circle cx="6" cy="6" r="2.5"/><circle cx="6" cy="18" r="2.5"/><path d="M8 7.5L20 18M8 16.5L20 6"/>',
  soap: '<rect x="4" y="11" width="16" height="9" rx="3"/><circle cx="9" cy="6.5" r="2"/><circle cx="14.5" cy="4.5" r="1.3"/><circle cx="15.5" cy="8.5" r="1"/>',
  bottle: '<path d="M9.5 3h5v3h-5z"/><path d="M8.5 6h7l1 3v10a2 2 0 0 1-2 2h-5a2 2 0 0 1-2-2V9z"/><path d="M7.5 12.5h9"/>',
  shoe: '<path d="M3 17V8.5A1.5 1.5 0 0 1 4.5 7H7l2 4 4 1.5 6 1.5a2.5 2.5 0 0 1 2 2.5V17z"/><path d="M3 17v2.5h18V17"/>',
  watch: '<circle cx="12" cy="12" r="5"/><path d="M12 10v2l1.5 1.5M9 7.5L9.7 3h4.6l.7 4.5M9 16.5l.7 4.5h4.6l.7-4.5"/>',
  stethoscope: '<path d="M5 3v5a4 4 0 0 0 8 0V3"/><path d="M9 12v3a5 5 0 0 0 10 0v-2"/><circle cx="19" cy="11" r="2"/>',
  flask: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.7 3h10.6a2 2 0 0 0 1.7-3l-5-9V3"/><path d="M7.5 15h9"/>',
  bandage: '<path d="M4.2 13.6l9.4-9.4a3.9 3.9 0 0 1 5.6 5.6l-9.4 9.4a3.9 3.9 0 0 1-5.6-5.6z"/><path d="M10.5 10.5h.01M13.5 13.5h.01M10.5 13.5h.01M13.5 10.5h.01"/>',
  pencil: '<path d="M4 20l1-4L16 5l3 3L8 19z"/><path d="M14 7l3 3"/>',
  film: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M7 4v16M17 4v16M3 8h4M3 12h18M3 16h4M17 8h4M17 16h4"/>',
  play: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M10 8v5l4.5-2.5z"/><path d="M8 21h8"/>',
  handcoins: '<circle cx="16" cy="6.5" r="3"/><path d="M2 14h3l3.5-1.5H12a1.5 1.5 0 0 1 0 3H9.5"/><path d="M12 15.5l5-1.8a1.6 1.6 0 0 1 1.5 2.8L13 20H5l-3-1"/>',
  handheart: '<path d="M12 11.5s-4-2.4-4-5.2a2.2 2.2 0 0 1 4-1.2 2.2 2.2 0 0 1 4 1.2c0 2.8-4 5.2-4 5.2z"/><path d="M2 15h3l3.5-1.5H13a1.5 1.5 0 0 1 0 3h-3"/><path d="M13 16.5l5-1.8a1.6 1.6 0 0 1 1.5 2.8L14 21H6l-4-1"/>',
  building: '<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M9 7h.01M12 7h.01M15 7h.01M9 11h.01M12 11h.01M15 11h.01M9 15h.01M15 15h.01M10.5 21v-3.5h3V21"/>',
  idcard: '<rect x="2.5" y="5" width="19" height="14" rx="2"/><circle cx="8.5" cy="11" r="2"/><path d="M5.5 16a3 3 0 0 1 6 0M14 10h4M14 13.5h4"/>',
  camera: '<path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.8L9 4.5h6L16.7 7h2.8A1.5 1.5 0 0 1 21 8.5V18a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18z"/><circle cx="12" cy="13" r="3.5"/>',
  percent: '<path d="M19 5L5 19"/><circle cx="7" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/>',
  tag: '<path d="M3 12V4h8l10 10-8 8z"/><circle cx="7.5" cy="8" r="1.3"/>',
  dots: '<circle cx="6" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18" cy="12" r="1.4"/>'
};

/** O nome de cada ícone (lido em voz alta), pela ordem do seletor: os mais comuns primeiro. */
export const CAT_ICON_NAMES = {
  // Comer e beber
  cart: 'Carrinho de compras', basket: 'Cesto da praça', store: 'Supermercado', stall: 'Banca do mercado', utensils: 'Talheres',
  burger: 'Lanche', bread: 'Pão', coffee: 'Café', glass: 'Bebida', cocktail: 'Saída à noite',
  // Casa
  home: 'Casa', key: 'Chave', droplet: 'Água', bolt: 'Luz', flame: 'Gás', spray: 'Limpeza', box: 'Caixa', tools: 'Ferramentas',
  // Comunicação
  phone: 'Telemóvel', signal: 'Dados móveis', wifi: 'Internet', chat: 'Mensagens',
  // Andar
  car: 'Carro', bus: 'Autocarro', moto: 'Mota', fuel: 'Combustível', plane: 'Avião',
  // Corpo, roupa e saúde
  sparkle: 'Brilho', soap: 'Sabonete', scissors: 'Tesoura', bottle: 'Creme', shirt: 'Roupa', shoe: 'Sapato', watch: 'Relógio',
  heart: 'Saúde', pill: 'Comprimido', stethoscope: 'Consulta', flask: 'Análises', bandage: 'Penso', dumbbell: 'Ginásio',
  // Aprender e lazer
  cap: 'Estudos', book: 'Livro', pencil: 'Lápis', ticket: 'Bilhete', film: 'Cinema', play: 'Assinatura', music: 'Música', game: 'Jogos',
  // Pessoas e dar
  care: 'Coração', users: 'Pessoas', baby: 'Bebé', paw: 'Animais', handcoins: 'Dar dinheiro', handheart: 'Dar com o coração',
  gift: 'Presente', church: 'Igreja', building: 'Instituição',
  // Papéis e dinheiro
  receipt: 'Recibo', idcard: 'Documento', camera: 'Fotografia', bank: 'Banco', percent: 'Juros', briefcase: 'Pasta de trabalho',
  laptop: 'Computador', trend: 'Gráfico a subir', coins: 'Moedas', piggy: 'Mealheiro', sprout: 'Planta',
  wallet: 'Carteira', card: 'Cartão', cash: 'Notas', tag: 'Rótulo', dots: 'Outros'
};
export const CAT_ICON_ORDER = Object.keys(CAT_ICON_NAMES);

/* As regras mais finas primeiro (servem às subcategorias e aos nomes que escreves), depois as gerais. */
const RULES = [
  [/acerto/, 'adjust'],
  [/praca|feira|quitanda/, 'basket'],
  [/supermerc|hipermerc|shoprite|kero|candando|maxi\b/, 'store'],
  [/taxas? bancar|bancari/, 'bank'],
  [/mercado|kikolo|roque|\bbancas?\b/, 'stall'],
  [/lanche|snack|hamburg|sandes|fast.?food|pizza/, 'burger'],
  [/padaria|\bpao\b|paes\b/, 'bread'],
  [/bebida|sumo|refrigerante|cerveja|alcool|vinho/, 'glass'],
  [/\bsaidas?\b|discoteca|\bbar\b|noite/, 'cocktail'],
  [/\brenda\b|aluguel|arrendamento/, 'key'],
  [/\bgas\b|botija/, 'flame'],
  [/limpeza|detergente|lixivia/, 'spray'],
  [/consumive|descartave|utensilio|apoio material|cesta basica/, 'box'],
  [/dados moveis|\bdados\b|megas|bundle/, 'signal'],
  [/chamadas?|sms|mensage/, 'chat'],
  [/mototaxi|\bmotas?\b|motorizada|kupapata/, 'moto'],
  [/candongueiro|autocarro|machimbombo/, 'bus'],
  [/higiene|sabonete|sabao|pasta de dentes|desodoriz/, 'soap'],
  [/cabelo|barbe|trancas|cabeleir/, 'scissors'],
  [/cosmetic|maquilh|perfum|creme|pele\b/, 'bottle'],
  [/calcad|sapat|tenis|chinelo/, 'shoe'],
  [/acessori|relogio|joia|oculos/, 'watch'],
  [/manuten|reparac|ajustes|costur|alfaiat|oficina|mecanic|canaliz/, 'tools'],
  [/consulta|medico|dentista/, 'stethoscope'],
  [/analises clin|^analises$|laborator|exames?\b/, 'flask'],
  [/tratamento|curativo|fisioterap/, 'bandage'],
  [/material de estudo|caderno|papelaria|caneta/, 'pencil'],
  [/formacao profissional|certifica/, 'briefcase'],
  [/cinema|eventos?\b|concerto|teatro|espetac/, 'film'],
  [/assinatura|digita|netflix|streaming|spotify|dstv|\bzap\b/, 'play'],
  [/apoio financeiro/, 'handcoins'],
  [/donativ|doacao|caridade/, 'handheart'],
  [/comunitari|bairro|associac/, 'users'],
  [/igreja|dizimo|culto/, 'church'],
  [/institucion/, 'building'],
  [/identifica|bilhete de identidade|passaporte|\bbi\b|cartao de residente/, 'idcard'],
  [/fotografia|\bfotos?\b/, 'camera'],
  [/\bjuros?\b|comiss/, 'percent'],
  [/taxas? bancar|bancari/, 'bank'],
  [/aliment|comida|supermerc|mercado|mercearia|cantina/, 'cart'],
  [/restaur|almoco|jantar|refeic|take.?away|fast/, 'utensils'],
  [/cafe|pastelaria|padaria|lanche/, 'coffee'],
  [/combust|gasolina|gasoleo|bomba/, 'fuel'],
  [/autocarro|bus|candongueiro|metro|comboio/, 'bus'],
  [/transport|uber|taxi|yango|heetch|carro|viatura|estaciona|portagem/, 'car'],
  [/moradia|renda|casa|aluguel|arrendamento|condominio|habita/, 'home'],
  [/luz|energia|eletric|electric|ende|gerador/, 'bolt'],
  [/agua|epal/, 'droplet'],
  [/internet|wifi|net|tv|zap|dstv|streaming|netflix/, 'wifi'],
  [/telefon|telemovel|saldo|unitel|africell|movicel|recarga|comunica|dados moveis|chamada|sms/, 'phone'],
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
  [/presente|oferta|prenda|doacao|donativ|contribui|mesada/, 'gift'],
  [/igreja|dizimo|culto/, 'church'],
  [/viage|ferias|hotel|voo|passagem/, 'plane'],
  [/manuten|repara|oficina|mecanic|obra/, 'tools'],
  [/imposto|taxa|fatura|multa|agt|document|nif\b|bilhete de identidade|passaporte|fotografia tipo passe/, 'receipt'],
  [/banco|bancari|juro|comiss|credito|emprestimo|prestac|financeir|encargo/, 'bank'],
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

/**
 * O ícone de uma subcategoria (ou de um nome mais fino, como a descrição de uma recorrente): o que o nome diz
 * ("Praça" → cesto, "Gás" → chama); se não diz nada, ou é "Outros …", o da categoria (`parent`).
 */
export function subIconKey(name, parent) {
  const n = norm(name);
  if (!n) return parent;
  if (/^outr[oa]s?\b/.test(n)) return /consumive/.test(n) ? 'box' : parent;
  const key = guessCatIcon(name);
  return key === 'tag' || key === 'dots' ? parent : key;
}

export function catIconSvg(key) { return icon(CAT_ICONS[key] || CAT_ICONS.tag); }

/** Ícone de uma conta pelo tipo (banco, carteira digital, dinheiro). */
export function accountIconKey(type) { return { bank: 'bank', wallet: 'card', cash: 'cash', savings: 'piggy' }[type] || 'wallet'; }
