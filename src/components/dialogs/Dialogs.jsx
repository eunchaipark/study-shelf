import { useEffect, useRef, useState } from "react";
import { files, folders } from "../../core/state.js";
import { closeEditor } from "../../editor/editor.js";
import { useApp } from "../../hooks/useApp.js";
import { tr } from "../../lang/index.js";
import { createFolder, deleteBooks, deleteFolder, folderContents, renameBook, renameFolder } from "../../library/actions.js";
import { folderPathLabel } from "../../library/folders.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { toast } from "../../ui/toast.js";
import { closeDialog, ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Dialog, Leaving } from "../ui/Dialog.jsx";
import { Rich } from "../ui/Rich.jsx";
import { SavePdf } from "./SavePdf.jsx";
import { Settings } from "./Settings.jsx";

// the book or folder was deleted (by a sync, say) while its window was up
function Gone(){ useEffect(closeDialog, []); return null; }

function NameDialog({ title, hint, value = "", placeholder, confirm, onSave }){
  const [name, setName] = useState(value);
  const saved = useRef(false);      // Enter pressed twice is still one folder
  const save = (e)=>{
    e.preventDefault();
    if(saved.current || onSave(name) === false) return;
    saved.current = true;
    closeDialog();
  };
  return (
    <Dialog title={title} hint={hint} onClose={closeDialog}>
      <form onSubmit={save}>
        <input type="text" value={name} placeholder={placeholder} aria-label={title} autoFocus onFocus={(e)=> e.target.select()} onChange={(e)=> setName(e.target.value)} />
        <div className="modal-actions">
          <Button onClick={closeDialog}>{tr("cancel")}</Button>
          <Button kind="primary" type="submit" disabled={!name.trim()}>{confirm}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Confirm({ title, children, no = tr("cancel"), yes = tr("delete"), onYes }){
  return (
    <Dialog title={title} alert onClose={closeDialog}>
      {children}
      <div className="modal-actions">
        <Button onClick={closeDialog}>{no}</Button>
        <Button kind="danger" id="confirmYes" onClick={()=>{ closeDialog(); onYes(); }}>{yes}</Button>
      </div>
    </Dialog>
  );
}

function DeleteBooks({ ids }){
  const books = files.filter(f=> ids.includes(f.id));
  if(!books.length) return <Gone />;
  const many = books.length > 1;
  return (
    <Confirm title={many ? tr("delete.books", { n: books.length }) : tr("delete.book")} onYes={async ()=>{
      stopPicking();
      const n = await deleteBooks(ids);
      if(n > 1) toast(tr("delete.done", { n }));
    }}>
      {many
        ? <ul className="modal-list">{books.slice(0, 5).map(f=> <li key={f.id}>{f.title}</li>)}{books.length > 5 && <li className="more">{tr("delete.more", { n: books.length - 5 })}</li>}</ul>
        : <p className="modal-name">{books[0].title}</p>}
      <p>{tr("delete.warning")}</p>
    </Confirm>
  );
}

function DeleteFolder({ id }){
  const fo = folders.find(x=> x.id === id);
  if(!fo) return <Gone />;
  const { books, subfolders } = folderContents(id);
  return (
    <Confirm title={tr("folder.deleteAsk")} onYes={()=> deleteFolder(id)}>
      <p className="modal-name">{subfolders ? tr("folder.withInside", { name: fo.name }) : fo.name}</p>
      {books > 0 && <p>{tr("folder.booksStay", { n: books })}</p>}
    </Confirm>
  );
}

function Install({ steps, note, android }){
  return (
    <Dialog title={tr("install.title")} onClose={closeDialog}>
      <p><Rich text={steps} /></p>
      {note && <p className="modal-hint">{note}</p>}
      <div className="modal-actions">
        {android && <a className="btn btn-ghost" href="./downloads/study-shelf.apk" download="study-shelf.apk">{tr("install.apk")}</a>}
        <Button kind="primary" onClick={closeDialog}>{tr("gotIt")}</Button>
      </div>
    </Dialog>
  );
}

function Window({ d }){
  switch(d.type){
    case "renameBook": { const f = files.find(x=> x.id === d.id); return f ? <NameDialog title={tr("rename")} value={f.title} confirm={tr("save")} onSave={(v)=> renameBook(d.id, v)} /> : <Gone />; }
    case "newFolder": return <NameDialog title={tr("folder.make")} hint={d.parentId ? tr("folder.inside", { name: folderPathLabel(d.parentId) }) : ""} placeholder={tr("folder.example")} confirm={tr("create")} onSave={(v)=> createFolder(v, d.parentId)} />;
    case "renameFolder": { const fo = folders.find(x=> x.id === d.id); return fo ? <NameDialog title={tr("folder.rename")} value={fo.name} confirm={tr("save")} onSave={(v)=> renameFolder(d.id, v)} /> : <Gone />; }
    case "deleteBooks": return <DeleteBooks ids={d.ids} />;
    case "deleteFolder": return <DeleteFolder id={d.id} />;
    case "leaveEditor": return <Confirm title={tr("editor.leaveAsk")} no={tr("editor.stay")} yes={tr("editor.leave")} onYes={closeEditor}><p>{tr("editor.leaveWarning")}</p></Confirm>;
    case "savePdf": return files.some(x=> x.id === d.id) ? <SavePdf id={d.id} reading={d.reading} /> : <Gone />;
    case "settings": return <Settings />;
    case "install": return <Install {...d} />;
    default: return null;
  }
}

/* One at a time. A window that was closed stays as it was, drawn no more,
   until it has left: the book in "삭제할까요?" is gone by then. */
export function Dialogs(){
  useApp();
  const last = useRef(null);
  if(ui.dialog) last.current = <Window key={ui.dialog.n} d={ui.dialog} />;
  return <Leaving.Provider value={!ui.dialog}>{last.current}</Leaving.Provider>;
}
