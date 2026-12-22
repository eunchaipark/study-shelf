import { useEffect, useRef, useState } from "react";
import { files, folders } from "../../core/state.js";
import { closeEditor } from "../../editor/editor.js";
import { useApp } from "../../hooks/useApp.js";
import { createFolder, deleteBooks, deleteFolder, folderContents, renameBook, renameFolder } from "../../library/actions.js";
import { folderPathLabel } from "../../library/folders.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { toast } from "../../ui/toast.js";
import { closeDialog, ui } from "../../ui/ui-state.js";
import { Highlights } from "../library/Highlights.jsx";
import { Button } from "../ui/Button.jsx";
import { Dialog, Leaving } from "../ui/Dialog.jsx";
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
          <Button onClick={closeDialog}>취소</Button>
          <Button kind="primary" type="submit" disabled={!name.trim()}>{confirm}</Button>
        </div>
      </form>
    </Dialog>
  );
}

function Confirm({ title, children, no = "취소", yes = "삭제", onYes }){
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
    <Confirm title={many ? `책 ${books.length}권을 삭제할까요?` : "이 책을 삭제할까요?"} onYes={async ()=>{
      stopPicking();
      const n = await deleteBooks(ids);
      if(n > 1) toast(`${n}권을 삭제했어요`);
    }}>
      {many
        ? <ul className="modal-list">{books.slice(0, 5).map(f=> <li key={f.id}>{f.title}</li>)}{books.length > 5 && <li className="more">외 {books.length - 5}권</li>}</ul>
        : <p className="modal-name">{books[0].title}</p>}
      <p>필기와 하이라이트까지 서재에서 사라지고, 되돌릴 수 없어요.</p>
    </Confirm>
  );
}

function DeleteFolder({ id }){
  const fo = folders.find(x=> x.id === id);
  if(!fo) return <Gone />;
  const { books, subfolders } = folderContents(id);
  return (
    <Confirm title="이 폴더를 삭제할까요?" onYes={()=> deleteFolder(id)}>
      <p className="modal-name">{fo.name}{subfolders && " 및 하위 폴더"}</p>
      {books > 0 && <p>안에 있던 책 {books}권은 삭제되지 않고 미분류로 옮겨져요.</p>}
    </Confirm>
  );
}

function Install({ steps, note, android }){
  return (
    <Dialog title="앱으로 설치하기" onClose={closeDialog}>
      <p dangerouslySetInnerHTML={{ __html: steps }} />
      {note && <p className="modal-hint">{note}</p>}
      <div className="modal-actions">
        {android && <a className="btn btn-ghost" href="./downloads/study-shelf.apk" download="study-shelf.apk">설치 파일 받기</a>}
        <Button kind="primary" onClick={closeDialog}>알겠어요</Button>
      </div>
    </Dialog>
  );
}

function Window({ d }){
  switch(d.type){
    case "renameBook": { const f = files.find(x=> x.id === d.id); return f ? <NameDialog title="이름 바꾸기" value={f.title} confirm="저장" onSave={(v)=> renameBook(d.id, v)} /> : <Gone />; }
    case "newFolder": return <NameDialog title="새 폴더 만들기" hint={d.parentId ? folderPathLabel(d.parentId) + " 안에" : ""} placeholder="예: 전공 서적" confirm="만들기" onSave={(v)=> createFolder(v, d.parentId)} />;
    case "renameFolder": { const fo = folders.find(x=> x.id === d.id); return fo ? <NameDialog title="폴더 이름 바꾸기" value={fo.name} confirm="저장" onSave={(v)=> renameFolder(d.id, v)} /> : <Gone />; }
    case "deleteBooks": return <DeleteBooks ids={d.ids} />;
    case "deleteFolder": return <DeleteFolder id={d.id} />;
    case "leaveEditor": return <Confirm title="저장하지 않고 나갈까요?" no="계속 쓰기" yes="나가기" onYes={closeEditor}><p>고친 내용이 사라져요.</p></Confirm>;
    case "settings": return <Settings />;
    case "install": return <Install {...d} />;
    case "bookHighlights": return (
      <Dialog title="하이라이트" closable sheet className="hl-index" onClose={closeDialog}>
        <div className="hl-index-body"><Highlights fileId={d.id} onOpen={closeDialog} /></div>
      </Dialog>
    );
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
