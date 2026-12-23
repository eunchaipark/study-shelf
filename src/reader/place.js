/* ---------------- the place being read ----------------
   Where the reader is, told by the text itself — this block, this far down
   it — and not by a scroll position, which means something else as soon as
   the type grows, the screen turns, a picture above finishes loading, or
   the book is opened on another device or in another way of reading. */
import { barsSettled } from "./bars.js";
import { readerBlocks } from "./highlights.js";
import { paging } from "./mode.js";
import { pageBands, showPageOf } from "./pages.js";
import { readInner, readScroll } from "./reader.js";

// The strip at the top of the pane that the bar lies over on a touch screen
// (the page's own padding there); nothing with a mouse, where the bar has a
// row of its own.
let insetPx = 0;
export function measureInset(){ insetPx = parseFloat(getComputedStyle(readScroll).paddingTop) || 0; }
export function inset(){ return insetPx; }

/* Every move the app makes goes through here, so that the scroll event it
   causes isn't taken for the reader's own. */
let placed = null;
export function scrollPane(top){
  readScroll.scrollTo({ top: Math.max(0, top), behavior: "instant" });
  placed = readScroll.scrollTop;
  barsSettled();
}
export function movedByHand(){
  if(placed !== null && Math.abs(readScroll.scrollTop - placed) < 1) return false;
  placed = null;
  return true;
}
// the open chapter within the scroll: where it starts, and how far there is
// to go from there until its last line is on screen
export const chapterTop = ()=> readInner.offsetTop - insetPx;
export const chapterSpan = ()=> readInner.offsetHeight + insetPx - readScroll.clientHeight;

// the line being read, on the screen: a little below the bar, or the first
// line of a page
export function readingLine(){
  const top = readScroll.getBoundingClientRect().top;
  return paging() ? top + pageBands().top + 6 : top + insetPx + 24;
}
// the part of the pane where text is actually seen
export function viewBand(){
  const top = readScroll.getBoundingClientRect().top;
  if(!paging()) return { top, bottom: top + readScroll.clientHeight };
  const b = pageBands();
  return { top: top + b.top, bottom: top + readScroll.clientHeight - b.bottom };
}
// the first block that reaches below a height on the screen
function blockAt(y, blocks){
  let lo = 0, hi = blocks.length - 1;
  while(lo < hi){
    const mid = (lo + hi) >> 1;
    if(blocks[mid].getBoundingClientRect().bottom > y) hi = mid; else lo = mid + 1;
  }
  return lo;
}
// { b, o }: the block, and how far down it (0 its top, 1 its bottom)
export function placeNow(){
  const blocks = readerBlocks();
  if(!blocks.length) return null;
  const line = readingLine(), b = blockAt(line, blocks), r = blocks[b].getBoundingClientRect();
  const o = r.height > 0 ? Math.max(0, Math.min(1, (line - r.top) / r.height)) : 0;
  return { b, o: Math.round(o * 1000) / 1000 };
}

/* ---- holding it ----
   The block on the reading line is remembered whenever the reader moves.
   When the layout changes under it — by whatever cause — the pane is moved
   so that the same words are back on the same line, before the change is
   painted. */
let hold = null;       // { el, o }: o may lie outside 0..1, in the space around the block
let landing = null;    // { frac, top }: a place known only as a fraction, while pictures are still coming in
export function noteHold(){
  landing = null;
  const blocks = readerBlocks();
  if(!blocks.length){ hold = null; return; }
  const line = readingLine(), el = blocks[blockAt(line, blocks)], r = el.getBoundingClientRect();
  hold = r.height > 0 ? { el, o: (line - r.top) / r.height } : null;
}
export function heldPlace(){ return hold && hold.el.isConnected && readInner.contains(hold.el) ? hold : null; }
export function restoreHold(){
  if(landing){ landTo(landing.frac); return; }
  const h = heldPlace();
  if(!h) return;
  const r = h.el.getBoundingClientRect(), d = r.top + h.o * r.height - readingLine();
  if(Math.abs(d) >= 0.5) scrollPane(readScroll.scrollTop + d);
}
// runs something that changes the page above the reader, who sees nothing move
export function keepPlace(change){ if(!heldPlace()) noteHold(); change(); restoreHold(); }

/* ---- going to one ---- */
// Puts a block of the open chapter on the reading line, or shows the page it
// is on. It stays there: what loads above it later doesn't push it away.
export function goTo(el, o){
  if(paging()){ showPageOf(el, o); return; }
  landing = null;
  if(el === readerBlocks()[0] && !o){ scrollPane(chapterTop()); noteHold(); return; }
  hold = { el, o: o || 0 };
  restoreHold();
}
function landTo(frac){
  scrollPane(chapterTop() + Math.round(frac * Math.max(0, chapterSpan())));
  landing = { frac, top: readScroll.scrollTop };
}
export const picturesComing = ()=> Array.from(readInner.querySelectorAll("img")).filter(im=> !im.complete);
// Once these pictures are in, or known not to come: two frames on, the last
// of them has its height and has been allowed for.
export function whenIn(imgs, fn){
  let left = imgs.length;
  const one = ()=>{ if(--left === 0) requestAnimationFrame(()=> requestAnimationFrame(fn)); };
  for(const im of imgs) for(const how of ["load", "error"]) im.addEventListener(how, one, { once: true });
}
// For a record from a version that knew only how far down the chapter it
// was. Until the pictures (imgs) are in, how far that is keeps changing.
export function goToFrac(frac, imgs){
  hold = null; landing = null;
  if(!frac){ scrollPane(chapterTop()); noteHold(); return; }
  landTo(frac);
  if(imgs.length) whenIn(imgs, ()=>{ if(landing) noteHold(); }); else noteHold();
}
