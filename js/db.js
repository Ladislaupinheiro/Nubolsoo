/* =========================================================
   db.js — camada de persistência (IndexedDB)
   Sem dependências externas. API baseada em Promises.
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

let _dbPromise = null;

function openDB() {
  if (_dbPromise) return _dbPromise;
  _dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      Object.entries(STORES).forEach(([name, keyPath]) => {
        if (!db.objectStoreNames.contains(name)) {
          db.createObjectStore(name, { keyPath });
        }
      });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return _dbPromise;
}

function tx(storeName, mode = 'readonly') {
  return openDB().then((db) => db.transaction(storeName, mode).objectStore(storeName));
}

function reqToPromise(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

/** Espera que a transação inteira fique gravada (ou falhe inteira). */
function txDone(t) {
  return new Promise((resolve, reject) => {
    t.oncomplete = () => resolve();
    t.onerror = t.onabort = () => reject(t.error);
  });
}

const DB = {
  async getAll(storeName) {
    const store = await tx(storeName, 'readonly');
    return reqToPromise(store.getAll());
  },
  async get(storeName, key) {
    const store = await tx(storeName, 'readonly');
    return reqToPromise(store.get(key));
  },
  async put(storeName, value) {
    const store = await tx(storeName, 'readwrite');
    return reqToPromise(store.put(value));
  },
  async delete(storeName, key) {
    const store = await tx(storeName, 'readwrite');
    return reqToPromise(store.delete(key));
  },
  /**
   * Põe `items` só se a tabela estiver vazia e devolve o que lá fica. Ver e gravar são a mesma transação: com o app
   * aberto duas vezes, ou recarregado a meio, os dados iniciais nunca ficam repetidos nem incompletos.
   */
  async seed(storeName, items) {
    const store = await tx(storeName, 'readwrite');
    if (!(await reqToPromise(store.count()))) items.forEach((x) => store.put(x));
    return reqToPromise(store.getAll());
  },
  /** Apaga tudo, de uma vez. */
  async clearAll() {
    const t = (await openDB()).transaction(Object.keys(STORES), 'readwrite');
    Object.keys(STORES).forEach((name) => t.objectStore(name).clear());
    return txDone(t);
  },
  uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  },
  async exportAll() {
    const out = {};
    for (const name of Object.keys(STORES)) {
      out[name] = await DB.getAll(name);
    }
    return out;
  },
  async importAll(data) {
    // Numa só transação: se a cópia tiver um registo inválido, fica tudo como estava.
    const names = Object.keys(STORES).filter((name) => Array.isArray(data[name]));
    const t = (await openDB()).transaction(names, 'readwrite');
    const done = txDone(t);
    try {
      names.forEach((name) => { t.objectStore(name).clear(); data[name].forEach((item) => t.objectStore(name).put(item)); });
    } catch (err) { t.abort(); await done.catch(() => {}); throw err; }
    return done;
  }
};

window.DB = DB;
