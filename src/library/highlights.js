import { files } from "../core/state.js";
import { S } from "../core/storage.js";
import { contentFor } from "./search.js";
import { chapterChunks } from "../reader/chapters.js";
import { hlTsMap } from "../reader/highlights.js";

/* ---------------- everything you marked, in one place ---------------
   Marking a passage is only half of studying; the other half is finding it
   again a week later, which until now meant remembering which book it was
   in and paging through.

   By book, the one marked last first; within a book in the order it reads:
   [{ file, latest, count, chapters: [{ idx, title, marks }] }]. A title of
   "" is the book's own, which stands over it already. */
export async function collectHighlights(fileId){
  const out = [];
  for(const f of files){
    if(fileId && f.id !== fileId) continue;
    let chunks = null, latest = 0, count = 0;   // split once per book, and only for a book with marks
    const chapters = [];
    for(const idx of Object.keys(hlTsMap(f)).map(Number).sort((a, b)=> a - b)){
      const list = await S.getJSON("hl:"+f.id+":"+idx, null);
      // a word that was explained and not coloured isn't a marked passage
      const marks = (list || []).filter(h=> h && (h.color || !h.note)).sort((a, b)=> a.block - b.block || a.start - b.start);
      if(!marks.length) continue;
      if(!chunks) chunks = chapterChunks(await contentFor(f), f.title);
      const title = chunks[idx] ? chunks[idx].title : "챕터 " + (idx + 1);
      chapters.push({ idx, title: title === f.title ? "" : title, marks });
      count += marks.length;
      latest = Math.max(latest, ...marks.map(h=> h.ts || 0));
    }
    if(count) out.push({ file: f, latest, count, chapters });
  }
  return out.sort((a, b)=> b.latest - a.latest);
}
