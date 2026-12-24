import { readerScreenVisible } from "../app/screens.js";
import { escapeHtml, genId } from "../core/text.js";
import { penBusy, redrawInk } from "../ink/ink.js";
import { pageIsPaper } from "../ink/pen.js";
import { tr } from "../lang/index.js";
import { paintFind } from "./find.js";
import { chapterOf, elementOf, shownChapters } from "./flow.js";
import { markClock, notKept, readMarks, writeMarks } from "./marks.js";
import { stayHere } from "./progress.js";
import { readInner, readScroll, activeFile, chapterOnceRenewed, textBehind } from "./reader.js";
import { leave } from "../ui/motion.js";
import { toast } from "../ui/toast.js";

/* ---------------- text highlights -------------------------------------
   Freehand marker was the only way to emphasise anything, which means
   drawing a straight line over a sentence by hand and living with the
   wobble. Selecting the words instead is both exact and, unlike a stroke,
   something the app can list back to you afterwards.

   A highlight is anchored the way ink is — to the block it sits in — but
   by character offsets within that block's text rather than by position,
   so it survives a reflow exactly rather than approximately. */
const HL_COLORS = [
  { key: "y", css: "#F4C84A", label: tr("marker.yellow") },
  { key: "g", css: "#8FCB8A", label: tr("marker.green") },
  { key: "b", css: "#9CC7E8", label: tr("marker.blue") },
  { key: "p", css: "#EE9DBB", label: tr("marker.pink") },
];
export const hlColorCss = (key)=> (HL_COLORS.find(c=> c.key === key) || HL_COLORS[0]).css;
const held = new Map();     // chapter on the page -> { list, at }: its highlights, and the clock they were read under
export let hlBarEl = null;
let hlSelTimer = null;
export function hlTsMap(f){
  return (f && f.hlTs && typeof f.hlTs === "object") ? f.hlTs : {};
}
export function forgetHighlights(ch){ if(ch === undefined) held.clear(); else held.delete(ch); }
// Reads a chapter's highlights and paints them on its text, unless the page
// has moved on by the time they are here.
export async function loadHighlights(f, ch, el, still){
  const got = await readMarks("hl", f, ch).catch(()=> null);
  if(!got || !still()) return;
  held.set(ch, got);
  paintHighlights(el, got.list);
  paintFind();
}
// Highlights brought in by a sync, for whatever is on the page.
export async function refreshHighlights(){
  const f = activeFile;
  for(const { ch, el } of shownChapters()){
    const have = held.get(ch);
    if(!have || have.at === markClock("hl", f, ch)) continue;
    await loadHighlights(f, ch, el, ()=> activeFile === f && el.isConnected && chapterOf(el) === ch);
  }
}
// One change to a chapter's highlights: made on the list that is stored, and
// shown straight away if the chapter is on the page. Answers with the chapter
// it was made in, which is another one if the text has changed meanwhile.
async function changeHighlights(ch, change, f = activeFile){
  if(!f) return ch;
  if(f === activeFile) stayHere();
  if(f === activeFile && textBehind()) ch = await chapterOnceRenewed(ch);
  let have = held.get(ch);
  try{ while(!have || have.at !== markClock("hl", f, ch)) have = await readMarks("hl", f, ch); }
  catch(e){ notKept(e); return ch; }
  const next = change(have.list), { at, done } = writeMarks("hl", f, ch, next, have.list);
  const el = activeFile === f && elementOf(ch);
  if(el){ held.set(ch, { list: next, at }); paintHighlights(el, next); paintFind(); }
  await done;
  return ch;
}
const inOrder = (list)=> list.sort((a,b)=> a.block - b.block || a.start - b.start);
export function readerBlocks(root = readInner){
  return Array.from(root.children).filter(el=> !(el.classList && el.classList.contains("ink-canvas")));
}
// Offsets inside one block's text, per block the selection touches — a
// selection that runs across a paragraph break becomes one highlight per
// paragraph rather than being refused, and one that runs on into the next
// chapter (이어서) some in each.
export function selectionSpans(){
  const sel = window.getSelection();
  if(!sel || sel.isCollapsed || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  if(!readScroll.contains(range.commonAncestorContainer)) return [];
  const spans = [];
  for(const { ch, el } of shownChapters()){
    if(!range.intersectsNode(el)) continue;
    readerBlocks(el).forEach((block, bi)=>{
      if(!range.intersectsNode(block)) return;
      let start = 0, end = block.textContent.length;
      if(block.contains(range.startContainer)){
        const pre = document.createRange();
        pre.selectNodeContents(block);
        pre.setEnd(range.startContainer, range.startOffset);
        start = pre.toString().length;
      }
      if(block.contains(range.endContainer)){
        const pre = document.createRange();
        pre.selectNodeContents(block);
        pre.setEnd(range.endContainer, range.endOffset);
        end = pre.toString().length;
      }
      if(end > start) spans.push({ ch, block: bi, start, end, text: block.textContent.slice(start, end) });
    });
  }
  return spans;
}
// whether a selection is of the text being read, and not of something beside it
const inText = (node)=> readScroll.contains(node) && shownChapters().some(({ el })=> el.contains(node) || node.contains(el));
function wrapOffsets(block, start, end, cls, data){
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const jobs = [];
  let pos = 0, node;
  while((node = walker.nextNode())){
    const len = node.nodeValue.length;
    const s = Math.max(start, pos), e = Math.min(end, pos + len);
    if(s < e) jobs.push({ node, from: s - pos, to: e - pos });
    pos += len;
    if(pos >= end) break;
  }
  for(const j of jobs){
    const v = j.node.nodeValue;
    const frag = document.createDocumentFragment();
    if(j.from > 0) frag.appendChild(document.createTextNode(v.slice(0, j.from)));
    const mark = document.createElement("mark");
    mark.className = cls;
    Object.keys(data || {}).forEach(k=> mark.dataset[k] = data[k]);
    if(data && data.color) mark.style.setProperty("--hl", hlColorCss(data.color));
    mark.textContent = v.slice(j.from, j.to);
    frag.appendChild(mark);
    if(j.to < v.length) frag.appendChild(document.createTextNode(v.slice(j.to)));
    j.node.parentNode.replaceChild(frag, j.node);
  }
}
// The text underneath is left as it is: what was painted before comes off
// and the list goes on, so nothing is drawn again and no picture blinks.
export function paintHighlights(el, list){
  const old = el.querySelectorAll("mark.hl, mark.term");
  if(!old.length && !list.length) return;
  const touched = new Set();
  old.forEach(m=>{ touched.add(m.parentNode); m.replaceWith(...m.childNodes); });
  touched.forEach(n=> n.normalize());
  const blocks = readerBlocks(el);
  for(const h of list){
    if(h.note && !h.color) continue;
    const at = locateHighlight(h, blocks);
    if(at) wrapOffsets(at.block, at.start, at.end, "hl", { hl: h.id, color: h.color });
  }
  // after the colour, so a term inside a highlight still gets its dot
  for(const h of list){
    if(!h.note) continue;
    const at = locateHighlight(h, blocks);
    if(at) wrapOffsets(at.block, at.start, at.end, "term", { term: h.id });
  }
  if(el === readInner) redrawInk();     // a word more or less on a line, and what is written below it moves
}
// Where a highlight's words are now. It is stored as a block and
// character offsets, which any edit above it shifts — fixing a typo
// early in a paragraph moved every later highlight onto other words. The
// stored words decide: the same place if they are still there, else the
// nearest place they appear, else nowhere (still saved and listed, just
// not painted onto text it no longer belongs to). Stars among them may have
// been marks of a bold word that wasn't taken for one (attached.js).
function locateHighlight(h, blocks){
  return wordsNow(h, blocks) || (h.text && h.text.includes("**") ? wordsNow({ ...h, text: h.text.replaceAll("**", "") }, blocks) : null);
}
function wordsNow(h, blocks){
  const here = blocks[h.block];
  if(!h.text) return here ? { block: here, start: h.start, end: h.end } : null;   // saved before the words were kept
  if(here && here.textContent.slice(h.start, h.end) === h.text) return { block: here, start: h.start, end: h.end };
  if(!blocks.length) return null;
  const nearest = (text, around)=>{
    let best = -1, bestD = Infinity;
    for(let i = text.indexOf(h.text); i !== -1; i = text.indexOf(h.text, i + 1)){
      const d = Math.abs(i - around);
      if(d < bestD){ best = i; bestD = d; }
    }
    return best;
  };
  const center = Math.max(0, Math.min(h.block | 0, blocks.length - 1));
  for(let d = 0; d < blocks.length; d++){
    for(const bi of d ? [center - d, center + d] : [center]){
      if(bi < 0 || bi >= blocks.length) continue;
      const i = nearest(blocks[bi].textContent, bi === h.block ? h.start : 0);
      if(i !== -1) return { block: blocks[bi], start: i, end: i + h.text.length };
    }
  }
  return null;
}
// the same as a place to go to ({ el, o }, see place.js): the page can open
// on it before it has been painted
export function highlightPlace(h, blocks){
  const at = locateHighlight(h, blocks);
  if(!at) return null;
  const walker = document.createTreeWalker(at.block, NodeFilter.SHOW_TEXT);
  let left = at.start, node = walker.nextNode();
  while(node && left >= node.length){ left -= node.length; node = walker.nextNode(); }
  if(!node) return { el: at.block, o: 0 };
  const range = document.createRange(), box = at.block.getBoundingClientRect();
  range.setStart(node, left);
  range.setEnd(node, left + 1);
  return { el: at.block, o: box.height ? Math.max(0, (range.getBoundingClientRect().top - box.top) / box.height) : 0 };
}
/* ---- the little bar that appears over a selection ---- */
let selRect = null;   // where that selection is
export function closeHlBar(){
  if(hlBarEl){ leave(hlBarEl); hlBarEl = null; }
}
function placeFloater(el, rect){
  const w = el.offsetWidth, h = el.offsetHeight;
  let left = rect.left + rect.width / 2 - w / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - w - 8));
  let top = rect.top - h - 12;
  let above = true;
  if(top < 8){
    top = Math.min(rect.bottom + 12, window.innerHeight - h - 8);
    above = false;
  }
  el.style.left = left + "px";
  el.style.top = top + "px";
  const tail = rect.left + rect.width / 2 - left;
  el.style.setProperty("--tail", Math.max(18, Math.min(tail, w - 18)) + "px");
  el.classList.toggle("above", above);
  el.classList.toggle("below", !above);
}
function showHlBar(rect, opts){
  // the selection grew or shrank: the same bar goes along with it
  if(opts.colors && hlBarEl && hlBarEl.dataset.over === "selection"){
    selRect = rect;
    placeFloater(hlBarEl, rect);
    return;
  }
  closeHlBar();
  const bar = document.createElement("div");
  bar.className = "hl-bar";
  if(opts.colors){ bar.dataset.over = "selection"; selRect = rect; }
  let html = "";
  if(opts.colors){
    html += HL_COLORS.map(c=>
      '<button class="hl-swatch" data-color="'+c.key+'" style="--sw:'+c.css+'" aria-label="'+escapeHtml(c.label)+'"></button>').join("");
    html += '<button class="hl-act" data-act="copy">'+escapeHtml(tr("copy"))+'</button>';
    html += '<button class="hl-act" data-act="term">'+escapeHtml(tr("term"))+'</button>';
  }
  if(opts.remove) html += '<button class="hl-act danger" data-act="remove">'+escapeHtml(tr("erase"))+'</button>';
  bar.innerHTML = html;
  document.body.appendChild(bar);
  placeFloater(bar, rect);
  hlBarEl = bar;
  bar.addEventListener("pointerdown", (e)=> e.preventDefault());   // keep the selection alive
  bar.querySelectorAll("[data-color]").forEach(b=>{
    b.addEventListener("click", ()=> addHighlight(b.dataset.color));
  });
  const copyBtn = bar.querySelector('[data-act="copy"]');
  if(copyBtn) copyBtn.addEventListener("click", ()=>{
    const text = String(window.getSelection() || "");
    closeHlBar();
    if(!text) return;
    if(navigator.clipboard && navigator.clipboard.writeText){
      navigator.clipboard.writeText(text).then(()=> toast(tr("copied")), ()=> toast(tr("notCopied")));
    }
  });
  const termBtn = bar.querySelector('[data-act="term"]');
  if(termBtn) termBtn.addEventListener("click", ()=>{
    const spans = selectionSpans();
    if(!spans.length){ closeHlBar(); return; }
    openTermEditor(selRect, spans.filter(sp=> sp.ch === spans[0].ch));   // one definition, in one chapter
  });
  const rmBtn = bar.querySelector('[data-act="remove"]');
  if(rmBtn) rmBtn.addEventListener("click", ()=> removeHighlight(opts.ch, opts.remove));
}
// A definition rides with the highlights of its chapter, so it syncs the
// same way. It has no colour of its own: the dot is the only mark.
function findTerm(spans){
  if(spans.length !== 1) return null;
  const sp = spans[0], have = held.get(sp.ch);
  return (have && have.list.find(h=> h.note && h.block === sp.block && h.text === sp.text)) || null;
}
function openTermEditor(rect, spans, existing){
  const found = existing || findTerm(spans);
  const termText = (found && found.text) || spans.map(s=> s.text).join(" ").replace(/\s+/g, " ").trim();
  closeHlBar();
  const bubble = document.createElement("div");
  bubble.className = "term-bubble";
  bubble.dataset.pinned = "1";
  const k = document.createElement("div");
  k.className = "term-k";
  k.textContent = termText;
  const input = document.createElement("textarea");
  input.className = "term-input";
  input.rows = 3;
  input.maxLength = 400;
  input.placeholder = tr("term.placeholder");
  input.value = found && found.note ? found.note : "";
  const acts = document.createElement("div");
  acts.className = "term-acts";
  acts.innerHTML = '<button type="button" data-act="cancel">'+escapeHtml(tr("cancel"))+'</button>' +
    (found ? '<button type="button" class="danger" data-act="delete">'+escapeHtml(tr("erase"))+'</button>' : '') +
    '<button type="button" class="primary" data-act="save">'+escapeHtml(tr("save"))+'</button>';
  bubble.appendChild(k);
  bubble.appendChild(input);
  bubble.appendChild(acts);
  document.body.appendChild(bubble);
  placeFloater(bubble, rect);
  hlBarEl = bubble;
  bubble.addEventListener("pointerdown", (e)=>{
    if(e.target.closest("textarea, button")) return;
    e.preventDefault();
  });
  acts.querySelector('[data-act="cancel"]').addEventListener("click", closeHlBar);
  const del = acts.querySelector('[data-act="delete"]');
  if(del) del.addEventListener("click", ()=> removeHighlight(spans[0].ch, found.id));
  acts.querySelector('[data-act="save"]').addEventListener("click", ()=> saveTerm(spans, found, input.value));
  input.focus();
}
function showTermNote(mark){
  const ch = chapterOf(mark), have = held.get(ch), h = have && have.list.find(x=> x.id === mark.dataset.term);
  if(!h) return;
  const rect = mark.getBoundingClientRect();
  closeHlBar();
  const bubble = document.createElement("div");
  bubble.className = "term-bubble";
  bubble.dataset.pinned = "1";
  const k = document.createElement("div");
  k.className = "term-k";
  k.textContent = h.text || "";
  const body = document.createElement("p");
  body.className = "term-body";
  body.textContent = h.note || "";
  const acts = document.createElement("div");
  acts.className = "term-acts";
  acts.innerHTML = '<button type="button" data-act="edit">'+escapeHtml(tr("edit"))+'</button><button type="button" class="danger" data-act="delete">'+escapeHtml(tr("erase"))+'</button>';
  bubble.appendChild(k);
  bubble.appendChild(body);
  bubble.appendChild(acts);
  document.body.appendChild(bubble);
  placeFloater(bubble, rect);
  hlBarEl = bubble;
  bubble.addEventListener("pointerdown", (e)=>{
    if(e.target.closest("button")) return;
    e.preventDefault();
  });
  acts.querySelector('[data-act="edit"]').addEventListener("click", ()=>{
    openTermEditor(rect, [{ ch, block: h.block, start: h.start, end: h.end, text: h.text }], h);
  });
  acts.querySelector('[data-act="delete"]').addEventListener("click", ()=> removeHighlight(ch, h.id));
}
async function saveTerm(spans, existing, raw){
  const note = String(raw || "").trim();
  if(!note){ toast(tr("term.empty")); return; }
  closeHlBar();
  const stamp = Date.now(), ch = spans[0].ch, made = existing ? [] : spans.filter(sp=> sp.ch === ch).map((sp, i)=>
    ({ id: genId() + i, block: sp.block, start: sp.start, end: sp.end, text: sp.text, note, ts: stamp }));
  const showId = existing ? existing.id : made[0].id;
  clearSelection();
  // taken out on another device while it was being rewritten: what was written stays
  const said = existing && Object.assign({}, existing, { note, ts: stamp });
  const now = await changeHighlights(ch, (list)=> !existing ? inOrder(list.concat(made))
    : list.some(h=> h.id === existing.id) ? list.map(h=> h.id === existing.id ? Object.assign({}, h, { note, ts: stamp }) : h)
    : inOrder(list.concat(said)));
  const el = elementOf(now), mark = el && el.querySelector('mark.term[data-term="'+showId+'"]');
  if(mark) showTermNote(mark);
}
function clearSelection(){
  const sel = window.getSelection();
  if(sel) sel.removeAllRanges();
}
async function addHighlight(color){
  const spans = selectionSpans();
  closeHlBar();
  if(!spans.length) return;
  const stamp = Date.now(), f = activeFile;
  clearSelection();
  // every chapter's at once, and in the book they were selected in
  await Promise.all([...new Set(spans.map(sp=> sp.ch))].map(ch=>{
    const made = spans.filter(sp=> sp.ch === ch).map((sp, i)=>
      ({ id: genId() + i, block: sp.block, start: sp.start, end: sp.end, color, text: sp.text, ts: stamp }));
    return changeHighlights(ch, (list)=> inOrder(list.concat(made)), f);
  }));
}
async function removeHighlight(ch, id){
  closeHlBar();
  await changeHighlights(ch, (list)=> list.filter(h=> h.id !== id));
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initHighlights(){
  document.addEventListener("selectionchange", ()=>{
    if(!readerScreenVisible() || pageIsPaper()) return;
    clearTimeout(hlSelTimer);
    hlSelTimer = setTimeout(()=>{
      if(hlBarEl && hlBarEl.dataset.pinned) return;
      const sel = window.getSelection();
      if(!sel || sel.isCollapsed || !sel.rangeCount || !inText(sel.getRangeAt(0).commonAncestorContainer)){
        if(hlBarEl && !hlBarEl.dataset.pinned) closeHlBar();
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if(!rect || (!rect.width && !rect.height)) return;
      showHlBar(rect, { colors: true });
    }, 180);
  });
  // tapping an existing highlight offers to take it off again
  readScroll.addEventListener("click", (e)=>{
    if(pageIsPaper() || penBusy() || !readerScreenVisible()) return;
    const term = e.target && e.target.closest && e.target.closest("mark.term");
    if(term){
      e.preventDefault();
      showTermNote(term);
      return;
    }
    const mark = e.target && e.target.closest && e.target.closest("mark.hl");
    if(!mark) return;
    showHlBar(mark.getBoundingClientRect(), { remove: mark.dataset.hl, ch: chapterOf(mark) });
    if(hlBarEl) hlBarEl.dataset.pinned = "1";
  });
  // ...and a tap anywhere else puts it away again
  document.addEventListener("pointerdown", (e)=>{
    if(!hlBarEl || !hlBarEl.dataset.pinned) return;
    if(hlBarEl.contains(e.target)) return;
    if(e.target && e.target.closest && e.target.closest("mark.hl, mark.term")) return;
    closeHlBar();
  });
}
