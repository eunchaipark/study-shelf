import { BookOpen, FileText, Folder, FolderOpen, Search } from "lucide-react";
import { density, files, libView, searchQuery } from "../../core/state.js";
import { childFolders, currentParentId, folderFileCount } from "../../library/folders.js";
import { CONTENT_HIT_LIMIT, contentHits, contentSearchBusy, setPendingSearchTerm } from "../../library/search.js";
import { visibleFilesCached } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { signInWithGoogle } from "../../sync/auth.js";
import { pickFiles } from "../../ui/files.js";
import { showFolder, showShelf } from "../../ui/shelf-nav.js";
import { ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { account } from "./Account.jsx";
import { BookCard } from "./BookCard.jsx";
import { Empty } from "./Empty.jsx";
import { Highlights } from "./Highlights.jsx";
import { ShelfHead } from "./ShelfHead.jsx";

// what the search found inside the books, under the matching titles
function ContentHits(){
  const q = searchQuery.trim();
  if(!q) return null;
  if(!contentHits.length) return contentSearchBusy ? <div className="search-section-label">본문을 찾는 중…</div> : null;
  return <>
    <div className="search-section-label">본문에서 찾음 {contentHits.length}{contentHits.length >= CONTENT_HIT_LIMIT ? "+" : ""}건</div>
    <div className="hit-list">
      {contentHits.map((h, i)=> (
        <button type="button" key={i} className="hit-row" onClick={()=>{ setPendingSearchTerm(q); openBook(h.file.id, h.chapterIdx); }}>
          <div className="hit-where">{h.file.title} › {h.chapterTitle}</div>
          <div className="hit-snippet">{h.snippet.lead}<mark>{h.snippet.hit}</mark>{h.snippet.tail}</div>
        </button>
      ))}
    </div>
  </>;
}

function Nothing({ searching }){
  if(searching){
    if(contentHits.length || contentSearchBusy) return <div className="search-section-label">제목에서는 못 찾았어요</div>;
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

export function Shelf(){
  if(!ui.ready) return null;
  const searching = !!searchQuery.trim();
  if(!searching && libView === "highlights") return <><ShelfHead count={null} books={0} /><Highlights /></>;
  const books = visibleFilesCached();
  const kids = !searching && libView === "browse" ? childFolders(currentParentId()) : [];
  const compact = density === "compact";
  return <>
    <ShelfHead count={searching ? books.length + contentHits.length : books.length} more={searching && contentSearchBusy} books={books.length}
      allPicked={books.length > 0 && books.every(f=> ui.picked.has(f.id))} />
    <div id="fileList" className={ui.picking ? `selecting${ui.picked.size ? " has-sel" : ""}` : undefined}>
      {kids.length > 0 && (
        <div className="subfolders">
          {kids.map(fo=> <button type="button" key={fo.id} className="folder-chip" onClick={()=> showFolder(fo.id)}><Folder className="icon" aria-hidden="true" />{fo.name}<span className="count">{folderFileCount(fo.id)}</span></button>)}
        </div>
      )}
      {books.length > 0
        ? <div className={compact ? "file-rows" : "cover-grid"}>{books.map(f=> <BookCard key={f.id} f={f} compact={compact} picking={ui.picking} picked={ui.picking && ui.picked.has(f.id)} />)}</div>
        : !kids.length && <Nothing searching={searching} />}
      <ContentHits />
    </div>
  </>;
}
