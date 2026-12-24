import { pictureFor } from "../core/pictures.js";
import { cleanTitle, escapeHtml } from "../core/text.js";
import { tr } from "../lang/index.js";
import { attachedWords, covered } from "./attached.js";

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
function extractMath(md){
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
function injectMath(html, store){
  return html.replace(/@@MATH(\d+)@@/g, (m, i)=>{
    const entry = store[Number(i)];
    if(!entry) return m;
    // KaTeX didn't arrive: the formula as it was typed
    if(typeof katex === "undefined"){ const d = entry.display ? "$$" : "$"; return escapeHtml(d + entry.expr + d); }
    try{ return katex.renderToString(entry.expr, {throwOnError:false, displayMode:entry.display}); }
    catch(e){ return m; }
  });
}
// In a block of html the standard leaves every mark as it is. A word with letters
// written onto it is meant to be bold there too: "<summary>**핵심**은".
function wordsInHtml(html){
  const all = covered(html);
  let out = "", done = 0;
  for(const pair of all.matchAll(/(\*\*?)[^\s*](?:[^*\n]*[^\s*])?\1/g)){
    const at = pair.index, end = at + pair[0].length, m = /^[\p{L}\p{N}]/u.test(all.slice(end, end + 2)) && attachedWords(all.slice(at), all.charAt(at - 1));
    if(!m || m.length !== end - at) continue;
    const tag = m.n > 1 ? "strong" : "em";
    out += html.slice(done, at) + `<${tag}>` + marked.parseInline(html.slice(at + m.n, end - m.n)) + `</${tag}>`;
    done = end;
  }
  return out + html.slice(done);
}
// The parser, with what it is told as soon as it is there: see attached.js.
let told = false;
function parser(){
  if(!told) marked.use({ renderer: { html: (html, block)=> block ? wordsInHtml(html) : false }, tokenizer: { emStrong(src, all){      // all: what src is the rest of, covered
    const at = all.length - src.length, m = attachedWords(all.slice(at), all.charAt(at - 1));
    if(!m) return false;
    const raw = src.slice(0, m.length), text = raw.slice(m.n, -m.n);
    return { type: m.n > 1 ? "strong" : "em", raw, text, tokens: this.lexer.inlineTokens(text) };
  } } });
  told = true;
  return marked;
}
// Rewrites <img src="relative-name.png"> to the matching data: URL from an
// uploaded-alongside-the-md asset map; remote/data URLs pass through untouched.
function applyLocalImages(html, assetMap){
  if(!assetMap || !Object.keys(assetMap).length) return html;
  return html.replace(/(<img\b[^>]*\bsrc=")([^"]+)(")/gi, (m, pre, src, post)=>{
    const asset = /^(https?:|data:)/i.test(src) ? null : pictureFor(assetMap, src);
    return asset ? (pre + asset + post) : m;
  });
}
// Splitting is shared with body search, which needs exactly the same
// chapter boundaries as the reader in order to say which chapter a hit
// is in. own: the book has no name for it, and title is one the app made
// up, in the language of the screens (see headingOf).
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
      if(intro) chunks.push({title:tr("chapter.intro"), own:true, text:intro});
    }
    for(let i=0;i<headIdx.length;i++){
      const start = headIdx[i];
      const end = i+1<headIdx.length ? headIdx[i+1] : lines.length;
      const text = lines.slice(start,end).join("\n");
      const m = lines[start].match(/^#{1,2}\s+(.*)/), title = m && cleanTitle(m[1]);
      chunks.push({title: title || tr("chapter.n", { n: i + 1 }), own: !title, text});
    }
  } else {
    chunks.push({title: fallbackTitle, text: md});
  }
  return chunks;
}
// What the book itself calls a chapter, "" where it doesn't: the name to go by
// in what is kept, and for what the book says of it.
export const headingOf = (c)=> c.own ? "" : c.title;
// Tables come out of the markdown renderer bare; give each one its own
// horizontal scroll box so a wide one scrolls in place instead of
// displacing the column around it.
function wrapWideTables(root){
  root.querySelectorAll("table").forEach(t=>{
    const box = document.createElement("div");
    box.className = "table-scroll";
    t.replaceWith(box);
    box.append(t);
  });
}
export function renderChapterHtml(text, assetMap){
  const {text: safeText, store} = extractMath(text);
  let html = parser().parse(safeText);
  html = injectMath(html, store);
  html = applyLocalImages(html, assetMap);
  const clean = DOMPurify.sanitize(html);
  // Code colouring ran on the live page at every render, so each return
  // to a chapter coloured its code again — and a block with no language
  // named means trying every language. Done here it happens once, and the
  // result is part of what gets cached. Its output is built from the
  // block's text and escaped, so it stays as safe as what went in.
  if(!/<(pre|table|style|form)\b|position/i.test(clean)) return clean;
  const tpl = document.createElement("template");
  tpl.innerHTML = clean;
  wrapWideTables(tpl.content);
  // What a book is written in stays the book's: a style sheet in it would dress
  // the whole app, and a form take the window somewhere else. Something is
  // left where each was: what is written on a chapter goes by its blocks.
  tpl.content.querySelectorAll("style").forEach(el=> el.replaceChildren());
  tpl.content.querySelectorAll("form").forEach(el=>{ const box = document.createElement("div"); box.append(...el.childNodes); el.replaceWith(box); });
  // nothing lies over the text, or hangs in the window (see .read-scroll too)
  tpl.content.querySelectorAll('[style*="position" i]').forEach(el=>{ if(/fixed|absolute/.test(el.style.position)) el.style.position = ""; });
  tpl.content.querySelectorAll("pre code").forEach(block=>{ try{ hljs.highlightElement(block); }catch(e){} });
  return tpl.innerHTML;
}
// A chapter's text taken apart the way it is drawn, block by block, and which
// line of it each line of that came from: a formula over several is one there.
export function chapterTokens(text){
  const { text: safe, store } = extractMath(text), lines = [];
  let more = 0;
  safe.split("\n").forEach((l, i)=>{
    lines.push(i + more);
    for(const m of l.matchAll(/@@MATH(\d+)@@/g)) if(store[m[1]]) more += store[m[1]].expr.split("\n").length - 1;
  });
  return { tokens: new (parser().Lexer)().blockTokens(safe.replace(/\r\n?/g, "\n"), []), lines };
}
// The same text for finding words in, with nothing in it to look at: a
// formula is there as the one thing it is (see reader/find.js).
export function chapterWords(text){
  return parser().parse(extractMath(text).text).replace(/@@MATH\d+@@/g, '<span class="katex"></span>');
}
// Each chapter's HTML is made the first time it is asked for: opening a
// long book used to parse every chapter before the first could show.
export function splitChapters(md, fallbackTitle, assetMap){
  return chapterChunks(md, fallbackTitle).map(c=>{
    let html = null;
    return { title: c.title, own: c.own, text: c.text, get html(){ if(html === null) html = renderChapterHtml(c.text, assetMap); return html; } };
  });
}
