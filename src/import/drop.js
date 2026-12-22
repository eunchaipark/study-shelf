import { editorScreenVisible, readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { handleFileBatch } from "./upload.js";

export let dragOverlay;
export let dragCounter = 0;
// Only react to a real OS file drag (dataTransfer carries "Files") — the
// folder tree's internal drag-to-reorganize uses its own custom MIME
// types (application/x-ss-file / -folder) and bubbles up through here
// too, which was incorrectly popping up the "drop files to upload"
// overlay during an ordinary reorganize drag.
export function isOsFileDrag(e){ return !!(e.dataTransfer && Array.from(e.dataTransfer.types||[]).includes("Files")); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initDrop(){
  dragOverlay = $("dragOverlay");
  ["dragenter","dragover"].forEach(ev=>{
    document.addEventListener(ev, (e)=>{
      if(readerScreenVisible() || editorScreenVisible() || !isOsFileDrag(e)) return;
      e.preventDefault();
      if(ev==="dragenter"){ dragCounter++; dragOverlay.classList.add("show"); }
    });
  });
  ["dragleave"].forEach(ev=>{
    document.addEventListener(ev, (e)=>{
      if(!isOsFileDrag(e)) return;
      dragCounter = Math.max(0, dragCounter-1);
      if(dragCounter===0) dragOverlay.classList.remove("show");
    });
  });
  document.addEventListener("drop", (e)=>{
    if(readerScreenVisible() || editorScreenVisible() || !isOsFileDrag(e)) return;
    e.preventDefault();
    dragCounter = 0;
    dragOverlay.classList.remove("show");
    const dt = e.dataTransfer;
    if(dt && dt.files) handleFileBatch(Array.from(dt.files));
  });
}
