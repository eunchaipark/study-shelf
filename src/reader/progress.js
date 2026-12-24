import { readerScreenVisible } from "../app/screens.js";
import { stayAwake } from "../app/awake.js";
import { later } from "../core/clock.js";
import { persistFiles } from "../core/state.js";
import { syncInkWindow } from "../ink/ink.js";
import { plainish } from "../library/search.js";
import { isDone } from "../library/view.js";
import { barsScrolled } from "./bars.js";
import { syncAwaited } from "../sync/auth.js";
import { stableStr } from "../sync/merge.js";
import { currentAnchor, queueBookmarkCheck } from "./bookmarks.js";
import { bookEndInView, flowScrolled } from "./flow.js";
import { headingOf } from "./chapters.js";
import { flowing, paging } from "./mode.js";
import { pageCount, pageNo, pageScrolled } from "./pages.js";
import { chapterSpan, chapterTop, movedByHand, noteHold, picturesComing, whenIn } from "./place.js";
import {
  readScroll, ribbonFill, progressPct, activeFile, activeChapters, chapterIdx, fontSize, theme,
  fontScreen, fontFor, fontMap, pageDrawn, textBehind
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
const PROGRESS_SYNC_DELAY = 30000;
/* The place is kept twice. frac is what every version reads: how far down
   the chapter, which on another screen, in other type, is some other line.
   at is the words themselves — { c: chapter, h: its heading ("": it has none), b: block, o: how
   far into it, t: its opening words, f: the frac it was saved with }. A
   version that doesn't know it moves frac and leaves at behind, so at counts
   only while the two still agree. */
const fracNow = ()=> (paging() ? pageCount() < 2 : chapterSpan() <= 0) ? 0 : chapterFrac();
const spotNow = ()=> [activeFile.id, chapterIdx, fracNow().toFixed(4)].join(":");
/* What of that is saved already: where the page is, and how it looks. Only
   what the reader changed is news. A screen turned on its side, a picture that
   came in, a book that was only opened: saved as a place, where this device
   had been left was put over what another had read on to — and in 쪽 넘김, by
   two screens in turn, a page further back each time. */
let spot = "", look = {};             // look: { size, theme }
let chosen = {};                      // what the reader chose of that, not saved yet: { theme, sizes: { phone: 15 } }
let due = false, timer = null;        // the reader moved, and it isn't saved yet
let opened = "";                      // the book the reader opened, as long as that isn't noted
export const saveDue = ()=> due;
export function placeMoved(){ due = true; fresh = 0; }
export function samePlace(){ if(!due && pageDrawn()) spot = spotNow(); }
export function sameLook(){ look = { size: fontSize, theme }; }
// what differs was chosen here, the size for the screen this has been until now
export function noteLook(){
  if(fontSize !== look.size) chosen.sizes = { ...chosen.sizes, [fontScreen]: fontSize };
  if(theme !== look.theme) chosen.theme = theme;
  sameLook();
}
const restyled = ()=> !!(chosen.sizes || chosen.theme);
export const sizeOn = (screen)=> (chosen.sizes || {})[screen] || fontFor(activeFile.progress, screen);
// the page stays where it was, in another shape
export function leaveProgress(){ spot = spotNow(); due = false; }
// byItself: nobody asked for the book, the app is back where it was
export function noteOpened(byItself){ opened = byItself ? "" : activeFile.id; due = false; chosen = {}; sameLook(); followAwhile(); }

export function saveSoon(){
  placeMoved();
  clearTimeout(timer);
  timer = setTimeout(saveProgress, 500);
}
// The app is being put away, which doesn't wait. A place that is saved
// already is left as it is: a page on its way out can measure differently.
export function flushProgress(){
  if(activeFile) noteLook();
  return due || restyled() ? saveProgress(true) : Promise.resolve();
}
// leaving: the page won't be here for another try
export async function saveProgress(leaving){
  clearTimeout(timer);
  if(!activeFile || !readerScreenVisible()){ due = false; return; }   // hidden, the pane measures as empty
  const last = leaving === true;
  // The page still has the text as it was, and its chapters may not be the
  // record's: put right as the new one comes in. Left before that, the words
  // will do (see savedChapter).
  if(due && textBehind() && !last) return saveSoon();
  const prev = activeFile.progress || {}, next = { ...prev }, pct = updateProgress(), coming = picturesComing();
  const moved = due && spot !== spotNow(), first = opened === activeFile.id;
  due = false;
  noteLook();
  if(moved){
    const frac = fracNow(), a = currentAnchor();
    Object.assign(next, { chapterIdx, pct, frac });
    if(a) next.at = { c: chapterIdx, h: headingOf(activeChapters[chapterIdx]), f: frac, ...a }; else delete next.at;
  } else {
    if(!first && !restyled()) return;
    // It is the book last read, and what fits the screen has been read
    // (measured without its pictures, too much does).
    if(first && coming.length && !last){ whenIn(coming, ()=> saveProgress()); return; }
    if(first && !coming.length) next.pct = Math.max(prev.pct || 0, pct);
    // But a record is one, with the place in it: until it is known what the
    // other devices have done, this waits — unless it is now or never.
    if(syncAwaited() && !(last && (restyled() || (isDone({ progress: next }) && !isDone(activeFile))))) return;
  }
  if(chosen.sizes) Object.assign(next, { fontSize, fontByScreen: { ...fontMap(prev), ...chosen.sizes } });
  if(chosen.theme) next.theme = chosen.theme;
  chosen = {};
  activeFile.progress = next;
  opened = "";
  spot = spotNow();
  if(moved) atPlace();
  activeFile.updatedTs = later(activeFile.updatedTs);
  await persistFiles(PROGRESS_SYNC_DELAY);
}
/* ---- read on elsewhere ----
   A book that was just opened, or was on the screen when the app was put away,
   is where this device had got to. The page goes on to where another one has
   read, as soon as that is known here (see followPlace), unless it is moved
   first — until a moment after a sync has found nothing. */
let noted = "", fresh = 0;            // the place in the record the page was put at; until when
const placeIn = (f)=>{ const p = f.progress || {}; return stableStr([f.id, p.chapterIdx || 0, p.frac, p.at]); };
// sure: false if that was only a guess
export function atPlace(sure = true){ noted = sure ? placeIn(activeFile) : ""; }
export const placeKept = ()=> placeIn(activeFile) === noted;
const moment = ()=> syncAwaited() ? Infinity : Date.now() + 20000;
export function followAwhile(until = moment()){ if(!due) fresh = until; }
export function followNoLonger(){ fresh = Math.min(fresh, moment()); }
// Something is marked or written here: this is where the reader is now, and
// the page doesn't go away under the hand.
export function stayHere(){
  if(Date.now() >= fresh) return;
  spot = "";
  saveSoon();
}
export const placeElsewhere = ()=> Date.now() < fresh && !placeKept();
// the place in a record, if it is still the one frac speaks of
export function savedPlace(p){
  const a = p && p.at;
  if(!a || typeof a !== "object" || a.f !== p.frac || a.c !== (p.chapterIdx || 0)) return null;
  if(!Number.isInteger(a.b) || a.b < 0) return null;
  const o = Number(a.o);
  return { b: a.b, o: Number.isFinite(o) ? Math.min(1, Math.max(0, o)) : 0, t: typeof a.t === "string" ? a.t : "" };
}
/* Which of these chapters that is in: { ch, sure }. It is kept by number, and a
   text that was changed since, or is still to come, counts another way. So it
   is the nearest one with its heading and the words, or with one of the two;
   when none has either, the number is all there is to go by. */
const INTRO = "들어가며";      // the heading kept up to version 90 for the text before the first one
export function savedChapter(p, chapters){
  const from = Math.max(0, Math.min(p.chapterIdx || 0, chapters.length - 1)), at = savedPlace(p);
  if(!at || chapters.length < 2) return { ch: from, sure: true };
  const words = plainish(at.t), named = (i)=> headingOf(chapters[i]) === p.at.h || (chapters[i].own && p.at.h === INTRO), holds = (i)=> !!words && plainish(chapters[i].text).includes(words);
  const near = [...chapters.keys()].sort((a, b)=> Math.abs(a - from) - Math.abs(b - from));
  for(const fits of [(i)=> named(i) && holds(i), named, holds]){
    const ch = near.find(fits);
    if(ch !== undefined) return { ch, sure: true };
  }
  return { ch: from, sure: !words };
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
    if(byHand){ noteHold(); barsScrolled(); stayAwake(); saveSoon(); }
    updateProgress();
    queueBookmarkCheck();
  });
}
