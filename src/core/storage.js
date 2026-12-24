import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";

/* ---------------- storage: IndexedDB-backed key/value store ----------------
   The shelf (app:files, app:folders, app:prefs) and each book's text,
   pictures, pen strokes and highlights, by its id. */
const DB_NAME = "seojae-db";
const DB_VERSION = 1;
const STORE = "kv";
let dbPromise = null;
function openDB(){
  if(dbPromise) return dbPromise;
  const opening = new Promise((resolve, reject)=>{
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = ()=>{
      if(!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = ()=> resolve(req.result);
    req.onerror = ()=> reject(req.error);
  });
  // It may not open this once, and the browser may drop it while the app is
  // in the background: either way the next use opens another.
  const lost = ()=>{ if(dbPromise === opening) dbPromise = null; };
  opening.then(db=>{ db.onclose = lost; }, lost);
  return (dbPromise = opening);
}
// Runs something on the connection, and once more on a new one if that turns
// out to be gone.
async function onDB(run){
  const used = openDB(), db = await used;
  try{ return await run(db); }
  catch(e){
    if(!e || !/^(InvalidState|Unknown)Error$/.test(e.name)) throw e;
    if(dbPromise === used) dbPromise = null;
    return run(await openDB());
  }
}
function idbRead(op){
  return onDB(db => new Promise((resolve, reject)=>{
    const req = op(db.transaction(STORE, "readonly").objectStore(STORE));
    req.onsuccess = ()=> resolve(req.result);
    req.onerror = ()=> reject(req.error);
  }));
}
// Whatever goes wrong in a write ends as an abort, and only there is it known
// what it was: a full disk can fail it as it commits, with no error before,
// and what else was in it says no more than that it was given up. Listening
// for errors alone left that promise pending for good: a sync stuck "in
// progress" for the rest of the session, and every later one behind it.
function idbWrite(op){
  return onDB(db => new Promise((resolve, reject)=>{
    const tx = db.transaction(STORE, "readwrite");
    op(tx.objectStore(STORE));
    // Nothing more goes into it. Left to end by itself, it waits for the page
    // to hear that the write went in — which a page being closed never does.
    if(tx.commit) tx.commit();
    tx.oncomplete = ()=> resolve();
    tx.onabort = ()=> reject(tx.error || new DOMException("transaction aborted", "AbortError"));
  }));
}
// Every write swallowed its error, so a full quota — very reachable once
// books carry images — or storage blocked in a private window produced an
// upload or an edit that looked saved and was simply gone on the next
// reload. Say it plainly: for what was just made every time (aloud), for the
// rest, which is saved all along, once in a while.
let warnedAt = 0;
function storageFailed(e, aloud){
  console.warn("storage write failed", e);
  if(!aloud && Date.now() - warnedAt < 60000) return;
  warnedAt = Date.now();
  const name = (e && e.name) || "";
  const full = name === "QuotaExceededError" || /quota|exceed/i.test(String((e && e.message) || ""));
  toast(full ? tr("store.full")
             : tr("store.none"));
}
/* Lists of marks on their way into the store. One there is no room for stays
   here, is read from here, and goes along with every later write of the shelf
   until it is in: its clock has moved on with the shelf's record, which must
   not come to speak of marks that aren't stored (see persistFiles). */
export const inHand = new Map();
export const S = {
  // what is kept under a key; the fallback where nothing is, or where the
  // store can't be read
  async get(key, fallback = null){ try{ return await S.read(key, fallback); }catch(e){ return fallback; } },
  // The same, but throws when the store can't be read. For what is written
  // back, or sent to the other devices, as it was read: taken for "nothing
  // there", it would erase what is.
  async read(key, fallback = null){
    if(inHand.has(key)) return inHand.get(key);
    const v = await idbRead(store => store.get(key));
    return v === undefined ? fallback : v;
  },
  // { key: value } stored and keys taken out, all of it or none. One that
  // fails is reported, and thrown: a download that could not be stored must
  // not count as received.
  async putAll(vals, gone = [], aloud){
    const keys = [...Object.keys(vals), ...gone], was = keys.map(k => inHand.get(k));
    try{
      await idbWrite(store =>{
        for(const k of Object.keys(vals)) store.put(vals[k], k);
        for(const k of gone) store.delete(k);
      });
    }catch(e){ storageFailed(e, aloud); throw e; }
    keys.forEach((k, i)=>{ if(inHand.get(k) === was[i]) inHand.delete(k); });
  },
  put(key, val){ return S.putAll({ [key]: val }); },
  // reported, and carried on with
  async set(key, val){ try{ await S.put(key, val); }catch(e){} },
  async del(...keys){
    for(const k of keys) inHand.delete(k);
    if(keys.length) try{ await idbWrite(store => keys.forEach(k => store.delete(k))); }catch(e){}
  },
  // keys/has answer null when the store can't be read, so a caller can
  // tell "not there" from "couldn't look"
  async keys(prefix){ try{ return await idbRead(store => store.getAllKeys(IDBKeyRange.bound(prefix, prefix + "\uffff"))); }catch(e){ return null; } },
  async has(key){ try{ return (await idbRead(store => store.count(key))) > 0; }catch(e){ return null; } },
};
