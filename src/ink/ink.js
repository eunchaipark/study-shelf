import { setInkFolded } from "./tools.js";
import { files } from "../core/state.js";
import { chapterShown, inkOnSheet, penOnSheet, refreshSheetInk } from "../reader/flow.js";
import { markClock, notKept, readMarks, writeMarks } from "../reader/marks.js";
import { flowing, paging } from "../reader/mode.js";
import { turnPage } from "../reader/pages.js";
import { readScroll, readInner, readerScreen, activeFile, chapterIdx, goChapter } from "../reader/reader.js";
import { encodeStrokes } from "../sync/ink-wire.js";
import { notify } from "../ui/store.js";

/* ---------------- ink (handwriting) layer ----------------
   Two stacked canvases live inside the chapter (so they scroll with its
   own content), while there is something written there or the pen is out:
   a highlight layer (mix-blend-mode:multiply, so marker strokes sit
   visually behind the text) and an ink layer on top for pen/eraser.
   Strokes are stored per file+chapter, normalized to 0..1 of the content
   box so they rescale when font size / width changes.
   Known limitation: a big font-size change reflows text non-uniformly, so
   ink follows along approximately rather than staying pixel-anchored to a
   specific word. */
export let inkCanvas = null, inkCtx = null;
export let highlightCanvas = null, highlightCtx = null;
export let inkStrokes = [];
let inkAt = -1;             // the clock they were read or saved under (see marks.js); -1 before that
export let inkColor = "#3F3A34";
export let inkSize = 4.5;
export let inkTool = "pen"; // 'pen' | 'highlighter' | 'eraser'
export let penMode = false;
export let inkToolsFolded = false;       // the strip is down to its pill
export let inkDownAt = 0;                // when the current stroke's pointer went down
export let inkPressClosedFlyout = false; // this press put a flyout away, so it is not also a fold
export let inkDrawing = null;
export let inkActivePointerId = null;
export let inkActiveStylusId = null;   // palm rejection: pointerId of the stylus currently down
export let inkLastPenActivityTs = 0;   // palm rejection: ignore touch shortly after/around pen use
export let inkLastPenContactTs = 0;    // the same, counting only the pen touching the glass
export let inkRedoStack = [];          // per-chapter; a fresh stroke clears it, like any undo/redo stack
// the two-finger gesture (scroll, or a sideways page turn) while the pen is out
export let inkGesture = null;            // { lastX, lastY, dx, dy, horizontal, fingers } — sticky until every finger lifts
export let inkLastLoggedButtons = null;  // last-seen button bits, so the log only fires on a change
// Everything above that belongs to one chapter. In 이어서 several chapters
// are on the page, and each brings its own in turn under these names.
export const emptyPad = ()=> ({ strokes: [], at: -1, redo: [], ink: null, inkC: null, hi: null, hiC: null, top: 0, h: 0 });
export const padNow = ()=> ({ strokes: inkStrokes, at: inkAt, redo: inkRedoStack, ink: inkCanvas, inkC: inkCtx, hi: highlightCanvas, hiC: highlightCtx, top: inkWinTop, h: inkWinH });
export function usePad(p){
  inkStrokes = p.strokes; inkAt = p.at; inkRedoStack = p.redo;
  inkCanvas = p.ink; inkCtx = p.inkC; highlightCanvas = p.hi; highlightCtx = p.hiC; inkWinTop = p.top; inkWinH = p.h;
}

export function takeInk({ list, at }){ inkStrokes = list; inkAt = at; inkRedoStack = []; roomForInk(); }
// The open chapter's strokes from storage, unless the page has moved on by
// the time they are here.
export async function loadInk(f, idx, still){
  const got = await readMarks("ink", f, idx).catch(()=> null);
  if(!got || !still()) return;
  takeInk(got);
  if(!flowing() && inkStrokes.some(st=> st && st.block == null)) pinOldStrokes();
  showInk();
  updateInkUndoButtons();
}
// Strokes made before anchoring existed are fractions of the whole chapter's
// height, as 장별 lays it out. They are correct at this instant — this is the
// size they were last seen at — so pinning them to their blocks now is the
// one moment that freezes them where they belong instead of letting them
// drift further. A page of 쪽 넘김 ends in a screenful of space, and a chapter
// with a note under its last line in more than its own, so for the measuring
// it is laid out as it was then. (이어서 leaves them as they are.)
function pinOldStrokes(){
  const mode = readerScreen.dataset.mode, top = readScroll.scrollTop;
  readerScreen.dataset.mode = "chapter";
  readInner.style.paddingBottom = "";
  const boxes = inkBlockBoxes();
  if(boxes.length){
    inkStrokes.forEach(st=> anchorStroke(st, boxes));
    saveInkForChapter();
  }
  readerScreen.dataset.mode = mode;
  roomForInk();
  readScroll.scrollTo({ top, behavior: "instant" });
}
export function saveInkForChapter(){
  if(!activeFile) return Promise.resolve();
  const { at, done } = writeMarks("ink", activeFile, chapterIdx, inkStrokes);
  inkAt = at;
  return done;
}
// Another device's strokes have come in since these were read.
const inkBehind = ()=> !!activeFile && inkAt !== markClock("ink", activeFile, chapterIdx);
// One change to a chapter's strokes as they are stored, whichever chapter is
// open by now.
export async function changeStoredInk(f, idx, change){
  let got;
  try{ got = await readMarks("ink", f, idx); }catch(e){ notKept(e); return; }
  const strokes = change(got.list), { at, done } = writeMarks("ink", f, idx, strokes);
  if(activeFile === f && chapterShown(idx)) inkOnSheet(idx, ()=>{
    takeInk({ list: strokes, at });
    showInk();
    updateInkUndoButtons();
  });
  await done;
}
// What undo, redo and clear work on is the list as it is stored.
async function onFreshInk(fn){
  const f = activeFile, idx = chapterIdx;
  if(inkBehind()){
    await loadInk(f, idx, ()=> activeFile === f && chapterIdx === idx && !inkDrawing);
    if(activeFile !== f || chapterIdx !== idx || inkBehind()) return;
  }
  fn();
}
// Marks for a chapter on the page arrived from another device (see syncNow).
// Mid-stroke, the redraw waits for the pen to lift, and the stroke is then
// added to what arrived rather than to what was on screen.
export async function refreshInk(){
  if(inkDrawing) return;
  if(flowing()){ await refreshSheetInk(); return; }
  if(!inkBehind()) return;
  const f = activeFile, idx = chapterIdx;
  await loadInk(f, idx, ()=> activeFile === f && chapterIdx === idx && !inkDrawing);
}
export let inkPressStrokes = [];   // strokes committed during the current pen press
/* ---- the surface ----
   There only while there is something to show or to write: two canvases
   several screens tall are a lot to carry around a chapter nobody wrote in. */
export function showInk(){
  // (the pen may be put away before it has left the page: that line still ends on it)
  if(!penMode && !inkStrokes.length && !inkDrawing){ dropInk(); return; }
  if(!inkCanvas) setupInkCanvas();
  resizeInkCanvas();
}
// A dropped canvas keeps its pixels until it is garbage collected, and
// iOS counts every live one against a fixed total: quick page turns
// could exhaust it, and drawing then silently stopped working.
export function dropInk(){
  for(const c of [inkCanvas, highlightCanvas]) if(c){ c.width = c.height = 0; c.remove(); }
  inkCanvas = inkCtx = highlightCanvas = highlightCtx = null;
  inkWinTop = inkWinH = 0;
}
export function setupInkCanvas(){
  highlightCanvas = document.createElement("canvas");
  highlightCanvas.className = "ink-canvas highlight-layer";
  readInner.appendChild(highlightCanvas);
  highlightCtx = highlightCanvas.getContext("2d");

  inkCanvas = document.createElement("canvas");
  inkCanvas.className = "ink-canvas" + (penMode ? "" : " inactive");
  readInner.appendChild(inkCanvas);
  inkCtx = inkCanvas.getContext("2d");

  wireInkPointerEvents();
}
/* ---- the ink surface is a window onto the chapter, not the whole of it --
   A canvas spanning the entire chapter is what forced the earlier
   resolution clamp: browsers cap a canvas's dimensions and area, and at
   full device pixel ratio a long chapter blew past both — 1137x323889 was
   asked for on a 107,963px chapter, and the canvas came back alive but
   inert, drawing nothing at all. Even well short of the cap it was
   ruinous: ~546MB across the two layers for a 20,000px chapter, and every
   committed stroke repainted all of it.

   Instead the canvases cover the viewport plus a screen's worth of margin
   either side, positioned inside the (natively scrolled) content. They
   only move when the reader scrolls past that margin, so scrolling stays
   free, memory is bounded by the screen rather than the chapter, and the
   backing store is always full resolution however long the chapter is. */
export let inkWinTop = 0;     // window's offset within readInner, in CSS px
export let inkWinH = 0;
export const strokeBounds = new WeakMap(); // stroke -> normalized bbox, for culling
// The chapter's height without the ink surface: the canvases sit inside
// readInner, so its scrollHeight counted them. After the text shrank
// (smaller type, rotating to landscape) the window then held the page at
// its old height — measured off itself — and the screen could go blank
// below the real end. offsetHeight comes from the text alone.
export function inkContentSize(){
  return { w: readInner.clientWidth, h: Math.max(1, readInner.offsetHeight) };
}
export function layoutInkWindow(force){
  if(!inkCanvas || !highlightCanvas) return false;
  const { w, h } = inkContentSize();
  const viewH = readScroll.clientHeight || 1;
  const margin = Math.max(240, Math.round(viewH));
  const visTop = readScroll.scrollTop - readInner.offsetTop;
  // the part of the chapter that is on the screen: all of it can be, or
  // (in 이어서) only its first or last lines
  const from = Math.max(0, Math.min(h, visTop)), to = Math.max(0, Math.min(h, visTop + viewH));

  // still inside the current window (and nothing resized)? nothing to do —
  // this is the common case on every scroll event
  if(!force && from >= inkWinTop && to <= inkWinTop + inkWinH && inkCanvas.style.width === w + "px"){
    return false;
  }
  const top = Math.round(Math.max(0, Math.min(h - 1, visTop - margin)));
  const winH = Math.max(1, Math.round(Math.min(h, visTop + viewH + margin)) - top);
  inkWinTop = top;
  inkWinH = winH;

  const dpr = window.devicePixelRatio || 1;
  [inkCanvas, highlightCanvas].forEach(c=>{
    c.width = Math.max(1, Math.round(w * dpr));
    c.height = Math.max(1, Math.round(winH * dpr));
    c.style.width = w + "px";
    c.style.height = winH + "px";
    c.style.top = top + "px";
  });
  // content coordinates in, window pixels out
  inkCtx.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
  highlightCtx.setTransform(dpr, 0, 0, dpr, 0, -top * dpr);
  return true;
}
export function resizeInkCanvas(){
  if(inkCanvas) roomForInk();
  if(layoutInkWindow(true)) redrawInk();
}
// 쪽 넘김 can leave most of a page free under a chapter's last line, and a
// note written there reaches lower than the chapter does in the other ways
// of reading. It goes on that far then, rather than cut the note off.
const ROOM_BELOW = 96;      // .read-inner's own, in reading.css
function roomForInk(){
  let room = 0;
  if(!paging()){
    const boxes = inkBlockBoxes(), end = boxes.length ? boxes[boxes.length - 1].top + boxes[boxes.length - 1].height : 0;
    for(const s of inkStrokes){
      if(s.block == null || !boxes.length) continue;
      const m = strokeYMap(s, 0, boxes);
      room = Math.max(room, m.off + boundsOf(s).y1 * m.scale + (s.width || 8) + 16 - end);
    }
  }
  const pad = room > ROOM_BELOW && room < 8000 ? Math.ceil(room) + "px" : "";
  if(readInner.style.paddingBottom !== pad) readInner.style.paddingBottom = pad;
}
// Scrolling only costs anything on the rare frame that leaves the margin.
export function syncInkWindow(){
  if(inkDrawing) return;            // never move the surface mid-stroke
  if(layoutInkWindow(false)) redrawInk();
}
export function ctxForTool(tool){ return tool==="highlighter" ? highlightCtx : inkCtx; }
export function applyStrokeStyle(ctx, tool, color, width){
  ctx.lineJoin = "round";
  if(tool==="eraser"){
    ctx.globalCompositeOperation = "destination-out";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = "#000";
    ctx.lineWidth = width;
    ctx.lineCap = "round";
  } else if(tool==="highlighter"){
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 0.45;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "butt";
  } else {
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
  }
}
/* ---- strokes are anchored to the block they were written on ------------
   Coordinates used to be a fraction of the whole chapter, which only holds
   while the chapter stays exactly as tall as it was when the stroke was
   made. Change the reading size and the text reflows — and not uniformly,
   since headings, images and code blocks each grow by different amounts —
   so a line drawn under one sentence ended up somewhere else entirely.

   Each stroke now records which top-level block it was written over and
   stores y as a fraction of that block, so it moves and stretches with the
   paragraph it belongs to. x stays a fraction of the column, which the
   reading size does not change.

   The block index is simply its position among readInner's children: the
   chapter is rebuilt from the same markdown every time, so that order is
   stable. Editing the markdown can shift it — ink drifting after an edit
   is expected either way — and an index past the end falls back to the
   last block that does exist rather than collapsing to the top. */
export function inkBlockBoxes(){
  const out = [];
  for(const el of readInner.children){
    if(el.classList && el.classList.contains("ink-canvas")) continue;
    out.push({ top: el.offsetTop, height: Math.max(1, el.offsetHeight) });
  }
  return out;
}
export function strokeYMap(stroke, h, boxes){
  if(stroke.block == null || !boxes || !boxes.length) return { off: 0, scale: h };
  const box = boxes[Math.min(stroke.block, boxes.length - 1)];
  return { off: box.top, scale: box.height };
}
// Chapter-relative in, block-relative out. Anchors on the stroke's own
// vertical middle, so a long underline belongs to the line it underlines
// rather than to whichever block its first point happened to land in.
export function anchorStroke(stroke, boxes){
  if(!stroke || !stroke.points || !stroke.points.length || stroke.block != null) return;
  const h = inkContentSize().h;
  boxes = boxes || inkBlockBoxes();
  if(!boxes.length) return;
  let y0 = Infinity, y1 = -Infinity;
  for(const p of stroke.points){ if(p[1] < y0) y0 = p[1]; if(p[1] > y1) y1 = p[1]; }
  if(y0 === Infinity) return;
  const midPx = ((y0 + y1) / 2) * h;
  let idx = -1;
  for(let i = 0; i < boxes.length; i++){
    if(midPx >= boxes[i].top && midPx < boxes[i].top + boxes[i].height){ idx = i; break; }
  }
  if(idx === -1){
    // written in the margin between two blocks — take the nearer one
    let bestD = Infinity;
    for(let i = 0; i < boxes.length; i++){
      const d = Math.abs(boxes[i].top + boxes[i].height / 2 - midPx);
      if(d < bestD){ bestD = d; idx = i; }
    }
  }
  if(idx < 0) return;
  const box = boxes[idx];
  stroke.block = idx;
  stroke.points = stroke.points.map(p=> [p[0], (p[1] * h - box.top) / box.height]);
  strokeBounds.delete(stroke);
}
// Smooths a raw point list into a quadratic-curve path: each real point
// becomes a curve control point, with the midpoint between consecutive
// points as the curve's on-path endpoint — the standard freehand-smoothing
// technique, avoids the faceted look of plain point-to-point lineTo.
export function tracePath(ctx, points, w, yOff, yScale){
  const Y = t => yOff + t * yScale;
  if(points.length === 1){
    const p = points[0];
    ctx.moveTo(p[0]*w, Y(p[1]));
    ctx.lineTo(p[0]*w, Y(p[1]));
    return;
  }
  ctx.moveTo(points[0][0]*w, Y(points[0][1]));
  let i;
  for(i=1;i<points.length-1;i++){
    const cx = (points[i][0]+points[i+1][0])/2*w;
    const cy = Y((points[i][1]+points[i+1][1])/2);
    ctx.quadraticCurveTo(points[i][0]*w, Y(points[i][1]), cx, cy);
  }
  const last = points[points.length-1];
  ctx.lineTo(last[0]*w, Y(last[1]));
}
// Cached per stroke so a chapter with hundreds of them only pays for the
// handful actually on screen. The bounds are in the stroke's own
// coordinates; where those land depends on its block, so the mapping is
// applied at the point of use.
export function boundsOf(stroke){
  let b = strokeBounds.get(stroke);
  if(b) return b;
  let y0 = Infinity, y1 = -Infinity;
  for(const p of stroke.points || []){
    if(p[1] < y0) y0 = p[1];
    if(p[1] > y1) y1 = p[1];
  }
  b = { y0, y1 };
  strokeBounds.set(stroke, b);
  return b;
}
export function strokeInWindow(stroke, h, boxes){
  const b = boundsOf(stroke);
  if(b.y0 === Infinity) return false;
  const m = strokeYMap(stroke, h, boxes);
  const pad = (stroke.width || 8) + 4;
  return m.off + b.y1 * m.scale + pad >= inkWinTop
      && m.off + b.y0 * m.scale - pad <= inkWinTop + inkWinH;
}
export function paintStroke(stroke, w, h, only, boxes){
  if(!stroke.points || stroke.points.length < 1) return;
  const m = strokeYMap(stroke, h, boxes);
  // An eraser has to reach the highlighter too — it used to be applied
  // only to the pen layer, so marker strokes simply could not be rubbed
  // out. Replayed in order on each layer, so it erases exactly what was
  // laid down before it.
  let targets = stroke.tool === "eraser" ? [inkCtx, highlightCtx] : [ctxForTool(stroke.tool)];
  if(only) targets = targets.filter(c=> c === only);
  for(const ctx of targets){
    ctx.save();
    applyStrokeStyle(ctx, stroke.tool, stroke.color, stroke.width);
    ctx.beginPath();
    tracePath(ctx, stroke.points, w, m.off, m.scale);
    ctx.stroke();
    ctx.restore();
  }
}
// clear in device pixels: the contexts carry the window's translate, so
// clearing in content coordinates would miss part of the surface
export function clearInkSurfaces(){
  [inkCtx, highlightCtx].forEach(ctx=>{
    ctx.save();
    ctx.setTransform(1,0,0,1,0,0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.restore();
  });
}
export function redrawInk(){
  if(!inkCtx || !highlightCtx) return;
  const { w, h } = inkContentSize();
  const boxes = inkBlockBoxes();   // measured once for the whole pass
  clearInkSurfaces();
  for(const s of inkStrokes){
    if(strokeInWindow(s, h, boxes)) paintStroke(s, w, h, null, boxes);
  }
  if(inkDrawing) paintStroke(inkDrawing, w, h, null, boxes);
}
// geo is the surface's size and screen position, read once per event
// rather than once per coalesced sample (a stylus sends dozens a frame)
export function inkGeometry(){
  const { w, h } = inkContentSize();
  return { w, h, rect: inkCanvas.getBoundingClientRect() };
}
export function pointerToNorm(e, geo){
  const { w, h, rect } = geo || inkGeometry();
  // rect.top is the window's top edge on screen, i.e. content y
  // inkWinTop — so the offset within the canvas has to be added back on
  return [ (e.clientX-rect.left)/w, (inkWinTop + (e.clientY-rect.top))/h ];
}
// Sub-pixel duplicates add nothing to how a stroke looks and a great deal
// to what has to be stored and synced, so a sample has to actually move.
export const INK_MIN_STEP = 0.7;
export function appendInkPoint(ev, geo){
  const pt = pointerToNorm(ev, geo);
  const pts = inkDrawing.points;
  const prev = pts[pts.length-1];
  const dx = (pt[0]-prev[0])*geo.w, dy = (pt[1]-prev[1])*geo.h;
  if(dx*dx + dy*dy < INK_MIN_STEP*INK_MIN_STEP) return null;
  pts.push(pt);
  return prev;
}
export let highlightPreviewRaf = 0;
export function scheduleHighlightPreview(){
  if(highlightPreviewRaf) return;
  highlightPreviewRaf = requestAnimationFrame(()=>{
    highlightPreviewRaf = 0;
    if(!highlightCtx) return;
    const { w, h } = inkContentSize();
    highlightCtx.save();
    highlightCtx.setTransform(1,0,0,1,0,0);
    highlightCtx.clearRect(0,0,highlightCtx.canvas.width, highlightCtx.canvas.height);
    highlightCtx.restore();
    const boxes = inkBlockBoxes();
    for(const st of inkStrokes){
      if((st.tool === "highlighter" || st.tool === "eraser") && strokeInWindow(st, h, boxes)) paintStroke(st, w, h, highlightCtx, boxes);
    }
    if(inkDrawing && inkDrawing.tool === "highlighter") paintStroke(inkDrawing, w, h, highlightCtx, boxes);
  });
}
export function strokeWidthFor(e, toolOverride){
  const tool = toolOverride || inkTool;
  if(tool==="eraser") return inkSize*2.4;
  if(tool==="highlighter") return inkSize*3.2;
  const pressure = e.pressure && e.pressure>0 ? e.pressure : 0.5;
  return inkSize*(0.6+pressure*0.8);
}
export function undoLastStroke(){
  return onFreshInk(()=>{
    if(inkStrokes.length===0) return;
    inkRedoStack.push(inkStrokes.pop());
    saveInkForChapter();
    redrawInk();
    updateInkUndoButtons();
  });
}
export function redoLastStroke(){
  return onFreshInk(()=>{
    if(inkRedoStack.length===0) return;
    inkStrokes.push(inkRedoStack.pop());
    saveInkForChapter();
    redrawInk();
    updateInkUndoButtons();
  });
}
// Everything written in the open chapter, taken off. Answers with the way to
// put it back: under whatever has been written since, open or not by then. A
// device that hadn't heard of it may have sent the same strokes along with
// one more: those that are there again are not put back twice.
export async function wipeInk(){
  let back = null;
  await onFreshInk(()=>{
    if(!inkStrokes.length) return;
    const f = activeFile, idx = chapterIdx, wiped = inkStrokes;
    inkStrokes = []; inkRedoStack = [];
    saveInkForChapter();
    redrawInk();
    updateInkUndoButtons();
    back = ()=> files.includes(f) ? changeStoredInk(f, idx, (now)=>{
      const there = new Set(now.map(s=> encodeStrokes([s])));
      return wiped.filter(s=> !there.has(encodeStrokes([s]))).concat(now);
    }) : null;
  });
  return back;
}
export function updateInkUndoButtons(){ notify(); }
// Brush-size cursor ring: only for pen/mouse (hover-capable pointers) — a
// finger already sits exactly where it draws, so a trailing DOM circle
// would just be visual noise for touch input.
export let inkCursorEl = null;
export function ensureInkCursor(){
  if(!inkCursorEl){
    inkCursorEl = document.createElement("div");
    inkCursorEl.className = "ink-cursor";
    document.body.appendChild(inkCursorEl);
  }
  return inkCursorEl;
}
export function updateInkCursor(e, width, toolOverride){
  if(e.pointerType === "touch"){ hideInkCursor(); return; }
  const el = ensureInkCursor();
  const w = Math.max(6, width);
  el.style.display = "block";
  el.style.width = w+"px";
  el.style.height = w+"px";
  // transform (not left/top) so this doesn't force a layout recalc on
  // every single pointermove while the canvas is also busy redrawing
  el.style.transform = "translate("+e.clientX+"px,"+e.clientY+"px) translate(-50%,-50%)";
  const tool = toolOverride || inkTool;
  if(tool==="eraser"){
    el.style.borderRadius = "50%";
    el.style.border = "1.5px solid rgba(63,58,52,.55)";
    el.style.background = "rgba(63,58,52,.08)";
  } else if(tool==="highlighter"){
    el.style.borderRadius = "3px";
    el.style.border = "1px solid rgba(63,58,52,.35)";
    el.style.background = inkColor;
    el.style.opacity = "0.5";
  } else {
    el.style.borderRadius = "50%";
    el.style.border = "1px solid rgba(255,255,255,.65)";
    el.style.background = inkColor;
    el.style.opacity = "0.55";
  }
}
export function hideInkCursor(){ if(inkCursorEl) inkCursorEl.style.display = "none"; }
/* Two fingers, while the pen is out. One finger draws, so two are the
   hand: dragged up or down they scroll, dragged clearly sideways they
   turn the page, with the column following the fingers a little so the
   gesture can be seen taking.

   This runs on touch events rather than pointer events: a touch event
   carries every finger that is down, so there is no per-pointer
   bookkeeping to get out of step — a pointerup that never reached the
   canvas (the finger wandered off it, or the browser cancelled that one
   pointer when the second landed) used to leave a phantom finger behind
   and the gesture dead until the next reload. */
export function inkTouchCentroid(touches){
  let x=0, y=0;
  for(let i=0;i<touches.length;i++){ x+=touches[i].clientX; y+=touches[i].clientY; }
  return { x: x/touches.length, y: y/touches.length };
}
export const INK_TURN_DOMINANCE = 1.5;   // sideways at least this many times the up-and-down before it is a turn
export function inkTurnThreshold(){ return Math.max(80, window.innerWidth * 0.22); }
export function inkGesturePreview(dx){
  // the column leans with the fingers; a quarter of the drag is enough to feel it
  readInner.style.transition = "none";
  readInner.style.transform = dx ? "translateX(" + Math.round(dx * 0.25) + "px)" : "";
}
export function inkGestureRelease(turning){
  if(turning){ readInner.style.transition = ""; readInner.style.transform = ""; return; }
  readInner.style.transition = "transform .18s var(--ease)";
  readInner.style.transform = "";
  setTimeout(()=>{ readInner.style.transition = ""; }, 220);
}
export const inkGestureEnd = (e)=>{
  if(!inkGesture) return;
  if(e.touches.length > 0){
    // a finger lifted but not the last: carry on from the new centroid
    const c = inkTouchCentroid(e.touches);
    inkGesture.lastX = c.x; inkGesture.lastY = c.y;
    return;
  }
  const g = inkGesture;
  inkGesture = null;
  const over = e.type === "touchcancel";
  const turn = !over && g.horizontal && Math.abs(g.dx) > inkTurnThreshold();
  inkGestureRelease(turn);
  if(turn){ if(paging()) turnPage(g.dx < 0 ? 1 : -1); else goChapter(g.dx < 0 ? 1 : -1); }
  // there is nothing to scroll in 쪽 넘김: up and down turn the page as well
  else if(!over && paging() && !g.horizontal && Math.abs(g.dy) > 64) turnPage(g.dy < 0 ? 1 : -1);
};
// Pointer Events' button-bit convention for a stylus barrel button is
// inconsistent across Android/Samsung builds (and some intercept the
// S Pen button for a system gesture before it reaches the page), so
// these values stay worth having when something misbehaves. They go to
// the console only now: this used to paint a black diagnostic panel
// across the bottom of the screen, and it shipped — so every S Pen user
// got a debug console over their book the moment the pen touched down.
export function inkDebugLog(msg){ console.log("[ink]", msg); }
// Stylus side/barrel button switches to eraser while held — Samsung S Pen
// and most active styluses report this via Pointer Events, but which bit
// isn't fully consistent across Android/Samsung builds: the W3C
// convention is buttons bit 2 ("secondary button"), but some
// implementations instead set bit 32 (the "eraser" bit, normally meant
// for physically flipping a Wacom-style pen to its eraser end) for a
// barrel-button press since that's semantically what it's requesting.
// Checking both costs nothing and covers either convention. (Apple
// Pencil has no barrel button — its double-tap isn't exposed to web
// pages at all, only to native code via UIPencilInteraction.)
export function isBarrelHeld(e){ return e.pointerType==="pen" && !!(e.buttons & (2|32)); }
export function wireInkPointerEvents(){
  inkCanvas.addEventListener("pointerdown", (e)=>{
    if(!penMode) return;
    if(e.pointerType==="touch"){
      if(inkGesture) return;   // two fingers are down: this one is the hand, not the pen
      // Palm rejection: while (or just after) a stylus is in contact,
      // ignore touch input entirely so a resting palm doesn't leave stray marks.
      const recentPen = Date.now()-inkLastPenActivityTs < 700;
      if(inkActiveStylusId!==null || recentPen) return;
    }
    if(e.pointerType==="pen"){ inkActiveStylusId = e.pointerId; inkLastPenActivityTs = inkLastPenContactTs = Date.now(); }
    e.preventDefault();
    penOnSheet(e.currentTarget);      // the chapter under the pen is the one written in
    if(layoutInkWindow(false)) redrawInk();
    const barrelHeld = isBarrelHeld(e);
    if(e.pointerType==="pen") inkDebugLog("pen down: button="+e.button+" buttons="+e.buttons+" barrelHeld="+barrelHeld);
    const tool = barrelHeld ? "eraser" : inkTool;
    inkActivePointerId = e.pointerId;
    inkDownAt = Date.now();
    inkPressStrokes = [];
    try{ inkCanvas.setPointerCapture(e.pointerId); }catch(err){}
    const width = strokeWidthFor(e, tool);
    updateInkCursor(e, width, tool);
    inkDrawing = { tool, color:inkColor, width, points:[pointerToNorm(e)] };
  });
  inkCanvas.addEventListener("pointermove", (e)=>{
    if(!penMode) return;
    if(e.pointerType==="touch" && inkGesture) return;   // the hand is scrolling or turning the page
    if(e.pointerType==="pen"){
      inkLastPenActivityTs = Date.now();
      if((e.buttons & 1) || e.pressure > 0) inkLastPenContactTs = inkLastPenActivityTs;
      if(e.buttons !== inkLastLoggedButtons){ inkDebugLog("pen move: button="+e.button+" buttons="+e.buttons); inkLastLoggedButtons = e.buttons; }
    }
    // Mid-stroke button toggle: pressing/releasing the barrel button
    // *while already drawing* (not just at the moment the tip touches
    // down) commits what's drawn so far as one stroke and starts a fresh
    // one with the new tool, so it isn't locked in only at stroke-start.
    if(inkDrawing && e.pointerType==="pen" && e.pointerId===inkActivePointerId){
      const wantTool = isBarrelHeld(e) ? "eraser" : inkTool;
      if(wantTool !== inkDrawing.tool){
        // read the hand-off point before anchoring rewrites the committed
        // stroke's coordinates — the new stroke is still chapter-relative
        const lastPt = inkDrawing.points[inkDrawing.points.length-1].slice();
        if(inkDrawing.points.length>1){
          anchorStroke(inkDrawing);
          inkStrokes.push(inkDrawing);
          inkPressStrokes.push(inkDrawing);   // saved when the pen lifts, however short what follows
          inkRedoStack = [];
        }
        inkDrawing = { tool:wantTool, color:inkColor, width:strokeWidthFor(e, wantTool), points:[lastPt] };
      }
    }
    const tool = inkDrawing ? inkDrawing.tool : (isBarrelHeld(e) ? "eraser" : inkTool);
    updateInkCursor(e, strokeWidthFor(e, tool), tool);
    if(!inkDrawing || e.pointerId !== inkActivePointerId) return;
    e.preventDefault();
    const geo = inkGeometry();
    const { w, h } = geo;
    // A stylus samples far faster than the display refreshes and the
    // browser merges those samples into one move event; asking for the
    // coalesced list back recovers the parts of the stroke that were
    // being thrown away, which is most of the detail in a fast flick.
    const coalesced = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    const samples = (coalesced && coalesced.length) ? coalesced : [e];
    const isHighlighter = inkDrawing.tool === "highlighter";
    const targets = inkDrawing.tool === "eraser" ? [inkCtx, highlightCtx] : [ctxForTool(inkDrawing.tool)];
    const pts = inkDrawing.points;
    const firstNew = pts.length;   // everything appended below is new
    for(const ev of samples) appendInkPoint(ev, geo);
    const moved = pts.length > firstNew;
    // the new samples chain on from the last committed point, so they go
    // down as one path per event rather than a styled segment per sample
    if(moved && !isHighlighter){   // the highlighter is repainted as one path below
      for(const ctx of targets){
        ctx.save();
        applyStrokeStyle(ctx, inkDrawing.tool, inkDrawing.color, inkDrawing.width);
        ctx.beginPath();
        ctx.moveTo(pts[firstNew-1][0]*w, pts[firstNew-1][1]*h);
        for(let i=firstNew; i<pts.length; i++) ctx.lineTo(pts[i][0]*w, pts[i][1]*h);
        ctx.stroke();
        ctx.restore();
      }
    }
    // A translucent marker drawn segment by segment doubles up at every
    // joint, so the live stroke read as a string of dark blobs until you
    // lifted the pen and it snapped to an even band. Repaint the whole
    // layer as one path instead.
    if(isHighlighter && moved) scheduleHighlightPreview();
  });
  const endStroke = (e)=>{
    if(e && e.pointerType==="pen"){
      inkDebugLog("pen up ("+e.type+"): button="+e.button+" buttons="+e.buttons+" committedTool="+(inkDrawing&&inkDrawing.tool));
      inkLastLoggedButtons = null;
    }
    if(e && e.pointerType==="pen" && e.pointerId===inkActiveStylusId) inkActiveStylusId = null;
    if(!inkDrawing || (e && e.pointerId!==undefined && e.pointerId!==inkActivePointerId)) return;
    const finished = inkDrawing;
    inkDrawing = null;
    // Strokes committed earlier in this press (a barrel-button switch) are
    // saved here too. Lifting the pen right after a switch used to leave
    // them on screen but unsaved, so the erased ink came back later.
    const committed = inkPressStrokes;
    inkPressStrokes = [];
    if(finished.points.length>1){
      anchorStroke(finished);
      inkStrokes.push(finished);
      committed.push(finished);
    }
    if(committed.length){
      inkRedoStack = [];
      if(inkBehind()) changeStoredInk(activeFile, chapterIdx, (stored)=> stored.concat(committed));
      else {
        saveInkForChapter();
        updateInkUndoButtons();
        // the live preview drew plain segments for low-latency feedback;
        // redraw now so the committed stroke gets the smoothed curve treatment
        redrawInk();
      }
    }
    // A touch that never moved draws nothing, so it can mean something
    // else: fold the tools away for a clear page, or bring them back.
    else if(e && e.type === "pointerup" && Date.now() - inkDownAt < 350 && !inkPressClosedFlyout) setInkFolded(!inkToolsFolded);
    inkActivePointerId = null;
    if(!committed.length) refreshInk();
  };
  inkCanvas.addEventListener("pointerup", endStroke);
  inkCanvas.addEventListener("pointercancel", endStroke);
  inkCanvas.addEventListener("pointerleave", (e)=>{
    if(e.pointerId===inkActivePointerId) endStroke(e);
    hideInkCursor();
  });
  // Some browsers treat a stylus barrel-button press like a right-click
  // and fire a native context menu on/after it — block that while
  // drawing so it can't pop up and swallow the rest of the gesture.
  inkCanvas.addEventListener("contextmenu", (e)=>{ if(penMode) e.preventDefault(); });
}

// Other modules read these directly and change them through here.
export function setInkStrokes(v, at){ inkStrokes = v; inkAt = at; inkRedoStack = []; inkDrawing = null; inkActivePointerId = null; }
export function setInkColor(v){ return (inkColor = v); }
export function setInkSize(v){ return (inkSize = v); }
export function setInkTool(v){ return (inkTool = v); }
export function assignPenMode(v){ return (penMode = v); }
export function setInkToolsFolded(v){ return (inkToolsFolded = v); }
export function setInkPressClosedFlyout(v){ return (inkPressClosedFlyout = v); }
export function setInkDrawing(v){ return (inkDrawing = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initInk(){
  readScroll.addEventListener("touchstart", (e)=>{
    if(!penMode) return;
    // Only fingers count, and not at all while the pen is writing: a palm
    // resting beside the pen (two contacts, or one where the browser lists
    // the pen as a touch too) was read as the two-finger gesture, which
    // threw the stroke away and scrolled the page out from under it.
    // (Touching, not hovering: a pen held above the glass reports moves too,
    // and counting those froze two-finger scrolling for S Pen users.)
    if(inkActiveStylusId !== null || Date.now() - inkLastPenContactTs < 700) return;
    let fingers = 0;
    for(let i = 0; i < e.touches.length; i++) if(e.touches[i].touchType !== "stylus") fingers++;
    if(fingers < 2) return;
    // A second finger landing mid-stroke means "hand", not "draw": drop the
    // dot or short line the first finger left in the moment before it.
    if(inkDrawing){ inkDrawing = null; inkActivePointerId = null; redrawInk(); }
    const c = inkTouchCentroid(e.touches);
    if(!inkGesture) inkGesture = { lastX: c.x, lastY: c.y, dx: 0, dy: 0, horizontal: false };
    else { inkGesture.lastX = c.x; inkGesture.lastY = c.y; }   // a third finger: no jump
    if(e.cancelable) e.preventDefault();
  }, { passive: false });
  readScroll.addEventListener("touchmove", (e)=>{
    if(!inkGesture) return;
    if(e.cancelable) e.preventDefault();
    const c = inkTouchCentroid(e.touches);
    const mx = c.x - inkGesture.lastX, my = c.y - inkGesture.lastY;
    inkGesture.lastX = c.x; inkGesture.lastY = c.y;
    inkGesture.dx += mx; inkGesture.dy += my;
    // decide the axis once there is enough movement to tell; once sideways,
    // stop scrolling so the page does not wobble under the turn
    if(!inkGesture.horizontal && !flowing() && Math.abs(inkGesture.dx) > 20 && Math.abs(inkGesture.dx) > Math.abs(inkGesture.dy) * INK_TURN_DOMINANCE){
      inkGesture.horizontal = true;
    }
    if(inkGesture.horizontal){ inkGesturePreview(inkGesture.dx); return; }
    // .read-scroll has scroll-behavior:smooth for deliberate jumps; that
    // would animate every one of these per-frame drags, so bypass it
    if(my && !paging()) readScroll.scrollTo({ top: readScroll.scrollTop - my, behavior: "instant" });
  }, { passive: false });
  readScroll.addEventListener("touchend", inkGestureEnd, { passive: true });
  readScroll.addEventListener("touchcancel", inkGestureEnd, { passive: true });
}
