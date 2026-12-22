import { readerScreenVisible } from "../app/screens.js";
import { stayAwake } from "../app/awake.js";
import { later } from "../core/clock.js";
import { persistFiles } from "../core/state.js";
import { syncInkWindow } from "../ink/ink.js";
import { barsScrolled } from "./bars.js";
import { currentAnchor, queueBookmarkCheck } from "./bookmarks.js";
import { bookEndInView, flowScrolled } from "./flow.js";
import { flowing, paging } from "./mode.js";
import { pageCount, pageNo, pageScrolled } from "./pages.js";
import { chapterSpan, chapterTop, movedByHand, noteHold } from "./place.js";
import {
  readScroll, ribbonFill, progressPct, activeFile, activeChapters, chapterIdx, fontSize, theme,
  screenClass, fontMap
} from "./reader.js";

// How far through the open chapter, 0..1: its first line at the top, to its
// last line in sight. A chapter that fits the screen has been read.
export function chapterFrac(){
  if(paging()) return pageCount() > 1 ? pageNo() / (pageCount() - 1) : 1;
  const span = chapterSpan();
  return span > 0 ? Math.min(1, Math.max(0, (readScroll.scrollTop - chapterTop()) / span)) : 1;
}
export function updateProgress(){
  if(!activeChapters.length) return 0;
  // with the chapters one under another, the last ones can all be on screen
  // before the last of them is the one being read
  const overall = flowing() && bookEndInView() ? 1 : (chapterIdx + chapterFrac()) / activeChapters.length;
  ribbonFill.style.width = Math.min(100, Math.max(0, overall*100)) + "%";
  progressPct.textContent = Math.round(overall*100) + "%";
  return overall;
}
// Every pause in scrolling saved the position and, signed in, sent the
// whole library to the cloud a second and a half later — a Firestore
// round-trip for each paragraph read. The position still lands locally
// at once; the cloud gets it on a slow lane, or when the app is left.
export const PROGRESS_SYNC_DELAY = 30000;
export let lastProgressSig = "";
/* The place is kept twice. frac is what every version reads: how far down
   the chapter, which on another screen, in other type, is some other line.
   at is the words themselves — { c: chapter, b: block, o: how far into it,
   t: its opening words, f: the frac it was saved with }. A version that
   doesn't know it moves frac and leaves at behind, so at counts only while
   the two still agree. */
export async function saveProgress(){
  if(!activeFile || !readerScreenVisible()) return;   // hidden, the pane measures as empty
  const pct = updateProgress(), whole = paging() ? pageCount() < 2 : chapterSpan() <= 0;
  const frac = whole ? 0 : chapterFrac();
  const sig = activeFile.id + ":" + chapterIdx + ":" + frac.toFixed(4) + ":" + screenClass() + ":" + fontSize + ":" + theme;
  if(sig === lastProgressSig) return;
  lastProgressSig = sig;
  const prev = activeFile.progress || {};
  const fonts = fontMap(prev);
  fonts[screenClass()] = fontSize;
  const a = currentAnchor();
  activeFile.progress = Object.assign({}, prev, {chapterIdx, pct, frac, fontSize, theme, fontByScreen: fonts});
  if(a) activeFile.progress.at = { c: chapterIdx, f: frac, ...a }; else delete activeFile.progress.at;
  activeFile.updatedTs = later(activeFile.updatedTs);
  await persistFiles(PROGRESS_SYNC_DELAY);
}
// the place in a record, if it is still the one frac speaks of
export function savedPlace(p){
  const a = p && p.at;
  if(!a || typeof a !== "object" || a.f !== p.frac || a.c !== (p.chapterIdx || 0)) return null;
  if(!Number.isInteger(a.b) || a.b < 0) return null;
  const o = Number(a.o);
  return { b: a.b, o: Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 0, t: typeof a.t === "string" ? a.t : "" };
}
export function saveSoon(){
  clearTimeout(readScroll._t);
  readScroll._t = setTimeout(saveProgress, 500);
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initProgress(){
  readScroll.addEventListener("scroll", ()=>{
    // a page stays put; what moves it anyway is dealt with there
    if(paging()){ syncInkWindow(); pageScrolled(); return; }
    const byHand = movedByHand();
    // which chapter this is, before anything asks
    if(flowing()) flowScrolled();
    // These only read geometry in the common case; updateProgress writes.
    // Doing the reads first keeps the write from forcing a fresh layout on
    // the very next line, every frame of every scroll.
    syncInkWindow();
    if(byHand){ noteHold(); barsScrolled(); stayAwake(); }
    updateProgress();
    queueBookmarkCheck();
    saveSoon();
  });
}
