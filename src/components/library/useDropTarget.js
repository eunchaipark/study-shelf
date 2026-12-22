import { useState } from "react";
import { handleTreeDrop } from "../../library/folders.js";
/* Books and folders dragged from the shelf or the sidebar land on a folder.
   Returns whether something is held over it, and the handlers to spread. */
export function useDropTarget(folderId){
  const [over, setOver] = useState(false);
  return [over, {
    onDragOver(e){ e.preventDefault(); if(!over) setOver(true); },
    onDragLeave(){ setOver(false); },
    onDrop(e){ e.preventDefault(); e.stopPropagation(); setOver(false); handleTreeDrop(e.nativeEvent, folderId); },
  }];
}
export function dragFolder(id){
  return (e)=>{ e.stopPropagation(); e.dataTransfer.setData("application/x-ss-folder", id); e.dataTransfer.effectAllowed = "move"; };
}
