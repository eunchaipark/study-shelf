import { files } from "../core/state.js";
import { S } from "../core/storage.js";
import { contentFor } from "./search.js";
import { chapterChunks } from "../reader/chapters.js";
import { hlTsMap } from "../reader/highlights.js";

/* ---------------- everything you marked, in one place ---------------
   Marking a passage is only half of studying; the other half is finding it
   again a week later, which until now meant remembering which book it was
   in and paging through. */
export async function collectHighlights(){
  const out = [];
  for(const f of files){
    let chunks = null;   // split once per book, and only for a book with marks
    for(const idx of Object.keys(hlTsMap(f))){
      const list = await S.getJSON("hl:"+f.id+":"+idx, null);
      if(!list || !list.length) continue;
      let chapterTitle = "챕터 " + (Number(idx) + 1);
      if(!chunks) chunks = chapterChunks(await contentFor(f), f.title);
      if(chunks[idx]) chapterTitle = chunks[idx].title;
      for(const h of list){
        if(h && h.note && !h.color) continue;
        out.push({ file: f, chapterIdx: Number(idx), chapterTitle, hl: h });
      }
    }
  }
  out.sort((a,b)=> (b.hl.ts||0) - (a.hl.ts||0));
  return out;
}
