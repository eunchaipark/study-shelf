/* ---- which paragraphs are headings ----
   A style says so when there is one ("개요 1", "Heading 2", "1.1"), and is
   believed only for a short line. Otherwise it is the type size: the size
   carrying the most text is the body, and short lines set clearly larger
   are headings, the largest size first. Headings 1 and 2 split chapters;
   3 is a heading inside one. */
export function styleHeadingLevel(name){
  if(!name) return null;
  const s = String(name).trim();
  let m = /^(?:개요|outline|heading|제목)\s*(\d)\b/i.exec(s);
  if(m) return +m[1];
  if(/^(?:제목|title|문서\s*제목)$/i.test(s)) return 1;
  // numbered style names some templates use: "1.0", "1.1", "1.1.1"
  m = /^(\d+(?:\.\d+)+)$/.exec(s);
  if(m){ const parts = m[1].split("."); return parts.length - (parts[parts.length-1] === "0" ? 1 : 0); }
  return null;
}
// "<그림 3.1-1> …", "[표 2] …": a caption, however it is set
export const CAPTION_RE = /^[<\[〈《(【]?\s*(그림|표|사진|도면|Figure|Fig\.?|Table)\s*[\dⅠ-Ⅻ]/i;
// A numbered section and its depth: "2.7.1 상위계획 검토" (3), "1.0 서론"
// (1), and — set larger or bold, since a plain list looks the same —
// "1. 설치 개요", "Ⅱ. 본론", "제3장 종합분석" (1).
// "2.5 이상인 지점은…", "1.5 배 증가": a quantity starting a sentence —
// the word carrying a particle ("이상인", "정도의"), or "배" alone; bare,
// "이상 탐지" and "정도 관리" are section names
export const QUANTITY_RE = /^\d+(?:\.\d+)+\s*(?:(?:이상|이하|미만|초과|가량|정도|내외|수준)[인의은는이가을를로으와과에도만]|(?:배|퍼센트|%)(?=[\s,.)]|[인의은는이가을를로으와과에도만]|$))/;
export function sectionDepth(t, emphasized){
  let m = /^(\d{1,2}(?:\.\d{1,2}){1,3})\.?\s+[가-힣A-Z]/.exec(t);
  if(m && QUANTITY_RE.test(t)) return 0;
  if(m){
    const parts = m[1].split(".");
    return parts.length - (parts[parts.length - 1] === "0" ? 1 : 0);
  }
  if(!emphasized) return 0;
  if(/^제\s*\d+\s*[장편부]/.test(t)) return 1;
  if(/^([ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]|[IVX]{1,4}|\d{1,2})\.\s*[가-힣A-Z(]/.test(t)) return 1;
  return 0;
}
// a table-of-contents line: dot leaders, or a "3-12" page number at the end
export const TOC_LINE_RE = /([.·…‥]{3,}\s*\d+(-\d+)?|\s\d+-\d+)$/;
export function assignHeadings(blocks){
  const paras = blocks.filter(b=> b.type === "p" && !b.inTable);
  const short = (b)=> { const t = b.text.replace(/\s+/g, " ").trim(); return t.length > 0 && t.length <= 70 && !b.text.includes("\n") && !CAPTION_RE.test(t) && !TOC_LINE_RE.test(t); };
  const round = (v)=> Math.round(v * 2) / 2;
  // the body size: the one carrying the most text
  // (a boxed command or note is not the running text, and a long one
  // used to become the "body", turning every real paragraph into a heading)
  const weight = new Map();
  for(const b of paras) if(b.size && !b.boxed) weight.set(round(b.size), (weight.get(round(b.size)) || 0) + b.text.length);
  let body = 0, best = -1;
  for(const [k, w] of weight) if(w > best){ best = w; body = k; }
  const emphasized = (b)=> !!b.bold || (body > 0 && b.size >= body + 0.45);
  let styled = 0;
  for(const b of paras){
    if(b.styleLevel && short(b) && b.styleLevel <= 3){ b.type = "h"; b.level = b.styleLevel; styled++; }
  }
  // numbered sections, when the styles said nothing: the shallowest
  // numbering found marks chapters, the next level sections
  if(styled < 2){
    const depth = (b)=> sectionDepth(b.text.trim(), emphasized(b));
    const numbered = paras.filter(b=> b.type === "p" && short(b) && !/[.。,:;]$/.test(b.text.trim()) && (!b.size || !body || b.size >= body - 0.25) && depth(b));
    if(numbered.length >= 2){
      const top = Math.min(...numbered.map(depth));
      for(const b of numbered){ b.type = "h"; b.level = Math.min(3, depth(b) - top + 1); styled++; }
    }
  }
  // a short line boxed on its own (a one-row table in 한글) is a title
  // or a numbered question, set apart on purpose — unless it is set
  // smaller than the text, which is what a boxed command or note looks like
  const boxed = paras.filter(b=> b.type === "p" && b.boxed && short(b) && (!b.size || !body || b.size >= body - 0.25) && !/^※/.test(b.text.trim()) && !/[.다]$/.test(b.text.trim()));
  if(boxed.length >= 2) for(const b of boxed){ b.type = "h"; b.level = styled >= 2 ? 3 : 2; }
  const rest = paras.filter(b=> b.type === "p" && b.size);
  if(!rest.length) return dedupeHeadings(blocks);
  const cands = rest.filter(b=> short(b) && b.size >= body * 1.18 && !/[.。:,]$/.test(b.text.trim()));
  // a size that sets a large share of the text is a body style, not a heading
  const total = rest.reduce((n, b)=> n + b.text.length, 0);
  const sizes = [...new Set(cands.map(b=> round(b.size)))]
    .filter(k=> (weight.get(k) || 0) < total * 0.25)
    .sort((a, b)=> b - a);
  // set larger than any styled or numbered heading: the document's title
  const marked = blocks.filter(b=> b.type === "h" && b.size);
  const markedMax = marked.length ? Math.max(...marked.map(b=> b.size)) : Infinity;
  for(const b of cands){
    const r = sizes.indexOf(round(b.size));
    if(r < 0) continue;
    b.type = "h";
    // with a style already marking chapters, sizes only mark sections
    b.level = styled >= 2 ? (b.size > markedMax + 0.45 ? 1 : 3) : Math.min(3, r + 1);
  }
  // a bold short line at body size, standing alone, reads as a heading too
  for(const b of rest){
    if(b.type === "p" && b.bold && short(b) && b.text.trim().length <= 40 && round(b.size) >= body) { b.type = "h"; b.level = 3; }
  }
  dedupeHeadings(blocks);
}
// A chapter's opening page often lists its sections, which then follow
// under the same names; both read as headings, leaving a row of empty
// chapters. A heading repeated after next to no text keeps only the later.
export function dedupeHeadings(blocks){
  const norm = (t)=> t.replace(/\s+/g, "");
  const demote = (b)=>{ b.type = "p"; delete b.level; };
  const weightOf = (c)=> c.type === "h" ? 0 : (c.text || "").length + (c.type === "table" || c.type === "img" ? 300 : 0);
  // Headings stacked one after another with nothing under them are a list
  // — a chapter's opening page, a table of the whole report's contents —
  // not the structure, when siblings sit side by side ("1.1, 1.2, 1.3").
  // A chain going deeper ("제3장 → 3.1 → 3.1.1 → 가.") is structure.
  const numberKind = (t)=>{
    const s = t.trim();
    let m;
    if((m = /^(\d+(?:\.\d+)*)\.?\s/.exec(s))) return "d" + m[1].split(".").length + (/^\d+\.\s/.test(s) ? "." : "");
    if(/^제\s*\d+\s*[장편부]/.test(s)) return "chap";
    if(/^[가-하]\.\s/.test(s)) return "k";
    if(/^\(\d+\)/.test(s)) return "(d)";
    if(/^\([가-하]\)/.test(s)) return "(k)";
    if(/^[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\./.test(s)) return "R";
    // bulleted lines set large (a slide's agenda) are a list the same way
    if(/^[•●○◦▪■□◆◇►▶▸‣⁃※-]\s/.test(s)) return "b" + s[0];
    return "";
  };
  const bare = (t)=> norm(t.replace(/^\s*(제\s*\d+\s*[장절편부]|\d+(?:\.\d+)*\.?|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\.|[가-하]\.|\(\d+\)|\([가-하]\))\s*/, ""));
  // where each title last stands as a heading
  const lastAt = new Map();
  blocks.forEach((b, k)=>{ if(b.type === "h") lastAt.set(norm(b.text), k); });
  // (a contents line may still carry its page number, "1. 검토 개요 4",
  // and the heading it points to may be unnumbered, "검토 개요" — but a
  // short bare title like "개요" recurs in every chapter and proves nothing)
  // (only an unnumbered heading answers to a numbered entry: "2.1 추진
  // 배경" is chapter 2's own section, not where "1.1 추진 배경" points)
  blocks.forEach((b, k)=>{ if(b.type === "h"){ const t = bare(b.text); if(t.length >= 4 && t === norm(b.text)) lastAt.set("~" + t, k); } });
  const comesBack = (k, after)=>{
    const t = blocks[k].text, cut = t.replace(/[\s.·…‥]+\d{1,4}\s*$/, ""), b = bare(cut);
    return (lastAt.get(norm(t)) || 0) > after || (lastAt.get(norm(cut)) || 0) > after
      || (b.length >= 4 && (lastAt.get("~" + b) || 0) > after);
  };
  for(let i = 0; i < blocks.length; ){
    if(blocks[i].type !== "h"){ i++; continue; }
    const run = [i], gaps = [];
    let j = i + 1, gap = 0;
    for(; j < blocks.length; j++){
      if(blocks[j].type === "h"){ if(gap < 40){ run.push(j); gaps.push(gap); gap = 0; continue; } break; }
      gap += weightOf(blocks[j]);
      if(gap >= 40) break;
    }
    const kinds = run.map(k=> numberKind(blocks[k].text));
    const siblings = kinds.some((k, n)=> n > 0 && k && k === kinds[n - 1]);
    // A list, not the structure, when it lists what comes later — its
    // titles return further on as headings — or when nothing at all
    // stands between its numbered lines. Short sections side by side (an
    // FAQ, "1.1 대상 / 1.2 일정", a subsection holding one figure) look
    // much the same and are real; they were all being flattened. Only the
    // list's own entries go: the heading it sits under stays.
    // (a title that returns inside this same stretch — the contents, then
    // straight on into the first chapter — counts as returning)
    const end = run[run.length - 1];
    let drop = [];
    if(run.length >= 3 && siblings){
      drop = run.filter(k=> comesBack(k, k));
      if(drop.length < 2){
        const listed = new Set();
        kinds.forEach((kd, n)=>{ if(kd && n > 0 && kinds[n - 1] === kd && gaps[n - 1] === 0) listed.add(kd); });
        // the list's numbering, all of it: an item after a one-line note
        // ("5. 데이터 → 자료 / 데이터베이스 → DB / 6. 에러 → 오차") too
        drop = run.filter((k, n)=> listed.has(kinds[n]));
        if(drop.length < 2) drop = [];
      }
    }
    drop.forEach(k=> demote(blocks[k]));
    i = end + 1;
  }
  // one title twice in a row under different numbers ("11.0 효과분석" over
  // "제11장 효과분석" on a cover page): the first is the cover's
  for(let i = 0; i + 1 < blocks.length; i++){
    const a = blocks[i], b = blocks[i + 1];
    if(a.type === "h" && b.type === "h" && bare(a.text) && bare(a.text) === bare(b.text)) demote(a);
  }
  for(let i = 0; i < blocks.length; i++){
    const b = blocks[i];
    if(b.type !== "h") continue;
    let between = 0;
    for(let j = i + 1; j < blocks.length && between < 300; j++){
      const c = blocks[j];
      if(c.type === "h" && norm(c.text) === norm(b.text)){ b.type = "p"; delete b.level; break; }
      if(c.type !== "h") between += (c.text || "").length + (c.type === "table" || c.type === "img" ? 300 : 0);
    }
  }
}
