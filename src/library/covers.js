import { tr } from "../lang/index.js";
import { DONE_AT, bookPct } from "./view.js";

/* ---------------- covers ----------------
   One of the logo's four colours and one of eight shapes, both out of the
   book's id: the same on every device, and a rename doesn't change them. */
function hash(f){
  const s = String(f.id || f.title || "");
  let h = 0;
  for(let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
}
export const coverTone = (f)=> hash(f) % 4;
// the high bits of another mix, so books of one colour still differ in shape
export const coverShape = (f)=> Math.imul(hash(f), 0x9E3779B1) >>> 29;

const FORMAT_LABEL = { md:"MD", markdown:"MD", txt:"TXT", pdf:"PDF", docx:"DOCX", hwp:"HWP", hwpx:"HWP" };
export function coverFormat(f){
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(f.name || ""));
  const ext = m ? m[1].toLowerCase() : "md";
  return FORMAT_LABEL[ext] || ext.toUpperCase();
}
export function progressWords(f){
  const p = bookPct(f);
  return p >= DONE_AT ? tr("shelf.done") : p > 0 ? Math.round(p * 100) + "%" : tr("book.new");
}
