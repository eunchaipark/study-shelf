import { useEffect, useLayoutEffect, useRef } from "react";
import { DUR, DUR_OUT, DUR_SLOW, EASE, glideFrom, lasts, still } from "../ui/motion.js";

/* Cards and rows that change places glide to the new one, new ones fade in,
   and ones that are gone fade out where they were: sorting, filtering,
   deleting a book, the sidebar folding. The children carry data-id; stamp
   says which are there, in what order. */
const places = (box)=>{
  const out = new Map();
  for(const el of box.children) if(el.dataset.id) out.set(el.dataset.id, { el, x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight });
  return out;
};
const columns = (box)=> getComputedStyle(box).gridTemplateColumns.split(" ").length;

function move(box, was, now, ms){
  if(!was.size || still()) return;
  // far above or below what is on screen nothing is seen of it
  const top = -box.getBoundingClientRect().top - 200, end = top + window.innerHeight + 400;
  const near = (p)=> p.y + p.h > top && p.y < end;
  for(const [id, p] of now){
    const q = was.get(id);
    if(!q){ if(near(p)) p.el.animate([{ opacity: 0, transform: "scale(.97)" }, {}], { duration: lasts(DUR), easing: EASE }); }
    else if(near(p) || near(q)) glideFrom(p.el, q.x - p.x, q.y - p.y, ms);
  }
  for(const [id, q] of was){
    if(now.has(id) || !near(q) || q.el.isConnected) continue;
    // React is done with it: it stays only as a picture, on its way out
    const el = q.el;
    el.removeAttribute("data-id"); el.removeAttribute("id"); el.inert = true;
    el.style.cssText = `position:absolute; box-sizing:border-box; margin:0; left:${q.x}px; top:${q.y}px; width:${q.w}px; height:${q.h}px; pointer-events:none;`;
    box.append(el);
    const gone = ()=> el.remove();
    el.animate([{}, { opacity: 0, transform: "scale(.97)" }], { duration: lasts(DUR_OUT), easing: EASE, fill: "forwards" }).finished.then(gone, gone);
  }
}
export function useGlide(ref, stamp){
  const was = useRef(new Map());
  useLayoutEffect(()=>{
    const box = ref.current, now = places(box);
    move(box, was.current, now, DUR_SLOW);
    was.current = now;
  }, [stamp]);
  // another width can mean another number of columns
  useEffect(()=>{
    const box = ref.current;
    let cols = columns(box);
    const sizes = new ResizeObserver(()=>{
      const n = columns(box), now = places(box);
      if(n !== cols) move(box, was.current, now, DUR);
      cols = n;
      was.current = now;
    });
    sizes.observe(box);
    return ()=> sizes.disconnect();
  }, []);
}
