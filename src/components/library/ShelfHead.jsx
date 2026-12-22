import { ArrowDownUp, ChevronDown, ChevronLeft, LayoutGrid, List, SquareCheck } from "lucide-react";
import { density, files, folderPath, libView, persistPrefs, searchQuery, setDensity, setSortMode, sortMode } from "../../core/state.js";
import { currentParentId, folderById } from "../../library/folders.js";
import { goUp, pickAll, startPicking, stopPicking } from "../../ui/shelf-nav.js";
import { renderAll } from "../../ui/store.js";
import { ui } from "../../ui/ui-state.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { Segmented } from "../ui/Segmented.jsx";

const SORTS = [["recent", "최근 읽은 순"], ["name", "제목 순"], ["added", "추가한 순"], ["progress", "많이 읽은 순"]];
const VIEWS = [{ value: "comfortable", label: "표지로 보기", icon: LayoutGrid }, { value: "compact", label: "목록으로 보기", icon: List }];
const NAMES = { all: "전체", reading: "읽는 중", done: "다 읽음", uncategorized: "미분류", highlights: "하이라이트" };

export function setView(v){ setDensity(v); persistPrefs(); renderAll(); }
function shelfTitle(){
  if(searchQuery.trim()) return "검색 결과";
  if(NAMES[libView]) return NAMES[libView];
  const fo = folderById(currentParentId());
  return fo ? fo.name : "미분류";
}

export function ShelfHead({ count, more, books, allPicked }){
  if(!files.length) return null;
  if(ui.picking) return (
    <div className="shelf-head" id="shelfHead">
      <h1 className="lib-h" id="shelfTitle" aria-live="polite">{ui.picked.size ? `${ui.picked.size}권 선택됨` : "책을 고르세요"}</h1>
      <div className="shelf-tools">
        <Button kind="plain" muted id="pickAllBtn" onClick={pickAll}>{allPicked ? "선택 해제" : "모두 선택"}</Button>
        <Button id="pickDoneBtn" onClick={stopPicking}>완료</Button>
      </div>
    </div>
  );
  const sort = SORTS.find(s=> s[0] === sortMode) || SORTS[0];
  return (
    <div className="shelf-head" id="shelfHead">
      {!searchQuery.trim() && libView === "browse" && folderPath.length > 0 && <IconButton icon={ChevronLeft} label="위 폴더로" id="shelfUpBtn" className="shelf-up" onClick={goUp} />}
      <h1 className="lib-h" id="shelfTitle">{shelfTitle()}</h1>
      <span className="shelf-count" id="shelfCount">{count === null ? "" : count + (more ? "+" : "")}</span>
      {books > 0 && (
        <div className="shelf-tools">
          <Button kind="plain" muted icon={SquareCheck} id="selectBtn" aria-label="여러 권 선택" onClick={()=> startPicking()}><span className="btn-label">선택</span></Button>
          <Menu items={SORTS.map(([v, label])=> ({ label, checked: v === sort[0], onSelect: ()=>{ setSortMode(v); persistPrefs(); renderAll(); } }))}
            trigger={<Button kind="plain" muted className="sort-btn" id="sortBtn" aria-label={`정렬: ${sort[1]}`}><ArrowDownUp className="icon sort-icon" aria-hidden="true" /><span className="btn-label">{sort[1]}</span><ChevronDown className="icon sort-chev" aria-hidden="true" /></Button>} />
          <Segmented label="보기 방식" className="density-toggle" value={density === "compact" ? "compact" : "comfortable"} onChange={setView} options={VIEWS} />
        </div>
      )}
    </div>
  );
}
