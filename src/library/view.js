import { files, libView, searchQuery, sortMode } from "../core/state.js";
import { byName, currentParentId } from "./folders.js";

// how far a book has been read, and the two shelves that follow from it
export const DONE_AT = 0.995;
export const bookPct = (f)=> (f && f.progress && typeof f.progress.pct === "number") ? f.progress.pct : 0;
export const isDone = (f)=> bookPct(f) >= DONE_AT;
export const isReading = (f)=>{ const p = bookPct(f); return p > 0 && p < DONE_AT; };

const ORDER = {
  recent: (a, b)=> (b.updatedTs || 0) - (a.updatedTs || 0),
  name: (a, b)=> byName(a.title || "", b.title || ""),
  added: (a, b)=> (b.createdTs || b.updatedTs || 0) - (a.createdTs || a.updatedTs || 0),
  progress: (a, b)=> bookPct(b) - bookPct(a),
};
// the books being read, the last one first
export const readingNow = ()=> files.filter(isReading).sort(ORDER.recent);
// the one 최근 읽은 순 puts first, without sorting them all
export const latest = ()=> files.reduce((a, b)=> (b.updatedTs || 0) > (a.updatedTs || 0) ? b : a);

/* ---------------- what is on the shelf ---------------- */
const SHELVES = { all: ()=> true, reading: isReading, done: isDone, uncategorized: (f)=> !f.folderId };
function visibleFiles(){
  const q = searchQuery.trim().toLowerCase(), at = currentParentId();
  const shown = q ? (f)=> String(f.title || "").toLowerCase().includes(q) : SHELVES[libView] || ((f)=> (f.folderId || null) === at);
  return files.filter(shown).sort(ORDER[sortMode] || ORDER.recent);
}
// several parts of the shelf want the same list: sorted and filtered once
let visibleCache = null;
export function invalidateVisible(){ visibleCache = null; }
export function visibleFilesCached(){
  if(!visibleCache) visibleCache = visibleFiles();
  return visibleCache;
}
