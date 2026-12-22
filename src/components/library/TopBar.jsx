import { PanelLeft, Search, SquarePen, Upload, X } from "lucide-react";
import { useRef } from "react";
import { searchQuery } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { pickFiles } from "../../ui/files.js";
import { openLibDrawer } from "../../ui/overlays.js";
import { search } from "../../ui/shelf-nav.js";
import { setRailClosed, ui } from "../../ui/ui-state.js";
import { Button, IconButton } from "../ui/Button.jsx";

export function TopBar(){
  const phone = usePhone(), input = useRef(null);
  return (
    <header className="lib-topbar">
      {(phone || ui.railClosed) && <IconButton icon={PanelLeft} label="사이드바 열기" id="libMenuBtn" className="rail-toggle" aria-expanded={false} onClick={()=> phone ? openLibDrawer() : setRailClosed(false)} />}
      <div className="lib-search">
        <div className="search-field">
          <Search className="icon" aria-hidden="true" />
          <input ref={input} type="text" id="searchInput" placeholder="제목이나 본문에서 찾기" autoComplete="off" aria-label="책 찾기" value={searchQuery} onChange={(e)=> search(e.target.value)} />
          {searchQuery && <button type="button" className="search-clear" id="searchClear" aria-label="검색어 지우기" onClick={()=>{ search(""); input.current.focus(); }}><X className="icon" aria-hidden="true" /></button>}
        </div>
      </div>
      <div className="lib-actions">
        <Button icon={SquarePen} id="newFileBtn" aria-label="새 노트" onClick={()=> openEditor(null)}><span className="btn-label">새 노트</span></Button>
        <Button kind="primary" icon={Upload} id="uploadBtn" onClick={pickFiles}>파일 올리기</Button>
      </div>
    </header>
  );
}
