import { Check, CircleCheck, Ellipsis } from "lucide-react";
import { libView } from "../../core/state.js";
import { useLongPress } from "../../hooks/useLongPress.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { progressWords } from "../../library/covers.js";
import { folderPathLabel } from "../../library/folders.js";
import { bookPct, isDone, isReading } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { pickThrough, startPicking, togglePicked } from "../../ui/shelf-nav.js";
import { openDialog } from "../../ui/ui-state.js";
import { Menu, RightClickMenu } from "../ui/Menu.jsx";
import { Cover } from "./Cover.jsx";
import { bookMenu, DAY } from "./menus.js";

export function Progress({ value }){
  return <span className="pbar" aria-hidden="true"><i style={{ width: Math.min(100, Math.round(value * 100)) + "%" }} /></span>;
}
/* On the shelf a book is its cover, and under it a short line while it is
   being read or a tick once it has been. How far, how long and when are in
   its menu, and in the list. */
export function BookCard({ f, compact, current, picking, picked }){
  const mouse = useMouse();
  const press = useLongPress(()=> startPicking(f.id), !picking);
  const words = progressWords(f), partly = isReading(f), done = isDone(f) && <CircleCheck className="book-done" aria-hidden="true" />;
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
  const hit = <button type="button" className="hit" onClick={open} aria-pressed={picking ? picked : undefined} aria-label={picking ? `${f.title} 선택` : `${f.title} 열기, ${words}`} />;
  const tick = picking && <span className="sel-check" aria-hidden="true"><Check /></span>;
  const more = !picking && <Menu items={()=> bookMenu(f)} trigger={
    <button type="button" className="more-btn" aria-label={`${f.title} 메뉴`}><Ellipsis className="icon" aria-hidden="true" /></button>} />;
  // where it is filed, unless that is the folder on screen
  const where = f.folderId && libView !== "browse" ? folderPathLabel(f.folderId) + " · " : "";
  return (
    <RightClickMenu items={()=> bookMenu(f)} disabled={picking}>
      <div className={`file-card ${compact ? "list-card" : "cover-card"}${current ? " current" : ""}${picked ? " selected" : ""}`} data-id={f.id} onKeyDown={keys} {...press}
        draggable={mouse && !picking} onDragStart={(e)=>{ e.dataTransfer.setData("application/x-ss-file", f.id); e.dataTransfer.effectAllowed = "move"; }}>
        {compact ? <>
          <Cover f={f} />
          <div className="info">
            <div className="name">{f.title}</div>
            <div className="meta">{where + DAY.format(new Date(f.updatedTs || 0))}</div>
          </div>
          <div className="list-prog">{partly ? <><Progress value={bookPct(f)} /><span className="pct">{words}</span></> : done}</div>
          {tick}{more}
        </> : <>
          <Cover f={f} title />
          <div className="cover-foot">{partly ? <Progress value={bookPct(f)} /> : done}</div>
          {tick}{more}
        </>}
        {hit}
      </div>
    </RightClickMenu>
  );
}
