import { Ellipsis, Folder } from "lucide-react";
import { useRef } from "react";
import { useGlide } from "../../hooks/useGlide.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { tr } from "../../lang/index.js";
import { folderFileCount } from "../../library/folders.js";
import { showFolder } from "../../ui/shelf-nav.js";
import { Menu, RightClickMenu } from "../ui/Menu.jsx";
import { folderMenu } from "./menus.js";
import { dragFolder, useDropTarget } from "./useDropTarget.js";

function Tile({ fo }){
  const [over, drop] = useDropTarget(fo.id), mouse = useMouse(), n = folderFileCount(fo.id);
  return (
    <RightClickMenu items={()=> folderMenu(fo)}>
      <div className={`folder-tile${over ? " drag-over" : ""}`} data-id={fo.id} draggable={mouse} onDragStart={dragFolder(fo.id)} {...drop}>
        <button type="button" className="hit" aria-label={tr("folder.open", { name: fo.name, n })} onClick={()=> showFolder(fo.id)} />
        <Folder className="icon" aria-hidden="true" />
        <span className="name">{fo.name}</span>
        <span className="count">{n}</span>
        <Menu items={()=> folderMenu(fo)} trigger={<button type="button" className="more-btn" aria-label={tr("folder.menu", { name: fo.name })}><Ellipsis className="icon" aria-hidden="true" /></button>} />
      </div>
    </RightClickMenu>
  );
}
// the folders on this level, above the books that are on it too
export function FolderTiles({ list, inert }){
  const box = useRef(null);
  useGlide(box, list.map(fo=> fo.id).join());
  return <div className="folder-tiles" ref={box} inert={inert}>{list.map(fo=> <Tile key={fo.id} fo={fo} />)}</div>;
}
