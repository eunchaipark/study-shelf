import { DONE_AT, bookPct } from "./view.js";

/* ---------------- covers ---------------- */
// one of eight tones, from the id: the same on every device, and a
// rename doesn't repaint the book
export function coverTone(f){
  const s = String(f.id || f.title || "");
  let h = 0;
  for(let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h % 8;
}
export const FORMAT_LABEL = { md:"MD", markdown:"MD", txt:"TXT", pdf:"PDF", docx:"DOCX", hwp:"HWP", hwpx:"HWP" };
export function coverFormat(f){
  const m = /\.([a-z0-9]{1,5})$/i.exec(String(f.name || ""));
  const ext = m ? m[1].toLowerCase() : "md";
  return FORMAT_LABEL[ext] || ext.toUpperCase();
}
export function progressWords(f){
  const p = bookPct(f);
  return p >= DONE_AT ? "다 읽음" : p > 0 ? Math.round(p * 100) + "%" : "새 책";
}
