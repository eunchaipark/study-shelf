import { Highlighter } from "lucide-react";
import { useEffect, useState } from "react";
import { files } from "../../core/state.js";
import { collectHighlights } from "../../library/highlights.js";
import { hlColorCss, hlTsMap } from "../../reader/highlights.js";
import { openBook } from "../../reader/reader.js";
import { Empty } from "./Empty.jsx";

/* Every marked sentence, or one book's. Read again when a highlight clock
   moves: something was marked here, or arrived from another device. */
export function Highlights({ fileId, onOpen, onCount }){
  const [items, setItems] = useState(null);
  const clocks = files.map(f=> f.id + ":" + Object.values(hlTsMap(f)).join(",")).join("|");
  useEffect(()=>{
    let live = true;
    collectHighlights().then(all=>{
      if(!live) return;
      const mine = fileId ? all.filter(it=> it.file.id === fileId) : all;
      setItems(mine);
      if(onCount) onCount(mine.length);
    });
    return ()=>{ live = false; };
  }, [clocks, fileId]);
  if(!items) return <p className="quiet-line">불러오는 중…</p>;
  if(!items.length) return <Empty icon={Highlighter} title="읽다가 문장을 길게 눌러 고르면 형광펜을 칠할 수 있어요" />;
  return (
    <div className="hl-cards">
      {items.map((it, i)=> (
        <button type="button" key={i} className="hl-card" onClick={()=>{ if(onOpen) onOpen(); openBook(it.file.id, it.chapterIdx); }}>
          <span className="hl-quote" style={{ "--hl": hlColorCss(it.hl.color) }}>{it.hl.text || ""}</span>
          <span className="hit-where">{fileId ? it.chapterTitle : it.file.title + " · " + it.chapterTitle}</span>
        </button>
      ))}
    </div>
  );
}
