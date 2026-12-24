import { Check, CircleCheck, Ellipsis } from "lucide-react";
import { memo } from "react";
import { useLongPress } from "../../hooks/useLongPress.js";
import { tr } from "../../lang/index.js";
import { progressWords } from "../../library/covers.js";
import { isDone, isReading } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { pickThrough, startPicking, togglePicked } from "../../ui/shelf-nav.js";
import { openDialog } from "../../ui/ui-state.js";
import { Menu, menuAt } from "../ui/Menu.jsx";
import { Cover } from "./Cover.jsx";
import { bookMenu } from "./menus.js";
import { dragBook } from "./useDropTarget.js";

export function Progress({ value }){
  return <span className="pbar" aria-hidden="true"><i style={{ width: Math.min(100, Math.round(value * 100)) + "%" }} /></span>;
}
/* On the shelf a book is its cover, and under it a short line while it is
   being read or a tick once it has been. How far, how long and when are in
   its menu, and in the list. Books are changed in place, and a shelf of them
   is a lot to draw: what a card shows of its own comes as title, pct and note,
   and it is drawn again when one of those is another. */
export const BookCard = memo(function BookCard({ f, title, pct, note, compact, current, picking, picked, mouse }){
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
  const hit = <button type="button" className="hit" onClick={open} aria-pressed={picking ? picked : undefined} aria-label={picking ? tr("book.select", { title }) : tr("book.open", { title, state: words })} />;
  const tick = picking && <span className="sel-check" aria-hidden="true"><Check /></span>;
  const more = !picking && <Menu items={()=> bookMenu(f)} trigger={
    <button type="button" className="more-btn" aria-label={tr("menuOf", { name: title })}><Ellipsis className="icon" aria-hidden="true" /></button>} />;
  return (
    <div className={`file-card ${compact ? "list-card" : "cover-card"}${current ? " current" : ""}${picked ? " selected" : ""}`} data-id={f.id} onKeyDown={keys}
      {...press} onContextMenu={(e)=>{ press.onContextMenu(e); if(!picking) menuAt(e, ()=> bookMenu(f)); }}
      draggable={mouse && !picking} onDragStart={dragBook(f.id)}>
      {compact ? <>
        <Cover f={f} />
        <div className="info">
          <div className="name">{title}</div>
          <div className="meta">{note}</div>
        </div>
        <div className="list-prog">{partly ? <><Progress value={pct} /><span className="pct">{words}</span></> : done}</div>
      </> : <>
        <Cover f={f} title />
        <div className="cover-foot">{partly ? <Progress value={pct} /> : done}</div>
      </>}
      {tick}{more}{hit}
    </div>
  );
});
