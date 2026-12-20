/* =========================================================
   core/banks.js — Os bancos que o app conhece, com o logótipo.
   Uma conta é de um banco pela escolha ao criá-la (`bank`) ou, sem escolha, pelo nome ("BAI", "Bic - poupança").
   `bank: ''` quer dizer "nenhum banco": o nome deixa de contar.
   Os logótipos seguem uma só regra: quadrado na cor do banco, símbolo ao centro com o mesmo peso (o CSS arredonda).
   ========================================================= */

export const BANKS = [
  { key: 'bai', name: 'BAI', logo: 'icons/banks/bai.svg', match: /\bbai\b/ },
  { key: 'bfa', name: 'BFA', logo: 'icons/banks/bfa.svg', match: /\bbfa\b|fomento/ },
  { key: 'bic', name: 'BIC', logo: 'icons/banks/bic.svg', match: /\bbic\b/ },
  { key: 'atlantico', name: 'Atlântico', logo: 'icons/banks/atlantico.svg', match: /atlantico|\bbma\b/ },
  { key: 'sol', name: 'Banco Sol', logo: 'icons/banks/sol.svg', match: /\bbanco ?sol\b|\bbancosol\b/ }
];

const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** O banco de uma conta (ou null). */
export function bankOf(acc) {
  if (!acc) return null;
  if (typeof acc.bank === 'string') return BANKS.find((b) => b.key === acc.bank) || null;
  const n = norm(acc.name);
  return BANKS.find((b) => b.match.test(n)) || null;
}
