/* ---------------- a pen beside the finger ----------------
   With 펜이 닿으면 바로 쓰기 on, the pen writes wherever it touches the page
   and a finger goes on reading: it scrolls, turns the page and picks words.
   The ink surface lets every touch through then, and a stroke begins from the
   pen's press on the page itself. Off, a pen reads as a finger does until the
   tools are taken out, and from then on every touch writes.
   It is offered once, when a pen first touches a page. */
import { firstTime, wasTold } from "../core/hints.js";
import { local } from "../core/local.js";
import { tr } from "../lang/index.js";
import { inkForScreen } from "../reader/flow.js";
import { flowing } from "../reader/mode.js";
import { readScroll } from "../reader/reader.js";
import { notify } from "../ui/store.js";
import { toast } from "../ui/toast.js";
import { inkCanvas, penBusy, penMode, pressInk, watchTouches } from "./ink.js";
import { setPenMode } from "./tools.js";

const KEY = "reader.penWrites";
export let penWrites = local.get(KEY) === "on";
// a finger writes too
export const pageIsPaper = ()=> penMode && !penWrites;
// the choice is there where a pen has been used
export const penKnown = ()=> penWrites || wasTold("penWrites");

export function setPenWrites(on){
  penWrites = on;
  local.set(KEY, on ? "on" : "off");
  watchTouches();
  if(!on) penNear(false);
  if(flowing()) inkForScreen(); else if(inkCanvas) inkCanvas.classList.toggle("inactive", !pageIsPaper());
  notify();
}
export function offerPen(){
  if(penWrites || !firstTime("penWrites")) return;
  toast(tr("pen.offer"), tr("on"), ()=>{ setPenWrites(true); toast(tr("pen.offered")); });
}

/* Whether a touch scrolls the page is settled by the browser as it begins.
   A pen is known before that: it hovers over the glass first. */
let nearTimer = null;
function penNear(near){
  clearTimeout(nearTimer);
  readScroll.classList.toggle("pen-near", near);
  // it can be put down without a word: the page must not stay stuck for a finger
  if(near) nearTimer = setTimeout(()=> penNear(false), 800);
}

export function initPen(){
  readScroll.addEventListener("pointerdown", (e)=>{
    if(e.pointerType !== "pen" || pageIsPaper()) return;     // on paper the surface has it
    if(!penWrites){ offerPen(); return; }
    // a pen can press a link or a button too
    if(!e.target.closest(".read-inner") || e.target.closest("a, button, input")) return;
    if(!penMode) setPenMode(true, true);
    penNear(true);
    pressInk(e, e.target);
  }, true);
  // its side button, which rubs out while it writes, asks for a menu as well
  readScroll.addEventListener("contextmenu", (e)=>{ if(penWrites && (e.pointerType === "pen" || penBusy())) e.preventDefault(); });
  readScroll.addEventListener("pointermove", (e)=>{ if(penWrites && e.pointerType === "pen") penNear(true); }, { passive: true });
  readScroll.addEventListener("pointerleave", (e)=>{ if(penWrites && e.pointerType === "pen") penNear(false); });
}
