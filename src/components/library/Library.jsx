import { useEffect, useRef } from "react";
import { $ } from "../../core/dom.js";
import { folderPath, libView, searchQuery } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { useShelfLayout } from "../../hooks/useMediaQuery.js";
import { stopPicking } from "../../ui/shelf-nav.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Guard } from "../ui/Guard.jsx";
import { PhoneBar } from "./Places.jsx";
import { ResumeRow } from "./ResumeRow.jsx";
import { SelectionBar } from "./SelectionBar.jsx";
import { Shelf } from "./Shelf.jsx";
import { isFilter } from "./ShelfHead.jsx";
import { Sidebar } from "./Sidebar.jsx";
import { TopBar } from "./TopBar.jsx";
import { UpdateNotice } from "./UpdateNotice.jsx";

// Another place on the shelf fades in whole. Where 전체, 읽는 중 and 다 읽음
// stand over the books it is one place, and the books in it move about instead.
const placeKey = (layout)=> searchQuery.trim() ? "search" : layout !== "side" && isFilter(libView) ? "shelf" : libView + folderPath.join();

function Column(){
  useApp();
  const layout = useShelfLayout(), phone = layout === "phone";
  // While a book is open over it the shelf keeps what it last showed: a page
  // turned or a bookmark set has nothing to say to a hidden list of books.
  const last = useRef(null), screen = $("libraryScreen");
  if(last.current && screen && screen.classList.contains("hidden")) return last.current;
  return last.current = (
    <div className={`library${ui.picking ? " selecting" : ""}`}>
      <div className="lib-body">
        {!phone && <Sidebar mini={layout === "rail"} />}
        <div className="lib-col">
          <TopBar phone={phone} />
          <main className="lib-main" id="libMain">
            <UpdateNotice />
            {ui.ready && <div className="view" key={placeKey(layout)}>
              <ResumeRow layout={layout} inert={ui.picking} />
              <Shelf />
            </div>}
          </main>
        </div>
      </div>
      {phone ? <PhoneBar /> : <SelectionBar />}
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
