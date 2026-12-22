import { readerScreenVisible } from "../app/screens.js";
import { files, persistFiles } from "../core/state.js";
import { genId } from "../core/text.js";
import { MARKS_SYNC_DELAY, readerBlocks } from "./highlights.js";
import { readScroll, readInner, activeFile, activeChapters, chapterIdx, renderChapter } from "./reader.js";
import { clipText, mergeBookmarks, setBookmarks, liveBookmarks } from "../sync/merge.js";
import { notify } from "../ui/store.js";
import { toast } from "../ui/toast.js";

/* ---------------- bookmarks ----------------
   A bookmark is put on the paragraph at the top of the screen, and the
   button shows filled while one is in view — tapped then, it takes that
   one out again. The 책갈피 tab beside the contents lists them all. */
export let chapterBms = [];          // [{ m, el }] for the chapter on screen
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
// the line being read: a little below the top edge of the pane
export const readingLine = ()=> readScroll.getBoundingClientRect().top + 24;
export function currentAnchor(){
  const blocks = readerBlocks();
  if(!blocks.length) return null;
  const line = readingLine();
  let i = blocks.findIndex(el=> el.getBoundingClientRect().bottom > line);
  if(i < 0) i = blocks.length - 1;
  const r = blocks[i].getBoundingClientRect();
  const o = (r.height > 0 && r.top < line) ? Math.min(1, (line - r.top) / r.height) : 0;
  return { b: i, o: Math.round(o * 1000) / 1000, t: blockSnippet(blocks[i]) };
}
export function bookmarksInView(){
  if(!chapterBms.length) return [];
  const top = readScroll.getBoundingClientRect().top, bottom = top + readScroll.clientHeight;
  return chapterBms.filter(({ m, el })=>{
    if(!el.isConnected) return false;
    const r = el.getBoundingClientRect();
    const y = r.top + (m.o || 0) * r.height;
    return y >= top - 2 && y < bottom - 24;
  });
}
export let bookmarkHere = false;   // one is in view: the button is filled
export function updateBookmarkBtn(){
  const on = bookmarksInView().length > 0;
  if(on === bookmarkHere) return;
  bookmarkHere = on;
  notify();
}
// scrolling a chapter with no bookmarks in it costs nothing
export let bmCheckQueued = false;
export function queueBookmarkCheck(){
  if(bmCheckQueued || !chapterBms.length) return;
  bmCheckQueued = true;
  requestAnimationFrame(()=>{ bmCheckQueued = false; updateBookmarkBtn(); });
}
export function refreshBookmarkUI(){
  readInner.querySelectorAll(":scope > .bm-mark").forEach(el=> el.classList.remove("bm-mark"));
  chapterBms = [];
  if(activeFile){
    const blocks = readerBlocks();
    for(const m of liveBookmarks(activeFile)){
      if(m.ch !== chapterIdx) continue;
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
    return { m, chapter: chapter ? chapter.title : "" };
  });
}
// the clock moves as for any other change to the record, so a version
// without bookmarks still carries the newest list around whole
export function saveBookmarks(f, list){
  if(!f || !files.includes(f)) return;
  setBookmarks(f, list);
  f.updatedTs = Date.now();
  if(f === activeFile) refreshBookmarkUI();
  persistFiles(MARKS_SYNC_DELAY);
}
export function removeBookmarks(f, ids, undoable){
  if(!f) return;
  const gone = liveBookmarks(f).filter(m=> ids.includes(m.id));
  if(!gone.length) return;
  const now = Date.now();
  // later than the bookmark itself even if another device's clock ran ahead
  const tombs = gone.map(m=> ({ id: m.id, ts: Math.max(now, m.ts + 1), del: true }));
  saveBookmarks(f, mergeBookmarks(f.bookmarks, tombs));
  if(!undoable) return;
  toast(gone.length > 1 ? "책갈피 " + gone.length + "개를 뺐어요" : "책갈피를 뺐어요", "되돌리기", ()=>{
    const t = Date.now();
    saveBookmarks(f, mergeBookmarks(f.bookmarks, gone.map((m, k)=> Object.assign({}, m, { ts: Math.max(t, tombs[k].ts + 1) }))));
  });
}
export function toggleBookmark(){
  if(!activeFile || !readerScreenVisible()) return;
  const here = bookmarksInView();
  if(here.length){ removeBookmarks(activeFile, here.map(x=> x.m.id), true); return; }
  const a = currentAnchor();
  if(!a) return;
  const m = { id: genId(), ch: chapterIdx, b: a.b, o: a.o, t: a.t, ts: Date.now() };
  saveBookmarks(activeFile, mergeBookmarks(activeFile.bookmarks, [m]));
  toast("책갈피를 꽂았어요 · 목차의 책갈피 탭에 모여요");
}
export function goToBookmark(m){
  if(!activeFile) return;
  const ch = Math.max(0, Math.min(m.ch, activeChapters.length - 1));
  // renderChapter puts the text in before its first wait; what it still
  // waits for is marks, which don't move the page
  if(ch !== chapterIdx) renderChapter(ch, true, 0, true);
  const blocks = readerBlocks();
  const i = bookmarkBlock(m, blocks);
  if(i < 0) return;
  const el = blocks[i];
  let expect = -1;
  const place = ()=>{
    const sr = readScroll.getBoundingClientRect(), r = el.getBoundingClientRect();
    readScroll.scrollTo({ top: Math.max(0, readScroll.scrollTop + r.top - sr.top + (m.o || 0) * r.height - 24), behavior: "instant" });
    expect = readScroll.scrollTop;
  };
  place();
  // pictures above it that are still loading push it down: follow them,
  // unless the reader has moved on in the meantime
  readInner.querySelectorAll("img").forEach(im=>{
    if(im.complete) return;
    im.addEventListener("load", ()=>{ if(el.isConnected && Math.abs(readScroll.scrollTop - expect) < 2) place(); }, { once:true });
  });
  el.classList.remove("bm-flash"); void el.offsetWidth;
  el.classList.add("bm-flash");
  setTimeout(()=> el.classList.remove("bm-flash"), 1700);
  updateBookmarkBtn();
}
