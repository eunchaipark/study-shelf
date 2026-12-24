import { Download, FolderInput, Trash2 } from "lucide-react";
import { files } from "../../core/state.js";
import { Presence } from "../../hooks/usePresence.js";
import { tr } from "../../lang/index.js";
import { moveBooks } from "../../library/actions.js";
import { exportBooks } from "../../library/export-many.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { toast } from "../../ui/toast.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { folderChoices } from "./menus.js";

/* What to do with the books that are picked. */
function picks(){
  const books = files.filter(f=> ui.picked.has(f.id)), ids = books.map(f=> f.id);
  const first = books.length ? books[0].folderId || null : null;
  const shared = books.length && books.every(f=> (f.folderId || null) === first) ? first : undefined;
  const move = (folderId)=>{
    const n = moveBooks(ids, folderId);
    stopPicking();
    if(n) toast(tr("select.moved", { n }));
  };
  return { books, folders: ()=> folderChoices(move, shared), save: ()=> exportBooks(books), remove: ()=> openDialog("deleteBooks", { ids }) };
}
// floating over the bottom of the shelf, once there is something to act on
export function SelectionBar(){
  const p = picks();
  return (
    <Presence>{ui.picking && p.books.length > 0 && (
      <div className="sel-bar" role="toolbar" aria-label={tr("select.picked")}>
        <Menu align="center" side="top" items={p.folders} trigger={<Button kind="plain" icon={FolderInput} id="pickMoveBtn">{tr("book.move")}</Button>} />
        <Button kind="plain" icon={Download} id="pickSaveBtn" onClick={p.save}>{tr("book.saveMd")}</Button>
        <Button kind="plain" danger icon={Trash2} id="pickDeleteBtn" onClick={p.remove}>{tr("delete")}</Button>
      </div>
    )}</Presence>
  );
}
// on a phone they take the bar at the bottom for as long as picking lasts
export function PickPlaces(){
  const p = picks(), none = !p.books.length;
  return <>
    <Menu align="start" side="top" items={p.folders} trigger={<button type="button" className="place" id="pickMoveBtn" disabled={none}><FolderInput className="icon" aria-hidden="true" /><span>{tr("select.move")}</span></button>} />
    <button type="button" className="place" id="pickSaveBtn" disabled={none} onClick={p.save}><Download className="icon" aria-hidden="true" /><span>{tr("save")}</span></button>
    <button type="button" className="place danger" id="pickDeleteBtn" disabled={none} onClick={p.remove}><Trash2 className="icon" aria-hidden="true" /><span>{tr("delete")}</span></button>
  </>;
}
