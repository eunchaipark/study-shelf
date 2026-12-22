import { BookOpen, ChevronRight, CircleCheck, Ellipsis, Folder, Highlighter, Inbox, LibraryBig, PanelLeft, Plus, Settings } from "lucide-react";
import { useState } from "react";
import { expandedFolders, files, folderPath, folders, libView, searchQuery } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { childFolders, currentParentId, folderFileCount, handleTreeDrop } from "../../library/folders.js";
import { isDone, isReading } from "../../library/view.js";
import { closeLibDrawer } from "../../ui/overlays.js";
import { showFolder, showShelf } from "../../ui/shelf-nav.js";
import { notify } from "../../ui/store.js";
import { openDialog, setRailClosed, ui } from "../../ui/ui-state.js";
import { IconButton } from "../ui/Button.jsx";
import { Logo } from "../ui/Logo.jsx";
import { Menu, RightClickMenu } from "../ui/Menu.jsx";
import { Account } from "./Account.jsx";
import { folderMenu } from "./menus.js";

// books and folders dragged from the shelf or the tree land on these
function useDropTarget(folderId){
  const [over, setOver] = useState(false);
  return [over, {
    onDragOver(e){ e.preventDefault(); if(!over) setOver(true); },
    onDragLeave(){ setOver(false); },
    onDrop(e){ e.preventDefault(); e.stopPropagation(); setOver(false); handleTreeDrop(e.nativeEvent, folderId); },
  }];
}

function RailItem({ icon: Icon, label, count, active, onClick, dropFolder }){
  const [over, drop] = useDropTarget(null);
  return (
    <button type="button" className={`rail-item${active ? " active" : ""}${over ? " drag-over" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick} {...(dropFolder ? drop : {})}>
      <Icon className="icon" aria-hidden="true" /><span className="rail-name">{label}</span>
      {count !== undefined && <span className="count">{count}</span>}
    </button>
  );
}

function FolderRow({ fo, depth, nested }){
  const kids = childFolders(fo.id), open = expandedFolders.has(fo.id);
  const active = !searchQuery.trim() && libView === "browse" && currentParentId() === fo.id;
  const [over, drop] = useDropTarget(fo.id);
  const toggle = (e)=>{ e.stopPropagation(); if(open) expandedFolders.delete(fo.id); else expandedFolders.add(fo.id); notify(); };
  return <>
    <RightClickMenu items={()=> folderMenu(fo)}>
      {/* a div, not a button: it holds the folder's own ⋯ button */}
      <div className={`tree-item${active ? " active" : ""}${over ? " drag-over" : ""}`} role="button" tabIndex={0} aria-current={active ? "page" : undefined}
        style={{ "--depth": depth }} onClick={()=> showFolder(fo.id)}
        onKeyDown={(e)=>{ if(e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")){ e.preventDefault(); showFolder(fo.id); } }}
        draggable onDragStart={(e)=>{ e.stopPropagation(); e.dataTransfer.setData("application/x-ss-folder", fo.id); e.dataTransfer.effectAllowed = "move"; }} {...drop}>
        {nested && (kids.length
          ? <span className={`tree-caret${open ? " open" : ""}`} onClick={toggle}><ChevronRight className="icon" aria-hidden="true" /></span>
          : <span className="tree-caret empty" />)}
        <Folder className="icon" aria-hidden="true" />
        <span className="tree-name">{fo.name}</span>
        <span className="count">{folderFileCount(fo.id)}</span>
        <span className="tree-more" onClick={(e)=> e.stopPropagation()}>
          <Menu items={()=> folderMenu(fo)} trigger={<button type="button" className="tree-kebab-btn" aria-label={`${fo.name} 폴더 메뉴`}><Ellipsis className="icon" aria-hidden="true" /></button>} />
        </span>
      </div>
    </RightClickMenu>
    {open && kids.map(k=> <FolderRow key={k.id} fo={k} depth={depth + 1} nested={nested} />)}
  </>;
}

export function Sidebar(){
  useApp();
  const phone = usePhone();
  const searching = !!searchQuery.trim();
  const on = (v)=> !searching && libView === v;
  const hidden = phone ? !ui.navOpen : ui.railClosed;
  // the arrows only take room when some folder holds another
  const nested = folders.some(f=> f.parentId);
  return (
    <nav className={`folder-rail${phone && ui.navOpen ? " open" : ""}`} id="folderRail" aria-label="서재와 폴더" inert={hidden}>
      <div className="rail-top">
        <IconButton icon={PanelLeft} label="사이드바 닫기" id="railCloseBtn" aria-expanded={!hidden} onClick={()=> phone ? closeLibDrawer() : setRailClosed(true)} />
        <div className="lib-brand"><Logo /><span>Study Shelf</span></div>
      </div>
      <div className="rail-scroll">
        <div className="rail-sec">
          <div className="rail-head">서재</div>
          <RailItem icon={LibraryBig} label="전체" count={files.length} active={on("all")} onClick={()=> showShelf("all")} />
          <RailItem icon={BookOpen} label="읽는 중" count={files.filter(isReading).length} active={on("reading")} onClick={()=> showShelf("reading")} />
          <RailItem icon={CircleCheck} label="다 읽음" count={files.filter(isDone).length} active={on("done")} onClick={()=> showShelf("done")} />
          <RailItem icon={Highlighter} label="하이라이트" active={on("highlights")} onClick={()=> showShelf("highlights")} />
        </div>
        <div className="rail-sec">
          <div className="rail-head">폴더<IconButton icon={Plus} label="새 폴더" onClick={()=> openDialog("newFolder", { parentId: libView === "browse" ? currentParentId() : null })} /></div>
          {childFolders(null).map(fo=> <FolderRow key={fo.id} fo={fo} depth={0} nested={nested} />)}
          {/* with no folders every book is 미분류, which is only 전체 again */}
          {folders.length > 0 && <RailItem icon={Inbox} label="미분류" count={files.filter(f=> !f.folderId).length} dropFolder
            active={on("uncategorized") || (on("browse") && !folderPath.length)} onClick={()=> showShelf("uncategorized")} />}
        </div>
      </div>
      <div className="rail-foot">
        <Account />
        <IconButton icon={Settings} label="설정" id="libMoreBtn" onClick={()=>{ closeLibDrawer(); openDialog("settings"); }} />
      </div>
    </nav>
  );
}
