import { Check, Ellipsis } from "lucide-react";
import { libView } from "../../core/state.js";
import { useLongPress } from "../../hooks/useLongPress.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { coverFormat, coverTone, progressWords } from "../../library/covers.js";
import { folderPathLabel } from "../../library/folders.js";
import { DONE_AT, bookPct } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { pickThrough, startPicking, togglePicked } from "../../ui/shelf-nav.js";
import { openDialog } from "../../ui/ui-state.js";
import { Menu, RightClickMenu } from "../ui/Menu.jsx";
import { bookMenu } from "./menus.js";

export const DAY = new Intl.DateTimeFormat("ko-KR", {month:"short", day:"numeric"});
export function Progress({ value }){
  return <span className="pbar" aria-hidden="true"><i style={{ width: Math.min(100, Math.round(value * 100)) + "%" }} /></span>;
}
/* The big cover carries the title and the kind of file; the small one, in
   rows and 이어 읽기, only its colour — the title is written beside it. */
export function Cover({ f, big }){
  return (
    <span className={`book-cover${big ? "" : " mini"}`} aria-hidden="true">
      {big && <><span className="cv-title name">{f.title}</span><span className="cv-format">{coverFormat(f)}</span></>}
    </span>
  );
}

export function BookCard({ f, compact, picking, picked }){
  const mouse = useMouse();
  const press = useLongPress(()=> startPicking(f.id), !picking);
  const p = bookPct(f), chapters = (f.chapterCount || 0) + "장", words = progressWords(f);
  const partly = p > 0 && p < DONE_AT;
  const open = (e)=>{
    if(e.shiftKey && picking) pickThrough(f.id);
    else if(picking || e.ctrlKey || e.metaKey) togglePicked(f.id);
    else openBook(f.id);
  };
  const keys = (e)=>{
    if(picking || !e.target.classList.contains("hit")) return;
    if(e.key === "F2"){ e.preventDefault(); openDialog("renameBook", { id: f.id }); }
    if(e.key === "Delete"){ e.preventDefault(); openDialog("deleteBooks", { ids: [f.id] }); }
  };
  const hit = <button type="button" className="hit" onClick={open} aria-pressed={picking ? picked : undefined} aria-label={picking ? `${f.title} 선택` : `${f.title} 열기`} />;
  const tick = picking && <span className="sel-check" aria-hidden="true"><Check /></span>;
  const more = !picking && <Menu items={()=> bookMenu(f)} trigger={
    <button type="button" className="more-btn" aria-label={`${f.title} 메뉴`}><Ellipsis className="icon" aria-hidden="true" /></button>} />;
  // where it is filed, unless that is the folder on screen
  const where = f.folderId && libView !== "browse" ? folderPathLabel(f.folderId) + " · " : "";
  return (
    <RightClickMenu items={()=> bookMenu(f)} disabled={picking}>
      <div className={`file-card ${compact ? "list-card" : "cover-card"} cv-${coverTone(f)}${picked ? " selected" : ""}`} onKeyDown={keys} {...press}
        draggable={mouse && !picking} onDragStart={(e)=>{ e.dataTransfer.setData("application/x-ss-file", f.id); e.dataTransfer.effectAllowed = "move"; }}>
        {compact ? <>
          <Cover f={f} />
          <div className="info">
            <div className="name">{f.title}</div>
            <div className="meta">{where + chapters + " · " + DAY.format(new Date(f.updatedTs || 0))}</div>
          </div>
          <div className="list-prog">{partly && <Progress value={p} />}<span className="pct">{words}</span></div>
          {tick}{more}
        </> : <>
          <div className="cover-box"><Cover f={f} big />{tick}{more}</div>
          <div className="cover-foot">
            <span className="meta">{(partly ? words + " 읽음" : words) + " · " + chapters}</span>
            {partly && <Progress value={p} />}
          </div>
        </>}
        {hit}
      </div>
    </RightClickMenu>
  );
}
