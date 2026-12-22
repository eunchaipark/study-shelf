import { $ } from "../core/dom.js";
import { editorTextarea, editorPreviewScroll, isEditorSplitView } from "./editor.js";

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initSplit(){
  // desktop split view: drag the handle to change the source/preview ratio,
  // by setting each pane's flex-basis directly (both start at flex:1, i.e.
  // an implicit 50%, until dragged)
  (function setupEditorSplitDrag(){
    const handle = $("editorSplitHandle");
    let dragging = false;
    function onMove(e){
      if(!dragging) return;
      const rect = document.querySelector(".editor-body").getBoundingClientRect();
      const ratio = Math.max(0.2, Math.min(0.8, (e.clientX - rect.left) / rect.width));
      editorTextarea.style.flex = "0 0 " + (ratio*100) + "%";
      editorPreviewScroll.style.flex = "0 0 " + ((1-ratio)*100) + "%";
    }
    function onUp(){
      if(!dragging) return;
      dragging = false;
      handle.classList.remove("dragging");
      document.removeEventListener("mousemove", onMove);
      document.removeEventListener("mouseup", onUp);
    }
    handle.addEventListener("mousedown", (e)=>{
      if(!isEditorSplitView()) return;
      e.preventDefault();
      dragging = true;
      handle.classList.add("dragging");
      document.addEventListener("mousemove", onMove);
      document.addEventListener("mouseup", onUp);
    });
  })();
}
