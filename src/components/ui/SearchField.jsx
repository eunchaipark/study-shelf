import { Search, X } from "lucide-react";
import { useRef } from "react";
import { tr } from "../../lang/index.js";

// The magnifier, what is typed, and a way to take it all out again.
export function SearchField({ id, label, placeholder = label, value, onChange, onKeyDown, className = "" }){
  const input = useRef(null);
  return (
    <div className={`search-field ${className}`}>
      <Search className="icon" aria-hidden="true" />
      <input ref={input} type="text" id={id} placeholder={placeholder} aria-label={label} autoComplete="off" enterKeyHint="search" value={value} onChange={(e)=> onChange(e.target.value)} onKeyDown={onKeyDown} />
      {value && <button type="button" className="search-clear" aria-label={tr("search.clear")} onClick={()=>{ onChange(""); input.current.focus(); }}><X className="icon" aria-hidden="true" /></button>}
    </div>
  );
}
