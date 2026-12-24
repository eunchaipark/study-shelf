import { syncBackGuard } from "../app/back.js";
import { readerScreenVisible } from "../app/screens.js";
import { firstTime } from "../core/hints.js";
import { escapeHtml } from "../core/text.js";
import { penBusy } from "../ink/ink.js";
import { pageIsPaper } from "../ink/pen.js";
import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";
import { ui } from "../ui/ui-state.js";
import { touchFirst } from "./bars.js";
import { hlBarEl } from "./highlights.js";
import { paging } from "./mode.js";
import { tapTurns } from "./pages.js";
import { readInner, readScroll, readerScreen } from "./reader.js";

/* ---- full-screen image viewer ------------------------------------------
   A diagram scaled into a ~380px reading column is unreadable on a phone,
   and the page itself cannot be pinched: the app owns the whole viewport
   as a fixed layout, so the browser's own zoom has nothing to work with.
   Tapping a picture opens it on its own, with pinch, drag and double-tap. */
export let imgZoomEl = null;
export function closeImageZoom(){
  if(!imgZoomEl) return;
  const el = imgZoomEl;
  imgZoomEl = null;
  el.classList.remove("show");
  el.style.pointerEvents = "none";      // on its way out it takes no more taps
  setTimeout(()=>{ if(el.parentNode) el.remove(); }, 200);
  syncBackGuard();
}
function openImageZoom(src, alt){
  if(!src || imgZoomEl) return;
  const wrap = document.createElement("div");
  wrap.className = "img-zoom";
  wrap.innerHTML =
    '<img alt="">' +
    '<button class="img-zoom-close" aria-label="' + escapeHtml(tr("close")) + '"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="img-zoom-hint">' + escapeHtml(tr("zoom.hint")) + '</div>';
  const img = wrap.querySelector("img");
  img.src = src;
  img.alt = alt || "";
  document.body.appendChild(wrap);
  imgZoomEl = wrap;
  syncBackGuard();
  requestAnimationFrame(()=> wrap.classList.add("show"));

  let scale = 1, tx = 0, ty = 0;
  const pointers = new Map();
  let pinchDist = 0, pinchScale = 1, pinchMid = null, panFrom = null;
  let moved = 0, lastTap = 0;

  // keep the picture from being dragged off into nothing: at 1x it stays
  // centred, and beyond that it may only pan as far as its own overflow
  function clamp(){
    const r = img.getBoundingClientRect();
    const w = r.width / scale, h = r.height / scale;   // laid-out size
    const overX = Math.max(0, (w * scale - window.innerWidth) / 2);
    const overY = Math.max(0, (h * scale - window.innerHeight) / 2);
    tx = Math.min(overX, Math.max(-overX, tx));
    ty = Math.min(overY, Math.max(-overY, ty));
  }
  function apply(){
    clamp();
    img.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + scale + ")";
    img.style.transformOrigin = "center center";
  }
  function zoomTo(next, cx, cy){
    const prev = scale;
    scale = Math.min(6, Math.max(1, next));
    if(scale === 1){ tx = 0; ty = 0; }
    else if(cx != null){
      // keep the point under the fingers where it is
      const k = scale / prev;
      tx = cx - (cx - tx) * k;
      ty = cy - (cy - ty) * k;
    }
    apply();
  }

  wrap.addEventListener("pointerdown", (e)=>{
    if(e.target.closest(".img-zoom-close")) return;
    try{ wrap.setPointerCapture(e.pointerId); }catch(err){}
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
    if(pointers.size === 2){
      const [a, b] = [...pointers.values()];
      pinchDist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      pinchScale = scale;
      pinchMid = { x: (a.x + b.x) / 2 - window.innerWidth / 2, y: (a.y + b.y) / 2 - window.innerHeight / 2 };
    } else {
      panFrom = { x: e.clientX - tx, y: e.clientY - ty };
    }
  });
  wrap.addEventListener("pointermove", (e)=>{
    const p = pointers.get(e.pointerId);
    if(!p) return;
    moved += Math.abs(e.clientX - p.x) + Math.abs(e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;
    if(pointers.size >= 2){
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      zoomTo(pinchScale * (d / pinchDist), pinchMid.x, pinchMid.y);
    } else if(panFrom && scale > 1){
      tx = e.clientX - panFrom.x;
      ty = e.clientY - panFrom.y;
      apply();
    }
  });
  function release(e){
    pointers.delete(e.pointerId);
    if(pointers.size < 2) pinchMid = null;
    if(pointers.size === 1){
      const only = [...pointers.values()][0];
      panFrom = { x: only.x - tx, y: only.y - ty };
    }
    if(pointers.size === 0){
      if(moved < 8){
        const now = Date.now();
        if(now - lastTap < 300){          // double tap toggles
          lastTap = 0;
          zoomTo(scale > 1.2 ? 1 : 2.5,
                 e.clientX - window.innerWidth / 2, e.clientY - window.innerHeight / 2);
        } else {
          lastTap = now;
          // a single tap closes, unless it turns out to be the first half
          // of a double tap
          setTimeout(()=>{ if(lastTap === now && imgZoomEl === wrap) closeImageZoom(); }, 300);
        }
      }
      panFrom = null;
    }
  }
  wrap.addEventListener("pointerup", release);
  wrap.addEventListener("pointercancel", release);
  wrap.querySelector(".img-zoom-close").addEventListener("click", (e)=>{ e.stopPropagation(); closeImageZoom(); });
  apply();
}

/* ---- a table, code or a formula wider than the page ----
   Two or three times as wide as a phone, it was read through a slot one
   column at a time. Tapped, it has the whole screen: dragged any way, and
   made smaller to see all of it or larger to read it. It stays text, so it
   is sharp at every size. */
const WIDE = ".table-scroll, pre, .katex-display";
export function overflowing(el){
  let box = el && el.closest ? el.closest(WIDE) : null;
  if(box && box.tagName === "PRE" && box.scrollWidth <= box.clientWidth + 1) box = box.querySelector("code") || box;
  return box && box.scrollWidth > box.clientWidth + 1 ? box.closest(WIDE) : null;
}
const WIDE_MIN = 0.4, WIDE_MAX = 3;
function openWide(box){
  if(imgZoomEl) return;
  const wrap = document.createElement("div");
  wrap.className = "wide-view";
  wrap.dataset.theme = readerScreen.dataset.theme;
  wrap.setAttribute("style", readerScreen.getAttribute("style") || "");      // colours of one's own (직접)
  wrap.innerHTML =
    '<div class="wide-scroll"><div class="read-inner wide-body"></div></div>' +
    '<div class="wide-bar" role="toolbar" aria-label="' + escapeHtml(tr("zoom")) + '">' +
    '<button type="button" data-by="-1" aria-label="' + escapeHtml(tr("zoom.smaller")) + '"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M5 12h14"/></svg></button>' +
    '<span class="wide-size" aria-live="polite"></span>' +
    '<button type="button" data-by="1" aria-label="' + escapeHtml(tr("zoom.larger")) + '"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round"><path d="M5 12h14M12 5v14"/></svg></button>' +
    '<button type="button" class="wide-close">' + escapeHtml(tr("close")) + '</button></div>';
  const pane = wrap.firstChild, body = pane.firstChild, copy = box.cloneNode(true);
  copy.classList.remove("bm-mark", "bm-flash");
  body.appendChild(copy);
  document.body.appendChild(wrap);
  imgZoomEl = wrap;
  syncBackGuard();
  let size = 1;
  // the point under (x, y) stays under it
  function sizeTo(next, x, y){
    const was = size;
    size = Math.min(WIDE_MAX, Math.max(WIDE_MIN, next));
    body.style.zoom = size;
    wrap.querySelector(".wide-size").textContent = Math.round(size * 100) + "%";
    const k = size / was;
    pane.scrollLeft = (pane.scrollLeft + x) * k - x;
    pane.scrollTop = (pane.scrollTop + y) * k - y;
  }
  // as much of it as fits, but never too small to make out
  sizeTo(Math.max(0.7, Math.min(1, pane.clientWidth / body.scrollWidth)), 0, 0);
  pane.scrollTo(0, 0);
  requestAnimationFrame(()=> wrap.classList.add("show"));
  wrap.querySelector(".wide-bar").addEventListener("click", (e)=>{
    const b = e.target.closest("button");
    if(!b) return;
    if(b.dataset.by) sizeTo(size * (b.dataset.by > 0 ? 1.25 : 0.8), pane.clientWidth / 2, pane.clientHeight / 2);
    else closeImageZoom();
  });
  let apart = 0, began = 1;
  const spread = (t)=> Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY) || 1;
  pane.addEventListener("touchstart", (e)=>{ if(e.touches.length === 2){ apart = spread(e.touches); began = size; } }, { passive: true });
  pane.addEventListener("touchmove", (e)=>{
    if(e.touches.length !== 2 || !apart) return;
    e.preventDefault();
    const t = e.touches;
    sizeTo(began * spread(t) / apart, (t[0].clientX + t[1].clientX) / 2, (t[0].clientY + t[1].clientY) / 2);
  }, { passive: false });
  pane.addEventListener("touchend", (e)=>{ if(e.touches.length < 2) apart = 0; }, { passive: true });
}
// A thing that can be tapped but looks like any other table is found by
// accident at best: said once, the first time one is on the page.
let hinted = false;      // no need to measure them again
export function hintWide(){
  if(hinted || !touchFirst() || !Array.from(readInner.querySelectorAll(WIDE)).some(overflowing)) return;
  // after a jump the way back is offered in the same place: another time then
  setTimeout(()=>{
    if(hinted || ui.toast || !readerScreenVisible()) return;
    hinted = true;
    if(firstTime("wide")) toast(tr(paging() ? "zoom.widePage" : "zoom.wide"));
  });
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initImageZoom(){
  // the ink canvas sits over the text and takes the taps while drawing, so
  // this only ever fires when the pen is put away
  let marking = false;     // the press found words selected: the tap is about those
  readScroll.addEventListener("pointerdown", ()=>{ const s = window.getSelection(); marking = !!hlBarEl || (!!s && !s.isCollapsed); });
  readScroll.addEventListener("click", (e)=>{
    if(pageIsPaper() || penBusy() || !readerScreenVisible()) return;
    const t = e.target, img = t && t.closest && t.closest(".read-inner img");
    if(img){ openImageZoom(img.currentSrc || img.src, img.alt); return; }
    // with a mouse the box scrolls well enough, and a click may be the start of a selection
    if(marking || !touchFirst() || !t.closest(".read-inner") || t.closest("a, mark") || tapTurns(e.clientX)) return;
    const box = overflowing(t);
    if(box) openWide(box);
  });
}
