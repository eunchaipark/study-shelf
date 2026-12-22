import { ChevronLeft, ChevronRight } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { activeChapters, chapterIdx, goChapter } from "../../reader/reader.js";
export function ChapterPill(){
  useApp();
  const n = activeChapters.length, c = activeChapters[chapterIdx];
  return (
    <nav className="chapternav" aria-label="장 이동">
      <button type="button" className="navbtn" id="prevBtn" aria-label="이전 장" disabled={chapterIdx === 0} onClick={()=> goChapter(-1)}><ChevronLeft className="icon" aria-hidden="true" /></button>
      <div className="chapter-indicator" id="chapterIndicator"><b>{chapterIdx + 1} / {n || 1}</b>{c && c.title ? " · " + c.title : ""}</div>
      <button type="button" className="navbtn" id="nextBtn" aria-label="다음 장" disabled={chapterIdx >= n - 1} onClick={()=> goChapter(1)}><ChevronRight className="icon" aria-hidden="true" /></button>
    </nav>
  );
}
