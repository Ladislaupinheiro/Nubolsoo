/* =========================================================
   core/banks.js — Os bancos que o app conhece, com o logótipo.
   Uma conta é de um banco pela escolha ao criá-la (`bank`) ou, sem escolha, pelo nome ("BAI", "Bic - poupança").
   `bank: ''` quer dizer "nenhum banco": o nome deixa de contar.
   ========================================================= */

export const BANKS = [
  { key: 'bai', name: 'BAI', logo: 'icons/banks/bai.png', match: /\bbai\b/ },
  { key: 'bic', name: 'BIC', logo: 'icons/banks/bic.png', match: /\bbic\b/ }
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** O banco de uma conta (ou null). */
export function bankOf(acc) {
  if (!acc) return null;
  if (typeof acc.bank === 'string') return BANKS.find((b) => b.key === acc.bank) || null;
  const n = norm(acc.name);
  return BANKS.find((b) => b.match.test(n)) || null;
}
