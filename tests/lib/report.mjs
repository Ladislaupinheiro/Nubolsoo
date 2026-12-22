// O resultado de um teste: uma linha por verificação (PASSA/FALHA) e, no fim, "FIM certas/total". Sai com erro se alguma falhar.
let total = 0, bad = 0, ended = false;
export const log = (line) => console.log(line);
export function ok(name, good, detail) {
  total += 1;
  if (!good) bad += 1;
  log((good ? 'PASSA ' : 'FALHA ') + name + (good || detail === undefined ? '' : '  → ' + (typeof detail === 'string' ? detail : JSON.stringify(detail))));
}
/** Fecha a contagem. Um teste que não chega aqui conta como falhado. */
export function end() { ended = true; log(`FIM ${total - bad}/${total}`); process.exitCode = bad || !total ? 1 : 0; }
process.on('unhandledRejection', (e) => { log('REBENTOU ' + ((e && e.stack) || e)); process.exit(1); });
process.on('exit', (code) => { if (!ended && !code) { log('REBENTOU: acabou antes do fim'); process.exitCode = 1; } });
