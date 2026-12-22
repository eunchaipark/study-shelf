import { useEffect, useMemo, useRef } from "react";
/* A finger held still on something. Returns the handlers to spread on the
   element, and swallows the click that follows a press that counted. */
const HOLD_MS = 450, SLOP = 8;
export function useLongPress(onHold, enabled){
  const fn = useRef(onHold), on = useRef(enabled);
  fn.current = onHold; on.current = enabled;
  const s = useRef({ timer: null, x: 0, y: 0, touch: false, held: false }).current;
  useEffect(()=> ()=> clearTimeout(s.timer), [s]);
  return useMemo(()=>{
    const cancel = ()=> clearTimeout(s.timer);
    // React passes on events from a menu the element opened, though the menu
    // is elsewhere on the page: a slow tap in it is not a press on this
    const mine = (e)=> e.currentTarget.contains(e.target);
    const hold = ()=>{ cancel(); s.held = true; fn.current(); };
    return {
      onPointerDown(e){
        cancel();
        s.held = false;
        if(!mine(e)) return;
        s.touch = e.pointerType === "touch";
        if(!on.current || !s.touch) return;
        s.x = e.clientX; s.y = e.clientY;
        s.timer = setTimeout(hold, HOLD_MS);
      },
      onPointerMove(e){ if(Math.abs(e.clientX - s.x) > SLOP || Math.abs(e.clientY - s.y) > SLOP) cancel(); },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      // Android announces a long press as a right-click: it is the same press
      onContextMenu(e){
        if(!s.touch || !mine(e)) return;
        e.preventDefault();
        if(on.current && !s.held) hold();
      },
      onClickCapture(e){
        if(!s.held) return;
        s.held = false;
        e.preventDefault(); e.stopPropagation();
      },
    };
  }, [s]);
}
