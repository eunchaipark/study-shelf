import { X } from "lucide-react";
import { isTabletUp } from "../../app/screens.js";
import { useApp } from "../../hooks/useApp.js";
import { bookmarkRows, goToBookmark, removeBookmarks } from "../../reader/bookmarks.js";
import { closeDrawer, drawerOpen } from "../../reader/contents-panel.js";
import { activeChapters, activeFile, chapterIdx, renderChapter } from "../../reader/reader.js";
import { relTime } from "../../sync/status.js";
import { setUi, ui } from "../../ui/ui-state.js";
import { IconButton } from "../ui/Button.jsx";
import { Segmented } from "../ui/Segmented.jsx";

// on a phone the panel lies over the page, so a choice puts it away; beside
// the page it stays, like any side panel
const away = ()=>{ if(!isTabletUp()) closeDrawer(); };
const nn = (i)=> String(i + 1).padStart(2, "0");

function Chapters(){
  const inked = (activeFile && activeFile.inkChapters) || [];
  return (
    <div className="toc-list" id="tocList">
      {activeChapters.map((c, i)=> (
        <button type="button" key={i} className={`toc-item${i === chapterIdx ? " active" : ""}`} aria-current={i === chapterIdx ? "true" : undefined} onClick={()=>{ renderChapter(i); away(); }}>
          <span className="n">{nn(i)}</span><span className="toc-title">{c.title}</span>
          {inked.includes(i) && <span className="toc-ink-dot" role="img" aria-label="필기 있음" />}
        </button>
      ))}
    </div>
  );
}
function Bookmarks({ rows }){
  return (
    <div className="toc-list" id="bmList">
      {!rows.length && <p className="bm-empty">읽다가 위쪽의 책갈피 버튼을 누르면 지금 보는 곳에 꽂혀요</p>}
      {rows.map(({ m, chapter })=> (
        <div className="bm-row" key={m.id}>
          <button type="button" className="bm-go" onClick={()=>{ goToBookmark(m); away(); }}>
            <span className="bm-where"><span className="bm-ch">{nn(m.ch)} · {chapter}</span><span className="bm-when">{relTime(m.ts)}</span></span>
            <span className="bm-text">{m.t || "(그림·수식)"}</span>
          </button>
          <IconButton icon={X} label="책갈피 빼기" className="bm-del" onClick={()=> removeBookmarks(activeFile, [m.id], true)} />
        </div>
      ))}
    </div>
  );
}
export function Contents(){
  useApp();
  const rows = bookmarkRows();
  return (
    <div className="drawer-inner" inert={!drawerOpen()}>
      <div className="drawer-head">
        <div className="book-title" id="drawerTitle">{activeFile ? activeFile.title : ""}</div>
        <Segmented label="목차 또는 책갈피" value={ui.contentsTab} onChange={(v)=> setUi({ contentsTab: v })} options={[{ value: "toc", label: "목차" }, { value: "bm", label: rows.length ? `책갈피 ${rows.length}` : "책갈피" }]} />
      </div>
      {ui.contentsTab === "bm" ? <Bookmarks rows={rows} /> : <Chapters />}
    </div>
  );
}
