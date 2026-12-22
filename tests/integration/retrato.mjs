// Nada muda sem se dar por isso: o HTML de cada ecrã e folha e os dados depois de cada gravação, comparados com os que
// foram aceites (só as impressões digitais, em fixtures/retrato.json).
// Uso: node tests/integration/retrato.mjs <ecras|folhas|gravar|novo> [--aceitar]
//   Mudaste algo de propósito? Vê a lista do que mudou e, se é o que querias, npm run retrato aceita-o.
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { ROOT } from '../lib/chrome.mjs';
import { end, log, ok } from '../lib/report.mjs';
import { shoot } from '../lib/retrato.mjs';

const part = process.argv[2], file = `${ROOT}tests/fixtures/retrato-${part}.json`;
const { shots, problems } = await shoot(ROOT, part);
const now = Object.fromEntries(Object.entries(shots).map(([k, v]) => [k, createHash('sha256').update(v).digest('hex').slice(0, 12)]));
ok('sem erros na página', !problems.length, problems.slice(0, 5));
const failed = Object.keys(shots).filter((k) => k.startsWith('ERRO'));
ok('todos os passos chegam ao fim', !failed.length, failed.map((k) => `${k}: ${shots[k]}`));
if (process.argv.includes('--aceitar')) { fs.writeFileSync(file, JSON.stringify(now, null, 1) + '\n'); log(`Aceites ${Object.keys(now).length} retratos de ${part}`); } else {
  const old = JSON.parse(fs.readFileSync(file, 'utf8'));
  const changed = [...new Set([...Object.keys(old), ...Object.keys(now)])].filter((k) => old[k] !== now[k]);
  ok(`${Object.keys(old).length} retratos iguais aos aceites`, !changed.length, changed);
}
end();
process.exit();
