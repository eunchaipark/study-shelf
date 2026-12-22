import { toast } from "../ui/toast.js";

/* ---------------- storage: IndexedDB-backed key/value store ----------------
   Keeps the same logical shape as before (folder metadata, file metadata
   with reading progress, and raw file-content text keyed by id) so the rest
   of the app can keep calling S.getJSON/setJSON/getText/setText/del. */
export const DB_NAME = "seojae-db";
export const DB_VERSION = 1;
export const STORE = "kv";
export let dbPromise = null;
export function openDB(){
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
export function idbGet(key){
  return onDB(db => new Promise((resolve, reject)=>{
    const tx = db.transaction(STORE, "readonly");
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = ()=> resolve(req.result);
    req.onerror = ()=> reject(req.error);
  }));
}
// A full disk can fail a write only when it commits, which arrives as an
// abort and nothing else. Listening for errors alone left that promise
// pending for good: a sync stuck "in progress" for the rest of the
// session, and every later sync queued up behind it.
export function idbWrite(op){
  return onDB(db => new Promise((resolve, reject)=>{
    const tx = db.transaction(STORE, "readwrite");
    const req = op(tx.objectStore(STORE));
    tx.oncomplete = ()=> resolve();
    // the request carries the cause; the transaction's is still empty here
    tx.onerror = ()=> reject((req && req.error) || tx.error);
    tx.onabort = ()=> reject(tx.error || (req && req.error) || new DOMException("transaction aborted", "AbortError"));
  }));
}
export function idbSet(key, value){ return idbWrite(store => store.put(value, key)); }
export function idbDel(key){ return idbWrite(store => store.delete(key)); }
export function idbKeys(prefix){
  return onDB(db => new Promise((resolve, reject)=>{
    const range = prefix ? IDBKeyRange.bound(prefix, prefix + "￿") : undefined;
    const req = db.transaction(STORE, "readonly").objectStore(STORE).getAllKeys(range);
    req.onsuccess = ()=> resolve(req.result || []);
    req.onerror = ()=> reject(req.error);
  }));
}
export function idbCount(key){
  return onDB(db => new Promise((resolve, reject)=>{
    const req = db.transaction(STORE, "readonly").objectStore(STORE).count(key);
    req.onsuccess = ()=> resolve(req.result || 0);
    req.onerror = ()=> reject(req.error);
  }));
}
// Every write swallowed its error, so a full quota — very reachable once
// books carry images — or storage blocked in a private window produced an
// upload or an edit that looked saved and was simply gone on the next
// reload. Say it once, plainly, rather than never.
export let storageWarned = false;
export function storageFailed(e){
  console.warn("storage write failed", e);
  if(storageWarned) return;
  storageWarned = true;
  const name = (e && e.name) || "";
  const full = name === "QuotaExceededError" || /quota|exceed/i.test(String((e && e.message) || ""));
  toast(full ? "기기 저장 공간이 가득 차서 저장하지 못했어요"
             : "이 브라우저에는 저장할 수 없어요 (시크릿 모드인지 확인해주세요)");
}
export const S = {
  async getJSON(key, fallback){
    try{ const v = await idbGet(key); return v===undefined ? fallback : v; }catch(e){ return fallback; }
  },
  // The same, but throws when the store can't be read. For what is written
  // back, or sent to the other devices, as it was read: taken for "nothing
  // there", it would erase what is.
  async read(key, fallback){ const v = await idbGet(key); return v===undefined ? fallback : v; },
  async setJSON(key, val){ try{ await idbSet(key, val); }catch(e){ storageFailed(e); } },
  async getText(key){
    try{ const v = await idbGet(key); return v===undefined ? null : v; }catch(e){ return null; }
  },
  async setText(key, val){ try{ await idbSet(key, val); }catch(e){ storageFailed(e); } },
  async del(key){ try{ await idbDel(key); }catch(e){} },
  // all of them or none, in a single transaction
  async delAll(keys){ if(!keys.length) return; try{ await idbWrite(store => keys.map(k => store.delete(k)).pop()); }catch(e){} },
  // setText/setJSON report a failed write and carry on; put also throws.
  // A download that could not be stored must not count as received.
  async put(key, val){ try{ await idbSet(key, val); }catch(e){ storageFailed(e); throw e; } },
  // keys/has answer null when the store can't be read, so a caller can
  // tell "not there" from "couldn't look"
  async keys(prefix){ try{ return await idbKeys(prefix); }catch(e){ return null; } },
  async has(key){ try{ return (await idbCount(key)) > 0; }catch(e){ return null; } }
};
