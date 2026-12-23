/* ---------------- 이 책에서 찾기 ----------------
   Every place a word stands in the open book, in reading order. The contents
   panel lists them; once one has been gone to, the bar at the bottom steps
   through the rest.

   What is searched is a chapter as it reads, not the markdown behind it:
   the same walk over the same elements finds a word in a chapter that isn't
   on the page and marks it on the page once it is, so the third one found is
   the third one marked. The marks are the browser's own (CSS.highlights) and
   leave the page's elements alone. */
import { isTabletUp } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { notify } from "../ui/store.js";
import { touchFirst } from "./bars.js";
import { refreshBookmarkUI } from "./bookmarks.js";
import { chapterWords } from "./chapters.js";
import { closeDrawer, drawerOpen, openDrawer } from "./contents-panel.js";
import { elementOf, shownChapters } from "./flow.js";
import { readerBlocks } from "./highlights.js";
import { offerWayBack } from "./jump.js";
import { paging } from "./mode.js";
import { landOnPage, showPageOf } from "./pages.js";
import { noteHold, readingLine, scrollPane } from "./place.js";
import { saveSoon, updateProgress } from "./progress.js";
import { activeChapters, chapterIdx, readInner, readScroll, renderChapter } from "./reader.js";

export const FIND_MOST = 300;
const nothing = ()=> ({ q: "", hits: [], more: false, at: -1, busy: false });
// q: as it was typed · hits: [{ ch, n, lead, hit, tail }], n counted within
// the chapter · at: the one that was gone to
export let find = nothing();

/* ---- the words of a chapter ----
   parts: which piece of the text comes from which node. A paragraph and a
   line of code end in a line break, so nothing is found across two. A
   formula is one letter that nobody can type. */
const OWN_LINE = /^(?:P|LI|UL|OL|H[1-6]|PRE|BLOCKQUOTE|TABLE|TR|TD|TH|DIV|BR|HR|DL|DT|DD|DETAILS|SUMMARY|FIGURE|FIGCAPTION)$/;
const NOT_READ = /^(?:CANVAS|SCRIPT|STYLE|TEMPLATE)$/;
// letter for letter, so that a place in one is the same place in the other
const lower = (t)=>{ const l = t.toLowerCase(); return l.length === t.length ? l : Array.from(t, (c)=>{ const x = c.toLowerCase(); return x.length === c.length ? x : c; }).join(""); };
function wordsOf(root){
  const parts = [];
  let text = "";
  const put = (node, t, code)=>{ if(t){ parts.push({ node, at: text.length }); text += t.replace(code ? /[^\S\n]/g : /\s/g, " "); } };
  const line = ()=>{ if(text && !text.endsWith("\n")) text += "\n"; };
  (function read(node, code){
    for(const n of node.childNodes){
      if(n.nodeType === 3) put(n, n.nodeValue, code);
      else if(n.nodeType !== 1 || NOT_READ.test(n.tagName)) continue;
      else if(n.classList.contains("katex")) put(n, "\u0001");
      else { const own = OWN_LINE.test(n.tagName); if(own) line(); read(n, code || n.tagName === "PRE"); if(own) line(); }
    }
  })(root);
  return { text, low: lower(text), parts };
}
function placesOf(low, want){
  const at = [];
  for(let i = low.indexOf(want); i >= 0; i = low.indexOf(want, i + want.length)) at.push(i);
  return at;
}
const known = new WeakMap();       // a chapter -> its words, read once
function wordsIn(chapter){
  let w = known.get(chapter);
  if(!w){
    const page = document.createElement("template");      // nothing in it is loaded or run
    page.innerHTML = chapterWords(chapter.text);
    const { text, low } = wordsOf(page.content);
    known.set(chapter, w = { text, low });
  }
  return w;
}
// the words around it, from its own paragraph or line of code
function around(text, at, len){
  let from = text.lastIndexOf("\n", at) + 1, to = text.indexOf("\n", at + len);
  if(to < 0) to = text.length;
  const cut = at - from > 40, left = to > at + len + 70;
  if(cut){ from = at - 40; from += text.slice(from, at).search(/\s/) + 1; }
  if(left) to = at + len + 70;
  return { lead: (cut ? "…" : "") + text.slice(from, at).trimStart(), hit: text.slice(at, at + len), tail: text.slice(at + len, to).trimEnd() + (left ? "…" : "") };
}

/* ---- on the page ---- */
function rangesOn(root, q){
  const want = lower(q), { low, parts } = wordsOf(root), out = [];
  let i = 0;
  const partAt = (pos)=>{ while(i + 1 < parts.length && parts[i + 1].at <= pos) i++; return parts[i]; };
  for(const at of placesOf(low, want)){
    const a = partAt(at), b = partAt(at + want.length - 1), r = document.createRange();
    r.setStart(a.node, at - a.at);
    r.setEnd(b.node, at + want.length - b.at);
    out.push(r);
  }
  return out;
}
// the nth on the open chapter's page, or the last there is
export function spotOnPage(word){ const all = rangesOn(readInner, word.q); return all[Math.min(word.n, all.length - 1)] || null; }
// as a place to go to ({ el, o }, see place.js)
function spotPlace(spot){
  const el = readerBlocks().find(b=> b.contains(spot.startContainer));
  if(!el) return null;
  const box = el.getBoundingClientRect(), r = spot.getBoundingClientRect();
  return { el, o: box.height ? Math.max(0, (r.top - box.top) / box.height) : 0 };
}
// To the middle of the screen, and into sight in a table or code that is
// wider than the page. first: its chapter was only just drawn.
export function showSpot(spot, first){
  bringUp(spot, first);
  if(!marks) requestAnimationFrame(()=> frameIt(spot));
}
// A browser that can't colour words from outside the text (Safari before
// 17.2) has the one that was gone to stand out for a moment.
function frameIt(spot){
  const pane = readScroll.getBoundingClientRect();
  for(const r of spot.getClientRects()){
    const el = document.createElement("i");
    el.className = "found-frame";
    Object.assign(el.style, { left: r.left - pane.left + readScroll.scrollLeft + "px", top: r.top - pane.top + readScroll.scrollTop + "px", width: r.width + "px", height: r.height + "px" });
    readScroll.append(el);
    setTimeout(()=> el.remove(), 2400);
  }
}
function bringUp(spot, first){
  let box = spot.startContainer.parentElement;
  while(box && box !== readInner && box.scrollWidth <= box.clientWidth + 1) box = box.parentElement;
  if(box && box !== readInner){
    const r = spot.getBoundingClientRect(), b = box.getBoundingClientRect();
    if(r.left < b.left || r.right > b.right) box.scrollLeft += r.left - b.left - box.clientWidth / 3;
  }
  if(paging()){
    const p = spotPlace(spot);
    if(first) landOnPage(0, p); else if(p) showPageOf(p.el, p.o);
    return;
  }
  const r = spot.getBoundingClientRect(), pane = readScroll.getBoundingClientRect();
  scrollPane(readScroll.scrollTop + r.top - pane.top - (readScroll.clientHeight - r.height) / 2);
  noteHold();
}
const marks = window.CSS && CSS.highlights && window.Highlight ? CSS.highlights : null;
let painting = 0;
export function paintFind(){
  if(!marks || painting || (!find.q && !marks.size)) return;
  painting = requestAnimationFrame(()=>{
    painting = 0;
    if(!find.q.trim()){ marks.delete("found"); marks.delete("found-here"); return; }
    const all = new Highlight(), here = new Highlight(), h = find.hits[find.at];
    for(const { ch, el } of shownChapters()) rangesOn(el, find.q.trim()).forEach((r, n)=> (h && h.ch === ch && h.n === n ? here : all).add(r));
    marks.set("found", all);
    marks.set("found-here", here);
  });
}

/* ---- looking ---- */
let run = 0, timer = null;
async function look(q, then){
  const mine = ++run, want = lower(q), chapters = activeChapters, hits = [];
  let since = performance.now(), more = false;
  for(let ch = 0; ch < chapters.length && !more; ch++){
    const { text, low } = wordsIn(chapters[ch]);
    placesOf(low, want).forEach((at, n)=>{ if(hits.length < FIND_MOST) hits.push({ ch, n, ...around(text, at, want.length) }); else more = true; });
    if(performance.now() - since < 12) continue;       // a long book is read a little at a time
    await new Promise(r=> setTimeout(r));
    if(mine !== run) return;
    since = performance.now();
  }
  find = { ...find, hits, more, busy: false };
  if(then) then();
  paintFind();
  notify();
}
export function setFindQuery(q){
  clearTimeout(timer);
  run++;
  const want = q.trim();
  find = { ...nothing(), q, busy: !!want };
  if(want) timer = setTimeout(()=> look(want), 150); else paintFind();
  notify();
}
// From a search over the whole shelf: the page is on the first of them in
// this chapter already.
export function findFrom(q, ch){
  clearTimeout(timer);
  find = { ...nothing(), q, busy: true };
  look(q.trim(), ()=>{ find.at = find.hits.findIndex(h=> h.ch === ch); });
}
export function endFind(){ if(find.q) setFindQuery(""); }

/* ---- going from one to the next ---- */
export function goToHit(i){
  const h = find.hits[i];
  if(!h) return;
  const go = ()=>{
    find.at = i;
    const word = { q: find.q.trim(), n: h.n }, spot = h.ch === chapterIdx && elementOf(h.ch) ? spotOnPage(word) : null;
    if(spot){ showSpot(spot); updateProgress(); refreshBookmarkUI(); saveSoon(); }
    else renderChapter(h.ch, { word, announce: false });
  };
  if(find.at < 0) offerWayBack(go); else go();
  if(!isTabletUp()) closeDrawer();
  paintFind();
  notify();
}
// The first one gone to is the next from where the page is.
function nextFromHere(d){
  const line = readingLine() - 1, on = rangesOn(readInner, find.q.trim()).findIndex(r=> r.getBoundingClientRect().bottom > line);
  const after = find.hits.findIndex(h=> h.ch > chapterIdx || (h.ch === chapterIdx && on >= 0 && h.n >= on));
  return after < 0 ? (d > 0 ? 0 : find.hits.length - 1) : d > 0 ? after : after - 1;
}
export function stepHit(d){
  const n = find.hits.length;
  if(n) goToHit(((find.at < 0 ? nextFromHere(d) : find.at + d) + n) % n);
}
export function openFind(){
  if(!drawerOpen()) openDrawer();
  const field = $("findInput");
  $("drawer").firstElementChild.inert = false;      // it is let go of when the panel is next drawn, and has to take the focus now
  field.focus({ preventScroll: true });
  field.select();
}
// where a finger is what points, the keyboard covers what was found
export const doneTyping = (field)=>{ if(touchFirst()) field.blur(); };
