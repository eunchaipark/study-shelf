import { useState } from "react";
import { searchQuery } from "../../core/state.js";
import { contentHits, contentSearchBusy, setPendingSearchTerm } from "../../library/search.js";
import { openBook } from "../../reader/reader.js";
import { Button } from "../ui/Button.jsx";
import { BookPart } from "./BookPart.jsx";

const FEW = 3;
function BookHits({ hits, q }){
  const [all, setAll] = useState(false), f = hits[0].file, more = hits.length - FEW;
  return (
    <BookPart f={f} count={hits.length}>
      {hits.slice(0, all ? undefined : FEW).map(h=> (
        <button type="button" key={h.chapterIdx} className="part-row" onClick={()=>{ setPendingSearchTerm(q); openBook(f.id, h.chapterIdx); }}>
          {h.chapterTitle !== f.title && <span className="part-where">{h.chapterTitle}</span>}
          <span className="hit-snippet">{h.snippet.lead}<mark>{h.snippet.hit}</mark>{h.snippet.tail}</span>
        </button>
      ))}
      {more > 0 && !all && <Button kind="plain" muted className="part-more" onClick={()=> setAll(true)}>{more}곳 더 보기</Button>}
    </BookPart>
  );
}
/* What a search found inside the books, a few places of each. label: over
   it, where there are matching titles above. */
export function ContentHits({ label }){
  const q = searchQuery.trim();
  if(!contentHits.length) return contentSearchBusy ? <p className="quiet-line">본문을 찾는 중…</p> : null;
  const books = new Map();
  for(const h of contentHits){ if(!books.has(h.file.id)) books.set(h.file.id, []); books.get(h.file.id).push(h); }
  return <>
    {label && <h2 className="sec-label">본문에서 찾음</h2>}
    <div className="book-parts">{[...books].map(([id, hits])=> <BookHits key={id + q} hits={hits} q={q} />)}</div>
  </>;
}
