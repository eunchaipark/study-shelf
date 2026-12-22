/* ---------------- a chapter's marks in storage ----------------
   Highlights ("hl") and handwriting ("ink") are each kept as one list per
   chapter, under a clock saying which version of the list it is. The list
   is always saved whole, so what a change is made on has to be the list
   that is stored: a sync may have brought another device's marks in since
   it was read, and saving the older one over them would erase them. Whoever
   holds a list therefore holds its clock too, and reads again when the
   record's has moved on. */
import { readerScreenVisible } from "../app/screens.js";
import { later } from "../core/clock.js";
import { persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { refreshInk } from "../ink/ink.js";
import { inkTsMap } from "../sync/merge.js";
import { hlTsMap, refreshHighlights } from "./highlights.js";
import { activeFile } from "./reader.js";
import { toast } from "../ui/toast.js";

const clocks = (kind, f)=> kind === "hl" ? hlTsMap(f) : inkTsMap(f);
export const markClock = (kind, f, idx)=> clocks(kind, f)[idx] || 0;
const keyOf = (kind, f, idx)=> kind + ":" + f.id + ":" + idx;

// The list and its clock, belonging together: read again if the clock moved
// meanwhile. A change saved in the same moment this answers loses nothing.
// Throws if the store can't be read: taken for an empty list, the next change
// would be saved as the only one there is.
export async function readMarks(kind, f, idx){
  for(;;){
    const at = markClock(kind, f, idx);
    const list = await S.read(keyOf(kind, f, idx), []);
    if(markClock(kind, f, idx) === at) return { list: Array.isArray(list) ? list : [], at };
  }
}

export function notKept(e){ console.warn("marks not read", e); toast("저장하지 못했어요. 앱을 다시 열어 주세요"); }

// Marks sync on a slower lane than a book edit. Each stroke ending began
// a full upload of the chapter's ink a second and a half later, so steady
// writing meant a Firestore round trip about every two seconds. Leaving
// the reader or the app sends them at once.
export const MARKS_SYNC_DELAY = 10000;
// The book, the chapter and the list are the caller's, not whatever is open
// by the time the write is done. The clock moves at once, before the write:
// a download of this chapter that checks in between knows it has been
// overtaken.
export function writeMarks(kind, f, idx, list){
  const held = new Set(f[kind + "Chapters"] || []);
  if(list.length) held.add(idx); else held.delete(idx);
  f[kind + "Chapters"] = [...held].sort((a, b)=> a - b);
  const map = Object.assign({}, clocks(kind, f)), at = later(map[idx]);
  map[idx] = at;
  f[kind + "Ts"] = map;
  const done = S.setJSON(keyOf(kind, f, idx), list).then(()=> persistFiles(MARKS_SYNC_DELAY));
  return { at, done };
}

// Marks may have come in from another device: whatever is on the page and
// behind its record is read again.
export async function refreshMarks(){
  if(!activeFile || !readerScreenVisible()) return;     // opening the book reads them fresh
  await refreshHighlights();
  await refreshInk();
}
