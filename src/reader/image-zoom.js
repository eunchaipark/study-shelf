import { syncBackGuard } from "../app/back.js";
import { readerScreenVisible } from "../app/screens.js";
import { penMode } from "../ink/ink.js";
import { readInner } from "./reader.js";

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
  setTimeout(()=>{ if(el.parentNode) el.remove(); }, 200);
  syncBackGuard();
}
export function openImageZoom(src, alt){
  if(!src || imgZoomEl) return;
  const wrap = document.createElement("div");
  wrap.className = "img-zoom";
  wrap.innerHTML =
    '<img alt="">' +
    '<button class="img-zoom-close" aria-label="닫기"><svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' +
    '<div class="img-zoom-hint">두 손가락으로 확대 · 두 번 탭 · 빈 곳을 탭하면 닫혀요</div>';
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

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initImageZoom(){
  // the ink canvas sits over the text and takes the taps while drawing, so
  // this only ever fires when the pen is put away
  readInner.addEventListener("click", (e)=>{
    if(penMode || !readerScreenVisible()) return;
    const img = e.target && e.target.closest && e.target.closest("img");
    if(img) openImageZoom(img.currentSrc || img.src, img.alt);
  });
}
