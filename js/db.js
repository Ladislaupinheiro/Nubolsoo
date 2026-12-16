/* =========================================================
   db.js — camada de persistência (IndexedDB)
   Sem dependências externas. API baseada em Promises.
   Duas garantias:
     • uma gravação só termina quando está mesmo no disco (a transação fechou), nunca antes;
     • se o sistema cortar a ligação (o iOS fá-lo com o app em segundo plano), abre-se outra e repete-se a operação.
   ========================================================= */
const DB_NAME = 'financas-db';
const DB_VERSION = 10;

const STORES = {
  transactions: 'id',
  budgetPlans: 'month',
  categories: 'id',
  people: 'id',
  kilapes: 'id',
  goals: 'id',
  savings: 'id',
  savingMoves: 'id',
  accounts: 'id',
  transfers: 'id',
  recurring: 'id',
  settings: 'key'
};
const ALL = Object.keys(STORES);
// O iOS pode deixar a abertura ou uma gravação penduradas para sempre: mais vale falhar e poder tentar outra vez.
const OPEN_TIMEOUT = 8000, RUN_TIMEOUT = 10000;

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  const p = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    const late = setTimeout(() => reject(new Error('A base de dados não abriu a tempo')), OPEN_TIMEOUT);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      Object.entries(STORES).forEach(([name, keyPath]) => {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath });
        }
      });
    };
    req.onsuccess = () => {
      clearTimeout(late);
      const db = req.result;
      db.onclose = () => forget(p);                             // o sistema cortou a ligação
      db.onversionchange = () => { db.close(); forget(p); };    // outra janela tem uma versão mais nova
      resolve(db);
    };
    req.onerror = () => { clearTimeout(late); reject(req.error); };
  });
  _dbPromise = p;
  p.catch(() => forget(p)); // uma abertura falhada nunca fica guardada
  return p;
}
function forget(p) { if (_dbPromise === p) _dbPromise = null; }

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Espera que a transação inteira fique gravada (ou falhe inteira). */
function txDone(t) {
  return new Promise((resolve, reject) => {
    const late = setTimeout(() => reject(new Error('A gravação não acabou a tempo')), RUN_TIMEOUT);
    t.oncomplete = () => { clearTimeout(late); resolve(); };
    t.onabort = () => { clearTimeout(late); reject(t.error || new DOMException('Ligação perdida', 'AbortError')); };
  });
}

/** Erros dos próprios dados: repetir dava o mesmo. Todos os outros são da ligação, e vale a pena abrir outra. */
const DATA_ERRORS = ['DataError', 'DataCloneError', 'ConstraintError', 'QuotaExceededError', 'NotFoundError', 'TypeError'];

/**
 * Corre `work(store)` numa só transação (`store(nome)` dá a tabela) e só devolve o resultado depois de ela fechar.
 * Se a ligação tiver caído, abre outra e repete: todas as operações daqui dão o mesmo resultado se correrem duas vezes.
 */
async function run(stores, mode, work) {
  for (let tries = 1; ; tries++) {
    let opened = null;
    try {
      opened = openDB();
      const t = (await opened).transaction(stores, mode);
      const done = txDone(t);
      done.catch(() => {});
      let out;
      try { out = work((name) => t.objectStore(name)); } catch (err) { try { t.abort(); } catch (e) { /* já fechada */ } throw err; }
      [out] = await Promise.all([out, done]);
      if (mode === 'readwrite') DB.writes += 1;
      return out;
    } catch (err) {
      if (tries >= 3 || DATA_ERRORS.includes(err && err.name)) { if (err) err.fromDB = true; throw err; }
      forget(opened);
      await new Promise((r) => setTimeout(r, 60 * tries));
    }
  }
}

const DB = {
  /** Quantas gravações já ficaram feitas: quem apanha um erro sabe se foi antes ou depois de gravar (ver ui/form.js). */
  writes: 0,
  getAll(storeName) { return run([storeName], 'readonly', (s) => reqToPromise(s(storeName).getAll())); },
  get(storeName, key) { return run([storeName], 'readonly', (s) => reqToPromise(s(storeName).get(key))); },
  put(storeName, value) { return DB.batch([['put', storeName, value]]); },
  delete(storeName, key) { return DB.batch([['delete', storeName, key]]); },
  /**
   * Várias gravações de uma vez: ou ficam todas, ou nenhuma. `ops` = [['put', tabela, registo], ['delete', tabela, chave], …].
   * Tudo o que pertence ao mesmo gesto passa por aqui (ex.: o perdão e o apoio que ele cria).
   */
  async batch(ops) {
    if (!ops.length) return;
    await run([...new Set(ops.map((o) => o[1]))], 'readwrite', (s) => { ops.forEach(([op, name, x]) => { s(name)[op](x); }); });
  },
  /**
   * Põe `items` só se a tabela estiver vazia e devolve o que lá fica. Ver e gravar são a mesma transação: com o app
   * aberto duas vezes, ou recarregado a meio, os dados iniciais nunca ficam repetidos nem incompletos.
   */
  seed(storeName, items) {
    return run([storeName], 'readwrite', async (s) => {
      if (!(await reqToPromise(s(storeName).count()))) items.forEach((x) => s(storeName).put(x));
      return reqToPromise(s(storeName).getAll());
    });
  },
  /** Apaga tudo, de uma vez. */
  clearAll() { return run(ALL, 'readwrite', (s) => { ALL.forEach((name) => { s(name).clear(); }); }); },
  uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  },
  /** Todas as tabelas, lidas no mesmo instante. */
  exportAll() {
    return run(ALL, 'readonly', async (s) => Object.fromEntries(await Promise.all(ALL.map(async (name) => [name, await reqToPromise(s(name).getAll())]))));
  },
  /** Troca tudo o que está guardado por `data` (uma tabela em falta fica vazia). Se algo falhar, fica tudo como estava. */
  importAll(data) {
    return run(ALL, 'readwrite', (s) => { ALL.forEach((name) => { s(name).clear(); (data[name] || []).forEach((item) => { s(name).put(item); }); }); });
  }
};

window.DB = DB;
