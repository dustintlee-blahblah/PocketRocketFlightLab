/**
 * Saved settings and designs: a small wrapper around localStorage that stores JSON and never throws (private windows,
 * full storage), and a second copy of what was written last.
 *
 * The second copy: a browser writes localStorage to the disk only now and then when it changes often, so an app closed
 * by force (or by the phone, short of memory) can lose the last minutes. Every change is also written to IndexedDB, about
 * half a second later, with a number that goes up by each change; the last number is kept in localStorage too. When the
 * app opens and the second copy has later numbers than localStorage, those changes were lost: they are put back and the
 * page starts again (restoreLost).
 */
const SEQ = "rfs-seq",
  TRIED = "rfs-restored";
let db = null,
  seq = 0,
  timer = 0;
let checked = Promise.resolve();
const waiting = new Map();
/**
 * Opens (once) the second copy's database.
 * @returns {Promise<IDBDatabase>}
 */
function openDb() {
  if (!db)
    db = new Promise((res, rej) => {
      const r = indexedDB.open("rfs-copy", 1);
      r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "k" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  return db;
}
/**
 * One transaction on the second copy.
 * @param {IDBTransactionMode} mode
 * @param {function(IDBObjectStore):IDBRequest|void} fn
 * @returns {Promise<*>} the request's result
 */
async function onItems(mode, fn) {
  const d = await openDb();
  return new Promise((res, rej) => {
    const t = d.transaction("items", mode),
      q = fn(t.objectStore("items"));
    t.oncomplete = () => res(q ? q.result : undefined);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
/**
 * Writes the waiting changes to the second copy.
 */
async function copyNow() {
  await checked; // what the last visit left there is read first
  clearTimeout(timer);
  timer = 0;
  const now = [...waiting].map(([k, x]) => ({ k, ...x }));
  waiting.clear();
  if (now.length)
    onItems("readwrite", (st) => {
      for (const x of now) st.put(x);
    }).catch(() => {});
}
/**
 * Saves text under a key in localStorage (null takes it away) and in the second copy.
 * @param {string} k
 * @param {string|null} v
 * @throws if localStorage is full or not available: nothing is changed then
 */
export function keepItem(k, v) {
  if (localStorage.getItem(k) === v) return;
  if (v == null) localStorage.removeItem(k);
  else localStorage.setItem(k, v);
  try {
    seq = Math.max(seq, +localStorage.getItem(SEQ) || 0) + 1;
    localStorage.setItem(SEQ, String(seq));
  } catch (e) {
    return;
  }
  waiting.set(k, { v, seq });
  if (!timer) timer = setTimeout(copyNow, 500);
}
/**
 * Puts back changes that localStorage lost when the app was closed by force, and starts the page again if there were any.
 */
async function restoreLost() {
  try {
    const at = +localStorage.getItem(SEQ) || 0;
    if (!at) {
      // a first start, or storage that was cleared on purpose: nothing comes back
      await onItems("readwrite", (st) => void st.clear());
      return;
    }
    const late = (await onItems("readonly", (st) => st.getAll())).filter((x) => x.seq > at);
    // once for each number, in case a change can't be put back
    if (!late.length || sessionStorage.getItem(TRIED) === String(at)) return;
    sessionStorage.setItem(TRIED, String(at));
    late.sort((a, b) => a.seq - b.seq);
    for (const x of late) x.v == null ? localStorage.removeItem(x.k) : localStorage.setItem(x.k, x.v);
    localStorage.setItem(SEQ, String(late[late.length - 1].seq));
    sessionStorage.removeItem("rfs-active");
    location.reload();
  } catch (e) {}
}
/**
 * Keeps something too big for localStorage (a large design file).
 * @param {string} k
 * @param {object} v
 * @returns {Promise<void>}
 */
export const bigPut = (k, v) => onItems("readwrite", (st) => void st.put({ k: "big:" + k, v, seq: 0 }));
/**
 * What bigPut kept, or null.
 * @param {string} k
 * @returns {Promise<object|null>}
 */
export const bigGet = async (k) => {
  try {
    const x = await onItems("readonly", (st) => st.get("big:" + k));
    return x ? x.v : null;
  } catch (e) {
    return null;
  }
};
/* ---------- storage helpers ---------- */
/**
 * Reads and writes JSON values in localStorage. get(key, fallback) returns the fallback when nothing is saved or
 * the value can't be read; set(key, value) silently does nothing when storage is unavailable.
 */
export const store = {
  get(k, d) {
    try {
      const v = localStorage.getItem(k);
      return v ? JSON.parse(v) : d;
    } catch (e) {
      return d;
    }
  },
  set(k, v) {
    try {
      keepItem(k, JSON.stringify(v));
    } catch (e) {}
  },
};
/**
 * Start-up: what this module does when the app opens (called once, in order, from main.js).
 */
export function start() {
  checked = restoreLost();
  // leaving the app: what is waiting is written at once
  document.addEventListener("visibilitychange", () => document.hidden && copyNow());
  window.addEventListener("pagehide", copyNow);
}
