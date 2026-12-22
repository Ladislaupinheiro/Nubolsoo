// Corre os testes, vários ao mesmo tempo. Uso: npm test · npm run test:rapido · node tests/run.mjs <parte do nome>…
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT } from './lib/chrome.mjs';

const T = path.join(ROOT, 'tests');
const LIMIT = 4;            // Chromes ao mesmo tempo
const TIMEOUT = 300000;     // um teste preso conta como falha
const args = process.argv.slice(2), quick = args.includes('rapido'), names = args.filter((a) => a !== 'rapido');

/* Os testes que correm mais do que uma vez, com argumentos diferentes. */
const VARIANTS = {
  'browser/explorar.mjs': [['vazio'], ['dados', 'dashboard,transacoes'], ['dados', 'analises,orcamento'], ['dados', 'recorrentes,futuro'], ['dados', 'pessoas,ajustes']],
  'browser/acaso.mjs': [['1'], ['2']],
  'perf/medir.mjs': [['5000', '--limite=80']],
  'integration/falhas.mjs': [['pagina'], ['abrir'], ['usar']],
  'integration/retrato.mjs': [['ecras'], ['folhas'], ['gravar'], ['novo']]
};
const jobs = (quick ? ['static', 'unit', 'integration', 'perf'] : ['static', 'unit', 'integration', 'perf', 'browser'])
  .flatMap((d) => fs.readdirSync(path.join(T, d)).filter((f) => f.endsWith('.mjs')).map((f) => `${d}/${f}`))
  .flatMap((f) => (VARIANTS[f] || [[]]).map((a) => ({ file: f, args: a, name: [f.replace('.mjs', ''), ...a].join(' ') })))
  .filter((j) => !names.length || names.some((n) => j.name.includes(n)))
  .sort((a, b) => (b.name.includes('explorar') || b.name.includes('atualizar')) - (a.name.includes('explorar') || a.name.includes('atualizar')));

const run = (job) => new Promise((done) => {
  const from = Date.now(), p = spawn(process.execPath, [path.join(T, job.file), ...job.args], { cwd: ROOT });
  let out = '';
  p.stdout.on('data', (d) => { out += d; });
  p.stderr.on('data', (d) => { out += d; });
  const late = setTimeout(() => { out += '\nREBENTOU: demorou demais'; p.kill(); }, TIMEOUT);
  p.on('close', (code) => {
    clearTimeout(late);
    const sum = out.match(/^FIM (\d+)\/(\d+)/m), good = code === 0 && !!sum;
    console.log(`${good ? 'ok   ' : 'FALHA'} ${job.name.padEnd(48)} ${sum ? `${sum[1]}/${sum[2]}` : 'não chegou ao fim'}  ${((Date.now() - from) / 1000).toFixed(1)} s`);
    if (!good) console.log(out.split('\n').filter((l) => l && !/^(PASSA|FIM|…)/.test(l)).slice(0, 40).map((l) => '      ' + l.slice(0, 600)).join('\n'));
    done({ good, checks: sum ? Number(sum[2]) : 0 });
  });
});

const from = Date.now(), results = [], queue = [...jobs];
await Promise.all(Array.from({ length: LIMIT }, async () => { while (queue.length) results.push(await run(queue.shift())); }));
const bad = results.filter((r) => !r.good).length;
console.log(`\n${results.length - bad} de ${results.length} testes certos, ${results.reduce((s, r) => s + r.checks, 0)} verificações, ${((Date.now() - from) / 1000).toFixed(0)} s`);
process.exitCode = bad || !results.length ? 1 : 0;
