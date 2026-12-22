/* =========================================================
   core/migrate.js — Os dados guardados acompanham as mudanças do app, sem perder nada.
   Desde 20 dez 2026 há dados reais: cada mudança à forma dos dados traz aqui um passo, que corre uma só vez
   (a versão fica em settings 'schema'), numa só gravação (tudo ou nada), e também ao restaurar uma cópia antiga.
   `migrate(data)` é pura: recebe as tabelas (como DB.exportAll) e devolve { data, ops, changed } — as tabelas já
   migradas e as gravações a fazer. Correr outra vez sobre o resultado não muda nada.

   Versão 2 — as categorias aprovadas (constants.js). Nenhum movimento muda de valor, data ou conta: só a categoria
     e a subcategoria. Categorias tuas que não estão no mapa ficam como estão. Limites de orçamento e recorrentes
     acompanham. Fica um aviso (settings 'catNotice') com o que mudou, para o Início mostrar uma vez.
   Versão 3 — as etiquetas saíram do app. Nada se perde: as de cada movimento passam para o fim da nota
     ("para a festa · #casamento"), onde a pesquisa continua a encontrá-las.
   ========================================================= */

import { DEFAULT_EXPENSE_CATS, DEFAULT_INCOME_CATS } from './constants.js';
import { pad } from './dates.js';

const SCHEMA = 3;

const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();

/* Categoria antiga (pelo nome, sem acentos) → a nova; `subs` muda subcategorias, `all` põe todas numa só,
   `subToText` guarda a antiga subcategoria como descrição (Bebida › Álcool → Alimentação › Bebidas, "Álcool"). */
const MOVE = {
  moradia: { to: 'Habitação', subs: { luz: 'Electricidade', energia: 'Electricidade', limpeza: 'Produtos de limpeza doméstica' } },
  casa: { to: 'Habitação', subs: { luz: 'Electricidade' } },
  limpeza: { to: 'Habitação', all: 'Produtos de limpeza doméstica' },
  bebida: { to: 'Alimentação', all: 'Bebidas', subToText: true },
  bebidas: { to: 'Alimentação', all: 'Bebidas', subToText: true },
  alimentacao: { to: 'Alimentação', subs: { restaurantes: 'Restaurantes e refeições', restaurante: 'Restaurantes e refeições', bebida: 'Bebidas', pracas: 'Praça' } },
  'roupas & calcados': { to: 'Vestuário e calçado', subs: { roupa: 'Roupas', calcado: 'Calçados' } },
  'roupas e calcados': { to: 'Vestuário e calçado', subs: { roupa: 'Roupas', calcado: 'Calçados' } },
  roupas: { to: 'Vestuário e calçado' },
  'cuidado pessoal': { to: 'Cuidados pessoais', subs: { 'corte de cabelo': 'Cabelo e barbearia', cabelo: 'Cabelo e barbearia', barbearia: 'Cabelo e barbearia', higiene: 'Higiene pessoal' } },
  'cuidados pessoais': { to: 'Cuidados pessoais', subs: { 'corte de cabelo': 'Cabelo e barbearia', cabelo: 'Cabelo e barbearia' } },
  educacao: { to: 'Educação e desenvolvimento', subs: { material: 'Material de estudo', 'material escolar': 'Material de estudo', propinas: 'Cursos', livro: 'Livros' } },
  lazer: { to: 'Lazer e entretenimento', subs: { assinaturas: 'Assinaturas e serviços digitais', cinema: 'Cinema e eventos', jogos: 'Jogos e entretenimento' } },
  donativo: { to: 'Donativos e contribuições', all: 'Donativos' },
  donativos: { to: 'Donativos e contribuições', all: 'Donativos' },
  doacao: { to: 'Donativos e contribuições', all: 'Donativos' },
  doacoes: { to: 'Donativos e contribuições', all: 'Donativos' },
  'servico especial': { to: 'Serviços e documentação', subs: { nif: 'NIF e serviços fiscais' } },
  'servicos especiais': { to: 'Serviços e documentação', subs: { nif: 'NIF e serviços fiscais' } },
  documentacao: { to: 'Serviços e documentação', subs: { nif: 'NIF e serviços fiscais' } },
  transporte: { to: 'Transporte', subs: { taxi: 'Táxi e candongueiro', candongueiro: 'Táxi e candongueiro', mototaxi: 'Mototáxi' } }
};

/** Saldo de dados, megas, recargas… é Dados móveis; o resto da antiga "Internet" é Internet fixa. */
const MOBILE_DATA = /dados|saldo|mega|recarga|plano|unitel|africell|movicel|bundle/;
/** Pequenas coisas de casa (fósforo, velas…) que vinham em Moradia sem subcategoria. */
const HOUSE_SMALL = /fosforo|vela|isqueiro|pilha|lampada|saco|esponja/;

const TAXO = { expense: DEFAULT_EXPENSE_CATS, income: DEFAULT_INCOME_CATS };
const taxoCat = (type, name) => TAXO[type].find((c) => n(c.name) === n(name)) || null;
/** A escrita certa de uma subcategoria da lista aprovada (ou null se não for dela). */
const taxoSub = (cat, sub) => { const c = taxoCat('expense', cat); return c ? c.subs.find((s) => n(s) === n(sub)) || null : null; };
/** Subcategoria da lista aprovada com este nome, em qualquer categoria: "Fotografia tipo passe" → Serviços e documentação. */
const SUB_HOME = new Map();
DEFAULT_EXPENSE_CATS.forEach((c) => c.subs.forEach((s) => { if (!SUB_HOME.has(n(s))) SUB_HOME.set(n(s), { cat: c.name, sub: s }); }));

/** Para onde vai um movimento ou recorrente de despesa: { category, sub, description?, note? } (só o que muda). */
function placeExpense(r) {
  const key = n(r.category);
  const rule = MOVE[key];
  const oldSub = r.sub || '';
  const desc = r.description || '';
  let cat = rule ? rule.to : (taxoCat('expense', r.category) || {}).name || r.category;
  let sub = oldSub;
  const out = {};
  if (rule && rule.all) {
    sub = rule.all;
    if (rule.subToText && oldSub && n(oldSub) !== n(rule.all)) {
      if (!desc.trim()) out.description = oldSub;
      else if (!n(desc).includes(n(oldSub)) && !r.note) out.note = oldSub;
    }
  } else if (oldSub) {
    if (cat === 'Habitação' && n(oldSub) === 'internet') { cat = 'Comunicação'; sub = MOBILE_DATA.test(n(desc)) ? 'Dados móveis' : 'Internet fixa'; }
    else sub = (rule && rule.subs && rule.subs[n(oldSub)]) || taxoSub(cat, oldSub) || oldSub;
  } else if (cat === 'Habitação' && HOUSE_SMALL.test(n(desc))) {
    sub = 'Outros consumíveis domésticos';
  } else if (n(cat) === 'outros' && desc.trim()) {
    const home = SUB_HOME.get(n(desc));
    if (home) { cat = home.cat; sub = home.sub; }
  }
  if (sub) { const canon = taxoSub(cat, sub); if (canon) sub = canon; }
  if (cat !== r.category) out.category = cat;
  if ((sub || '') !== oldSub) out.sub = sub;
  return out;
}

/** Aplica a mudança a um registo (sem sub vazia). */
const applyPlace = (r, ch) => {
  const x = { ...r, ...ch };
  if (!x.sub) delete x.sub;
  return x;
};

/* ----------------------- Passo 2: as categorias aprovadas ----------------------- */
function toV2(data, ops) {
  const lines = new Map();
  const moved = (r, x) => {
    const from = r.category + (r.sub ? ` › ${r.sub}` : ''), to = x.category + (x.sub ? ` › ${x.sub}` : '');
    if (from === to) return;
    const k = from + '→' + to;
    const g = lines.get(k) || { from, to, count: 0, desc: r.description || '', same: true };
    g.count++;
    if ((r.description || '') !== g.desc) g.same = false;
    lines.set(k, g);
  };
  // 1. Movimentos e recorrentes de despesa.
  ['transactions', 'recurring'].forEach((store) => {
    data[store] = data[store].map((r) => {
      if (r.type !== 'expense' || !r.category) return r;
      const ch = placeExpense(r);
      if (!Object.keys(ch).length) return r;
      const x = applyPlace(r, ch);
      if (store === 'transactions') moved(r, x);
      ops.push(['put', store, x]);
      return x;
    });
  });

  // 2. As categorias: a lista aprovada primeiro (ids fixos, pela ordem), depois as tuas que não estão no mapa.
  const old = data.categories;
  const used = (type) => {
    const subs = new Map(); // categoria nova → subcategorias usadas que não são da lista aprovada
    ['transactions', 'recurring'].forEach((s) => data[s].forEach((r) => {
      if (r.type !== type || !r.sub) return;
      const set = subs.get(r.category) || new Set();
      set.add(r.sub);
      subs.set(r.category, set);
    }));
    return subs;
  };
  const next = [];
  const gone = new Set();
  ['expense', 'income'].forEach((type) => {
    const usedSubs = used(type);
    const mine = old.filter((c) => c.type === type);
    // Para onde vai cada categoria tua (a mesma, se não estiver no mapa nem na lista).
    const target = (c) => (type === 'expense' && MOVE[n(c.name)] ? MOVE[n(c.name)].to : (taxoCat(type, c.name) || {}).name || null);
    TAXO[type].forEach((def, i) => {
      const same = mine.find((c) => n(c.name) === n(def.name));
      const from = mine.filter((c) => target(c) === def.name);
      const extra = [];
      // As tuas subcategorias continuam (menos as que passaram a ter outro nome), e as que algum movimento usa.
      from.forEach((c) => (c.subs || []).forEach((s) => {
        const r = placeExpense({ category: c.name, sub: s, type });
        const lands = r.category || c.name;
        const sub = 'sub' in r ? r.sub : s;
        if (lands === def.name && sub && !def.subs.includes(sub) && !extra.includes(sub)) extra.push(sub);
      }));
      (usedSubs.get(def.name) || new Set()).forEach((s) => { if (!def.subs.includes(s) && !extra.includes(s)) extra.push(s); });
      const look = same && same.icon && same.icon !== 'tag' ? { color: same.color || def.color, icon: same.icon } : { color: same ? same.color || def.color : def.color, icon: def.icon };
      const id = `nb2${type[0]}${pad(i)}`;
      const rec = { ...(same || {}), id, name: def.name, type, ...look };
      if (type === 'expense') rec.subs = [...def.subs, ...extra]; else delete rec.subs;
      next.push(rec);
      from.forEach((c) => { if (c.id !== id) gone.add(c.id); });
    });
    mine.forEach((c) => { if (!target(c)) next.push(c); });
  });
  const before = new Map(old.map((c) => [c.id, c]));
  next.forEach((c) => { if (JSON.stringify(before.get(c.id)) !== JSON.stringify(c)) ops.push(['put', 'categories', c]); });
  gone.forEach((id) => { if (!next.some((c) => c.id === id)) ops.push(['delete', 'categories', id]); });
  data.categories = next;

  // 3. Limites de orçamento: o da categoria antiga passa à nova (ao juntar duas, somam-se).
  data.budgetPlans = data.budgetPlans.map((p) => {
    if (!p.limits) return p;
    const limits = {};
    let changed = false;
    Object.entries(p.limits).forEach(([name, v]) => {
      const rule = MOVE[n(name)];
      const to = rule ? rule.to : (taxoCat('expense', name) || {}).name || name;
      if (to !== name) changed = true;
      limits[to] = (limits[to] || 0) + v;
    });
    if (!changed) return p;
    const x = { ...p, limits };
    ops.push(['put', 'budgetPlans', x]);
    return x;
  });

  // 4. O aviso para o Início (só se algum movimento mudou de sítio).
  const list = [...lines.values()].sort((a, b) => b.count - a.count).map(({ from, to, count, desc, same }) => ({ from, to, count, desc: same ? desc : '' }));
  if (list.length) {
    const note = { key: 'catNotice', lines: list, at: new Date().toISOString() };
    data.settings = [...data.settings.filter((s) => s.key !== 'catNotice'), note];
    ops.push(['put', 'settings', note]);
  }
}

/** Versão 3: as etiquetas vão para a nota (e o campo sai). */
function toV3(data, ops) {
  ['transactions', 'recurring'].forEach((store) => {
    data[store] = data[store].map((r) => {
      if (!r || !('tags' in r)) return r;
      const tags = Array.isArray(r.tags) ? r.tags.filter((t) => typeof t === 'string' && t.trim()) : [];
      const out = { ...r };
      delete out.tags;
      const note = [String(r.note || '').trim(), tags.map((t) => '#' + t.trim()).join(' ')].filter(Boolean).join(' · ');
      if (note) out.note = note;
      ops.push(['put', store, out]);
      return out;
    });
  });
}

const STEPS = { 2: toV2, 3: toV3 };

/**
 * Leva os dados à versão atual. `data`: { transactions: [...], categories: [...], settings: [...], … }
 * (tabelas em falta contam como vazias). Devolve { data, ops, changed }.
 */
export function migrate(input) {
  const data = { ...input };
  ['transactions', 'recurring', 'categories', 'budgetPlans', 'settings'].forEach((k) => { data[k] = Array.isArray(data[k]) ? data[k] : []; });
  const mark = data.settings.find((s) => s.key === 'schema');
  const from = mark && Number(mark.v) > 0 ? Number(mark.v) : 1;
  const ops = [];
  if (from >= SCHEMA) return { data, ops, changed: false };
  for (let v = from + 1; v <= SCHEMA; v++) if (STEPS[v]) STEPS[v](data, ops);
  const schema = { key: 'schema', v: SCHEMA };
  data.settings = [...data.settings.filter((s) => s.key !== 'schema'), schema];
  ops.push(['put', 'settings', schema]);
  return { data, ops, changed: true };
}
