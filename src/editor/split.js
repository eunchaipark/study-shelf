import { $ } from "../core/dom.js";

/* Side by side on a wide screen, the writing and how it will read share the
   width between them (--share, see editor.css): the line between is dragged. */
export function initSplit(){
  const handle = $("editorSplitHandle"), body = handle.parentElement;
  const move = (e)=>{
    const r = body.getBoundingClientRect();
    body.style.setProperty("--share", Math.max(20, Math.min(80, (e.clientX - r.left) / r.width * 100)) + "%");
  };
  handle.addEventListener("pointerdown", (e)=>{
    e.preventDefault();
    handle.setPointerCapture(e.pointerId);
    handle.classList.add("dragging");
    handle.addEventListener("pointermove", move);
  });
  handle.addEventListener("lostpointercapture", ()=>{
    handle.classList.remove("dragging");
    handle.removeEventListener("pointermove", move);
  });
}
