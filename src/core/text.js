/* A heading is markdown, but a title is a label: the shelf card, the
   reader's top bar, the table of contents and the search results all
   showed "**중요한** 교재 정리" and "2장 `코드`와 [링크](http://x)"
   exactly as typed, because the heading line was taken verbatim. The body
   was rendering correctly the whole time — only the labels lifted out of
   it were raw. Single _ is left alone so snake_case survives. */
// Kept exactly as it was: every saved title passes through it at launch,
// and if two versions of the app cleaned a title differently, they would
// rewrite each other's library for good. New cleaning goes in cleanTitle.
function stripInlineMd(s){
  return String(s == null ? "" : s)
    .replace(/`([^`]*)`/g, "$1")
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\*\*\*(.+?)\*\*\*/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/<\/?[a-zA-Z][^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
// A heading as a label, for chapter names and new books' titles: also an
// escaped character is that character ("0\. 순서" is "0. 순서", as Word
// headings come in), and the entities the converters write read as text.
export function cleanTitle(s){
  const kept = [];
  const held = String(s == null ? "" : s)
    .replace(/\\([\\`*_{}\[\]()#+\-.!|<>~$])/g, (m, c)=> "\u0000" + (kept.push(c) - 1) + "\u0001");
  const out = stripInlineMd(held)
    .replace(/\u0000(\d+)\u0001/g, (m, i)=> kept[+i])
    .replace(/&#36;/g, "$").replace(/&#42;/g, "*").replace(/&amp;/g, "&");
  // already in the form the launch-time cleanup leaves it in, so a saved
  // title never changes again by itself
  return stripInlineMd(out);
}
// What the launch-time cleanup would leave, all the way down: one pass of
// stripInlineMd can uncover more markup ("*a**b*"), and a title saved
// anywhere short of this changed by itself at the next launch. Like that
// cleanup, it never cleans a title away to nothing — "***\t*" stops at
// "* *", where the older version's cleanup stops too.
export function settledTitle(s){
  let t = String(s == null ? "" : s);
  for(let i = 0; i < 200; i++){ const n = stripInlineMd(t); if(!n || n === t) break; t = n; }
  return t;
}
// Every title that gets saved goes through here: typed, taken from a file
// name, or from a heading. Saved unsettled, it was cleaned at the next
// launch without its clock moving, and two devices then kept rewriting
// each other's library. "[초안](v2)" in a file name is not a link, so it
// keeps both its parts instead of losing "(v2)".
export function labelTitle(s){
  // spaces alone are no title (settledTitle leaves what would clean away
  // to nothing as it is, so they are dropped first)
  const t = String(s == null ? "" : s).replace(/\s+/g, " ").trim();
  return t ? settledTitle(t.replace(/\]\(/g, "] (")) : "";
}
/* What a text is written in, by its letters: "ko", "ja", "zh-Hans" or
   "zh-Hant", "" for any other, null where there are too few of them to tell.
   Some of one language's are in the books of every other: a Korean one is full
   of English names, and has a line of Chinese in it. */
const AHEAD = 20000;       // enough of a book to go by
export function langOf(text){
  const some = text.slice(0, AHEAD), count = (re)=> (some.match(re) || []).length;
  const hangul = count(/[가-힣]/g), kana = count(/[ぁ-ヺ]/g), han = count(/[一-鿿]/g), all = count(/\p{L}/gu);
  if(all < 40) return null;
  if((hangul + kana + han) * 10 < all) return "";
  if(hangul * 4 > kana + han) return "ko";
  if(kana * 8 > han) return "ja";
  return count(/[这们对时会国学说为来过后发经无开关实现点]/g) >= count(/[這們對時會國學說為來過後發經無開關實現點]/g) ? "zh-Hans" : "zh-Hant";
}
export const genId = () => Date.now().toString(36) + Math.random().toString(36).slice(2,7);
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, ch => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[ch]));
