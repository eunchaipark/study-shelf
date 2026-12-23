import { readerScreenVisible, isTabletUp } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { local } from "../core/local.js";
import { penBusy, penMode } from "../ink/ink.js";
import { pageIsPaper } from "../ink/pen.js";
import { showBars, touchFirst } from "./bars.js";
import { paging } from "./mode.js";
import { setDrawerDragActive } from "./navigation.js";
import { readScroll, drawer } from "./reader.js";
import { DUR_SLOW, glideFrom } from "../ui/motion.js";
import { syncOverlay, showOverlay } from "../ui/overlays.js";
import { notify } from "../ui/store.js";

export function drawerOpen(){ return !!drawer && drawer.classList.contains("show"); }
/* Beside the page, the panel slides in from the edge and the page glides to
   the middle of what is left. The page takes its new width at once: narrowed
   frame by frame, a long chapter had all its lines broken again for every
   frame, and stuttered. */
let gliding = null;
function show(open){
  const beside = isTabletUp() && readerScreenVisible() && drawerOpen() !== open;
  const middle = ()=>{ const r = readScroll.getBoundingClientRect(); return r.left + r.width / 2; };
  const from = beside ? middle() : 0;
  if(gliding){ gliding.cancel(); gliding = null; }
  const had = drawer.contains(document.activeElement);
  drawer.classList.toggle("show", open);
  if(beside) gliding = glideFrom(readScroll.parentElement, from - middle(), 0, DUR_SLOW);
  syncOverlay();
  notify();
  // over the page, the panel has the keys while it is there
  if(open && !isTabletUp()) requestAnimationFrame(()=>{
    if(!drawerOpen() || drawer.contains(document.activeElement)) return;     // closed again, or its search field was asked for
    (drawer.querySelector(".toc-item.active") || drawer.querySelector(".drawer-inner button"))?.focus({ preventScroll: true });
  });
  else if(!open && had) readScroll.focus({ preventScroll: true });
}
// on a touch screen the panel beside the page starts under the bar, which
// has to be there then
export function openDrawer(){ if(isTabletUp()) showBars(true); show(true); }
export function closeDrawer(){ show(false); }
export function toggleDrawer(){ if(drawerOpen()) closeDrawer(); else openDrawer(); rememberToc(); }
// Crossing 720px (a phone turned sideways, a window dragged wider) turns
// the drawer from an overlay into a side panel or back. The dimming layer
// has to follow; left on, it sat over the panel and ate its taps.
let wasTabletUp;
// Whether a book opens with the contents panel showing. It used to open
// at every tablet width, and on an iPad held upright it took 300 of about
// 800px and left the page a phone's column. Now it opens by itself only
// where both fit, and after that it does what you last chose — kept apart
// for roomy and tight screens, so closing it upright doesn't also close
// it sideways. Device-local, like the light/dark choice.
function tocRoomy(){ return window.innerWidth >= 940; }   // the panel's 300px still leaves a page of ~580px
function tocPrefKey(){ return "reader.toc." + (tocRoomy() ? "wide" : "narrow"); }
export function tocStartsOpen(){
  const pref = local.get(tocPrefKey());
  return pref ? pref === "open" : tocRoomy();
}
function rememberToc(){
  if(!isTabletUp()) return;
  local.set(tocPrefKey(), drawerOpen() ? "open" : "closed");
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initContentsPanel(){
  wasTabletUp = isTabletUp();
  window.addEventListener("resize", ()=>{
    const now = isTabletUp();
    if(now !== wasTabletUp){ wasTabletUp = now; syncOverlay(); notify(); }
  });
  // Double-clicking the reading content closes the TOC if it's open — mainly
  // for tablet/desktop, where the panel is persistent (doesn't auto-close on
  // navigation, see buildTOC) and there's no dimming #overlay to tap away.
  // Gated on the drawer actually being open so it never fights normal
  // double-click-to-select-a-word while reading.
  readScroll.addEventListener("dblclick", ()=>{
    // two quick taps of the pen are writing, and on a page two turns
    if(penMode || (paging() && touchFirst())) return;
    if(drawerOpen()){ closeDrawer(); rememberToc(); }
  });
  initDrag($("readerBody"));
}

/* ---- dragging it ----
   A finger pulls the panel in from the left edge of the screen, and pushes it
   back; a mouse has the line down its right side. It moves over the page, and
   the page beside it makes room once it has been let go of. */
const EDGE = 24, FAR = 1 / 3, FLICK = .4;      // from how near the edge, how much of the way is meant, or how fast, in px a ms
let drag = null;       // { x, y, base, width, px, speed, at, taken } from the finger going down on it to its lifting
const begin = (e, open)=>{ const width = fullWidth(), base = open ? width : 0; return { x: e.clientX, y: e.clientY, base, width, px: base, speed: 0, at: performance.now(), taken: false }; };
const fullWidth = ()=> isTabletUp() ? 300 : Math.min(300, window.innerWidth * .82);
function pull(px){
  const to = Math.max(0, Math.min(drag.width, px)), now = performance.now();
  if(now > drag.at) drag.speed = drag.speed * .4 + (to - drag.px) / (now - drag.at) * .6;
  drag.px = to; drag.at = now;
  drawer.style.transition = "none";
  drawer.style.transform = `translateX(${drag.px - drag.width}px)`;
  if(!isTabletUp()){ showOverlay(); $("overlay").style.opacity = drag.px / drag.width; }
}
// cut: the browser took the finger for itself. From the very edge that is its
// own way back, and the panel stays what it was.
function letGo(cut){
  const { base, width, px, speed, at } = drag;
  // held still before it was let go of, it isn't a flick any more
  const flick = Math.abs(speed) > FLICK && performance.now() - at < 80;
  const open = cut ? base > 0 : flick ? speed > 0 : base ? px > width * (1 - FAR) : px > width * FAR;
  drag = null;
  // drawn once where it was let go, for the rest of the way to start from there
  drawer.getBoundingClientRect();
  requestAnimationFrame(()=>{
    drawer.style.transition = drawer.style.transform = $("overlay").style.opacity = "";
    if(open) openDrawer(); else closeDrawer();
    if(!cut) rememberToc();
  });
}
function initDrag(body){
  const stop = ()=> body.removeEventListener("touchmove", onMove);
  function onStart(e){
    if((drag && drag.taken) || !readerScreenVisible() || pageIsPaper() || penBusy()) return;
    if(e.touches.length > 1){ drag = null; stop(); return; }      // two fingers set the size of the type
    const t = e.touches[0], open = drawerOpen();
    // in the search field it moves the caret
    if(open ? !drawer.contains(e.target) || e.target.closest("input") : t.clientX > EDGE) return;
    drag = begin(t, open);
    // only now: anywhere else the page scrolls without waiting to be asked
    body.addEventListener("touchmove", onMove, { passive: false });
  }
  function onMove(e){
    if(!drag) return;
    const dx = e.touches[0].clientX - drag.x, dy = e.touches[0].clientY - drag.y;
    if(!drag.taken){
      if(Math.abs(dx) < 6 && Math.abs(dy) < 6) return;                         // too little yet to tell
      if(Math.abs(dx) < Math.abs(dy) * 1.5){ drag = null; stop(); return; }    // up or down: the list, or the page
      drag.taken = true;
      setDrawerDragActive(true);       // and not a page turn
    }
    if(e.cancelable) e.preventDefault();
    pull(drag.base + dx);
  }
  function onEnd(e){
    stop();
    // once the page's own touchend has read it
    setTimeout(()=> setDrawerDragActive(false), 0);
    if(drag && drag.taken) letGo(e.type === "touchcancel"); else drag = null;
  }
  body.addEventListener("touchstart", onStart, { passive: true });
  body.addEventListener("touchend", onEnd, { passive: true });
  body.addEventListener("touchcancel", onEnd, { passive: true });

  const line = $("drawerResizeHandle"), follow = (e)=> pull(drag.base + e.clientX - drag.x);
  line.addEventListener("pointerdown", (e)=>{
    if(e.pointerType !== "mouse" || !drawerOpen()) return;
    e.preventDefault();
    line.setPointerCapture(e.pointerId);
    line.classList.add("dragging");
    drag = begin(e, true);
    line.addEventListener("pointermove", follow);
  });
  line.addEventListener("lostpointercapture", ()=>{
    if(!line.classList.contains("dragging")) return;      // a finger has this event too, and its own way above
    line.classList.remove("dragging");
    line.removeEventListener("pointermove", follow);
    letGo();
  });
}
