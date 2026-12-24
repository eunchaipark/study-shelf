import { syncBackGuard } from "../app/back.js";
import { isTabletUp } from "../app/screens.js";
import { tr } from "../lang/index.js";
import {
  inkCanvas, setInkColor, setInkSize, setInkTool, assignPenMode, penMode, setInkToolsFolded, inkToolsFolded, setInkPressClosedFlyout,
  showInk, wipeInk, hideInkCursor
} from "./ink.js";
import { pageIsPaper } from "./pen.js";
import { firstTime } from "../core/hints.js";
import { showBars, touchFirst } from "../reader/bars.js";
import { closeDrawer } from "../reader/contents-panel.js";
import { openForClearing, penMoved } from "../reader/flow.js";
import { flowing, paging } from "../reader/mode.js";
import { stayHere } from "../reader/progress.js";
import { readerScreen } from "../reader/reader.js";
import { closeSettings } from "../ui/overlays.js";
import { toast } from "../ui/toast.js";
import { notify } from "../ui/store.js";

// byPen: it was the pen that touched the page (see pen.js). The page stays as
// it is under it, and the tools come folded.
export function setPenMode(on, byPen){
  assignPenMode(on);
  readerScreen.classList.toggle("pen-on", on);
  if(inkCanvas) inkCanvas.classList.toggle("inactive", !pageIsPaper());
  if(on){
    stayHere();
    closeSettings();
    if(!isTabletUp()) closeDrawer();
    if(!byPen) showBars(true);
    openInkPop(byPen);
    showPenGestureHint();
  }
  else { closeInkPop(); hideInkCursor(); }
  if(flowing()) penMoved(); else showInk();
  syncBackGuard();
}
// no shared #overlay here on purpose: it sits above the ink canvas
// (z-index 50 vs 5) and would silently block every drawing gesture
// while the toolbar is open, since pen mode keeps the toolbar open
// the whole time you're drawing.
// Neither gesture has a button to find it by, so say so once, the first
// time the pen comes out on a touch screen.
function showPenGestureHint(){
  if(!pageIsPaper() || !touchFirst() || !firstTime("penGestures")) return;
  toast(tr(flowing() ? "ink.hintScroll" : paging() ? "ink.hintPage" : "ink.hintChapter"));
}
export let inkFly = null;            // null | color | size: the flyout that is open
function openInkPop(folded){ setInkToolsFolded(!!folded); notify(); }
function closeInkPop(){ inkFly = null; notify(); }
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
export async function clearInk(){
  if(flowing()) openForClearing();
  const back = await wipeInk();
  if(back) toast(tr("ink.cleared"), tr("undo"), back);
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
