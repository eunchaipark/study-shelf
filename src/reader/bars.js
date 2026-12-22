/* ---------------- the bars over the page ----------------
   On a touch screen the top bar and the chapter controls lie over the page
   rather than beside it: they slide away as the reader scrolls on, and come
   back on the way up, at either end, or at a tap. Nothing on the page moves
   when they do. With a mouse the top bar has a row of its own and stays;
   only the controls at the bottom, which would sit on the last two lines,
   step aside. */
import { isTabletUp } from "../app/screens.js";
import { penMode } from "../ink/ink.js";
import { layersOpen } from "../ui/layers.js";
import { drawerOpen } from "./contents-panel.js";
import { paging } from "./mode.js";
import { readerScreen, readScroll } from "./reader.js";

export const touchFirst = ()=> !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
export let barsHidden = false;
let lastTop = 0, run = 0;      // where the page was, and how far it has gone one way since

// On a tablet the contents panel beside the page starts under the top bar:
// while it is open the bar stays.
const pinned = ()=> touchFirst() && isTabletUp() && drawerOpen();
export function showBars(show){
  run = 0;
  if(barsHidden === !show || (!show && pinned())) return;
  barsHidden = !show;
  readerScreen.classList.toggle("bars-hidden", barsHidden);
}
// The page was moved by the app, not by the reader: no reason to hide or show
// anything when the scroll event for it arrives.
export function barsSettled(){ lastTop = readScroll.scrollTop; run = 0; }

const HIDE_AFTER = 32, SHOW_AFTER = 64;
export function barsScrolled(){
  const top = readScroll.scrollTop, d = top - lastTop;
  lastTop = top;
  if(!d || penMode || paging() || layersOpen()) return;
  if((d > 0) !== (run > 0)) run = 0;
  run += d;
  if(top <= 4 || top >= readScroll.scrollHeight - readScroll.clientHeight - 4) showBars(true);
  else if(run > HIDE_AFTER) showBars(false);
  else if(run < -SHOW_AFTER) showBars(true);
}

export function initBars(){
  // the keyboard, or a screen reader, has gone to a control that is away
  readerScreen.addEventListener("focusin", (e)=>{
    if(barsHidden && e.target.closest && e.target.closest(".topbar, .chapternav") && e.target.matches(":focus-visible")) showBars(true);
  });
  // a mouse heading for the bottom of the page is looking for them
  readScroll.parentElement.addEventListener("pointermove", (e)=>{
    if(!barsHidden || e.pointerType !== "mouse" || touchFirst()) return;
    if(e.clientY > readScroll.getBoundingClientRect().bottom - 120) showBars(true);
  });
}
