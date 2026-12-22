import * as ToggleGroup from "@radix-ui/react-toggle-group";
import { Tip } from "./Tip.jsx";
/* One choice out of a few. options: [{ value, label, icon, dot, className }] */
export function Segmented({ label, value, onChange, options, className = "" }){
  return (
    <ToggleGroup.Root type="single" className={`seg ${className}`} aria-label={label} value={value}
      onValueChange={(v)=>{ if(v) onChange(v); }}>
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
