/* ---------------- 이어서 ----------------
   The whole book in one scroll. Each chapter is a sheet of its own, laid
   out as it is by itself, and the sheets around the one being read are on
   the page: more are added below as it nears its end, more above when the
   reader rests, and those left far behind are taken off again.

   The reading code knows one open chapter — chapterIdx, readInner, the
   strokes in ink.js. Here that is whichever sheet is on the reading line,
   or under the pen; it is handed over as the reader scrolls from one to the
   next. */
import { readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import {
  dropInk, emptyPad, forgetInk, inkCanvas, inkDrawing, inkStrokes, padNow, penMode, redrawInk, resizeInkCanvas,
  setInkDrawing, showInk, syncInkWindow, takeInk, usePad
} from "../ink/ink.js";
import { pageIsPaper } from "../ink/pen.js";
import { notify } from "../ui/store.js";
import { refreshBookmarkUI } from "./bookmarks.js";
import { forgetHighlights, loadHighlights } from "./highlights.js";
import { markClock, readMarks } from "./marks.js";
import { flowing } from "./mode.js";
import { inset, keepPlace, noteHold } from "./place.js";
import { activeChapters, activeFile, chapterIdx, drawChapter, readInner, readScroll, setChapterIdx, setReadInner } from "./reader.js";
import { unwatchSize, watchSize } from "./resize.js";

let flow = null, end = null;   // #readFlow, and what follows the text
let sheets = [];               // in order, none missing between them: [{ ch, el, pad }]
let open = null;               // the one being read; its pad is the one ink.js has in hand
let penned = null;             // the one last written in
let book = null;               // the chapters these were made from

const last = ()=> sheets[sheets.length - 1];
const bottomOf = (s)=> s.el.offsetTop + s.el.offsetHeight;
const sheetFor = (ch)=> sheets.find(s=> s.ch === ch) || null;

/* ---- what is on the page, in any way of reading ---- */
export function shownChapters(){ return flowing() ? sheets.map(({ ch, el })=> ({ ch, el })) : [{ ch: chapterIdx, el: readInner }]; }
export function elementOf(ch){
  if(!flowing()) return ch === chapterIdx ? readInner : null;
  const s = sheetFor(ch);
  return s && s.el;
}
export const chapterShown = (ch)=> !!elementOf(ch);
export function chapterOf(el){ const c = el.closest(".read-inner"); return c ? Number(c.dataset.ch) : chapterIdx; }

/* ---- the open sheet ---- */
function bind(s){ open = s; setReadInner(s.el); setChapterIdx(s.ch); usePad(s.pad); }
function openSheet(s){
  if(s === open) return;
  if(open) open.pad = padNow();
  bind(s);
}
// Does something to another sheet as if it were the open one. fn mustn't wait
// for anything: the open one is put back as soon as it returns.
function inSheet(s, fn){
  if(s === open) return fn();
  const was = open, drawing = inkDrawing;
  if(was) was.pad = padNow();
  setInkDrawing(null);
  bind(s);
  try{ return fn(); }
  finally{
    s.pad = padNow();
    if(was) bind(was);
    setInkDrawing(drawing);
  }
}
export function inkOnSheet(ch, fn){
  if(!flowing()) return fn();
  const s = sheetFor(ch);
  if(s) inSheet(s, fn);
}
export function penOnSheet(canvas){
  if(!flowing()) return;
  const s = sheets.find(x=> x.el.contains(canvas));
  if(!s) return;
  penned = s;
  if(s !== open){ openSheet(s); noteHold(); notify(); }
}
function sheetAt(y){
  let s = sheets[0];
  for(const x of sheets){ if(x.el.offsetTop > y) break; s = x; }
  return s;
}
const midScreen = ()=> readScroll.scrollTop + readScroll.clientHeight / 2;
function sheetBeingRead(){
  const top = readScroll.scrollTop;
  // With the pen out it is the one 되돌리기 and 지우기 are for: where was just
  // written, for as long as that is in sight, else what fills the screen —
  // not a chapter whose last line is still at the top of it. (While a pen
  // writes by itself a finger goes on reading, and so does this.)
  if(penMode && penned && sheets.includes(penned) && penned.el.offsetTop < top + readScroll.clientHeight && bottomOf(penned) > top) return penned;
  return sheetAt(pageIsPaper() ? midScreen() : top + inset() + 25);
}
// The pen has come out, or gone away: which chapter that is, is asked again.
export function penMoved(){
  penned = null;
  if(running()){ flowScrolled(); noteHold(); } else inkForScreen();
}
// 지우기 empties a whole chapter: the one in the middle of the screen, if
// anything is written in it.
export function openForClearing(){
  const s = running() && sheetAt(midScreen());
  if(!s || s === open || !s.pad.strokes.length) return;
  openSheet(s);
  penned = s;
  noteHold();
  notify();
}

/* ---- sheets coming and going ---- */
function make(ch){
  const el = document.createElement("article");
  el.className = "read-inner sheet";
  drawChapter(el, ch);
  return { ch, el, pad: emptyPad() };
}
// on the page: its highlights and its handwriting follow
function arrived(s){
  watchSize(s.el);
  const f = activeFile, still = ()=> activeFile === f && sheets.includes(s);
  loadHighlights(f, s.ch, s.el, still).then(()=>{ if(still()) return loadSheetInk(f, s, still); });
}
async function loadSheetInk(f, s, still){
  const got = await readMarks("ink", f, s.ch).catch(()=> null);
  // mid-stroke the two are put together as the pen lifts
  if(!got || !still() || (s === open && inkDrawing)) return;
  inSheet(s, ()=>{ takeInk(got); if(inkCanvas) showInk(); });
  inkForScreen();
  if(s === open) notify();
}
function gone(s){
  unwatchSize(s.el);
  inSheet(s, dropInk);
  forgetHighlights(s.ch);
  s.el.remove();
}
function addBelow(){
  const s = make(last().ch + 1);
  flow.append(s.el);
  sheets.push(s);
  arrived(s);
}
function addAbove(){
  const s = make(sheets[0].ch - 1);
  keepPlace(()=>{ flow.prepend(s.el); sheets.unshift(s); });
  arrived(s);
}
export function clearFlow(){
  clearTimeout(growTimer); clearTimeout(tidyTimer);
  for(const s of sheets) gone(s);
  sheets = []; open = penned = book = null;
  forgetInk();
}
export function leaveFlow(){ clearFlow(); end.style.minHeight = ""; }

// Makes a chapter the open one, on the page by itself if it wasn't there.
export function goInFlow(to){
  if(book !== activeChapters || !sheetFor(to)){
    clearFlow();
    book = activeChapters;
    const s = make(to);
    flow.append(s.el);
    sheets = [s];
    bind(s);
    arrived(s);
  } else {
    // a line still being drawn is let go of, not carried over to this chapter
    if(inkDrawing){ setInkDrawing(null); redrawInk(); }
    openSheet(sheetFor(to));
  }
  penned = null;
  // its first line can only be brought to the top with a screenful under it
  while(more() && bottomOf(last()) - open.el.offsetTop < readScroll.clientHeight) addBelow();
  fitEnd();
  grow();
  tidySoon();
}

/* ---- keeping up with the reader ---- */
const AHEAD = 2.5, BEHIND = 2, FAR = 7;       // in screens
const more = ()=> last().ch < activeChapters.length - 1;
const short = ()=> more() && bottomOf(last()) - readScroll.scrollTop < readScroll.clientHeight * (1 + AHEAD);
const running = ()=> flowing() && sheets.length > 0 && book === activeChapters && readerScreenVisible();
let growTimer = null, tidyTimer = null, fingers = 0;
// Below, nothing that is being read moves: one chapter at a time, at once.
function grow(){
  clearTimeout(growTimer);
  if(!short()) return;
  growTimer = setTimeout(()=>{
    if(!running() || !short()) return;
    addBelow();
    fitEnd();
    refreshBookmarkUI();
    grow();
  }, 0);
}
// Above, the page has to be moved by as much as was added or taken off, which
// would cut a flick of the thumb short. It waits until the page is at rest.
function tidySoon(){ clearTimeout(tidyTimer); tidyTimer = setTimeout(tidy, 160); }
function tidy(){
  if(!running() || fingers || inkDrawing) return;
  const view = readScroll.clientHeight, top = readScroll.scrollTop;
  let changed = false;
  while(sheets[0] !== open && bottomOf(sheets[0]) < top - view * FAR){
    const s = sheets.shift();
    keepPlace(()=> gone(s));
    changed = true;
  }
  while(last() !== open && last().el.offsetTop > top + view * (1 + FAR)){ gone(sheets.pop()); changed = true; }
  if(sheets[0].ch > 0 && readScroll.scrollTop - sheets[0].el.offsetTop < view * BEHIND){ addAbove(); changed = true; tidySoon(); }
  if(changed){ fitEnd(); refreshBookmarkUI(); }
}
export function flowScrolled(){
  if(!running()) return;
  const s = sheetBeingRead();
  if(s !== open && !inkDrawing){ openSheet(s); notify(); }
  inkForScreen();
  grow();
  tidySoon();
}

/* ---- the end of the book ---- */
export const flowEnds = ()=> sheets.length > 0 && !more();
export function bookEndInView(){ return flowEnds() && bottomOf(last()) - readScroll.scrollTop <= readScroll.clientHeight + 1; }
// Room for the last chapter's first line to reach the top, however short it is.
export function fitEnd(){
  if(!sheets.length) return;
  end.style.minHeight = more() ? "" : Math.max(0, readScroll.clientHeight - inset() - (end.offsetTop - last().el.offsetTop)) + "px";
}

/* ---- handwriting ----
   Drawn for the chapters that are on the screen, and while the pen is out
   every one of those can be written in. */
export function inkForScreen(){
  if(inkDrawing) return;
  const top = readScroll.scrollTop, bottom = top + readScroll.clientHeight;
  for(const s of sheets){
    const y = s.el.offsetTop, near = y < bottom + 200 && y + s.el.offsetHeight > top - 200;
    const canvas = s === open ? inkCanvas : s.pad.ink, written = (s === open ? inkStrokes : s.pad.strokes).length;
    if(near && (penMode || written)){
      if(canvas) canvas.classList.toggle("inactive", !pageIsPaper());
      inSheet(s, canvas ? syncInkWindow : showInk);
    } else if(canvas) inSheet(s, dropInk);
  }
}
export async function refreshSheetInk(){
  const f = activeFile, still = (s)=> activeFile === f && sheets.includes(s);
  for(const s of sheets.slice()){
    if(!still(s)) continue;
    const { at } = s === open ? padNow() : s.pad;
    if(at === -1 || at === markClock("ink", f, s.ch)) continue;     // still being read, or up to date
    await loadSheetInk(f, s, ()=> still(s));
  }
}
// the column has another width, or the text another shape
export function flowRelaid(){
  for(const s of sheets) if(s !== open && s.pad.ink) inSheet(s, resizeInkCanvas);
  inkForScreen();
}

export function initFlow(){
  flow = $("readFlow");
  end = $("readEnd");
  const count = (e)=>{ fingers = e.touches.length; if(!fingers && flowing()) tidySoon(); };
  for(const type of ["touchstart", "touchend", "touchcancel"]) readScroll.addEventListener(type, count, { passive: true });
}
