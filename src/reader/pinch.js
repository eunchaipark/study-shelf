/* ---------------- 두 손가락으로 글자 크기 ----------------
   Two fingers spread or brought together change the size of the type, a
   step at a time, where the browser would enlarge the whole page and leave
   its lines running off the screen. The words being read stay on their line
   (see relaid). */
import { penBusy } from "../ink/ink.js";
import { pageIsPaper } from "../ink/pen.js";
import { tr } from "../lang/index.js";
import { saveProgress } from "./progress.js";
import { flash, fontSize, readScroll } from "./reader.js";
import { clampSize, stepFont } from "./type.js";

/* On a bar, or on the shelf, two fingers still enlarge the whole app. Here they
   then bring it back to its size, before they are for the type again. */
export const enlarged = ()=> !!window.visualViewport && visualViewport.scale > 1.01;
const apart = ([a, b])=> Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
let from = null;       // { gap, size }: how far apart the fingers were, at which size
let want = 0, frame = 0;
function apply(){
  frame = 0;
  if(!from || want === fontSize) return;
  stepFont(want - fontSize, true);
  flash(tr("type.now", { n: fontSize }));
}
function onMove(e){
  if(e.cancelable) e.preventDefault();
  if(e.touches.length !== 2) return;
  // a size on for about a tenth further apart
  want = clampSize(Math.round(from.size * Math.pow(apart(e.touches) / from.gap, .8)));
  if(!frame) frame = requestAnimationFrame(apply);
}
function onStart(e){
  if(e.touches.length !== 2 || pageIsPaper() || penBusy() || enlarged()){ if(from) stop(); return; }
  if(!from) readScroll.addEventListener("touchmove", onMove, { passive: false });     // only now: one finger scrolls without waiting for it
  from = { gap: apart(e.touches), size: fontSize, first: from ? from.first : fontSize };
}
function stop(){
  readScroll.removeEventListener("touchmove", onMove);
  const changed = from.first !== fontSize;
  from = null;
  if(changed) saveProgress();
}
function onEnd(){ if(from) stop(); }

export function initPinch(){
  readScroll.addEventListener("touchstart", onStart, { passive: true });
  readScroll.addEventListener("touchend", onEnd, { passive: true });
  readScroll.addEventListener("touchcancel", onEnd, { passive: true });
  if(window.visualViewport) visualViewport.addEventListener("resize", ()=> readScroll.classList.toggle("enlarged", enlarged()));
}
