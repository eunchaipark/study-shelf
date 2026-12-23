import { BookOpen, FileText, FolderOpen, FolderPlus, Search } from "lucide-react";
import { useRef } from "react";
import { density, files, libView, searchQuery } from "../../core/state.js";
import { useGlide } from "../../hooks/useGlide.js";
import { useMouse } from "../../hooks/useMediaQuery.js";
import { childFolders, currentParentId, folderPathLabel } from "../../library/folders.js";
import { CONTENT_HIT_LIMIT, contentHits, contentSearchBusy } from "../../library/search.js";
import { bookPct, readingNow, visibleFilesCached } from "../../library/view.js";
import { signInWithGoogle } from "../../sync/auth.js";
import { pickFiles } from "../../ui/files.js";
import { showShelf } from "../../ui/shelf-nav.js";
import { ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { account } from "./Account.jsx";
import { BookCard } from "./BookCard.jsx";
import { ContentHits } from "./ContentHits.jsx";
import { Empty } from "./Empty.jsx";
import { FolderTiles } from "./FolderTiles.jsx";
import { Highlights } from "./Highlights.jsx";
import { DAY } from "./menus.js";
import { newFolderHere, ShelfHead } from "./ShelfHead.jsx";

function Nothing({ searching }){
  if(searching){
    if(contentHits.length || contentSearchBusy) return null;
    return <Empty icon={Search} title={`"${searchQuery.trim()}" 검색 결과가 없어요`} />;
  }
  if(!files.length) return (
    <Empty icon={FileText} title="마크다운, 워드, PDF, 한글 파일을 올리면 책이 돼요" action={<Button kind="primary" onClick={pickFiles}>파일 올리기</Button>}>
      {/* A new device starts empty, and so does an iPhone's home-screen app,
          which keeps its own storage: signing in brings the books over. */}
      {!account().user && <span className="empty-sync">다른 기기에 넣어 둔 책은 <button type="button" className="link" onClick={()=> signInWithGoogle()}>로그인</button>하면 내려와요</span>}
    </Empty>
  );
  if(libView === "reading") return <Empty icon={BookOpen} title="책을 펼치면 여기에 모여요" action={<Button onClick={()=> showShelf("all")}>전체 보기</Button>} />;
  if(libView === "done") return <Empty icon={BookOpen} title="끝까지 읽은 책이 여기에 모여요" action={<Button onClick={()=> showShelf("all")}>전체 보기</Button>} />;
  return <Empty icon={FolderOpen} title="책 메뉴의 폴더로 옮기기에서 고르면 여기에 모여요" action={<Button onClick={pickFiles}>파일 올리기</Button>} />;
}

// where a book is filed, unless that is the folder on screen
const filed = (f)=> f.folderId && libView !== "browse" ? folderPathLabel(f.folderId) + " · " : "";
function Books({ list, compact }){
  const box = useRef(null);
  useGlide(box, list.map(f=> f.id).join());
  const current = readingNow()[0], mouse = useMouse();
  return <div className={compact ? "file-rows" : "cover-grid"} ref={box}>{list.map(f=> (
    <BookCard key={f.id} f={f} title={f.title} pct={bookPct(f)} note={compact ? filed(f) + DAY.format(new Date(f.updatedTs || 0)) : ""}
      compact={compact} current={f === current} picking={ui.picking} picked={ui.picking && ui.picked.has(f.id)} mouse={mouse} />
  ))}</div>;
}
export function Shelf(){
  const searching = !!searchQuery.trim();
  if(!searching && libView === "highlights") return <><ShelfHead count={null} books={0} /><Highlights /></>;
  const books = visibleFilesCached();
  const browsing = !searching && libView === "browse", root = browsing && !currentParentId();
  const kids = browsing ? childFolders(currentParentId()) : [];
  const compact = density === "compact";
  if(root && !kids.length && files.length) return <>
    <ShelfHead count={null} books={0} />
    <Empty icon={FolderPlus} title="폴더를 만들면 책을 나눠 담을 수 있어요" action={<Button onClick={newFolderHere}>새 폴더</Button>} />
  </>;
  return <>
    <ShelfHead count={root ? null : searching ? books.length + contentHits.length : books.length} more={searching && (contentSearchBusy || contentHits.length >= CONTENT_HIT_LIMIT)} books={books.length}
      allPicked={books.length > 0 && books.every(f=> ui.picked.has(f.id))} />
    <div id="fileList" className={ui.picking ? `selecting${ui.picked.size ? " has-sel" : ""}` : undefined}>
      {kids.length > 0 && <FolderTiles list={kids} inert={ui.picking} />}
      {root && books.length > 0 && <h2 className="sec-label">미분류 <span className="count">{books.length}</span></h2>}
      {books.length > 0
        ? <Books key={compact ? "rows" : "covers"} list={books} compact={compact} />
        : !kids.length && <Nothing searching={searching} />}
      {searching && <ContentHits label={books.length > 0} />}
    </div>
  </>;
}
