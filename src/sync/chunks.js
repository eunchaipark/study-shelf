import { tr } from "../lang/index.js";
import { fb } from "./state.js";

/* ---- oversized payloads: split one string across numbered documents ----
   The base doc holds part 0 plus the part count; parts 1..n-1 live at
   "{id}__{n}". Tail parts are written before the base doc, so a reader
   trusting the base doc's count never chases a part that isn't there.
   They are written over the last version's, though: read half-way through,
   two versions came out as one. So each part says which it is of (v). */
const CHUNK_BYTES = 700000; // well under Firestore's 1 MiB document ceiling
const utf8Len = (s)=> new TextEncoder().encode(s).length;
export const lastChunkCount = new Map(); // "coll/id" -> parts written, to spot a shrink
// "coll/id" -> { v, at }: since when parts of a newer version stand beside this one
const halfWay = new Map(), GIVEN_UP = 120000;
function splitForFirestore(str){
  const total = utf8Len(str);
  if(total <= CHUNK_BYTES) return [str];
  // bytes-per-char is uniform enough within a single payload to size the
  // slices from the measured ratio; the surrogate check keeps a slice
  // from cutting an emoji or CJK-extension pair in half.
  const perChunk = Math.max(2, Math.floor(str.length * CHUNK_BYTES / total));
  const parts = [];
  let i = 0;
  while(i < str.length){
    let end = Math.min(str.length, i + perChunk);
    if(end < str.length){
      const code = str.charCodeAt(end-1);
      if(code >= 0xD800 && code <= 0xDBFF) end--;
    }
    if(end <= i) end = Math.min(str.length, i + perChunk);
    parts.push(str.slice(i, end));
    i = end;
  }
  return parts;
}
export async function writeChunked(uid, coll, id, payload, meta){
  const { doc, setDoc, deleteDoc } = fb.fsMod;
  const parts = splitForFirestore(payload);
  for(let i=1;i<parts.length;i++){
    await setDoc(doc(fb.db, "users", uid, coll, id+"__"+i), { c: parts[i], ...(meta && meta.updatedAt && { v: meta.updatedAt }) });
  }
  await setDoc(doc(fb.db, "users", uid, coll, id), Object.assign({ c: parts[0], chunks: parts.length }, meta||{}));
  // A payload that shrank leaves orphaned tail parts behind. They are
  // never read again (the base doc's count bounds the read), so this is
  // housekeeping, not correctness — only worth spending writes on when we
  // know the document really did have more parts before.
  const key = coll+"/"+id;
  const prev = lastChunkCount.get(key) || 0;
  for(let i=parts.length;i<prev;i++){
    try{ await deleteDoc(doc(fb.db, "users", uid, coll, id+"__"+i)); }catch(e){}
  }
  lastChunkCount.set(key, parts.length);
}
// short for a long string, to tell it from another by
export function hashOf(s){
  let h = 0x811c9dc5;
  for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}
/* A payload in place of the one that is there, which is looked at first:
   judge(d) is told what the base doc holds (null for nothing), and answers
   with what is to be written on the new one, or says why not (a string).
   Looked at and written in one step: what another device puts there in
   between can't be written over unseen; it is asked again then. Answers with
   the string, or null.
   A long payload is all in the parts behind the base doc: looking would mean
   fetching it every time. */
const AT_ONCE = 12;           // parts that go in one request: Firestore takes 10 MiB
const LONG = 40000;
export async function replaceChunked(uid, coll, id, payload, judge){
  const { doc, getDoc, runTransaction } = fb.fsMod;
  const parts = splitForFirestore(payload), part = (i)=> doc(fb.db, "users", uid, coll, i ? id+"__"+i : id);
  const look = async (snap)=>{ const d = snap.exists() ? snap.data() : null; return [d, await judge(d)]; };
  if(parts.length > AT_ONCE){
    const [, meta] = await look(await getDoc(part(0)));
    if(typeof meta === "string") return meta;
    await writeChunked(uid, coll, id, payload, meta);
    return null;
  }
  if(payload.length > LONG) parts.unshift("");
  return runTransaction(fb.db, async (tx)=>{
    const [d, meta] = await look(await tx.get(part(0)));
    if(typeof meta === "string") return meta;
    parts.forEach((c, i)=> tx.set(part(i), i ? { c, v: meta.updatedAt } : { c, chunks: parts.length, ...meta }));
    for(let i = parts.length; i < ((d && d.chunks) || 1); i++) tx.delete(part(i));
    return null;
  });
}
// "The cloud cannot serve this" — as opposed to a network failure. The
// library advertised something that isn't there (or isn't all there), so
// the honest thing to publish is that the cloud holds nothing, which is
// what gets the device that does hold it to upload it again.
export function cloudMissing(msg){
  const err = new Error(msg);
  err.cloudMissing = true;
  return err;
}
// null when there is nothing; throws while a new version is on its way up
export async function readChunked(uid, coll, id, tries = 3){
  const { doc, getDoc } = fb.fsMod, base = doc(fb.db, "users", uid, coll, id), key = coll+"/"+id;
  const snap = await getDoc(base);
  if(!snap.exists()) return null;
  const d = snap.data();
  // documents written before chunking existed stored the body under its
  // own field name and were never split
  if(typeof d.c !== "string"){
    return { text: typeof d.text === "string" ? d.text : null, meta: d };
  }
  let out = d.c;
  const n = d.chunks || 1;
  for(let i=1;i<n;i++){
    const s = await getDoc(doc(fb.db, "users", uid, coll, id+"__"+i));
    const part = s.exists() ? s.data() : null;
    if(part && (typeof part.v !== "number" || typeof d.updatedAt !== "number" || part.v === d.updatedAt)){ out += part.c; continue; }
    // gone or another's, because a newer version has come in since, or is
    // being sent: then it is all there on the next pass. Unless whoever was
    // sending it stopped half-way; what was there is gone, and is asked for
    // again.
    const now = await getDoc(base), moved = !now.exists() || now.data().updatedAt !== d.updatedAt;
    if(moved && tries > 1) return readChunked(uid, coll, id, tries - 1);
    if(part || moved){
      const seen = halfWay.get(key), since = seen && seen.v === d.updatedAt ? seen.at : Date.now();
      halfWay.set(key, { v: d.updatedAt, at: since });
      if(Date.now() - since < GIVEN_UP) throw Object.assign(new Error(tr("sync.halfWay")), { halfWay: true });
    }
    throw cloudMissing(tr("sync.noPiece", { name: key+"__"+i }));
  }
  halfWay.delete(key);
  lastChunkCount.set(key, n);
  return { text: out, meta: d };
}
export async function deleteChunked(uid, coll, id){
  const { doc, getDoc, deleteDoc } = fb.fsMod;
  let n = 1;
  try{
    const s = await getDoc(doc(fb.db, "users", uid, coll, id));
    if(!s.exists()) return;
    n = s.data().chunks || 1;
  }catch(e){}
  for(let i=n-1;i>=1;i--){ try{ await deleteDoc(doc(fb.db, "users", uid, coll, id+"__"+i)); }catch(e){} }
  await deleteDoc(doc(fb.db, "users", uid, coll, id));
}
