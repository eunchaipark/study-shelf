import { useLayoutEffect, useRef } from "react";
import { DUR, EASE, lasts, still } from "../../ui/motion.js";
/* Grows and shrinks with what is in it instead of jumping to the new height,
   so a window or a panel around it does too. */
export function Grow({ className = "", children }){
  const outer = useRef(null), inner = useRef(null);
  useLayoutEffect(()=>{
    const box = outer.current, el = inner.current;
    let height = el.offsetHeight, run = null;
    const sizes = new ResizeObserver(()=>{
      const to = el.offsetHeight;
      if(to === height) return;
      const from = run ? box.getBoundingClientRect().height : height;
      height = to;
      if(run) run.cancel();
      if(still() || !from || !to) return;
      box.style.overflow = "hidden";
      const mine = run = box.animate([{ height: from + "px" }, { height: to + "px" }], { duration: lasts(DUR), easing: EASE });
      const done = ()=>{ if(run === mine){ run = null; box.style.overflow = ""; } };
      mine.finished.then(done, done);
    });
    sizes.observe(el);
    return ()=> sizes.disconnect();
  }, []);
  return <div ref={outer} className="grow"><div ref={inner} className={className}>{children}</div></div>;
}
