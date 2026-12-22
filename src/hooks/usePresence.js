import { cloneElement, useEffect, useRef, useState } from "react";
import { afterMotion } from "../ui/motion.js";
/* Something that comes and goes, kept on the screen while it leaves: what was
   last shown, and whether it is on its way out. ref: for its element. */
export function usePresence(now){
  const last = useRef(null), ref = useRef(null), [, draw] = useState(0);
  if(now) last.current = now;
  const leaving = !now && !!last.current;
  useEffect(()=>{
    if(!leaving) return undefined;
    let back = false;     // asked for again before it had gone
    afterMotion(ref.current, ()=>{ if(!back){ last.current = null; draw((n)=> n + 1); } });
    return ()=>{ back = true; };
  }, [leaving]);
  return { shown: last.current, leaving, ref };
}
/* The same around one element of the page, or nothing: it arrives and leaves
   by the styles, .leaving being the way out. */
export function Presence({ children }){
  const { shown, leaving, ref } = usePresence(children || null);
  return shown && cloneElement(shown, leaving ? { ref, className: (shown.props.className || "") + " leaving", inert: true } : { ref });
}
