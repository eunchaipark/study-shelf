import { Plus, SquarePen, Upload } from "lucide-react";
import { useEffect, useRef } from "react";
import { $ } from "../../core/dom.js";
import { applyWebUpdate, apkHref, dismissUpdate } from "../../app/update.js";
import { openEditor } from "../../editor/editor.js";
import { useApp } from "../../hooks/useApp.js";
import { pickFiles } from "../../ui/files.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Guard } from "../ui/Guard.jsx";
import { Menu } from "../ui/Menu.jsx";
import { ResumeRow } from "./ResumeRow.jsx";
import { SelectionBar } from "./SelectionBar.jsx";
import { Shelf } from "./Shelf.jsx";
import { Sidebar } from "./Sidebar.jsx";
import { TopBar } from "./TopBar.jsx";

function UpdateNotice(){
  const u = ui.update;
  if(!u) return null;
  return (
    <div className="app-update" id="appUpdate" role="status">
      <p>{u.text}</p>
      <div className="app-update-actions">
        <Button kind="plain" onClick={dismissUpdate}>나중에</Button>
        {u.apk && <a className="btn btn-ghost" href={apkHref()} download="study-shelf.apk">설치 파일</a>}
        {u.web && <Button onClick={applyWebUpdate}>업데이트</Button>}
      </div>
    </div>
  );
}

function Column(){
  useApp();
  // While a book is open over it the shelf keeps what it last showed: a page
  // turned or a bookmark set has nothing to say to a hidden list of books.
  const last = useRef(null), screen = $("libraryScreen");
  if(last.current && screen && screen.classList.contains("hidden")) return last.current;
  return last.current = (
    <div className={`library${ui.railClosed ? " rail-collapsed" : ""}${ui.picking ? " selecting" : ""}`}>
      <div className="lib-body" id="libBody">
        <Sidebar />
        <div className="lib-col">
          <TopBar />
          <main className="lib-main" id="libMain">
            <UpdateNotice />
            {ui.ready && !ui.picking && <ResumeRow />}
            <Shelf />
          </main>
        </div>
      </div>
      <SelectionBar />
      <Menu side="top" items={[{ label: "파일 올리기", icon: Upload, onSelect: pickFiles }, { label: "새 노트", icon: SquarePen, onSelect: ()=> openEditor(null) }]}
        trigger={<button type="button" className="lib-fab" id="libFab" aria-label="책 추가"><Plus className="icon" aria-hidden="true" /></button>} />
    </div>
  );
}

export function Library(){
  useEffect(()=>{
    const keys = (e)=>{
      if(e.defaultPrevented || !ui.picking || ui.dialog || $("libraryScreen").classList.contains("hidden")) return;
      if(e.key === "Escape") stopPicking();
      if(e.key === "Delete" && ui.picked.size && !/INPUT|TEXTAREA/.test(e.target.tagName)) openDialog("deleteBooks", { ids: [...ui.picked] });
    };
    document.addEventListener("keydown", keys);
    return ()=> document.removeEventListener("keydown", keys);
  }, []);
  // The classes on the section itself (hidden) belong to the reader's
  // transitions, so everything React changes is on the div inside.
  return (
    <section id="libraryScreen" className="screen">
      <Guard><Column /></Guard>
      <div className="drag-overlay" id="dragOverlay"><div className="msg">파일을 여기에 놓으면 서재에 추가됩니다</div></div>
    </section>
  );
}
