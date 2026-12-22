import { Download, FolderInput, Trash2 } from "lucide-react";
import { files } from "../../core/state.js";
import { moveBooks } from "../../library/actions.js";
import { exportBooks } from "../../library/export-many.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { toast } from "../../ui/toast.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { folderChoices } from "./menus.js";

/* What to do with the books that are picked. */
export function SelectionBar(){
  if(!ui.picking || !ui.picked.size) return null;
  const books = files.filter(f=> ui.picked.has(f.id)), ids = books.map(f=> f.id);
  if(!books.length) return null;
  const first = books[0].folderId || null, shared = books.every(f=> (f.folderId || null) === first) ? first : undefined;
  const move = (folderId)=>{
    const n = moveBooks(ids, folderId);
    stopPicking();
    if(n) toast(`${n}권을 옮겼어요`);
  };
  return (
    <div className="sel-bar" role="toolbar" aria-label="선택한 책">
      <span className="sel-n">{books.length}권</span><span className="sel-sep" aria-hidden="true" />
      <Menu align="center" side="top" items={()=> folderChoices(move, shared)} trigger={<Button kind="plain" icon={FolderInput} id="pickMoveBtn"><span className="lbl-full">폴더로 옮기기</span><span className="lbl-short">옮기기</span></Button>} />
      <Button kind="plain" icon={Download} id="pickSaveBtn" onClick={()=> exportBooks(books)}><span className="lbl-full">마크다운으로 저장</span><span className="lbl-short">저장</span></Button>
      <Button kind="plain" danger icon={Trash2} id="pickDeleteBtn" onClick={()=> openDialog("deleteBooks", { ids })}>삭제</Button>
    </div>
  );
}
