/* =========================================================
   core/cat-rules.js — Que ícone sugere um nome ("Uber" → carro). Só a chave; o desenho está em shared/cat-icons.js.
   ========================================================= */

import { norm } from './format.js';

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

/** Ícone de uma conta pelo tipo (banco, carteira digital, dinheiro). */
export function accountIconKey(type) { return { bank: 'bank', wallet: 'card', cash: 'cash', savings: 'piggy' }[type] || 'wallet'; }
