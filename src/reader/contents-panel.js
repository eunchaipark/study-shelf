import { readerScreenVisible, isTabletUp } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { penMode, resizeInkCanvas } from "../ink/ink.js";
import { setDrawerDragActive } from "./navigation.js";
import { readScroll, drawer } from "./reader.js";
import { syncOverlay, showOverlay } from "../ui/overlays.js";
import { renderFileList, notify } from "../ui/store.js";

export function drawerOpen(){ return !!drawer && drawer.classList.contains("show"); }
export function openDrawer(){ drawer.classList.add("show"); syncOverlay(); notify(); }
export function closeDrawer(){ drawer.classList.remove("show"); syncOverlay(); notify(); }
export function toggleDrawer(){ if(drawerOpen()) closeDrawer(); else openDrawer(); rememberToc(); }
// Crossing 720px (a phone turned sideways, a window dragged wider) turns
// the drawer from an overlay into a side panel or back. The dimming layer
// has to follow; left on, it sat over the panel and ate its taps.
export let wasTabletUp;
// Whether a book opens with the contents panel showing. It used to open
// at every tablet width, and on an iPad held upright it took 300 of about
// 800px and left the page a phone's column. Now it opens by itself only
// where both fit, and after that it does what you last chose — kept apart
// for roomy and tight screens, so closing it upright doesn't also close
// it sideways. Device-local, like the light/dark choice.
export function tocRoomy(){ return window.innerWidth >= 940; }   // the panel's 300px still leaves a page of ~580px
export function tocPrefKey(){ return "reader.toc." + (tocRoomy() ? "wide" : "narrow"); }
export function tocStartsOpen(){
  let pref = null;
  try{ pref = localStorage.getItem(tocPrefKey()); }catch(e){}
  if(pref === "open") return true;
  if(pref === "closed") return false;
  return tocRoomy();
}
export function rememberToc(){
  if(!isTabletUp()) return;
  try{ localStorage.setItem(tocPrefKey(), drawer.classList.contains("show") ? "open" : "closed"); }catch(e){}
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initContentsPanel(){
  wasTabletUp = isTabletUp();
  window.addEventListener("resize", ()=>{
    const now = isTabletUp();
    if(now !== wasTabletUp){ wasTabletUp = now; syncOverlay(); renderFileList(); }
  });
  // Double-clicking the reading content closes the TOC if it's open — mainly
  // for tablet/desktop, where the panel is persistent (doesn't auto-close on
  // navigation, see buildTOC) and there's no dimming #overlay to tap away.
  // Gated on the drawer actually being open so it never fights normal
  // double-click-to-select-a-word while reading.
  readScroll.addEventListener("dblclick", ()=>{
    if(penMode) return;   // two quick taps of the pen are writing, not a request
    if(drawer.classList.contains("show")){ closeDrawer(); rememberToc(); }
  });
  // Touch-drag for the TOC drawer (phones + tablets): swipe in from the left
  // screen edge to open it, drag it left to close — not just tap-to-toggle.
  // Mobile animates transform (overlay drawer); tablet animates width (in-
  // flow panel) — see the .drawer CSS. Direction is locked from the first
  // real move so this never steals a vertical scroll inside the TOC list,
  // the same disambiguation the chapter page-turn swipe above already uses.
  (function setupDrawerSwipe(){
    const EDGE_ZONE = 24;
    const VERTICAL_TOLERANCE = 1.5;
    let dragging = false, undecided = false, dragMode = null;
    let startX = 0, startY = 0, maxW = 300;

    function drawerMaxWidth(){ return isTabletUp() ? 300 : Math.min(300, window.innerWidth * 0.82); }
    function setDragPx(px){
      const clamped = Math.max(0, Math.min(maxW, px));
      if(isTabletUp()){
        drawer.style.width = clamped + "px";
      } else {
        drawer.style.transform = "translateX(" + (clamped - maxW) + "px)";
        showOverlay();
        $("overlay").style.opacity = String(clamped / maxW);
      }
    }
    function finishDrag(open, finalPx){
      drawer.style.transition = "none";
      setDragPx(finalPx);
      // force a paint with transition still off before re-enabling it, so
      // the browser has an actual "before" frame to animate away from
      drawer.getBoundingClientRect();
      requestAnimationFrame(()=>{
        drawer.style.transition = "";
        drawer.style.width = "";
        drawer.style.transform = "";
        $("overlay").style.opacity = "";
        if(open) openDrawer(); else { closeDrawer(); }
        rememberToc();
        // a drag that ends exactly open or shut leaves no width left to
        // animate, so no transitionend comes to resize the ink surface for
        // the column the panel now leaves
        if(isTabletUp()) setTimeout(()=>{ if(readerScreenVisible()) resizeInkCanvas(); }, 360);
      });
    }
    function onStart(e){
      if(!readerScreenVisible() || penMode) return;
      const t = e.touches[0];
      const isOpen = drawer.classList.contains("show");
      if(isOpen){
        if(!drawer.contains(e.target)) return;
        dragMode = "close";
      } else {
        if(t.clientX > EDGE_ZONE) return;
        dragMode = "open";
      }
      undecided = true; dragging = false;
      startX = t.clientX; startY = t.clientY;
      maxW = drawerMaxWidth();
    }
    function onMove(e){
      if(!undecided && !dragging) return;
      const t = e.touches[0];
      const dx = t.clientX - startX, dy = t.clientY - startY;
      if(undecided){
        if(Math.abs(dx) < 6 && Math.abs(dy) < 6) return; // not enough movement yet to tell
        undecided = false;
        if(Math.abs(dx) < Math.abs(dy) * VERTICAL_TOLERANCE) return; // vertical — leave it to native scroll
        dragging = true;
        setDrawerDragActive(true); // this gesture is the drawer's; no page turn
        drawer.style.transition = "none";
      }
      if(!dragging) return;
      e.preventDefault();
      const base = dragMode === "close" ? maxW : 0;
      setDragPx(base + dx);
    }
    function onEnd(e){
      undecided = false;
      // cleared after readScroll's touchend has already read it
      setTimeout(()=>{ setDrawerDragActive(false); }, 0);
      if(!dragging){ return; }
      dragging = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - startX;
      const base = dragMode === "close" ? maxW : 0;
      const finalPx = base + dx;
      finishDrag(finalPx > maxW * 0.4, finalPx);
    }
    const body = $("readerBody");
    body.addEventListener("touchstart", onStart, {passive:true});
    body.addEventListener("touchmove", onMove, {passive:false});
    body.addEventListener("touchend", onEnd, {passive:true});
    body.addEventListener("touchcancel", onEnd, {passive:true});

    // Laptops/desktops have no swipe gesture, so the equivalent is dragging
    // the divider on the panel's own right edge (mouse only — touch devices
    // already get the drag above from anywhere in the open drawer).
    const handle = $("drawerResizeHandle");
    function onMouseDown(e){
      if(!readerScreenVisible() || !drawer.classList.contains("show")) return;
      e.preventDefault();
      dragMode = "close";
      dragging = true; undecided = false;
      startX = e.clientX; startY = e.clientY;
      maxW = drawerMaxWidth();
      drawer.style.transition = "none";
      handle.classList.add("dragging");
      document.addEventListener("mousemove", onMouseMoveDoc);
      document.addEventListener("mouseup", onMouseUpDoc);
    }
    function onMouseMoveDoc(e){
      if(!dragging) return;
      setDragPx(maxW + (e.clientX - startX));
    }
    function onMouseUpDoc(e){
      if(!dragging) return;
      dragging = false;
      handle.classList.remove("dragging");
      document.removeEventListener("mousemove", onMouseMoveDoc);
      document.removeEventListener("mouseup", onMouseUpDoc);
      const finalPx = maxW + (e.clientX - startX);
      finishDrag(finalPx > maxW * 0.4, finalPx);
    }
    handle.addEventListener("mousedown", onMouseDown);
  })();
}
