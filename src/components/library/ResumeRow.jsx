import { useEffect, useRef } from "react";
import { files, libView, searchQuery } from "../../core/state.js";
import { coverTone } from "../../library/covers.js";
import { bookPct, isReading } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { Cover, DAY, Progress } from "./BookCard.jsx";

/* A mouse drags the row; a touch already scrolls it, and treating that as a
   drag would eat the tap that opens the book. */
function useMouseDrag(){
  const ref = useRef(null);
  useEffect(()=>{
    const row = ref.current;
    if(!row) return;
    let pid = null, dragging = false, startX = 0, startLeft = 0;
    const down = (e)=>{
      if(e.pointerType !== "mouse" || e.button !== 0 || row.scrollWidth <= row.clientWidth + 1) return;
      pid = e.pointerId; dragging = false; startX = e.clientX; startLeft = row.scrollLeft;
    };
    const move = (e)=>{
      if(e.pointerId !== pid) return;
      const dx = e.clientX - startX;
      if(!dragging){
        if(Math.abs(dx) < 6) return;
        dragging = true;
        row.classList.add("dragging");
        try{ row.setPointerCapture(e.pointerId); }catch(err){}
      }
      row.scrollLeft = startLeft - dx;
      e.preventDefault();
    };
    const end = (e)=>{
      if(e.pointerId !== pid) return;
      const was = dragging;
      pid = null; dragging = false;
      row.classList.remove("dragging");
      if(!was) return;
      // the click the drag ends with; if none comes, the next one is a real one
      const stop = (ev)=>{ ev.preventDefault(); ev.stopPropagation(); };
      row.addEventListener("click", stop, { capture: true, once: true });
      setTimeout(()=> row.removeEventListener("click", stop, true), 0);
    };
    row.addEventListener("pointerdown", down); row.addEventListener("pointermove", move);
    row.addEventListener("pointerup", end); row.addEventListener("pointercancel", end);
    return ()=>{
      row.removeEventListener("pointerdown", down); row.removeEventListener("pointermove", move);
      row.removeEventListener("pointerup", end); row.removeEventListener("pointercancel", end);
    };
  }, []);
  return ref;
}

function Row({ list }){
  const ref = useMouseDrag();
  return (
    <section className="resume-sec" id="resumeSec" aria-labelledby="resumeTitle">
      <h2 className="sec-label" id="resumeTitle">이어 읽기</h2>
      <div className="resume-row" id="resumeRow" ref={ref}>
        {list.map(f=>{
          const total = f.chapterCount || 0, at = Math.min(((f.progress && f.progress.chapterIdx) || 0) + 1, Math.max(1, total));
          return (
            <button type="button" key={f.id} className={`resume-card cv-${coverTone(f)}`} onClick={()=> openBook(f.id)}>
              <Cover f={f} />
              <span className="resume-info">
                <span className="resume-title">{f.title}</span>
                <span className="resume-where">{at} / {total}장 · {DAY.format(new Date(f.updatedTs || 0))}</span>
                <span className="resume-bar"><Progress value={bookPct(f)} /><span className="pct">{Math.round(bookPct(f) * 100)}%</span></span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
// the books being read, most recent first, above 전체
export function ResumeRow(){
  if(libView !== "all" || searchQuery.trim()) return null;
  const list = files.filter(isReading).sort((a, b)=> (b.updatedTs || 0) - (a.updatedTs || 0)).slice(0, 6);
  return list.length ? <Row list={list} /> : null;
}
