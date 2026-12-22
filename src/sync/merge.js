import { settledTitle } from "../core/text.js";
import { lastEditTs } from "./state.js";

// Order-independent serialisation, so "did anything actually change?"
// compares content rather than key or array order.
export function stableStr(v){
  if(Array.isArray(v)) return "["+v.map(stableStr).join(",")+"]";
  if(v && typeof v === "object"){
    return "{"+Object.keys(v).sort().map(k=> JSON.stringify(k)+":"+stableStr(v[k])).join(",")+"}";
  }
  return JSON.stringify(v === undefined ? null : v);
}
export const byId = (a,b)=> String(a.id).localeCompare(String(b.id));
export function librarySig(folders, files){
  return stableStr({ folders: folders.slice().sort(byId), files: files.slice().sort(byId) });
}
// Which chapters hold marks is each device's account of itself, so two
// devices whose lists differ are not disagreeing about the library — and
// counting it, they would rewrite the document at each other forever.
export const DEVICE_FIELDS = ["inkChapters", "hlChapters"];
// A title, likewise, counts as it reads once cleaned: one device cleans a
// title with markup in it at launch without moving its clock (moved, it
// made a delete elsewhere look older than an edit), and the other device's
// raw copy must not count as a disagreement — that was a write loop.
export function publishedSig(folders, files){
  return librarySig(folders, files.map(f=>{
    const o = Object.assign({}, f);
    for(const k of DEVICE_FIELDS) delete o[k];
    if(typeof o.title === "string") o.title = settledTitle(o.title);
    return o;
  }));
}
// A safety net under all of the above. Two clients that disagree about
// anything rewrite the library whenever the other does, and every write
// wakes the other's listener — a loop that would spend the day's write
// quota in hours (a phone still running an older version, left open in
// the background, is enough). Past a burst of writes in a minute,
// publishing waits.
export const publishTimes = [];
export const PUBLISH_BURST = 8;
export function publishAllowed(){
  const now = Date.now();
  while(publishTimes.length && now - publishTimes[0] > 60000) publishTimes.shift();
  return publishTimes.length < PUBLISH_BURST;
}
/* ---- bookmarks ----
   A book's bookmarks ride on its library record, but not on its clock:
   updatedTs moves every time the book is merely read, so a record winning
   whole would let reading on one device wipe a bookmark just made on the
   other. Each bookmark carries its own id and time and the two sides are
   merged one by one, newest of each id winning. Removing one leaves
   { id, ts, del } behind, so the other device's copy can't bring it back.
     { id, ch: chapter, b: block on the page, o: how far into that block,
       t: the block's opening words (shown in the list, and how it is
       found again after an edit moves it), ts }                          */
// cut to a length without leaving half of an emoji at the end
export const clipText = (t, n)=> t.length <= n ? t : t.slice(0, n).replace(/[\uD800-\uDBFF]$/, "");
export const BM_FIELDS = ["id", "ts", "del", "ch", "b", "o", "t"];
export function cleanBookmark(m){
  if(!m || typeof m !== "object" || typeof m.id !== "string" || !m.id || m.id.length > 64) return null;
  const ts = Number(m.ts);
  if(!Number.isFinite(ts) || ts <= 0) return null;
  if(m.del) return { id: m.id, ts, del: true };
  if(!Number.isInteger(m.ch) || m.ch < 0 || !Number.isInteger(m.b) || m.b < 0) return null;
  const o = Number(m.o);
  const out = { id: m.id, ch: m.ch, b: m.b, o: Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 0,
                t: typeof m.t === "string" ? clipText(m.t, 80) : "", ts };
  // A later version may give a bookmark more to say (a note, say). Simple
  // values it adds are carried along untouched: dropped here, this version
  // would publish them away, and that one would put them back, for good.
  for(const k of Object.keys(m)){
    if(BM_FIELDS.includes(k)) continue;
    const v = m[k];
    if(typeof v === "number" ? Number.isFinite(v) : (typeof v === "boolean" || (typeof v === "string" && v.length <= 500))) out[k] = v;
  }
  return out;
}
// the same answer from either side, in either order: ties go to the
// larger of the two as written, and the list comes out sorted by id
export function mergeBookmarks(...lists){
  // The record lives in the library document, the one payload that isn't
  // split into chunks, so removals can't leave their marks there for ever.
  // A removal is let go once it is half a year older than the newest
  // change to the book's bookmarks, or past the 200 newest. Both are read
  // off the list itself, not the clock, so every device lets go of the
  // same ones. (A device offline that long could bring one back — a
  // bookmark, not a book, and the list stays the same on every device.)
  const TOMB_SPAN = 180 * 86400000, TOMB_MAX = 200;
  const by = new Map();
  for(const list of lists){
    if(!Array.isArray(list)) continue;
    for(const raw of list){
      const m = cleanBookmark(raw);
      if(!m) continue;
      const cur = by.get(m.id);
      if(!cur || m.ts > cur.ts || (m.ts === cur.ts && stableStr(m) > stableStr(cur))) by.set(m.id, m);
    }
  }
  let out = [...by.values()];
  const newest = out.reduce((t, m)=> Math.max(t, m.ts), 0);
  const tombs = out.filter(m=> m.del).sort((a, b)=> b.ts - a.ts || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const letGo = new Set(tombs.filter((m, k)=> k >= TOMB_MAX || m.ts < newest - TOMB_SPAN).map(m=> m.id));
  if(letGo.size) out = out.filter(m=> !letGo.has(m.id));
  return out.sort((a, b)=> a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}
// A record with none keeps no field at all. Writing an empty list onto
// every book would make each one differ from what a version without
// bookmarks publishes, and the two would rewrite the library at each other.
export function setBookmarks(f, list){
  if(list.length) f.bookmarks = list; else delete f.bookmarks;
}
export const liveBookmarks = (f)=> mergeBookmarks(f && f.bookmarks).filter(m=> !m.del);
/* ---- per-resource clocks, with fallbacks for pre-split records ---- */
// contentTs 0 is a real reading — "no body here yet" — and is exactly
// what a sync publishes for a book whose upload hasn't happened. Treating
// it like a missing field and falling back to updatedTs made the cloud
// look as if it already had the body, so the upload was never retried
// and other devices got a shelf entry they could not open. Only a record
// from before the field existed falls back.
export function fileContentTs(f){
  if(!f) return 0;
  if(typeof f.contentTs === "number") return f.contentTs;
  return f.updatedTs || 0;
}
export function inkTsMap(f){
  if(f && f.inkTs && typeof f.inkTs === "object") return f.inkTs;
  const m = {};
  for(const idx of ((f && f.inkChapters) || [])) m[idx] = (f && f.updatedTs) || 0;
  return m;
}
// A tombstone stores the record's own timestamp as of the deletion, so
// "has this been edited since it was deleted?" compares two readings of
// one record's clock rather than two devices' wall clocks. Legacy
// tombstones held a bare Date.now(), which this still reads correctly.
export function tombTs(tomb){ return tomb == null ? 0 : (typeof tomb === "number" ? tomb : (tomb.ts || 0)); }
export function tombstoned(tomb, recTs){
  if(tomb == null) return false;
  return (recTs || 0) <= tombTs(tomb);
}
// A file's tombstone outranks it unless the book was edited after it
// was deleted — its text, title, ink or highlights. Tombstones from
// before ink and highlights counted (no v) hold only updatedTs, and are
// read the way they were written.
export function fileTombstoned(tomb, rec){
  if(tomb == null) return false;
  return tombstoned(tomb, tomb.v === 2 ? lastEditTs(rec) : (rec.updatedTs || 0));
}
