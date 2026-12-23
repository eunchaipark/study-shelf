import { useEffect, useMemo, useRef } from "react";
/* A finger held still on something. Returns the handlers to spread on the
   element, and swallows the click that follows a press that counted. onHold
   is told where: { on, x, y }. */
const HOLD_MS = 450, SLOP = 8;
export function useLongPress(onHold, enabled){
  const fn = useRef(onHold), on = useRef(enabled);
  fn.current = onHold; on.current = enabled;
  const s = useRef({ timer: null, on: null, x: 0, y: 0, touch: false, held: false }).current;
  useEffect(()=> ()=> clearTimeout(s.timer), [s]);
  return useMemo(()=>{
    const cancel = ()=> clearTimeout(s.timer);
    const hold = ()=>{ cancel(); s.held = true; fn.current(s); };
    return {
      onPointerDown(e){
        cancel();
        s.held = false;
        s.touch = e.pointerType === "touch";
        if(!on.current || !s.touch) return;
        s.on = e.currentTarget; s.x = e.clientX; s.y = e.clientY;
        s.timer = setTimeout(hold, HOLD_MS);
      },
      onPointerMove(e){ if(Math.abs(e.clientX - s.x) > SLOP || Math.abs(e.clientY - s.y) > SLOP) cancel(); },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      // Android announces a long press as a right-click: it is the same press
      onContextMenu(e){
        if(!s.touch) return;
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
