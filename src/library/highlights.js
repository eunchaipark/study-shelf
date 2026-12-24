import { files } from "../core/state.js";
import { S } from "../core/storage.js";
import { tr } from "../lang/index.js";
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
  const books = await Promise.all(files.filter(f=> !fileId || f.id === fileId).map(marksOf));
  return books.filter(Boolean).sort((a, b)=> b.latest - a.latest);
}
async function marksOf(f){
  const lists = await Promise.all(Object.keys(hlTsMap(f)).map(Number).sort((a, b)=> a - b).map(async (idx)=>{
    const list = await S.get("hl:"+f.id+":"+idx);
    // a word that was explained and not coloured isn't a marked passage
    return { idx, marks: (list || []).filter(h=> h && (h.color || !h.note)).sort((a, b)=> a.block - b.block || a.start - b.start) };
  }));
  const chapters = lists.filter(ch=> ch.marks.length), all = chapters.flatMap(ch=> ch.marks);
  if(!all.length) return null;
  // the text is read and split only for a book with marks, for the names
  const chunks = chapterChunks(await contentFor(f), f.title);
  for(const ch of chapters){
    const title = chunks[ch.idx] ? chunks[ch.idx].title : tr("chapter.n", { n: ch.idx + 1 });
    ch.title = title === f.title ? "" : title;
  }
  return { file: f, latest: Math.max(...all.map(h=> h.ts || 0)), count: all.length, chapters };
}
