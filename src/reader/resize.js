import { readerScreenVisible } from "../app/screens.js";
import { resizeInkCanvas } from "../ink/ink.js";
import { fitEnd, flowRelaid } from "./flow.js";
import { flowing, paging } from "./mode.js";
import { repaginate } from "./pages.js";
import { measureInset, restoreHold } from "./place.js";
import { noteLook, sameLook, samePlace, sizeOn, updateProgress } from "./progress.js";
import {
  readScroll, readInner, activeFile, pageDrawn, setFontSize, screenClass, fontScreen, setFontScreen
} from "./reader.js";
import { applyFont, applyReadStyle } from "./type.js";

/* Everything that follows from the pane having another size, or its text
   another shape: turned sideways, the contents panel opened beside it, the
   type changed, a picture or a typeface arrived. The same words stay on the
   same line, the pages are counted again, and the ink is laid out for the
   new width. */
export function relaid(){
  if(!pageDrawn()) return;
  measureInset();
  if(flowing()) fitEnd();
  if(paging()) repaginate(); else restoreHold();
  inkSoon();
  updateProgress();
  samePlace();
}
// The first of a burst at once, the rest when it is over: a panel sliding
// open changes the width every frame, and the ink surface is as large as
// several screens.
let inkTimer = null, inkBusy = 0;
function inkSoon(){
  const now = Date.now(), quiet = now - inkBusy > 200;
  inkBusy = now;
  clearTimeout(inkTimer);
  if(quiet) layInk(); else inkTimer = setTimeout(layInk, 120);
}
function layInk(){
  if(!pageDrawn()) return;
  resizeInkCanvas();
  if(flowing()) flowRelaid();
}

// A phone turned sideways, or a window dragged across 720 or 1280, is a
// different screen, with a type size and line spacing of its own.
export function fitScreen(){
  const next = screenClass();
  if(next === fontScreen || !readerScreenVisible()) return;
  if(activeFile) noteLook();
  setFontScreen(next);
  if(activeFile) setFontSize(sizeOn(next));
  applyFont();
  applyReadStyle();
  sameLook();
}

let sizes = null;
const seen = new WeakMap();      // element -> the size last acted on
// What it measures now is noted at once: a picture in a chapter that was just
// put above the reader can be in by the time of the first report, which would
// pass for the size it came with — and the page stayed moved by as much.
export function watchSize(el){
  if(!sizes) return;
  if(el.offsetHeight) seen.set(el, el.offsetWidth + "x" + el.offsetHeight);
  sizes.observe(el, { box: "border-box" });
}
export function unwatchSize(el){ if(sizes) sizes.unobserve(el); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initResize(){
  sizes = new ResizeObserver((entries)=>{
    let changed = false;
    for(const { target } of entries){
      const size = target.offsetWidth + "x" + target.offsetHeight, was = seen.get(target);
      seen.set(target, size);
      // the first report of one that wasn't on show yet is no change
      if(was !== undefined && was !== size) changed = true;
    }
    if(changed) relaid();
  });
  watchSize(readScroll);
  watchSize(readInner);
  window.addEventListener("resize", fitScreen);
}
