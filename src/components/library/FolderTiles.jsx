import { Ellipsis, Folder } from "lucide-react";
import { useRef } from "react";
import { useGlide } from "../../hooks/useGlide.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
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
        <button type="button" className="hit" aria-label={`${fo.name} 폴더 열기, 책 ${n}권`} onClick={()=> showFolder(fo.id)} />
        <Folder className="icon" aria-hidden="true" />
        <span className="name">{fo.name}</span>
        <span className="count">{n}</span>
        <Menu items={()=> folderMenu(fo)} trigger={<button type="button" className="more-btn" aria-label={`${fo.name} 폴더 메뉴`}><Ellipsis className="icon" aria-hidden="true" /></button>} />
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
