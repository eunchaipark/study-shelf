import { later } from "../core/clock.js";
import { readerScreenVisible } from "../app/screens.js";
import { firstTime } from "../core/hints.js";
import { files, persistFiles } from "../core/state.js";
import { genId } from "../core/text.js";
import { tr } from "../lang/index.js";
import { shownChapters } from "./flow.js";
import { readerBlocks } from "./highlights.js";
import { goToPlace } from "./jump.js";
import { MARKS_SYNC_DELAY } from "./marks.js";
import { placeNow, viewBand } from "./place.js";
import { stayHere } from "./progress.js";
import { activeFile, activeChapters, chapterIdx, chapterOnceRenewed } from "./reader.js";
import { clipText, mergeBookmarks, setBookmarks, liveBookmarks } from "../sync/merge.js";
import { notify } from "../ui/store.js";
import { toast } from "../ui/toast.js";

/* ---------------- bookmarks ----------------
   A bookmark is put on the paragraph at the top of the screen, and the
   button shows filled while one is in view — tapped then, it takes that
   one out again. The 책갈피 tab beside the contents lists them all. */
let chapterBms = [];          // [{ m, el }] for the chapters on the page
// a block's opening words as they read: formulas carry their TeX source
// as hidden text, which is not what anyone would recognise in a list
export function blockSnippet(el){
  let t;
  if(el.querySelector(".katex-mathml")){
    const c = el.cloneNode(true);
    c.querySelectorAll(".katex-mathml").forEach(n=> n.remove());
    t = c.textContent;
  } else t = el.textContent;
  return clipText(t.replace(/\s+/g, " ").trim(), 60);
}
// The block it was put on, found again: where it was, or — after an
// edit moved things — the nearest block that opens with the same words.
export function bookmarkBlock(m, blocks){
  if(!blocks.length) return -1;
  const at = Math.min(m.b, blocks.length - 1);
  if(!m.t || blockSnippet(blocks[at]) === m.t) return at;
  for(let d = 1; d < blocks.length; d++){
    if(at - d >= 0 && blockSnippet(blocks[at - d]) === m.t) return at - d;
    if(at + d < blocks.length && blockSnippet(blocks[at + d]) === m.t) return at + d;
  }
  return at;
}
// the line being read, and the words it is found again by
export function currentAnchor(){
  const p = placeNow();
  return p && { ...p, t: blockSnippet(readerBlocks()[p.b]) };
}
function bookmarksInView(){
  if(!chapterBms.length) return [];
  const { top, bottom } = viewBand();
  return chapterBms.filter(({ m, el })=>{
    if(!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const y = r.top + (m.o || 0) * r.height;
    return y >= top - 2 && y < bottom - 24;
  });
}
export let bookmarkHere = false;   // one is in view: the button is filled
function updateBookmarkBtn(){
  const on = bookmarksInView().length > 0;
  if(on === bookmarkHere) return;
  bookmarkHere = on;
  notify();
}
// scrolling a chapter with no bookmarks in it costs nothing
let bmCheckQueued = false;
export function queueBookmarkCheck(){
  if(bmCheckQueued || !chapterBms.length) return;
  bmCheckQueued = true;
  requestAnimationFrame(()=>{ bmCheckQueued = false; updateBookmarkBtn(); });
}
export function refreshBookmarkUI(){
  const list = activeFile ? liveBookmarks(activeFile) : [];
  chapterBms = [];
  for(const { ch, el } of shownChapters()){
    el.querySelectorAll(":scope > .bm-mark").forEach(b=> b.classList.remove("bm-mark"));
    const here = list.filter(m=> m.ch === ch), blocks = here.length ? readerBlocks(el) : [];
    for(const m of here){
      const i = bookmarkBlock(m, blocks);
      if(i < 0) continue;
      blocks[i].classList.add("bm-mark");
      chapterBms.push({ m, el: blocks[i] });
    }
  }
  updateBookmarkBtn();
  notify();
}
// the book's bookmarks in reading order, each with the chapter it is in
export function bookmarkRows(){
  const list = activeFile ? liveBookmarks(activeFile) : [];
  list.sort((a, b)=> a.ch - b.ch || a.b - b.b || a.o - b.o || a.ts - b.ts);
  return list.map(m=>{
    const chapter = activeChapters[Math.min(m.ch, activeChapters.length - 1)];
    const title = chapter ? chapter.title : "";
    // put on the chapter's own heading it would say the same thing twice
    return { m, chapter: title, words: m.t && title.startsWith(m.t.replace(/…$/, "")) ? "" : m.t || tr("bookmark.noWords") };
  });
}
// the clock moves as for any other change to the record, so a version
// without bookmarks still carries the newest list around whole
function saveBookmarks(f, list){
  if(!f || !files.includes(f)) return;
  setBookmarks(f, list);
  f.updatedTs = later(f.updatedTs);
  if(f === activeFile) refreshBookmarkUI();
  persistFiles(MARKS_SYNC_DELAY);
}
export function removeBookmarks(f, ids, undoable){
  if(!f) return;
  const gone = liveBookmarks(f).filter(m=> ids.includes(m.id));
  if(!gone.length) return;
  const tombs = gone.map(m=> ({ id: m.id, ts: later(m.ts), del: true }));
  saveBookmarks(f, mergeBookmarks(f.bookmarks, tombs));
  if(!undoable) return;
  toast(gone.length > 1 ? tr("bookmark.removedMany", { n: gone.length }) : tr("bookmark.removed"), tr("undo"), ()=> saveBookmarks(f, mergeBookmarks(f.bookmarks, gone.map((m, k)=> Object.assign({}, m, { ts: later(tombs[k].ts) })))));
}
export async function toggleBookmark(){
  if(!activeFile || !readerScreenVisible()) return;
  stayHere();
  const f = activeFile, here = bookmarksInView();
  if(here.length){ removeBookmarks(f, here.map(x=> x.m.id), true); return; }
  const a = currentAnchor();
  if(!a) return;
  const m = { id: genId(), ch: await chapterOnceRenewed(chapterIdx), b: a.b, o: a.o, t: a.t, ts: Date.now() };
  saveBookmarks(f, mergeBookmarks(f.bookmarks, [m]));
  toast(firstTime("bookmarks") ? tr("bookmark.addedFirst") : tr("bookmark.added"));
}
export function goToBookmark(m){
  if(!activeFile) return;
  goToPlace({ ...m, ch: Math.max(0, Math.min(m.ch, activeChapters.length - 1)) });
  const blocks = readerBlocks(), el = blocks[bookmarkBlock(m, blocks)];
  if(!el) return;
  el.classList.remove("bm-flash"); void el.offsetWidth;
  el.classList.add("bm-flash");
  setTimeout(()=> el.classList.remove("bm-flash"), 1700);
  updateBookmarkBtn();
}
