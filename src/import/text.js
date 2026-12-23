import { blocksToMarkdown } from "./blocks.js";
import { assignHeadings } from "./headings.js";

// Notes saved by older Windows tools are often CP949 rather than UTF-8,
// and read as UTF-8 every Korean character came out as "�". A byte-order
// mark decides first (Notepad's "Unicode" is UTF-16); then UTF-8, strictly;
// and CP949 only when UTF-8 fails nearly everywhere there is non-ASCII
// text — one stray byte in a UTF-8 note is one "�", not a CP949 file.
export function decodeText(buf){
  const b = new Uint8Array(buf);
  if(b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(buf);
  if(b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(buf);
  try{ return new TextDecoder("utf-8", { fatal: true }).decode(buf); }catch(e){}
  const loose = new TextDecoder("utf-8").decode(buf);
  let nonAscii = 0;
  for(let i = 0; i < b.length; i++) if(b[i] >= 0x80) nonAscii++;
  const broken = (loose.match(/�/g) || []).length;
  if(broken >= Math.max(2, nonAscii * 0.3)){
    try{ return new TextDecoder("euc-kr").decode(buf); }catch(e){}
  }
  return loose;
}

// "제3장 …", "Chapter 4", "에필로그": on a line of its own it starts a chapter
const CHAPTER_LINE = /^(?:제\s*\d+\s*[장편부화회]|(?:chapter|part)\s+\d+|(?:프롤로그|에필로그|prologue|epilogue)(?=[\s.:]|$))/i;
// "12화", "3장 …" does too, where the numbers count up through the text:
// alone it may as well be "3회 이상 참석"
const COUNTED_LINE = /^\d+\s*[장화회](?=[\s.:]|$)/;
const titleLike = (t)=> t.length <= 40 && !/[가-힣a-z][.,]$/i.test(t);
const LOOKS_LIKE_MD = /^(?:#{1,6} \S|```|\|.*\|\s*$)|\*\*[^\s*][^*\n]*\*\*|\]\(https?:/m;
const LIST_LINE = /^[-*•·]\s+(?=\S)/;
/* A plain text file. Notes in markdown are often saved as one, and are left
   as they are. Otherwise a line is a paragraph, and lines cut at a fixed
   width are put together again: every one but the last runs nearly as far as
   the longest. */
export function convertText(buf){
  const text = decodeText(buf);
  if(LOOKS_LIKE_MD.test(text)) return { text, assets: {} };
  const blocks = [];
  for(const run of text.replace(/\r\n?/g, "\n").split(/\n[ \t]*\n/)){
    const lines = run.split("\n").map(l=> l.trim()).filter(Boolean);
    const longest = Math.max(0, ...lines.map(l=> l.length));
    const wrapped = lines.length > 2 && longest > 30 && longest <= 120 && lines.slice(0, -1).every(l=> l.length > longest * .7) && !lines.some(l=> LIST_LINE.test(l));
    for(const t of wrapped ? [lines.join("\n")] : lines){
      if(LIST_LINE.test(t)) blocks.push({ type: "li", text: t.replace(LIST_LINE, "") });
      else blocks.push({ type: "p", text: t, styleLevel: titleLike(t) && CHAPTER_LINE.test(t) ? 1 : null });
    }
  }
  const counted = blocks.filter(b=> b.type === "p" && titleLike(b.text) && COUNTED_LINE.test(b.text));
  const upward = counted.every((b, i)=> !i || parseInt(b.text, 10) > parseInt(counted[i - 1].text, 10));
  if(counted.length > 1 && upward) for(const b of counted) b.styleLevel = 1;
  assignHeadings(blocks);
  return { text: blocksToMarkdown(blocks), assets: {} };
}
