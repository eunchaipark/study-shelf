/* ---------------- a book's pictures and their names ----------------
   A text names a picture the way the program it was written in does: percent-
   encoded, with the folder it lay in, in other capitals — and a file from a
   Mac comes with its letters taken apart. All of those are the same picture. */
const decoded = (s)=> s.replace(/(?:%[0-9a-f]{2})+/gi, (m)=>{ try{ return decodeURIComponent(m); }catch(e){ return m; } });
const plain = (s)=> decoded(s).normalize("NFC").toLowerCase();
const fileName = (s)=> plain(s).split(/[\\/]/).pop();
const SIGNS = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'" };

// Of the pictures at hand ({ name: data URL }), the one meant by src, a link
// or the src of an <img>. Its very name comes first.
export function pictureFor(all, src){
  const name = src.replace(/&(amp|lt|gt|quot|#39);/g, (m, e)=> SIGNS[e]);
  if(all[src] || all[name]) return all[src] || all[name];
  const want = fileName(name), key = want && Object.keys(all).find(k=> fileName(k) === want);
  return key ? all[key] : null;
}
// Of the pictures at hand, the ones a text names. null for none.
export function picturesIn(text, all){
  const names = Object.keys(all || {});
  if(!names.length) return null;
  const words = plain(text), used = names.filter(k=> text.includes(k) || words.includes(plain(k)));
  return used.length ? Object.fromEntries(used.map(k=> [k, all[k]])) : null;
}
