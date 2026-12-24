import { BookOpen, ChevronRight, CircleCheck, Ellipsis, Folder, Highlighter, Inbox, LibraryBig, PanelLeft, Plus, Settings } from "lucide-react";
import { expandedFolders, folderPath, folders, libView, searchQuery } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { tr } from "../../lang/index.js";
import { childFolders, currentParentId } from "../../library/folders.js";
import { showFolder, showShelf } from "../../ui/shelf-nav.js";
import { notify } from "../../ui/store.js";
import { openDialog, setRailClosed } from "../../ui/ui-state.js";
import { IconButton } from "../ui/Button.jsx";
import { Logo } from "../ui/Logo.jsx";
import { Menu, RightClickMenu } from "../ui/Menu.jsx";
import { Account } from "./Account.jsx";
import { folderMenu } from "./menus.js";
import { Places, SettingsPlace } from "./Places.jsx";
import { newFolderHere } from "./ShelfHead.jsx";
import { dragFolder, useDropTarget } from "./useDropTarget.js";

function RailItem({ icon: Icon, label, active, onClick, dropFolder }){
  const [over, drop] = useDropTarget(null);
  return (
    <button type="button" className={`rail-item${active ? " active" : ""}${over ? " drag-over" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick} {...(dropFolder ? drop : {})}>
      <Icon className="icon" aria-hidden="true" /><span className="rail-name">{label}</span>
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
        draggable onDragStart={dragFolder(fo.id)} {...drop}>
        {nested && (kids.length
          ? <span className={`tree-caret${open ? " open" : ""}`} onClick={toggle}><ChevronRight className="icon" aria-hidden="true" /></span>
          : <span className="tree-caret empty" />)}
        <Folder className="icon" aria-hidden="true" />
        <span className="tree-name">{fo.name}</span>
        <span className="tree-more" onClick={(e)=> e.stopPropagation()}>
          <Menu items={()=> folderMenu(fo)} trigger={<button type="button" className="tree-kebab-btn" aria-label={tr("folder.menu", { name: fo.name })}><Ellipsis className="icon" aria-hidden="true" /></button>} />
        </span>
      </div>
    </RightClickMenu>
    {kids.length > 0 && <div className={`tree-kids${open ? " open" : ""}`} inert={!open}><div>{kids.map(k=> <FolderRow key={k.id} fo={k} depth={depth + 1} nested={nested} />)}</div></div>}
  </>;
}

function Shelves(){
  const on = (v)=> !searchQuery.trim() && libView === v;
  // the arrows only take room when some folder holds another
  const nested = folders.some(f=> f.parentId);
  return (
    <div className="rail-scroll">
      <div className="rail-sec">
        <RailItem icon={LibraryBig} label={tr("shelf.all")} active={on("all")} onClick={()=> showShelf("all")} />
        <RailItem icon={BookOpen} label={tr("shelf.reading")} active={on("reading")} onClick={()=> showShelf("reading")} />
        <RailItem icon={CircleCheck} label={tr("shelf.done")} active={on("done")} onClick={()=> showShelf("done")} />
        <RailItem icon={Highlighter} label={tr("highlights")} active={on("highlights")} onClick={()=> showShelf("highlights")} />
      </div>
      <div className="rail-sec">
        <div className="rail-head">{tr("folders")}<IconButton icon={Plus} label={tr("folder.new")} onClick={newFolderHere} /></div>
        {childFolders(null).map(fo=> <FolderRow key={fo.id} fo={fo} depth={0} nested={nested} />)}
        {/* with no folders every book is 미분류, which is only 전체 again */}
        {folders.length > 0 && <RailItem icon={Inbox} label={tr("uncategorized")} dropFolder
          active={on("uncategorized") || (on("browse") && !folderPath.length)} onClick={()=> showShelf("uncategorized")} />}
      </div>
    </div>
  );
}

/* Folded, it is a strip of icons that still goes everywhere. Both are there
   and change over as it narrows; the button that folds and unfolds it is one
   and the same, and stays where it is. */
export function Sidebar({ mini }){
  useApp();
  return (
    <nav className={`folder-rail${mini ? " mini" : ""}`} id="folderRail" aria-label={tr("rail")}>
      <div className="rail-top">
        <IconButton icon={PanelLeft} label={mini ? tr("rail.open") : tr("rail.close")} id="railBtn" aria-expanded={!mini} onClick={()=> setRailClosed(!mini)} />
        <div className="lib-brand" aria-hidden={mini}><Logo /><span>Study Shelf</span></div>
      </div>
      <div className="rail-faces">
        <div className="rail-face full" inert={mini}>
          <Shelves />
          <div className="rail-foot">
            <Account />
            <IconButton icon={Settings} label={tr("settings")} id="libMoreBtn" onClick={()=> openDialog("settings")} />
          </div>
        </div>
        <div className="rail-face icons" inert={!mini}>
          <div className="rail-scroll"><Places /></div>
          <div className="rail-foot"><Account small spare /><SettingsPlace /></div>
        </div>
      </div>
    </nav>
  );
}
