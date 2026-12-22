import { ArrowUpDown, ChevronLeft, FolderPlus, LayoutGrid, List, SlidersHorizontal, SquareCheck } from "lucide-react";
import { density, files, folderPath, libView, persistPrefs, searchQuery, setDensity, setSortMode, sortMode } from "../../core/state.js";
import { useShelfLayout } from "../../hooks/useMediaQuery.js";
import { currentParentId, folderById } from "../../library/folders.js";
import { goUp, pickAll, showShelf, startPicking, stopPicking } from "../../ui/shelf-nav.js";
import { renderAll } from "../../ui/store.js";
import { openDialog, ui } from "../../ui/ui-state.js";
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
  return fo ? fo.name : "폴더";
}
export const newFolderHere = ()=> openDialog("newFolder", { parentId: libView === "browse" ? currentParentId() : null });

/* 전체, 읽는 중 and 다 읽음 are in the open sidebar. Where that isn't on
   screen they stand here instead of the title, one tap each. */
const FILTERS = ["all", "reading", "done"].map(value=> ({ value, label: NAMES[value] }));
export const isFilter = (v)=> FILTERS.some(o=> o.value === v);
function Filters(){ return <Segmented label="보일 책" className="filters" value={libView} onChange={(v)=> showShelf(v)} options={FILTERS} />; }

const setSort = (v)=>{ setSortMode(v); persistPrefs(); renderAll(); };
const sortItems = (now)=> SORTS.map(([v, label])=> ({ label, checked: v === now, onSelect: ()=> setSort(v) }));
function Tools({ phone }){
  const [sort, sortName] = SORTS.find(s=> s[0] === sortMode) || SORTS[0];
  const view = density === "compact" ? "compact" : "comfortable";
  // a phone has room for one button beside the filters, so it holds all three
  if(phone) return <Menu items={()=> [
    { heading: "정렬" }, ...sortItems(sort), "-",
    { heading: "보기" }, ...VIEWS.map(v=> ({ label: v.label, checked: v.value === view, onSelect: ()=> setView(v.value) })), "-",
    { label: "여러 권 선택", icon: SquareCheck, onSelect: ()=> startPicking() },
  ]} trigger={<IconButton icon={SlidersHorizontal} label="정렬과 보기" id="shelfMenuBtn" muted />} />;
  return <>
    <IconButton icon={SquareCheck} label="여러 권 선택" id="selectBtn" muted onClick={()=> startPicking()} />
    <Menu items={sortItems(sort)} trigger={<IconButton icon={ArrowUpDown} label={`정렬: ${sortName}`} id="sortBtn" muted />} />
    <Segmented label="보기 방식" className="density-toggle" value={view} onChange={setView} options={VIEWS} />
  </>;
}

// count: null leaves it out · books: how many there are to sort and pick
export function ShelfHead({ count, more, books, allPicked }){
  const layout = useShelfLayout(), phone = layout === "phone";
  if(!files.length) return null;
  if(ui.picking) return (
    <div className="shelf-head picking" id="shelfHead">
      <h1 className="lib-h" id="shelfTitle" aria-live="polite">{ui.picked.size ? `${ui.picked.size}권 선택됨` : "책을 고르세요"}</h1>
      <div className="shelf-tools">
        <Button kind="plain" muted id="pickAllBtn" onClick={pickAll}>{allPicked ? "선택 해제" : "모두 선택"}</Button>
        <Button id="pickDoneBtn" onClick={stopPicking}>완료</Button>
      </div>
    </div>
  );
  const searching = !!searchQuery.trim(), browsing = !searching && libView === "browse";
  const filters = layout !== "side" && !searching && isFilter(libView);
  return (
    <div className="shelf-head" id="shelfHead">
      {browsing && folderPath.length > 0 && <IconButton icon={ChevronLeft} label="위 폴더로" id="shelfUpBtn" className="shelf-up" onClick={goUp} />}
      {filters && <Filters />}
      <h1 className={filters ? "sr-only" : "lib-h"} id="shelfTitle">{shelfTitle()}</h1>
      {!filters && count !== null && <span className="shelf-count" id="shelfCount">{count + (more ? "+" : "")}</span>}
      <div className="shelf-tools">
        {/* the open sidebar has its own */}
        {browsing && layout !== "side" && (phone
          ? <IconButton icon={FolderPlus} label="새 폴더" id="newFolderBtn" muted onClick={newFolderHere} />
          : <Button kind="plain" muted icon={FolderPlus} id="newFolderBtn" onClick={newFolderHere}>새 폴더</Button>)}
        {books > 0 && <Tools phone={phone} />}
      </div>
    </div>
  );
}
