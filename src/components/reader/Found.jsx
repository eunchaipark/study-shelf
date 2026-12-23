import { useEffect, useRef } from "react";
import { FIND_MOST, find, goToHit } from "../../reader/find.js";
import { activeChapters, activeFile } from "../../reader/reader.js";

/* Where a word stands in the open book, chapter by chapter. The one that was
   gone to last stays marked and in sight. */
export function Found(){
  const list = useRef(null), { hits, more, at, busy } = find;
  useEffect(()=>{ const el = at >= 0 && list.current.querySelector(".on"); if(el) el.scrollIntoView({ block: "nearest" }); }, [at]);
  if(!hits.length) return <p className="bm-empty" role="status">{busy ? "찾는 중…" : "이 책에는 없는 말이에요"}</p>;
  return (
    <div className="toc-list" id="findList" ref={list}>
      <p className="find-count" role="status">{more ? `${FIND_MOST}곳 넘게 있어요` : `${hits.length}곳`}</p>
      {hits.map((h, i)=> <div key={i}>
        {(!i || hits[i - 1].ch !== h.ch) && activeChapters[h.ch].title !== activeFile.title && <h3 className="part-where">{activeChapters[h.ch].title}</h3>}
        <button type="button" className={`part-row${i === at ? " on" : ""}`} aria-current={i === at ? "true" : undefined} onClick={()=> goToHit(i)}><span className="hit-snippet">{h.lead}<mark>{h.hit}</mark>{h.tail}</span></button>
      </div>)}
    </div>
  );
}
