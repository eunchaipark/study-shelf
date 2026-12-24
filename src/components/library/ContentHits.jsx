import { useState } from "react";
import { searchQuery } from "../../core/state.js";
import { tr } from "../../lang/index.js";
import { contentHits, contentSearchBusy } from "../../library/search.js";
import { openBook } from "../../reader/reader.js";
import { Button } from "../ui/Button.jsx";
import { BookPart } from "./BookPart.jsx";

const FEW = 3;
function BookHits({ hits, q }){
  const [all, setAll] = useState(false), f = hits[0].file, more = hits.length - FEW;
  return (
    <BookPart f={f} count={hits.length} rows={Math.min(hits.length, FEW + 1)}>
      {hits.slice(0, all ? undefined : FEW).map(h=> (
        <button type="button" key={h.chapterIdx} className="part-row" onClick={()=> openBook(f.id, h.chapterIdx, { word: q })}>
          {h.chapterTitle !== f.title && <span className="part-where">{h.chapterTitle}</span>}
          <span className="hit-snippet">{h.snippet.lead}<mark>{h.snippet.hit}</mark>{h.snippet.tail}</span>
        </button>
      ))}
      {more > 0 && !all && <Button kind="plain" muted className="part-more" onClick={()=> setAll(true)}>{tr("search.more", { n: more })}</Button>}
    </BookPart>
  );
}
/* What a search found inside the books, a few places of each. label: over
   it, where there are matching titles above. */
export function ContentHits({ label }){
  const q = searchQuery.trim();
  if(!contentHits.length) return contentSearchBusy ? <p className="quiet-line">{tr("search.busy")}</p> : null;
  const books = new Map();
  for(const h of contentHits){ if(!books.has(h.file.id)) books.set(h.file.id, []); books.get(h.file.id).push(h); }
  return <>
    {label && <h2 className="sec-label">{tr("search.inText")}</h2>}
    <div className="book-parts">{[...books].map(([id, hits])=> <BookHits key={id + q} hits={hits} q={q} />)}</div>
  </>;
}
