import { Highlighter } from "lucide-react";
import { useEffect, useState } from "react";
import { files } from "../../core/state.js";
import { collectHighlights } from "../../library/highlights.js";
import { hlColorCss, hlTsMap } from "../../reader/highlights.js";
import { offerWayBack } from "../../reader/jump.js";
import { openBook, renderChapter } from "../../reader/reader.js";
import { BookPart } from "./BookPart.jsx";
import { Empty } from "./Empty.jsx";

function Marks({ b, go }){
  return b.chapters.map(ch=> (
    <div key={ch.idx}>
      {ch.title && <h3 className="part-where">{ch.title}</h3>}
      {ch.marks.map(h=> <button type="button" key={h.id} className="part-row" onClick={()=> go(b, ch, h)}><span className="hl-quote" style={{ "--hl": hlColorCss(h.color) }}>{h.text || ""}</span></button>)}
    </div>
  ));
}
/* Every marked sentence on the shelf, or in the open book (fileId). One that
   is tapped opens its page there. Read again when a highlight clock moves:
   something was marked here, or arrived from another device. */
export function Highlights({ fileId, onOpen }){
  const [books, setBooks] = useState(null);
  const clocks = files.map(f=> f.id + ":" + Object.values(hlTsMap(f)).join(",")).join("|");
  useEffect(()=>{
    let live = true;
    collectHighlights(fileId).then(list=>{ if(live) setBooks(list); });
    return ()=>{ live = false; };
  }, [clocks, fileId]);
  if(!books) return <p className="quiet-line">불러오는 중…</p>;
  if(!books.length) return <Empty icon={Highlighter} title="읽다가 문장을 길게 눌러 고르면 형광펜을 칠할 수 있어요" />;
  if(fileId) return <Marks b={books[0]} go={(b, ch, h)=>{ onOpen(); offerWayBack(()=> renderChapter(ch.idx, { mark: h, announce: false })); }} />;
  return (
    <div className="book-parts">
      {books.map(b=> <BookPart key={b.file.id} f={b.file} count={b.count} rows={b.count + b.chapters.length / 2}><Marks b={b} go={(_, ch, h)=> openBook(b.file.id, ch.idx, { mark: h })} /></BookPart>)}
    </div>
  );
}
