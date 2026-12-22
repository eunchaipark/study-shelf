import { useRef } from "react";
import { createPortal } from "react-dom";
/* A clear sheet under an open menu or panel. A tap beside it closes it and
   does nothing else: on a touch screen the menu would otherwise be gone by
   the time the tap turns into a click, and the click would land on whatever
   was underneath — opening a book, say. */
export function Shield({ onClose }){
  // The press that opened the menu can end here too, since a menu opens as
  // the press begins: only a press that also began here closes it.
  const began = useRef(false);
  const swallow = (e)=> e.stopPropagation();
  const close = (e)=>{ e.preventDefault(); e.stopPropagation(); if(began.current) onClose(); began.current = false; };
  return createPortal(<div className="shield" aria-hidden="true" onPointerDown={(e)=>{ swallow(e); began.current = true; }} onPointerUp={swallow} onClick={close} onContextMenu={close} />, document.body);
}
