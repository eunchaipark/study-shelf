/* ---------------- a chapter's marks in storage ----------------
   Highlights ("hl") and handwriting ("ink") are each kept as one list per
   chapter, under a clock saying which version of the list it is. The list
   is always saved whole, so what a change is made on has to be the list
   that is stored: a sync may have brought another device's marks in since
   it was read, and saving the older one over them would erase them. Whoever
   holds a list therefore holds its clock too, and reads again when the
   record's has moved on. A list is never changed itself: a change makes
   another one, and says which it was made from (see sync/unsent.js). */
import { readerScreenVisible } from "../app/screens.js";
import { later } from "../core/clock.js";
import { persistFiles } from "../core/state.js";
import { inHand, S } from "../core/storage.js";
import { refreshInk } from "../ink/ink.js";
import { tr } from "../lang/index.js";
import { inkTsMap } from "../sync/merge.js";
import { changedHere, joinedWith, nothingUnsent } from "../sync/unsent.js";
import { hlTsMap, refreshHighlights } from "./highlights.js";
import { activeFile, renewText, textBehind } from "./reader.js";
import { toast } from "../ui/toast.js";

export const markClocks = (kind, f)=> kind === "hl" ? hlTsMap(f) : inkTsMap(f);
export const markClock = (kind, f, idx)=> markClocks(kind, f)[idx] || 0;
export const markKey = (kind, f, idx)=> kind + ":" + f.id + ":" + idx;
// What a book's record says of a chapter's list: the version it is of, and
// whether there is anything in it.
function noteMarks(kind, f, idx, at, any){
  const field = kind + "Chapters", held = new Set(f[field] || []);
  if(any) held.add(idx); else held.delete(idx);
  f[field] = [...held].sort((a, b)=> a - b);
  f[kind + "Ts"] = { ...markClocks(kind, f), [idx]: at };
}
/* New lists for chapters of a book ([{ kind, idx, list, at }]), the same
   moment with the clocks they are under: whoever asks for one from here on is
   given it, stored or not yet. One changed here says what it was (from), one
   put together with the cloud's says with which ({ ver, theirs }); the others
   are as they are elsewhere. Storing them is the caller's next step, in one
   write with whatever belongs to them; what this answers takes them back,
   where nothing newer has come since. */
export function holdMarks(f, marks){
  const undo = marks.map(({ kind, idx, list, at, from, ver, theirs })=>{
    const key = markKey(kind, f, idx), had = (f[kind + "Chapters"] || []).includes(idx), was = markClock(kind, f, idx), held = inHand.get(key);
    const unnote = from ? changedHere(key, was, from, at) : theirs ? joinedWith(key, ver, theirs, at) : nothingUnsent(key);
    noteMarks(kind, f, idx, at, list.length > 0);
    inHand.set(key, list);
    return ()=>{
      if(markClock(kind, f, idx) !== at) return;
      unnote();
      noteMarks(kind, f, idx, was, had);
      if(held) inHand.set(key, held); else inHand.delete(key);
    };
  });
  return ()=> undo.forEach(back=> back());
}

// The list and its clock, belonging together: read again if the clock moved
// meanwhile. A change saved in the same moment this answers loses nothing.
// Throws if the store can't be read: taken for an empty list, the next change
// would be saved as the only one there is.
export async function readMarks(kind, f, idx){
  for(;;){
    const at = markClock(kind, f, idx);
    const list = await S.read(markKey(kind, f, idx), []);
    if(markClock(kind, f, idx) === at) return { list: Array.isArray(list) ? list : [], at };
  }
}

export function notKept(e){ console.warn("marks not read", e); toast(tr("notSaved")); }

// Marks sync on a slower lane than a book edit. Each stroke ending began
// a full upload of the chapter's ink a second and a half later, so steady
// writing meant a Firestore round trip about every two seconds. Leaving
// the reader or the app sends them at once.
export const MARKS_SYNC_DELAY = 10000;
// The book, the chapter and the list are the caller's, not whatever is open
// by the time the write is done; from is the list it was made from, the one
// that is stored. The clock moves at once, before the write: a download of
// this chapter that checks in between knows it has been overtaken.
export function writeMarks(kind, f, idx, list, from){
  const at = later(markClock(kind, f, idx));
  holdMarks(f, [{ kind, idx, list, at, from }]);
  return { at, done: persistFiles(MARKS_SYNC_DELAY, true) };
}

// Marks may have come in from another device: whatever is on the page and
// behind its record is read again. If the text itself is another by now, all
// of the page is.
export async function refreshMarks(){
  if(!activeFile || !readerScreenVisible()) return;     // opening the book reads them fresh
  if(textBehind()) return renewText();
  await refreshHighlights();
  await refreshInk();
}
