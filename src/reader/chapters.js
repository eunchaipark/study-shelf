import { cleanTitle } from "../core/text.js";
import { wrapWideTables } from "./reader.js";

/* ---------------- markdown -> chapters ---------------- */
// LaTeX math ($...$ inline, $$...$$ block) is pulled out into placeholders
// before marked sees the text — otherwise marked would mangle underscores/
// asterisks inside expressions as bold/italic — then KaTeX-rendered back in
// after parsing. Placeholders use characters marked won't touch.
// Runs fn over the parts of the text that are not code: fenced blocks and
// code spans are handed back untouched, so a `$HOME` in a shell snippet
// is not a formula and Python's 2**3 is not bold.
export function mapOutsideCode(md, fn){
  const segments = md.split(/(```[\s\S]*?```|~~~[\s\S]*?~~~|`[^`\n]*`)/g);
  return segments.map((seg, i)=> (i % 2 === 1) ? seg : fn(seg)).join("");
}
export function extractMath(md){
  const store = [];
  const text = mapOutsideCode(md, (seg)=>{
    let out = seg.replace(/\$\$([\s\S]+?)\$\$/g, (m, expr)=>{
      store.push({expr, display:true});
      return "@@MATH"+(store.length-1)+"@@";
    });
    // an inline formula hugs its dollars ($x$, not $ x $) and is not
    // followed by a digit — so "$5 and $10" stays a sentence about money
    out = out.replace(/\$(?!\s)([^\$\n]*?[^\s\$])\$(?!\d)/g, (m, expr)=>{
      store.push({expr, display:false});
      return "@@MATH"+(store.length-1)+"@@";
    });
    return out;
  });
  return {text, store};
}
export function injectMath(html, store){
  if(!store.length || typeof katex === "undefined") return html;
  return html.replace(/@@MATH(\d+)@@/g, (m, i)=>{
    const entry = store[Number(i)];
    if(!entry) return m;
    try{ return katex.renderToString(entry.expr, {throwOnError:false, displayMode:entry.display}); }
    catch(e){ return m; }
  });
}
// CommonMark's emphasis rules (which marked correctly implements) refuse
// to close **bold**/*italic* when the character right before the closing
// delimiter is punctuation and the character right after is a letter/digit
// with no space in between — e.g. "**모델(Model)**과" never becomes <strong>,
// because ")" then "과" trips the rule. That combination is extremely
// common in Korean, where grammatical particles attach directly to the
// preceding word with no space, so it silently breaks bold/italic constantly
// in Korean notes. Pre-convert just that pattern to literal <strong>/<em>
// before marked ever sees it; normal usage (followed by space/punctuation/
// end-of-line) already works fine and is left to marked as-is. Code spans
// and fenced code blocks are skipped so `**` used as an operator (e.g.
// Python's 2**3) is never touched.
export function fixAttachedEmphasis(md){
  return mapOutsideCode(md, (seg)=>{
    let out = seg.replace(/\*\*([^\*\n]+?)\*\*(?=[\p{L}\p{N}])/gu, (m, inner)=>
      "<strong>"+marked.parseInline(inner)+"</strong>");
    out = out.replace(/(^|[^*])\*([^\*\n]+?)\*(?=[\p{L}\p{N}])/gu, (m, before, inner)=>
      before+"<em>"+marked.parseInline(inner)+"</em>");
    return out;
  });
}
// Rewrites <img src="relative-name.png"> to the matching data: URL from an
// uploaded-alongside-the-md asset map; remote/data URLs pass through untouched.
export function applyLocalImages(html, assetMap){
  if(!assetMap || !Object.keys(assetMap).length) return html;
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (m, pre, src, post)=>{
    if(/^(https?:|data:)/i.test(src)) return m;
    let name = src;
    try{ name = decodeURIComponent(src); }catch(e){}
    const asset = assetMap[src] || assetMap[name] || assetMap[name.split("/").pop()];
    return asset ? (pre + asset + post) : m;
  });
}
// Splitting is shared with body search, which needs exactly the same
// chapter boundaries as the reader in order to say which chapter a hit
// is in.
export function chapterChunks(md, fallbackTitle){
  const lines = md.split("\n");
  const headIdx = [];
  // A "# install" inside a shell snippet used to start a new chapter,
  // cutting the code block in two with a broken fence on either side.
  let fence = null;   // the fence that is open: its character and length
  lines.forEach((line,i)=>{
    const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if(m){
      if(!fence) fence = m[1];
      else if(m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
      return;
    }
    if(!fence && /^#{1,2}\s+\S/.test(line)) headIdx.push(i);
  });
  const chunks = [];
  if(headIdx.length >= 2){
    if(headIdx[0] > 0){
      const intro = lines.slice(0, headIdx[0]).join("\n").trim();
      if(intro) chunks.push({title:"들어가며", text:intro});
    }
    for(let i=0;i<headIdx.length;i++){
      const start = headIdx[i];
      const end = i+1<headIdx.length ? headIdx[i+1] : lines.length;
      const text = lines.slice(start,end).join("\n");
      const m = lines[start].match(/^#{1,2}\s+(.*)/);
      chunks.push({title: m ? (cleanTitle(m[1]) || "챕터 "+(i+1)) : "챕터 "+(i+1), text});
    }
  } else {
    chunks.push({title: fallbackTitle, text: md});
  }
  return chunks;
}
export function renderChapterHtml(text, assetMap){
  const {text: mathSafeText, store} = extractMath(text);
  const safeText = fixAttachedEmphasis(mathSafeText);
  let html = marked.parse(safeText);
  html = injectMath(html, store);
  html = applyLocalImages(html, assetMap);
  const clean = DOMPurify.sanitize(html);
  // Code colouring ran on the live page at every render, so each return
  // to a chapter coloured its code again — and a block with no language
  // named means trying every language. Done here it happens once, and the
  // result is part of what gets cached. Its output is built from the
  // block's text and escaped, so it stays as safe as what went in.
  if(!/<(pre|table)\b/i.test(clean)) return clean;
  const tpl = document.createElement("template");
  tpl.innerHTML = clean;
  wrapWideTables(tpl.content);
  tpl.content.querySelectorAll("pre code").forEach(block=>{ try{ hljs.highlightElement(block); }catch(e){} });
  return tpl.innerHTML;
}
// Each chapter's HTML is made the first time it is asked for: opening a
// long book used to parse every chapter before the first could show.
export function splitChapters(md, fallbackTitle, assetMap){
  return chapterChunks(md, fallbackTitle).map(c=>{
    let html = null;
    return { title: c.title, len: c.text.length, get html(){ if(html === null) html = renderChapterHtml(c.text, assetMap); return html; } };
  });
}
