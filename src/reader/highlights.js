import { readerScreenVisible } from "../app/screens.js";
import { persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { genId } from "../core/text.js";
import { penMode } from "../ink/ink.js";
import { readInner, activeFile, chapterIdx, renderChapter } from "./reader.js";
import { toast } from "../ui/toast.js";

/* ---------------- text highlights -------------------------------------
   Freehand marker was the only way to emphasise anything, which means
   drawing a straight line over a sentence by hand and living with the
   wobble. Selecting the words instead is both exact and, unlike a stroke,
   something the app can list back to you afterwards.

   A highlight is anchored the way ink is — to the block it sits in — but
   by character offsets within that block's text rather than by position,
   so it survives a reflow exactly rather than approximately. */
export const HL_COLORS = [
  { key: "y", css: "#F4C84A", label: "노랑" },
  { key: "g", css: "#8FCB8A", label: "초록" },
  { key: "b", css: "#9CC7E8", label: "파랑" },
  { key: "p", css: "#EE9DBB", label: "분홍" },
];
export const hlColorCss = (key)=> (HL_COLORS.find(c=> c.key === key) || HL_COLORS[0]).css;
export let highlights = [];        // the open chapter's, in document order
export let hlBarEl = null;
export let hlSelTimer = null;
export function hlKey(fileId, idx){ return "hl:" + fileId + ":" + idx; }
export function hlTsMap(f){
  return (f && f.hlTs && typeof f.hlTs === "object") ? f.hlTs : {};
}
export async function loadHighlightsForChapter(){
  const key = activeFile ? hlKey(activeFile.id, chapterIdx) : null;
  const loaded = key ? await S.getJSON(key, []) : [];
  if((activeFile ? hlKey(activeFile.id, chapterIdx) : null) !== key) return;   // the chapter changed meanwhile
  highlights = Array.isArray(loaded) ? loaded : [];
}
// Marks sync on a slower lane than a book edit. Each stroke ending began
// a full upload of the chapter's ink a second and a half later, so steady
// writing meant a Firestore round trip about every two seconds. Leaving
// the reader or the app sends them at once.
export const MARKS_SYNC_DELAY = 10000;
// Book, chapter and list are all taken before the write waits. A turn
// landing during that wait used to move the new chapter's clock instead,
// and the chapter actually marked was never sent.
// The clock moves before the write, in the same moment, so a download of
// this chapter that checks in between knows it has been overtaken.
export async function saveHighlights(){
  const f = activeFile, idx = chapterIdx, list = highlights;
  if(!f) return;
  const chapters = new Set(f.hlChapters || []);
  if(list.length) chapters.add(idx); else chapters.delete(idx);
  f.hlChapters = Array.from(chapters).sort((a,b)=>a-b);
  f.hlTs = Object.assign({}, hlTsMap(f));
  f.hlTs[idx] = Date.now();
  await S.setJSON(hlKey(f.id, idx), list);
  await persistFiles(MARKS_SYNC_DELAY);
}
export function readerBlocks(){
  return Array.from(readInner.children).filter(el=> !(el.classList && el.classList.contains("ink-canvas")));
}
// Offsets inside one block's text, per block the selection touches — a
// selection that runs across a paragraph break becomes one highlight per
// paragraph rather than being refused.
export function selectionSpans(){
  const sel = window.getSelection();
  if(!sel || sel.isCollapsed || !sel.rangeCount) return [];
  const range = sel.getRangeAt(0);
  if(!readInner.contains(range.commonAncestorContainer)) return [];
  const spans = [];
  readerBlocks().forEach((block, bi)=>{
    if(!range.intersectsNode(block)) return;
    const whole = document.createRange();
    whole.selectNodeContents(block);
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
    if(end > start) spans.push({ block: bi, start, end, text: block.textContent.slice(start, end) });
  });
  return spans;
}
export function wrapOffsets(block, start, end, cls, data){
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
export function paintHighlights(){
  const blocks = readerBlocks();
  for(const h of highlights){
    if(h.note && !h.color) continue;
    const at = locateHighlight(h, blocks);
    if(at) wrapOffsets(at.block, at.start, at.end, "hl", { hl: h.id, color: h.color });
  }
  // after the colour, so a term inside a highlight still gets its dot
  for(const h of highlights){
    if(!h.note) continue;
    const at = locateHighlight(h, blocks);
    if(at) wrapOffsets(at.block, at.start, at.end, "term", { term: h.id });
  }
}
// Where a highlight's words are now. It is stored as a block and
// character offsets, which any edit above it shifts — fixing a typo
// early in a paragraph moved every later highlight onto other words. The
// stored words decide: the same place if they are still there, else the
// nearest place they appear, else nowhere (still saved and listed, just
// not painted onto text it no longer belongs to).
export function locateHighlight(h, blocks){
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
/* ---- the little bar that appears over a selection ---- */
export function closeHlBar(){
  if(hlBarEl){ hlBarEl.remove(); hlBarEl = null; }
}
export function placeFloater(el, rect){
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
export function showHlBar(rect, opts){
  closeHlBar();
  const bar = document.createElement("div");
  bar.className = "hl-bar";
  let html = "";
  if(opts.colors){
    html += HL_COLORS.map(c=>
      '<button class="hl-swatch" data-color="'+c.key+'" style="--sw:'+c.css+'" aria-label="'+c.label+' 형광펜"></button>').join("");
    html += '<button class="hl-act" data-act="copy">복사</button>';
    html += '<button class="hl-act" data-act="term">설명</button>';
  }
  if(opts.remove) html += '<button class="hl-act danger" data-act="remove">지우기</button>';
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
      navigator.clipboard.writeText(text).then(()=> toast("복사했어요"), ()=> toast("복사하지 못했어요"));
    }
  });
  const termBtn = bar.querySelector('[data-act="term"]');
  if(termBtn) termBtn.addEventListener("click", ()=>{
    const spans = selectionSpans();
    if(!spans.length){ closeHlBar(); return; }
    openTermEditor(rect, spans);
  });
  const rmBtn = bar.querySelector('[data-act="remove"]');
  if(rmBtn) rmBtn.addEventListener("click", ()=> removeHighlight(opts.remove));
}
// A definition rides with the highlights of its chapter, so it syncs the
// same way. It has no colour of its own: the dot is the only mark.
export function findTerm(spans){
  if(spans.length !== 1) return null;
  const sp = spans[0];
  return highlights.find(h=> h.note && h.block === sp.block && h.text === sp.text) || null;
}
export function openTermEditor(rect, spans, existing){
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
  input.placeholder = "이 용어가 무슨 뜻인지";
  input.value = found && found.note ? found.note : "";
  const acts = document.createElement("div");
  acts.className = "term-acts";
  acts.innerHTML = '<button type="button" data-act="cancel">취소</button>' +
    (found ? '<button type="button" class="danger" data-act="delete">지우기</button>' : '') +
    '<button type="button" class="primary" data-act="save">저장</button>';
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
  if(del) del.addEventListener("click", ()=> removeHighlight(found.id));
  acts.querySelector('[data-act="save"]').addEventListener("click", ()=> saveTerm(spans, found, input.value));
  input.focus();
}
export function showTermNote(mark){
  const h = highlights.find(x=> x.id === mark.dataset.term);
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
  acts.innerHTML = '<button type="button" data-act="edit">고치기</button><button type="button" class="danger" data-act="delete">지우기</button>';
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
    openTermEditor(rect, [{ block: h.block, start: h.start, end: h.end, text: h.text }], h);
  });
  acts.querySelector('[data-act="delete"]').addEventListener("click", ()=> removeHighlight(h.id));
}
export async function saveTerm(spans, existing, raw){
  const note = String(raw || "").trim();
  if(!note){ toast("설명을 입력해 주세요"); return; }
  closeHlBar();
  let showId = existing ? existing.id : null;
  if(existing){
    existing.note = note;
    existing.ts = Date.now();
  } else {
    const stamp = Date.now();
    spans.forEach((sp, i)=>{
      const id = genId() + i;
      if(!showId) showId = id;
      highlights.push({ id, block: sp.block, start: sp.start, end: sp.end, text: sp.text, note, ts: stamp });
    });
    highlights.sort((a,b)=> a.block - b.block || a.start - b.start);
  }
  const sel = window.getSelection();
  if(sel) sel.removeAllRanges();
  await saveHighlights();
  await renderChapter(chapterIdx, false);
  const mark = readInner.querySelector('mark.term[data-term="'+showId+'"]');
  if(mark) showTermNote(mark);
}
export async function addHighlight(color){
  const spans = selectionSpans();
  closeHlBar();
  if(!spans.length) return;
  const stamp = Date.now();
  spans.forEach((sp, i)=>{
    highlights.push({ id: genId() + i, block: sp.block, start: sp.start, end: sp.end,
                      color, text: sp.text, ts: stamp });
  });
  highlights.sort((a,b)=> a.block - b.block || a.start - b.start);
  const sel = window.getSelection();
  if(sel) sel.removeAllRanges();
  await saveHighlights();
  await renderChapter(chapterIdx, false);
}
export async function removeHighlight(id){
  closeHlBar();
  highlights = highlights.filter(h=> h.id !== id);
  await saveHighlights();
  await renderChapter(chapterIdx, false);
}

// Other modules read these directly and change them through here.
export function setHighlights(v){ return (highlights = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initHighlights(){
  document.addEventListener("selectionchange", ()=>{
    if(!readerScreenVisible() || penMode) return;
    clearTimeout(hlSelTimer);
    hlSelTimer = setTimeout(()=>{
      if(hlBarEl && hlBarEl.dataset.pinned) return;
      const sel = window.getSelection();
      if(!sel || sel.isCollapsed || !sel.rangeCount || !readInner.contains(sel.getRangeAt(0).commonAncestorContainer)){
        if(hlBarEl && !hlBarEl.dataset.pinned) closeHlBar();
        return;
      }
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      if(!rect || (!rect.width && !rect.height)) return;
      showHlBar(rect, { colors: true });
    }, 180);
  });
  // tapping an existing highlight offers to take it off again
  readInner.addEventListener("click", (e)=>{
    if(penMode || !readerScreenVisible()) return;
    const term = e.target && e.target.closest && e.target.closest("mark.term");
    if(term){
      e.preventDefault();
      e.stopPropagation();
      showTermNote(term);
      return;
    }
    const mark = e.target && e.target.closest && e.target.closest("mark.hl");
    if(!mark) return;
    e.stopPropagation();
    showHlBar(mark.getBoundingClientRect(), { remove: mark.dataset.hl });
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
