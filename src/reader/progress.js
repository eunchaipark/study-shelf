import { readerScreenVisible } from "../app/screens.js";
import { persistFiles } from "../core/state.js";
import { syncInkWindow } from "../ink/ink.js";
import { queueBookmarkCheck } from "./bookmarks.js";
import {
  readScroll, ribbonFill, progressPct, activeFile, activeChapters, chapterIdx, fontSize, theme,
  screenClass, fontMap
} from "./reader.js";
import { setReaderLastFrac, readerLastWidth } from "./resize.js";

export function updateProgress(){
  const el = readScroll;
  const max = el.scrollHeight - el.clientHeight;
  const frac = max > 0 ? el.scrollTop / max : 1;
  // mid-rotation the reflow can clamp scrollTop and report the chapter's
  // end; the place to restore is the one from before the width changed
  if(window.innerWidth === readerLastWidth) setReaderLastFrac(max > 0 ? frac : 0);
  const overall = (chapterIdx + frac) / activeChapters.length;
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
export async function saveProgress(){
  if(!activeFile || !readerScreenVisible()) return;   // hidden, the pane measures as empty
  const pct = updateProgress();
  const max = readScroll.scrollHeight - readScroll.clientHeight;
  const frac = max > 0 ? Math.min(1, Math.max(0, readScroll.scrollTop / max)) : 0;
  const sig = activeFile.id + ":" + chapterIdx + ":" + frac.toFixed(4) + ":" + screenClass() + ":" + fontSize + ":" + theme;
  if(sig === lastProgressSig) return;
  lastProgressSig = sig;
  const prev = activeFile.progress || {};
  const fonts = fontMap(prev);
  fonts[screenClass()] = fontSize;
  activeFile.progress = Object.assign({}, prev, {chapterIdx, pct, frac, fontSize, theme, fontByScreen: fonts});
  activeFile.updatedTs = Date.now();
  await persistFiles(PROGRESS_SYNC_DELAY);
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initProgress(){
  readScroll.addEventListener("scroll", ()=>{
    // syncInkWindow only reads geometry in the common case; updateProgress
    // writes. Doing the reads first keeps the write from forcing a fresh
    // layout on the very next line, every frame of every scroll.
    syncInkWindow();
    updateProgress();
    queueBookmarkCheck();
    clearTimeout(readScroll._t);
    readScroll._t = setTimeout(saveProgress, 500);
  });
}
