import { letSleep } from "../app/awake.js";
import { readerScreenVisible } from "../app/screens.js";
import { inkGesturePreview, inkGestureRelease, penBusy, penMode } from "../ink/ink.js";
import { pageIsPaper, penWrites } from "../ink/pen.js";
import { setPenMode } from "../ink/tools.js";
import { barsHidden, showBars, touchFirst } from "./bars.js";
import { toggleBookmark } from "./bookmarks.js";
import { closeDrawer } from "./contents-panel.js";
import { endFind, find, openFind } from "./find.js";
import { hlBarEl, closeHlBar } from "./highlights.js";
import { imgZoomEl, closeImageZoom, overflowing } from "./image-zoom.js";
import { flowing, paging } from "./mode.js";
import { tapTurns, turnPage, turnToEnd } from "./pages.js";
import { enlarged } from "./pinch.js";
import { inset } from "./place.js";
import { canPrint } from "./print.js";
import { saveProgress } from "./progress.js";
import {
  readerScreen, libraryScreen, readScroll, setScreenMotionToken, screenMotionToken,
  playScreenMotion, afterScreenMotion, activeChapters, activeFile, chapterIdx, goChapter, renderChapter
} from "./reader.js";
import { stepTab } from "./tabs.js";
import { wheelRests, wheelTurns } from "./wheel.js";
import { scheduleSync } from "../sync/schedule.js";
import { still } from "../ui/motion.js";
import { closeSettings, syncOverlay } from "../ui/overlays.js";
import { renderAll } from "../ui/store.js";
import { layersOpen } from "../ui/layers.js";
import { openDialog } from "../ui/ui-state.js";

export function leaveReader(){
  // the position is read off the pane while it is still laid out — hidden,
  // it measures as empty and would record the book as unread.
  // with motion off the reader is hidden before setPenMode, which consults
  // the back guard: leaving it showing would arm a sentinel and the next
  // line would take that sentinel straight back off
  const saved = saveProgress(true);
  closeHlBar();        // it floats over the page, and would be left over the shelf
  const motionToken = setScreenMotionToken(screenMotionToken + 1);
  letSleep();
  endFind();
  if(still()){
    readerScreen.classList.add("hidden");
    readerScreen.classList.remove("screen-enter", "screen-leave");
    libraryScreen.classList.remove("hidden");
    setPenMode(false);
    renderAll();
    toShelf();
    syncOverlay();
    saved.then(()=> scheduleSync(1500));
    return;
  }
  setPenMode(false);
  libraryScreen.classList.remove("hidden");
  renderAll();
  toShelf();
  playScreenMotion("screen-leave");
  afterScreenMotion(motionToken, ()=>{
    letSleep();        // the page may have glided on a little while it left
    readerScreen.classList.add("hidden");
    readerScreen.classList.remove("screen-enter", "screen-leave");
    syncOverlay();
    saved.then(()=> scheduleSync(1500));
  });
}

// Someone going by the keyboard is back at the book that was being read. With
// a mouse Space should go on moving the shelf, not open it again.
function toShelf(){
  const on = document.activeElement;
  if(!activeFile || !on || !on.matches(":focus-visible")) return;
  const card = libraryScreen.querySelector(`.file-card[data-id="${CSS.escape(activeFile.id)}"] .hit`);
  if(card) card.focus({ preventScroll: true });
}

// one step on or back: a page in 쪽 넘김, a chapter in the other two
export function turn(d){ if(paging()) turnPage(d); else goChapter(d); }
// A screenful on, keeping a couple of lines in sight; from the end of a
// chapter on into the next, and from its start back to the end of the last.
function screenOn(d){
  const most = readScroll.scrollHeight - readScroll.clientHeight, at = readScroll.scrollTop;
  if(!flowing() && d > 0 && at >= most - 2 && chapterIdx < activeChapters.length - 1){ renderChapter(chapterIdx + 1); return; }
  if(!flowing() && d < 0 && at <= 2 && chapterIdx > 0){ renderChapter(chapterIdx - 1, { frac: 1 }); return; }
  readScroll.scrollBy({ top: d * Math.max(120, readScroll.clientHeight - inset() - 56) });
}

// A sideways drag that starts inside something which scrolls sideways —
// a wide table, a code block, display math — belongs to that box. Turning
// the chapter out from under it was the most reliable way to lose your
// place while trying to read the right-hand columns of a table.
function scrollsHorizontally(el){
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
let drawerDragActive = false;

// Other modules read these directly and change them through here.
export function setDrawerDragActive(v){ return (drawerDragActive = v); }

// what happens on the page, or in 쪽 넘김 on the bands above and below it
function onPage(fn){ return (e)=>{ if(e.target.closest("#readScroll, .page-band")) fn(e); }; }
const selecting = ()=>{ const s = window.getSelection(); return !!s && !s.isCollapsed; };

export function savePdf(){ if(activeFile) openDialog("savePdf", { id: activeFile.id, reading: true }); }

/* ---- keys ---- */
function onKey(e){
  // a menu or window that is open has the keys; a row of choices that used
  // this one has said so
  if(e.defaultPrevented || !readerScreenVisible() || layersOpen()) return;
  // the browser's own search sees only the chapters that are on the page
  if((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyF" && !penMode){ e.preventDefault(); openFind(); return; }
  // and prints the screen, not the book
  if((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.code === "KeyP" && canPrint){ e.preventDefault(); savePdf(); return; }
  const t = e.target;
  if(t && (/INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable)) return;
  if(e.key==="Escape"){
    if(imgZoomEl){ closeImageZoom(); return; }
    if(hlBarEl){ closeHlBar(); return; }
    if(find.q){ endFind(); return; }
    closeDrawer(); closeSettings(); setPenMode(false);
    return;
  }
  if(e.ctrlKey || e.metaKey || e.altKey || imgZoomEl) return;
  const act = keyAction(e, t);
  if(!act) return;
  e.preventDefault();
  act();
}
function keyAction(e, t){
  switch(e.key){
    case "ArrowRight": return ()=> turn(1);
    case "ArrowLeft": return ()=> turn(-1);
    case "[": return ()=> stepTab(-1);
    case "]": return ()=> stepTab(1);
    // held down, the key repeats: one press is one bookmark. A Mac set to
    // Korean calls the key by the letter it would type
    case "b": case "B": case "ㅠ": return penMode ? null : ()=>{ if(!e.repeat) toggleBookmark(); };
    case " ":
      // on a button or a link it presses that
      if(t && t.closest && t.closest("button, a, [role=tab]")) return null;
      return e.shiftKey ? ()=> step(-1) : ()=> step(1);
    case "PageDown": return ()=> step(1);
    case "PageUp": return ()=> step(-1);
  }
  // up and down are left alone outside 쪽 넘김, so that they still scroll
  // the page instead of jumping unexpectedly
  if(!paging()) return null;
  switch(e.key){
    case "ArrowDown": return ()=> turnPage(1);
    case "ArrowUp": return ()=> turnPage(-1);
    case "Home": return ()=> turnToEnd(false);
    case "End": return ()=> turnToEnd(true);
  }
  return null;
}
const step = (d)=> paging() ? turnPage(d) : screenOn(d);

/* ---- swipes ----
   장별: a long sideways drag turns the chapter. 쪽 넘김: a short one either
   way turns the page, the text leaning after the finger. 이어서 has nowhere
   to turn to: it only scrolls. */
let from = null;       // { x, y, wide } where the finger went down; null while it isn't a swipe
let leaning = false;   // the text is following it
function onTouchStart(e){
  if(pageIsPaper()) return;
  // A second finger makes it a pinch, not a swipe. The start was read off
  // the first finger and the end off whichever lifted first, so pinching
  // the text apart turned the chapter.
  if(e.touches.length > 1){ from = null; if(leaning) stand(); return; }
  const t = e.touches[0];
  drawerDragActive = false;
  // enlarged by the browser itself, the finger moves the view around
  from = enlarged() || penPress || penBusy() || selecting() ? null : { x: t.clientX, y: t.clientY, wide: scrollsHorizontally(e.target) };
}
// A page that was turned by a finger on it is all there is to look at now.
// The buttons stay where they are for the next press.
function turnByHand(d){ if(touchFirst()) showBars(false); turnPage(d); }
function onTouchMove(e){
  if(!from || from.wide || !paging() || pageIsPaper() || e.touches.length !== 1) return;
  const dx = e.touches[0].clientX - from.x, dy = e.touches[0].clientY - from.y;
  if(!drawerDragActive && (leaning || (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy)))){ leaning = true; inkGesturePreview(dx); }
}
function stand(turning){ leaning = false; inkGestureRelease(turning); }
function onTouchEnd(e){
  if(pageIsPaper() || e.touches.length > 0) return;   // the gesture isn't over until every finger is up
  const start = from;
  from = null;
  if(!start || flowing()) return;
  const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
  const off = drawerDragActive || selecting() || e.type === "touchcancel";
  if(paging()){
    // a wide table takes the sideways ones; up and down still turn its page
    const side = !start.wide && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.2, up = Math.abs(dy) >= 64 && Math.abs(dy) > Math.abs(dx);
    const go = !off && (side || up);
    if(leaning) stand(go);
    if(go) turnByHand((side ? dx : dy) < 0 ? 1 : -1);
    return;
  }
  if(start.wide) return;
  // 70px was a twitch — barely more than a thumb's width, so brushing the
  // page sideways while scrolling turned it. Ask for close to a third of
  // the screen, and for the drag to be twice as horizontal as it is
  // vertical, before treating it as a page turn.
  const minX = Math.max(96, window.innerWidth * 0.3);
  if(!off && Math.abs(dx) > minX && Math.abs(dx) > Math.abs(dy) * 2) goChapter(dx < 0 ? 1 : -1);
}

/* ---- the wheel, in 쪽 넘김 (see wheel.js) ---- */
function onWheel(e){
  const lines = e.deltaMode !== 0;     // asked first: Firefox then counts in lines
  if(e.ctrlKey || layersOpen() || !readerScreenVisible()) return;
  if(Math.abs(e.deltaX) > Math.abs(e.deltaY) && scrollsHorizontally(e.target)) return;    // a wide table, sideways
  e.preventDefault();
  const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX, size = Math.abs(d);
  const way = wheelTurns(d, e.timeStamp, lines || (size >= 100 && (size % 100 === 0 || Math.abs(e.wheelDeltaY || 1) % 120 === 0)));
  if(!way) return;
  turnPage(way);
  wheelRests(performance.now());
}

// Listened to only while pages are turned with it: a page that scrolls would
// have to wait for the answer each time.
const wheeled = onPage(onWheel);
export function watchWheel(){ readScroll.parentElement[paging() ? "addEventListener" : "removeEventListener"]("wheel", wheeled, { passive: false }); }

/* ---- taps ----
   What a tap must not be mistaken for: a link, a picture, a highlight, a
   control, the end of a text selection, or a pen stroke. */
let tapHadSelection = false, tapHadBar = false;
let penPress = false;      // a pen that writes by itself never turns a page, not from beside the text either
function onPress(e){ tapHadSelection = selecting(); tapHadBar = !!hlBarEl; penPress = penWrites && e.pointerType === "pen"; }
function onTap(e){
  if(pageIsPaper() || penPress || penBusy() || tapHadSelection || tapHadBar || !touchFirst()) return;
  const t = e.target;
  if(t && t.closest && t.closest("a, img, mark, button, input, select, textarea, canvas")) return;
  const d = tapTurns(e.clientX);
  if(d){ turnByHand(d); return; }
  if(overflowing(t)) return;       // that one opens large
  // with a pen that writes by itself, a finger puts its tools away
  const tools = penMode;
  if(tools) setPenMode(false);
  showBars(tools || barsHidden);
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initNavigation(){
  document.addEventListener("keydown", onKey);
  const main = readScroll.parentElement;
  main.addEventListener("touchstart", onPage(onTouchStart), {passive:true});
  main.addEventListener("touchmove", onPage(onTouchMove), {passive:true});
  main.addEventListener("touchend", onPage(onTouchEnd), {passive:true});
  main.addEventListener("touchcancel", onPage(onTouchEnd), {passive:true});
  watchWheel();
  main.addEventListener("pointerdown", onPage(onPress));
  main.addEventListener("click", onPage(onTap));
  // A mouse leaves the focus on what it pressed, and Space would press that
  // again — the next chapter, and the next — instead of reading on.
  readerScreen.addEventListener("click", (e)=>{
    if(e.detail && e.target.closest("#prevBtn, #nextBtn, #findBar button, .next-card, .end-acts, .toc-item, .part-row, .bm-go")) readScroll.focus({ preventScroll: true });
  });
}
