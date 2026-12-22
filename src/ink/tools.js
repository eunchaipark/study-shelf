import { syncBackGuard } from "../app/back.js";
import { isTabletUp } from "../app/screens.js";
import {
  inkCanvas, inkStrokes, setInkStrokes, setInkColor, setInkSize, setInkTool, assignPenMode, penMode, setInkToolsFolded, inkToolsFolded, setInkPressClosedFlyout,
  setInkRedoStack, saveInkForChapter, resizeInkCanvas, redrawInk, updateInkUndoButtons, hideInkCursor
} from "./ink.js";
import { closeDrawer } from "../reader/contents-panel.js";
import { activeFile, chapterIdx, setReaderChrome, readerScreen } from "../reader/reader.js";
import { closeSettings } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";
import { notify } from "../ui/store.js";

export function setPenMode(on){
  assignPenMode(on);
  readerScreen.classList.toggle("pen-on", on);
  if(inkCanvas) inkCanvas.classList.toggle("inactive", !penMode);
  if(on){ setReaderChrome(true); closeSettings(); if(!isTabletUp()) closeDrawer(); openInkPop(); showPenGestureHint(); }
  else { closeInkPop(); hideInkCursor(); }
  resizeInkCanvas();
  syncBackGuard();
}
// no shared #overlay here on purpose: it sits above the ink canvas
// (z-index 50 vs 5) and would silently block every drawing gesture
// while the toolbar is open, since pen mode keeps the toolbar open
// the whole time you're drawing.
// Neither gesture has a button to find it by, so say so once, the first
// time the pen comes out on a touch screen.
export function showPenGestureHint(){
  if(!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) return;
  let seen = false;
  try{ seen = !!localStorage.getItem("hint.penGestures"); }catch(e){}
  if(seen) return;
  try{ localStorage.setItem("hint.penGestures", "1"); }catch(e){}
  toast("본문을 톡 치면 도구가 접혀요 · 두 손가락으로 옆으로 밀면 장이 넘어가요");
}
export let inkFly = null;            // null | color | size: the flyout that is open
export function openInkPop(){ setInkToolsFolded(false); notify(); }
export function closeInkPop(){ inkFly = null; notify(); }
/* The tools fold down to a pill — a tap on the page, or the chevron — so
   the whole screen is there to write on; the pill, or another tap, brings
   them back. They float over the page, so nothing on it moves. */
export function setInkFolded(folded){
  if(!penMode || inkToolsFolded === folded) return;
  setInkToolsFolded(folded);
  inkFly = null;
  notify();
}
export function toggleInkFly(name){ inkFly = inkFly === name ? null : name; notify(); }

export function pickPen(color){ setInkTool("pen"); setInkColor(color); inkFly = null; notify(); }
export function pickHighlighter(color){ setInkTool("highlighter"); setInkColor(color); inkFly = null; notify(); }
export function pickEraser(){ setInkTool("eraser"); inkFly = null; notify(); }
export function pickSize(size){ setInkSize(size); inkFly = null; notify(); }

// One tap used to destroy every mark on the chapter with nothing to undo
// it — and sync then carried that to the other devices. Offer the way back
// instead of adding a confirm dialog in front of the common case.
export function clearInk(){
  if(!inkStrokes.length) return;
  const cleared = inkStrokes;
  const fromFile = activeFile && activeFile.id, fromChapter = chapterIdx;
  setInkStrokes([]);
  setInkRedoStack([]);
  saveInkForChapter();
  redrawInk();
  updateInkUndoButtons();
  toast("이 챕터의 필기를 모두 지웠어요", "되돌리기", ()=>{
    // only if you are still looking at the chapter it came from
    if(!activeFile || activeFile.id !== fromFile || chapterIdx !== fromChapter){
      toast("필기를 지운 챕터를 벗어나서 되돌릴 수 없어요");
      return;
    }
    // anything written since the clear stays, on top of what comes back
    setInkStrokes(cleared.concat(inkStrokes));
    saveInkForChapter();
    redrawInk();
    updateInkUndoButtons();
  });
}

export function initTools(){
  // a press anywhere else puts a flyout away — without eating the press, so
  // a stroke that starts on the page still starts
  document.addEventListener("pointerdown", (e)=>{
    setInkPressClosedFlyout(false);
    if(!inkFly) return;
    if(e.target && e.target.closest && e.target.closest("#inkPop")) return;
    inkFly = null;
    notify();
    setInkPressClosedFlyout(true);
  }, true);
}
