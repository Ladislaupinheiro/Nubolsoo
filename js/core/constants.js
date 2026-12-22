/* =========================================================
   core/constants.js — Constantes estáticas de configuração (categorias por omissão, paleta de cores, navegação, textos fixos). Sem lógica.
   ========================================================= */

import { COLOR_KEYS } from './colors.js';

/* ----------------------- Constantes ----------------------- */
/* A lista aprovada (Visão e requisitos, 19 dez 2026): categorias de despesa com as suas subcategorias, opcionais e
   editáveis em Categorias. Em Alimentação, a subcategoria diz onde compraste (Praça, Supermercado…); os produtos
   vão em cada compra. Mudar esta lista pede uma migração (core/migrate.js). */
export const DEFAULT_EXPENSE_CATS = [
  { name: 'Alimentação', color: 'c4', icon: 'cart', subs: ['Praça', 'Supermercado', 'Mercado', 'Restaurantes e refeições', 'Lanches', 'Bebidas'] },
  { name: 'Habitação', color: 'c1', icon: 'home', subs: ['Renda', 'Água', 'Electricidade', 'Gás', 'Produtos de limpeza doméstica', 'Manutenção da casa', 'Outros consumíveis domésticos'] },
  { name: 'Comunicação', color: 'c7', icon: 'phone', subs: ['Dados móveis', 'Internet fixa', 'Chamadas e SMS', 'Serviços de comunicação'] },
  { name: 'Transporte', color: 'c3', icon: 'car', subs: ['Táxi e candongueiro', 'Combustível', 'Mototáxi', 'Manutenção', 'Outros transportes'] },
  { name: 'Cuidados pessoais', color: 'c5', icon: 'sparkle', subs: ['Higiene pessoal', 'Cabelo e barbearia', 'Cosméticos', 'Cuidados com a pele', 'Outros cuidados pessoais'] },
  { name: 'Vestuário e calçado', color: 'c5', icon: 'shirt', subs: ['Roupas', 'Calçados', 'Acessórios', 'Reparação e ajustes'] },
  { name: 'Saúde', color: 'c8', icon: 'heart', subs: ['Farmácia', 'Consultas', 'Análises', 'Tratamentos', 'Outros cuidados de saúde'] },
  { name: 'Educação e desenvolvimento', color: 'c6', icon: 'cap', subs: ['Cursos', 'Livros', 'Material de estudo', 'Formação profissional', 'Outros recursos educativos'] },
  { name: 'Lazer e entretenimento', color: 'c2', icon: 'ticket', subs: ['Saídas', 'Cinema e eventos', 'Jogos e entretenimento', 'Viagens', 'Assinaturas e serviços digitais'] },
  { name: 'Apoio a pessoas', color: 'c7', icon: 'care', subs: ['Apoio financeiro', 'Apoio material', 'Outros apoios'] },
  { name: 'Donativos e contribuições', color: 'c6', icon: 'gift', subs: ['Donativos', 'Contribuições comunitárias', 'Contribuições institucionais'] },
  { name: 'Serviços e documentação', color: 'c1', icon: 'receipt', subs: ['Documentos de identificação', 'NIF e serviços fiscais', 'Taxas administrativas', 'Fotografia tipo passe', 'Outros serviços'] },
  { name: 'Despesas financeiras', color: 'c3', icon: 'bank', subs: ['Taxas bancárias', 'Comissões', 'Juros', 'Outros encargos financeiros'] },
  { name: 'Outros', color: 'c0', icon: 'dots', subs: [] }
];

export const DEFAULT_INCOME_CATS = [
  { name: 'Salário', color: 'c6', icon: 'briefcase' },
  { name: 'Freelance', color: 'c3', icon: 'laptop' },
  { name: 'Investimentos', color: 'c1', icon: 'trend' },
  { name: 'Mesada', color: 'c6', icon: 'gift' },
  { name: 'Outros', color: 'c0', icon: 'dots' }
];

/** A categoria em que a subcategoria diz onde compraste (os canais nas análises) e onde os produtos aparecem logo. */
export const SHOP_CAT = 'Alimentação';

export const CATEGORY_PALETTE = COLOR_KEYS;

/** Categoria dos acertos de saldo: não aparece nos seletores. */
export const ADJUST_CAT = 'Acerto de saldo';
/**
 * Um acerto põe o saldo de uma conta igual ao real. Mexe no saldo (sobe → type 'income', desce → 'expense', só para
 * o sinal), mas NÃO é receita nem despesa: fica fora das análises, do orçamento e do "quanto sobrou" (como uma transferência).
 */
export const adjustTx = (id, accountId, diff, date) => ({ id, type: diff > 0 ? 'income' : 'expense', amount: Math.abs(diff), category: ADJUST_CAT, description: '', date, accountId, kind: 'adjust' });

/** Gasto ou receita que aconteceu mas não foi registado (descoberto ao conferir): conta como os outros, em Outros. */
export const UNRECORDED = { expense: 'Gasto que faltava', income: 'Entrada que faltava' };

/** Categoria do apoio a pessoas (dinheiro dado, não emprestado): despesa como as outras, ligada à pessoa (personId). */
export const SUPPORT_CAT = 'Apoio a pessoas';
