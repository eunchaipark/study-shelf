/* Books and folders are dragged about the shelf and the sidebar, and let go
   over a folder. They carry types of their own: files from the computer pass
   through here to import/drop.js. */
import { useState } from "react";
import { moveBooks, moveFolder } from "../../library/actions.js";

const BOOK = "application/x-ss-file", FOLDER = "application/x-ss-folder";
const drag = (type, id)=> (e)=>{ e.stopPropagation(); e.dataTransfer.setData(type, id); e.dataTransfer.effectAllowed = "move"; };
export const dragBook = (id)=> drag(BOOK, id);
export const dragFolder = (id)=> drag(FOLDER, id);
const ours = (e)=> e.dataTransfer.types.some(t=> t === BOOK || t === FOLDER);

// Whether something is held over it, and the handlers to spread.
export function useDropTarget(folderId){
  const [over, setOver] = useState(false);
  return [over, {
    onDragOver(e){ if(ours(e)){ e.preventDefault(); setOver(true); } },
    onDragLeave(e){ if(!e.currentTarget.contains(e.relatedTarget)) setOver(false); },
    onDrop(e){
      if(!ours(e)) return;
      e.preventDefault();
      setOver(false);
      const book = e.dataTransfer.getData(BOOK), folder = e.dataTransfer.getData(FOLDER);
      if(book) moveBooks([book], folderId); else if(folder) moveFolder(folder, folderId);
    },
  }];
}
