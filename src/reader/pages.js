/* ---------------- 쪽 넘김 ----------------
   A screenful at a time, turned sideways. The chapter is laid out exactly
   as in the other two ways of reading — one column, so handwriting,
   highlights, tables and code are where they always are — and a page is a
   window onto it: the pane jumps from page top to page top, and two bands
   cover whatever would otherwise be a line cut in half. */
import { stayAwake } from "../app/awake.js";
import { $ } from "../core/dom.js";
import { syncInkWindow } from "../ink/ink.js";
import { EASE, lasts, still } from "../ui/motion.js";
import { notify } from "../ui/store.js";
import { queueBookmarkCheck } from "./bookmarks.js";
import { readerBlocks } from "./highlights.js";
import { paging } from "./mode.js";
import { heldPlace, inset, noteHold, scrollPane } from "./place.js";
import { saveSoon, updateProgress } from "./progress.js";
import { activeChapters, announceEdge, chapterIdx, readInner, readScroll, renderChapter } from "./reader.js";

let starts = [0], ends = [0];   // each page's top and bottom, from the top of the chapter
let page = 0, pageH = 0, at = 0; // at: where the pane was put for this page
export function pageNo(){ return page; }
export function pageCount(){ return starts.length; }

// The bars' own room, above and below: they never lie over the text here.
let bottomRoom = 56;
export function pageBands(){ return { top: inset() ? inset() + 12 : 28, bottom: bottomRoom }; }

/* What must not be cut through: a line of text, a picture, a table row, a
   formula. Heights from the top of the chapter, in reading order. */
const WHOLE = "img, svg, hr, video, .katex, input";
function unbreakables(){
  const base = readInner.getBoundingClientRect().top, out = [], range = document.createRange();
  const add = (r, head)=>{ if(r.height > 0.5 && r.width > 0) out.push({ t: r.top - base, b: r.bottom - base, head }); };
  for(const block of readerBlocks()){
    const head = /^H[1-6]$/.test(block.tagName);
    // the walker starts below its root, so a block that is itself one of these
    if(block.tagName === "PRE"){ codeLines(block, add); continue; }
    if(block.matches(WHOLE)){ add(block.getBoundingClientRect(), head); continue; }
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, { acceptNode(n){
      if(n.nodeType === 3) return n.nodeValue.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      if(n.tagName === "PRE"){ codeLines(n, add); return NodeFilter.FILTER_REJECT; }
      if(n.matches(WHOLE)){ add(n.getBoundingClientRect(), head); return NodeFilter.FILTER_REJECT; }
      if(n.tagName === "TR"){
        const r = n.getBoundingClientRect();
        if(r.height <= pageH){ add(r, false); return NodeFilter.FILTER_REJECT; }
      }
      return NodeFilter.FILTER_SKIP;
    } });
    while(walker.nextNode()){
      range.selectNodeContents(walker.currentNode);
      for(const r of range.getClientRects()) add(r, head);
    }
  }
  out.sort((a, b)=> a.t - b.t || a.b - b.b);
  // Pieces on one line (bold, a formula, a code span) are that line. Lines
  // set close together overlap a little too, without being one.
  const lines = [];
  for(const u of out){
    const last = lines[lines.length - 1];
    if(last && Math.min(last.b, u.b) - u.t > 0.35 * Math.min(last.b - last.t, u.b - u.t)){ last.b = Math.max(last.b, u.b); last.head = last.head && u.head; }
    else lines.push({ ...u });
  }
  return lines;
}
// Coloured code is hundreds of small pieces, but its lines are all one height.
function codeLines(pre, add){
  const code = pre.querySelector("code") || pre, r = code.getBoundingClientRect(), box = pre.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(code).lineHeight) || r.height;
  const n = Math.max(1, Math.round(r.height / lh));
  for(let i = 0; i < n; i++){
    const top = i ? r.top + i * lh : box.top, bottom = i === n - 1 ? box.bottom : r.top + (i + 1) * lh;
    add({ top, bottom, height: bottom - top, width: box.width }, false);
  }
}

export function paginate(){
  bottomRoom = parseFloat(getComputedStyle($("pageBottom")).minHeight) || 56;
  const b = pageBands();
  pageH = Math.max(120, readScroll.clientHeight - b.top - b.bottom);
  // no picture is taller than a page
  const h = Math.floor(pageH) + "px";
  if(readScroll.style.getPropertyValue("--page-h") !== h) readScroll.style.setProperty("--page-h", h);
  starts = []; ends = [];
  if(readInner.classList.contains("cover")){
    // a title page is centred in the pane as it is
    starts = [b.top - readInner.offsetTop]; ends = [starts[0] + pageH];
    return;
  }
  const list = unbreakables();
  for(let i = 0; i < list.length;){
    const top = list[i].t;
    let j = i;
    while(j < list.length && list[j].b - top <= pageH) j++;
    if(j === i){
      // taller than a page by itself: a pageful of it, then the rest
      starts.push(top); ends.push(top + pageH);
      list[i] = { t: top + pageH, b: list[i].b, head: false };
      continue;
    }
    // a heading goes over with what it heads
    let k = j;
    while(j < list.length && k - 1 > i && list[k - 1].head) k--;
    starts.push(top); ends.push(list[k - 1].b);
    i = k;
  }
  if(!starts.length){ starts = [0]; ends = [pageH]; }
}

function pageAt(y){
  let p = 0;
  while(p < starts.length - 1 && starts[p + 1] <= y + 1) p++;
  return p;
}
function pageOf(el, o){
  const r = el.getBoundingClientRect(), base = readInner.getBoundingClientRect().top;
  return pageAt(r.top - base + Math.max(0, o || 0) * r.height);
}

export function playTurn(dir){
  if(still()) return;
  readScroll.animate([{ opacity: 0, transform: `translateX(${dir * 28}px)` }, { opacity: 1, transform: "none" }], { duration: lasts(220), easing: EASE });
}
function show(dir, keepHold){
  page = Math.max(0, Math.min(page, starts.length - 1));
  const b = pageBands(), low = $("pageBottom"), last = page === starts.length - 1;
  scrollPane(Math.floor(readInner.offsetTop + starts[page] - b.top));
  at = readScroll.scrollTop;
  $("pageTop").style.height = b.top + "px";
  // down to just under the page's last line; nothing follows the last page,
  // so what is written below its text stays in sight
  const gap = last ? pageH : Math.min(5, Math.max(0, starts[page + 1] - ends[page]));
  low.style.top = (b.top + Math.min(pageH, ends[page] - starts[page] + gap)) + "px";
  $("pageTop").firstChild.textContent = activeChapters[chapterIdx] ? activeChapters[chapterIdx].title : "";
  low.firstChild.textContent = (page + 1) + " / " + starts.length;
  if(dir) playTurn(dir);
  if(!keepHold) noteHold();
  syncInkWindow();
}
// Where a chapter that was just drawn opens: a place in it ({ el, o }), or a
// fraction of its pages, 1 being the last. Until its pictures are in there
// are fewer pages than there will be, so that is aimed for again.
let landing = null;
const picturesDue = ()=> Array.from(readInner.querySelectorAll("img")).some(im=> !im.complete);
const pageFor = (to)=> typeof to === "number" ? Math.round(to * (starts.length - 1)) : pageOf(to.el, to.o);
export function landOnPage(frac, place){
  paginate();
  const to = place || frac || 0;
  page = pageFor(to);
  landing = to && picturesDue() ? to : null;
  show(0);
}
export function showPageOf(el, o){ landing = null; page = pageOf(el, o); show(0); turned(); }
function turned(){ landing = null; notify(); updateProgress(); queueBookmarkCheck(); saveSoon(); stayAwake(); }

export function canTurn(d){
  const to = page + d;
  return (to >= 0 || chapterIdx > 0) && (to < starts.length || chapterIdx < activeChapters.length - 1);
}
export function turnPage(d){
  const to = page + d;
  if(to < 0){ if(chapterIdx > 0) renderChapter(chapterIdx - 1, { frac: 1 }); else announceEdge(-1); return; }
  if(to >= starts.length){ if(chapterIdx < activeChapters.length - 1) renderChapter(chapterIdx + 1); else announceEdge(1); return; }
  page = to;
  show(d);
  turned();
}
// A tap within a thumb's reach of either side turns the page. What is left
// in the middle is for the bars, or for a wide table to be looked at big.
export function tapTurns(x){
  if(!paging()) return 0;
  const box = readScroll.getBoundingClientRect(), at = (x - box.left) / box.width;
  return at < 0.3 ? -1 : at > 0.7 ? 1 : 0;
}
export function turnToEnd(last){ page = last ? starts.length - 1 : 0; show(last ? 1 : -1); turned(); }

// The type, the width or a picture changed: other pages, the same words.
export function repaginate(){
  const to = landing || heldPlace();
  paginate();
  if(to) page = pageFor(to);
  show(0, !landing);
  if(landing && !picturesDue()) landing = null;
  notify();
}
// The pane was moved by something else — a selection dragged past the edge,
// the focus put on a link further on: once that is over, a whole page again.
let snapTimer = null;
export function pageScrolled(){
  if(Math.abs(readScroll.scrollTop - at) < 2) return;
  clearTimeout(snapTimer);
  snapTimer = setTimeout(()=>{
    if(!paging() || Math.abs(readScroll.scrollTop - at) < 2) return;
    const sel = window.getSelection();
    if(sel && !sel.isCollapsed) return pageScrolled();
    page = pageAt(readScroll.scrollTop + pageBands().top - readInner.offsetTop + pageH * 0.4);
    show(0);
    turned();
  }, 160);
}
