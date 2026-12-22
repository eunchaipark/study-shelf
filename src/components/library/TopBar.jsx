import { Search, SquarePen, Upload, X } from "lucide-react";
import { useRef } from "react";
import { searchQuery } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { pickFiles } from "../../ui/files.js";
import { search } from "../../ui/shelf-nav.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Account } from "./Account.jsx";

/* The search, and beside it the two ways to add a book. On a phone those are
   in the bar at the bottom, and the account takes their place. */
export function TopBar({ phone }){
  const input = useRef(null), mouse = useMouse();
  // what was found is under the on-screen keyboard: 검색 there puts it away
  const keys = (e)=>{
    if(e.key === "Escape" && searchQuery) search("");
    if(e.key === "Enter" && !mouse) e.target.blur();
  };
  return (
    <header className="lib-topbar">
      <div className="lib-search">
        <div className="search-field">
          <Search className="icon" aria-hidden="true" />
          <input ref={input} type="text" id="searchInput" placeholder="제목, 본문 검색" autoComplete="off" enterKeyHint="search" aria-label="책 찾기" value={searchQuery} onChange={(e)=> search(e.target.value)}
            onKeyDown={keys} />
          {searchQuery && <button type="button" className="search-clear" id="searchClear" aria-label="검색어 지우기" onClick={()=>{ search(""); input.current.focus(); }}><X className="icon" aria-hidden="true" /></button>}
        </div>
      </div>
      {phone ? <Account small side="bottom" align="end" /> : (
        <div className="lib-actions">
          <IconButton icon={SquarePen} label="새 노트" id="newFileBtn" onClick={()=> openEditor(null)} />
          <Button kind="primary" icon={Upload} id="uploadBtn" onClick={pickFiles}>파일 올리기</Button>
        </div>
      )}
    </header>
  );
}
