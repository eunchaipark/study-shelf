import { useEffect, useRef } from "react";
import { DUR, EASE, lasts, still } from "../../ui/motion.js";
import { PHONE } from "../../ui/ui-state.js";

const AWAY = 96, FLICK = .4;      // how far down is meant as "away", in px, or how fast at the end, in px a ms
// what the finger is on scrolls by itself until it is at its top
function scrolled(el, sheet){
  for(; el && el !== sheet.parentElement; el = el.parentElement) if(el.scrollTop > 0) return true;
  return false;
}
/* The bar at the top of a sheet, and what it stands for: the sheet follows a
   finger down and is put away by it, from wherever it was let go of. First
   thing in the sheet; on a larger screen the same window stands in the
   middle, and there is nothing to pull. */
export function Grip({ onClose }){
  const bar = useRef(null), close = useRef(onClose), held = useRef(false);
  close.current = onClose;
  // pulled away and opened again before it had left: back where it belongs
  useEffect(()=>{ const s = bar.current.parentElement; if(!held.current && s.dataset.state !== "closed") s.style.translate = ""; });
  useEffect(()=>{
    const sheet = bar.current.parentElement;
    let from = null, pulling = false, pulled = 0, speed = 0, at = 0;
    const down = (e)=>{
      const t = e.touches[0];
      from = e.touches.length === 1 && window.matchMedia(PHONE).matches && !scrolled(e.target, sheet) ? { x: t.clientX, y: t.clientY } : null;
      pulling = false; pulled = 0; at = performance.now();
    };
    const move = (e)=>{
      if(!from) return;
      const t = e.touches[0], dy = t.clientY - from.y, now = performance.now();
      if(!pulling){
        if(Math.hypot(dy, t.clientX - from.x) < 8) return;
        // sideways or up it is something else
        if(dy <= Math.abs(t.clientX - from.x)){ from = null; return; }
        speed = dy / Math.max(1, now - at);
        from.y = t.clientY; pulling = held.current = true; at = now;
      }
      const to = Math.max(0, t.clientY - from.y);
      if(now > at) speed = speed * .4 + (to - pulled) / (now - at) * .6;
      pulled = to; at = now;
      sheet.style.translate = `0 ${pulled}px`;
      e.preventDefault();
    };
    const up = ()=>{
      const was = from && pulling;
      from = null;
      held.current = false;
      if(!was) return;
      // held still before it was let go of, it isn't a flick any more
      if(pulled > AWAY || (speed > FLICK && performance.now() - at < 80)){ close.current(); return; }
      if(!still()) sheet.animate([{ translate: `0 ${pulled}px` }, { translate: "0 0" }], { duration: lasts(DUR), easing: EASE });
      sheet.style.translate = "";
    };
    sheet.addEventListener("touchstart", down, { passive: true });
    sheet.addEventListener("touchmove", move, { passive: false });
    sheet.addEventListener("touchend", up);
    sheet.addEventListener("touchcancel", up);
    return ()=>{
      sheet.removeEventListener("touchstart", down); sheet.removeEventListener("touchmove", move);
      sheet.removeEventListener("touchend", up); sheet.removeEventListener("touchcancel", up);
    };
  }, []);
  return <span className="grip" ref={bar} aria-hidden="true" />;
}
