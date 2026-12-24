import { SquarePen, Upload } from "lucide-react";
import { searchQuery } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { tr } from "../../lang/index.js";
import { pickFiles } from "../../ui/files.js";
import { search } from "../../ui/shelf-nav.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { SearchField } from "../ui/SearchField.jsx";
import { Account } from "./Account.jsx";

/* The search, and beside it the two ways to add a book. On a phone those are
   in the bar at the bottom, and the account takes their place. */
export function TopBar({ phone }){
  const mouse = useMouse();
  // what was found is under the on-screen keyboard: 검색 there puts it away
  const keys = (e)=>{
    if(e.key === "Escape" && searchQuery) search("");
    if(e.key === "Enter" && !mouse) e.target.blur();
  };
  return (
    <header className="lib-topbar">
      <div className="lib-search">
        <SearchField id="searchInput" label={tr("search.label")} placeholder={tr("search.placeholder")} value={searchQuery} onChange={search} onKeyDown={keys} />
      </div>
      {phone ? <Account small side="bottom" align="end" /> : (
        <div className="lib-actions">
          <IconButton icon={SquarePen} label={tr("newNote")} id="newFileBtn" onClick={()=> openEditor(null)} />
          <Button kind="primary" icon={Upload} id="uploadBtn" onClick={pickFiles}>{tr("upload")}</Button>
        </div>
      )}
    </header>
  );
}
