import { notify } from "./store.js";

/* ---- 움직임 ----
   보통, 느리게 or 끄기, for everything that moves, chosen on each device. The
   system's own switch isn't asked: on Windows it goes off together with the
   effects of its windows, mostly for speed, and the app then jumped from one
   thing to the next on a computer nobody had meant that for. What moves here
   is small and short, and answers a press. */
const KEY = "app.motion", PACE = { off: 0, normal: 1, slow: 1.6 };      // slow: as --pace in styles/tokens.css
let chosen = null;
try{ chosen = localStorage.getItem(KEY); }catch(e){}
export let motion = chosen in PACE ? chosen : "normal";
document.documentElement.dataset.motion = motion;
export function setMotion(v){
  motion = chosen = v;
  try{ localStorage.setItem(KEY, v); }catch(e){}
  document.documentElement.dataset.motion = v;
  notify();
}
/* It was 넘기는 움직임, for page turns alone, and kept with the library's
   settings until version 86. 끄기 was also what the system's switch had left
   there without anyone choosing it, so of those only 느리게 is a choice. */
export function motionBefore(v){ if(chosen === null && v === "slow") setMotion(v); }
export const still = ()=> motion === "off";

/* Motion from code, for what the stylesheets can't do on their own. The
   lengths and the curve are the ones in styles/tokens.css. */
export const DUR = 200, DUR_OUT = 160, DUR_SLOW = 280, EASE = "cubic-bezier(.2,0,0,1)";
export const lasts = (ms)=> ms * PACE[motion];

/* Calls back when what the styles now do to el is over. Not a timer: on a
   busy page that ran out before the end of it had been seen. */
export function afterMotion(el, done){
  Promise.allSettled(el ? el.getAnimations().map(a=> a.finished) : []).then(done);
}
/* Takes something off the page the way the styles say it leaves (.leaving):
   it can't be used any more, and is gone when it has faded. */
export function leave(el){
  if(!el || el.classList.contains("leaving")) return;
  el.classList.add("leaving");
  el.inert = true;
  afterMotion(el, ()=> el.remove());
}
/* Light to dark, one accent to another, another page: for as long as it takes
   the colours themselves move over (styles/motion.css). A picture of the old
   screen fading into the new one looked the same, but nothing could be
   pressed until it had. which: "ui", or "accent". */
let recolouring = null;
export function recolour(which, change){
  if(!still()){
    document.documentElement.dataset.recolour = which;
    clearTimeout(recolouring);
    recolouring = setTimeout(()=>{ delete document.documentElement.dataset.recolour; }, lasts(DUR) + 100);
  }
  change();
}
// laid out another way, a page comes in anew
export function fadeIn(el){ if(!still()) el.animate([{ opacity: 0 }, {}], { duration: lasts(DUR), easing: EASE }); }
/* From where something was to where it is now: the change is made at once,
   and only the picture of it travels. */
export function glideFrom(el, dx, dy, ms = DUR){
  if(still() || (Math.abs(dx) < 1 && Math.abs(dy) < 1)) return null;
  return el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: lasts(ms), easing: EASE });
}
