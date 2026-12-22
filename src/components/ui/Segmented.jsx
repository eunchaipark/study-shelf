import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { useEffect, useLayoutEffect, useRef } from "react";
import { Tip } from "./Tip.jsx";

/* The lifted piece slides from the old choice to the new one. */
function useThumb(value){
  const root = useRef(null), thumb = useRef(null);
  const place = ()=>{
    const el = thumb.current, on = root.current && root.current.querySelector(".seg-btn.active");
    if(!el) return;
    const w = on ? on.offsetWidth : 0;
    // nothing to slide from the first time, or out of sight
    if(!parseFloat(el.style.width)) el.style.transition = "none";
    el.style.width = w + "px";
    el.style.transform = `translateX(${on ? on.offsetLeft : 0}px)`;
    if(el.style.transition){ el.getBoundingClientRect(); el.style.transition = ""; }
  };
  useLayoutEffect(place, [value]);
  useEffect(()=>{
    const sizes = new ResizeObserver(place);
    sizes.observe(root.current);
    return ()=> sizes.disconnect();
  }, []);
  return [root, thumb];
}
/* One choice out of a few. options: [{ value, label, icon, dot, className }] */
export function Segmented({ label, value, onChange, options, className = "" }){
  const [root, thumb] = useThumb(value);
  return (
    <ToggleGroup.Root ref={root} type="single" className={`seg ${className}`} aria-label={label} value={value}
      onValueChange={(v)=>{ if(v) onChange(v); }}>
      <span className="seg-thumb" ref={thumb} aria-hidden="true" />
      {options.map(({ value: v, label: text, icon: Icon, dot, className: cls })=>{
        const item = (
          <ToggleGroup.Item key={v} value={v} className={`seg-btn ${cls || ""}${v === value ? " active" : ""}`} aria-label={Icon ? text : undefined}>
            {dot && <span className="dot" style={{ background: dot }} aria-hidden="true" />}
            {Icon ? <Icon className="icon" aria-hidden="true" /> : text}
          </ToggleGroup.Item>
        );
        return Icon ? <Tip key={v} label={text}>{item}</Tip> : item;
      })}
    </ToggleGroup.Root>
  );
}
