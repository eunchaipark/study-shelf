import { readerScreenVisible } from "../app/screens.js";
import { penMode } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { toggleBookmark } from "./bookmarks.js";
import { closeDrawer } from "./contents-panel.js";
import { hlBarEl, closeHlBar } from "./highlights.js";
import { imgZoomEl, closeImageZoom } from "./image-zoom.js";
import { saveProgress } from "./progress.js";
import {
  readerScreen, libraryScreen, readScroll, setScreenMotionToken, screenMotionToken, pageMotion,
  playScreenMotion, afterScreenMotion, goChapter
} from "./reader.js";
import { scheduleSync } from "../sync/schedule.js";
import { closeSettings, syncOverlay } from "../ui/overlays.js";
import { renderAll } from "../ui/store.js";
import { layersOpen } from "../ui/layers.js";

export function leaveReader(){
  // the position is read off the pane while it is still laid out — hidden,
  // it measures as empty and would record the book as unread.
  // with motion off the reader is hidden before setPenMode, which consults
  // the back guard: leaving it showing would arm a sentinel and the next
  // line would take that sentinel straight back off
  clearTimeout(readScroll._t);
  const saved = saveProgress();
  const motionToken = setScreenMotionToken(screenMotionToken + 1);
  if(!pageMotion()){
    readerScreen.classList.add("hidden");
    readerScreen.classList.remove("screen-enter", "screen-leave");
    libraryScreen.classList.remove("hidden");
    setPenMode(false);
    renderAll();
    syncOverlay();
    saved.then(()=> scheduleSync(1500));
    return;
  }
  setPenMode(false);
  libraryScreen.classList.remove("hidden");
  renderAll();
  playScreenMotion("screen-leave");
  afterScreenMotion(motionToken, ()=>{
    readerScreen.classList.add("hidden");
    readerScreen.classList.remove("screen-enter", "screen-leave");
    syncOverlay();
    saved.then(()=> scheduleSync(1500));
  });
}
// A sideways drag that starts inside something which scrolls sideways —
// a wide table, a code block, display math — belongs to that box. Turning
// the chapter out from under it was the most reliable way to lose your
// place while trying to read the right-hand columns of a table.
export function scrollsHorizontally(el){
  while(el && el !== readScroll){
    if(el.scrollWidth > el.clientWidth + 1){
      const ox = getComputedStyle(el).overflowX;
      if(ox === "auto" || ox === "scroll") return true;
    }
    el = el.parentElement;
  }
  return readScroll.scrollWidth > readScroll.clientWidth + 1;
}
// Set by the TOC drawer's own drag (below) as soon as it takes a gesture.
// readScroll's touchend runs before the drawer's, which is on an ancestor,
// so the flag is still standing when the page-turn checks it.
export let drawerDragActive = false;
export let touchX = null, touchY = null, swipeBlocked = false;

// Other modules read these directly and change them through here.
export function setDrawerDragActive(v){ return (drawerDragActive = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initNavigation(){
  // desktop/laptop: arrow keys flip chapters, same as the prev/next buttons
  document.addEventListener("keydown", (e)=>{
    // a menu or window that is open has the keys; a row of choices that used
    // this one has said so
    if(e.defaultPrevented || !readerScreenVisible() || layersOpen()) return;
    if(e.target && /INPUT|TEXTAREA/.test(e.target.tagName)) return;
    if(e.key==="Escape"){
      if(imgZoomEl){ closeImageZoom(); return; }
      if(hlBarEl){ closeHlBar(); return; }
      closeDrawer(); closeSettings(); setPenMode(false);
      return;
    }
    // left/right only — up/down are left alone so they still scroll within
    // the current chapter instead of jumping chapters unexpectedly
    if(e.key==="ArrowRight"){ e.preventDefault(); goChapter(1); }
    else if(e.key==="ArrowLeft"){ e.preventDefault(); goChapter(-1); }
    else if((e.key==="b" || e.key==="B") && !e.ctrlKey && !e.metaKey && !e.altKey && !penMode){
      // held down, the key repeats: one press is one bookmark
      e.preventDefault();
      if(!e.repeat) toggleBookmark();
    }
  });
  readScroll.addEventListener("touchstart", (e)=>{
    if(penMode) return;
    // A second finger makes it a pinch, not a swipe. The start was read off
    // the first finger and the end off whichever lifted first, so pinching
    // the text apart turned the chapter.
    if(e.touches.length > 1){ touchX = null; touchY = null; swipeBlocked = true; return; }
    touchX = e.touches[0].clientX;
    touchY = e.touches[0].clientY;
    swipeBlocked = scrollsHorizontally(e.target);
    drawerDragActive = false;
  }, {passive:true});
  readScroll.addEventListener("touchend", (e)=>{
    if(penMode) return;
    if(e.touches.length > 0) return;   // the gesture isn't over until every finger is up
    if(touchX===null){ swipeBlocked = false; return; }
    if(swipeBlocked || drawerDragActive){ touchX = null; touchY = null; swipeBlocked = false; return; }
    const dx = e.changedTouches[0].clientX - touchX;
    const dy = e.changedTouches[0].clientY - touchY;
    // 70px was a twitch — barely more than a thumb's width, so brushing the
    // page sideways while scrolling turned it. Ask for close to a third of
    // the screen, and for the drag to be twice as horizontal as it is
    // vertical, before treating it as a page turn.
    const minX = Math.max(96, window.innerWidth * 0.3);
    if(Math.abs(dx) > minX && Math.abs(dx) > Math.abs(dy) * 2){
      goChapter(dx < 0 ? 1 : -1);
    }
    touchX = null; touchY = null;
  }, {passive:true});
}
