import { ArrowUpDown, ChevronLeft, FolderPlus, LayoutGrid, List, SlidersHorizontal, SquareCheck } from "lucide-react";
import { density, files, folderPath, libView, persistPrefs, searchQuery, setDensity, setSortMode, sortMode } from "../../core/state.js";
import { useShelfLayout } from "../../hooks/useMediaQuery.js";
import { tr } from "../../lang/index.js";
import { currentParentId, folderById, newBookFolderId } from "../../library/folders.js";
import { goUp, pickAll, showShelf, startPicking, stopPicking } from "../../ui/shelf-nav.js";
import { renderAll } from "../../ui/store.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { Segmented } from "../ui/Segmented.jsx";

const SORTS = [["recent", tr("sort.recent")], ["name", tr("sort.name")], ["added", tr("sort.added")], ["progress", tr("sort.progress")]];
const VIEWS = [{ value: "comfortable", label: tr("view.asCovers"), icon: LayoutGrid }, { value: "compact", label: tr("view.asList"), icon: List }];
const NAMES = { all: tr("shelf.all"), reading: tr("shelf.reading"), done: tr("shelf.done"), uncategorized: tr("uncategorized"), highlights: tr("highlights") };

export function setView(v){ setDensity(v); persistPrefs(); renderAll(); }
function shelfTitle(){
  if(searchQuery.trim()) return tr("search.results");
  if(NAMES[libView]) return NAMES[libView];
  const fo = folderById(currentParentId());
  return fo ? fo.name : tr("folders");
}
export const newFolderHere = ()=> openDialog("newFolder", { parentId: newBookFolderId() });

/* 전체, 읽는 중 and 다 읽음 are in the open sidebar. Where that isn't on
   screen they stand here instead of the title, one tap each. */
const FILTERS = ["all", "reading", "done"].map(value=> ({ value, label: NAMES[value] }));
export const isFilter = (v)=> FILTERS.some(o=> o.value === v);
function Filters(){ return <Segmented label={tr("shelf.which")} className="filters" value={libView} onChange={(v)=> showShelf(v)} options={FILTERS} />; }

const setSort = (v)=>{ setSortMode(v); persistPrefs(); renderAll(); };
const sortItems = (now)=> SORTS.map(([v, label])=> ({ label, checked: v === now, onSelect: ()=> setSort(v) }));
function Tools({ phone }){
  const [sort, sortName] = SORTS.find(s=> s[0] === sortMode) || SORTS[0];
  const view = density === "compact" ? "compact" : "comfortable";
  // a phone has room for one button beside the filters, so it holds all three
  if(phone) return <Menu items={()=> [
    { heading: tr("sort") }, ...sortItems(sort), "-",
    { heading: tr("view") }, ...VIEWS.map(v=> ({ label: v.label, checked: v.value === view, onSelect: ()=> setView(v.value) })), "-",
    { label: tr("select.many"), icon: SquareCheck, onSelect: ()=> startPicking() },
  ]} trigger={<IconButton icon={SlidersHorizontal} label={tr("sortAndView")} id="shelfMenuBtn" muted />} />;
  return <>
    <IconButton icon={SquareCheck} label={tr("select.many")} id="selectBtn" muted onClick={()=> startPicking()} />
    <Menu items={sortItems(sort)} trigger={<IconButton icon={ArrowUpDown} label={tr("sort.now", { name: sortName })} id="sortBtn" muted />} />
    <Segmented label={tr("view.how")} className="density-toggle" value={view} onChange={setView} options={VIEWS} />
  </>;
}

// count: null leaves it out · books: how many there are to sort and pick
export function ShelfHead({ count, more, books, allPicked }){
  const layout = useShelfLayout(), phone = layout === "phone";
  if(!files.length) return null;
  if(ui.picking) return (
    <div className="shelf-head picking" id="shelfHead">
      <h1 className="lib-h" id="shelfTitle" aria-live="polite">{ui.picked.size ? tr("select.count", { n: ui.picked.size }) : tr("select.none")}</h1>
      <div className="shelf-tools">
        <Button kind="plain" muted id="pickAllBtn" onClick={pickAll}>{allPicked ? tr("select.clear") : tr("select.all")}</Button>
        <Button id="pickDoneBtn" onClick={stopPicking}>{tr("done")}</Button>
      </div>
    </div>
  );
  const searching = !!searchQuery.trim(), browsing = !searching && libView === "browse";
  const filters = layout !== "side" && !searching && isFilter(libView);
  return (
    <div className="shelf-head" id="shelfHead">
      {browsing && folderPath.length > 0 && <IconButton icon={ChevronLeft} label={tr("folder.up")} id="shelfUpBtn" className="shelf-up" onClick={goUp} />}
      {filters && <Filters />}
      <h1 className={filters ? "sr-only" : "lib-h"} id="shelfTitle">{shelfTitle()}</h1>
      {!filters && count !== null && <span className="shelf-count" id="shelfCount">{count + (more ? "+" : "")}</span>}
      <div className="shelf-tools">
        {/* the open sidebar has its own */}
        {browsing && layout !== "side" && (phone
          ? <IconButton icon={FolderPlus} label={tr("folder.new")} id="newFolderBtn" muted onClick={newFolderHere} />
          : <Button kind="plain" muted icon={FolderPlus} id="newFolderBtn" onClick={newFolderHere}>{tr("folder.new")}</Button>)}
        {books > 0 && <Tools phone={phone} />}
      </div>
    </div>
  );
}
