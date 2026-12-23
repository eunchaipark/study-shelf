import { X } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { isTabletUp } from "../../app/screens.js";
import { useApp } from "../../hooks/useApp.js";
import { useGlide } from "../../hooks/useGlide.js";
import { touchFirst } from "../../reader/bars.js";
import { bookmarkRows, goToBookmark, removeBookmarks } from "../../reader/bookmarks.js";
import { numbered } from "../../reader/chapter-no.js";
import { closeDrawer, drawerOpen } from "../../reader/contents-panel.js";
import { doneTyping, endFind, find, setFindQuery, stepHit } from "../../reader/find.js";
import { offerWayBack } from "../../reader/jump.js";
import { activeChapters, activeFile, chapterIdx, readScroll, renderChapter } from "../../reader/reader.js";
import { relTime } from "../../sync/status.js";
import { setUi, ui } from "../../ui/ui-state.js";
import { Highlights } from "../library/Highlights.jsx";
import { IconButton } from "../ui/Button.jsx";
import { SearchField } from "../ui/SearchField.jsx";
import { Segmented } from "../ui/Segmented.jsx";
import { Found } from "./Found.jsx";

// on a phone the panel lies over the page, so a choice puts it away; beside
// the page it stays, like any side panel
const away = ()=>{ if(!isTabletUp()) closeDrawer(); };

function Chapters(){
  const inked = (activeFile && activeFile.inkChapters) || [], list = useRef(null), shown = drawerOpen();
  const rows = useMemo(()=> numbered(activeChapters), [activeChapters]);
  // the chapter being read is in sight in a long list too
  useEffect(()=>{
    const el = shown && list.current && list.current.querySelector(".active");
    if(el) el.scrollIntoView({ block: "nearest" });
  }, [chapterIdx, activeChapters, shown]);
  return (
    <div className="toc-list" id="tocList" ref={list}>
      {rows.map((c, i)=> (
        <button type="button" key={i} className={`toc-item${i === chapterIdx ? " active" : ""}`} aria-current={i === chapterIdx ? "true" : undefined} onClick={()=>{ offerWayBack(()=> renderChapter(i)); away(); }}>
          <span className="n">{c.no}</span><span className="toc-title">{c.name}</span>
          {inked.includes(i) && <span className="toc-ink-dot" role="img" aria-label="필기 있음" />}
        </button>
      ))}
    </div>
  );
}
function Bookmarks({ rows }){
  const list = useRef(null);
  useGlide(list, rows.map(r=> r.m.id).join());
  return (
    <div className="toc-list" id="bmList" ref={list}>
      {!rows.length && <p className="bm-empty">읽다가 위쪽의 책갈피 버튼을 누르면 지금 보는 곳에 꽂혀요</p>}
      {rows.map(({ m, chapter, words })=> (
        <div className="bm-row" key={m.id} data-id={m.id}>
          <button type="button" className="bm-go" onClick={()=>{ offerWayBack(()=> goToBookmark(m)); away(); }}>
            <span className="bm-where"><span className="bm-ch">{chapter}</span><span className="bm-when">{relTime(m.ts)}</span></span>
            {words && <span className="bm-text">{words}</span>}
          </button>
          <IconButton icon={X} label="책갈피 빼기" className="bm-del" onClick={()=> removeBookmarks(activeFile, [m.id], true)} />
        </div>
      ))}
    </div>
  );
}
const TABS = [{ value: "toc", label: "목차" }, { value: "bm", label: "책갈피" }, { value: "hl", label: "하이라이트" }];
/* Every way to a place in the open book: its chapters, what was put in it,
   and any word of it. */
export function Contents(){
  useApp();
  const tab = ui.contentsTab;
  const keys = (e)=>{
    if(e.nativeEvent.isComposing) return;       // Enter is still finishing a 한글 syllable
    if(e.key === "Enter"){ e.preventDefault(); if(touchFirst()) doneTyping(e.target); else stepHit(e.shiftKey ? -1 : 1); }
    else if(e.key === "Escape"){ e.preventDefault(); if(find.q) endFind(); else readScroll.focus({ preventScroll: true }); }
  };
  return (
    <div className="drawer-inner" inert={!drawerOpen()}>
      <div className="drawer-head">
        <div className="book-title" id="drawerTitle">{activeFile ? activeFile.title : ""}</div>
        <SearchField id="findInput" label="이 책에서 찾기" value={find.q} onChange={setFindQuery} onKeyDown={keys} />
        {!find.q.trim() && <Segmented label="무엇을 볼지" value={tab} onChange={(v)=> setUi({ contentsTab: v })} options={TABS} />}
      </div>
      {find.q.trim() ? <Found /> : tab === "bm" ? <Bookmarks rows={bookmarkRows()} /> : tab === "hl" ? <div className="toc-list" id="hlList">{activeFile && <Highlights fileId={activeFile.id} onOpen={away} />}</div> : <Chapters />}
    </div>
  );
}
