/* ---------------- a book's text in storage ----------------
   The text (null if it isn't on this device), its pictures and the clock they
   are under, belonging together: read again if a newer one came in meanwhile.
   Throws if the store can't be read, which is not the same as nothing there. */
import { fileContentTs } from "../sync/merge.js";
import { keptKeys } from "../sync/unsent.js";
import { S } from "./storage.js";

export async function readBook(f){
  for(;;){
    const at = fileContentTs(f);
    const [text, pics] = await Promise.all([S.read("file-content:"+f.id), S.read("assets:"+f.id)]);
    if(fileContentTs(f) === at) return { text, pics: pics || {}, at };
  }
}
// as it is kept
export const bookData = (id, text, pics)=> ({ ["file-content:"+id]: text, ...(pics && { ["assets:"+id]: pics }) });
// everything that is: its marks by the chapters that have had some
export const bookKeys = (id, { ink, hl })=> ["file-content:"+id, "assets:"+id,
  ...[...ink.map(k=> "ink:"+id+":"+k), ...hl.map(k=> "hl:"+id+":"+k)].flatMap(k=> [k, ...keptKeys(k)])];
