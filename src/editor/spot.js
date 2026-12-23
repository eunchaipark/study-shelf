/* ---------------- the same line, written and read ----------------
   The editor opens on the line the book was being read at, and its preview
   keeps the line being written in sight. For both, the text is taken apart
   the way the page was made from it: which of its lines made which element. */
import { bookmarkBlock } from "../reader/bookmarks.js";
import { chapterChunks, chapterTokens, renderChapterHtml } from "../reader/chapters.js";
import { readerBlocks } from "../reader/highlights.js";
import { readingLine } from "../reader/place.js";
import { savedChapter, savedPlace } from "../reader/progress.js";
import { activeChapters, activeFile, chapterIdx, pageDrawn, readInner } from "../reader/reader.js";
import { still } from "../ui/motion.js";

const MAKES = { heading: /^H\d$/, paragraph: /^P$/, text: /^P$/, code: /^PRE$/, list: /^[OU]L$/, table: /^(DIV|TABLE)$/, blockquote: /^BLOCKQUOTE$/, hr: /^HR$/ };
const ALONE = /^(area|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/i;
const breaks = (t)=> t.split("\n").length - 1;
// html in the text: how many elements it makes, and how many it leaves open
function madeBy(html){
  const page = document.createElement("template");
  page.innerHTML = DOMPurify.sanitize(html);
  let open = 0;
  for(const m of html.matchAll(/<(\/?)([a-z][\w-]*)([^<>]*)>/gi)) if(!ALONE.test(m[2]) && !m[3].endsWith("/")) open += m[1] ? -1 : 1;
  return { n: page.content.childElementCount, open };
}
/* [{ el, end, from, to }], in the order of the text: its lines from..to made
   el, down to where end begins. An item of a list and a row of a table are
   pieces of their own. rows: how many lines of code, the first of them at
   from + fence. */
function pieces(text, root){
  const { tokens, lines } = chapterTokens(text), all = breaks(text) + 1, out = [];
  const add = (el, from, to, more)=> out.push({ el, end: null, from: lines[from] ?? all, to: lines[to] ?? all, ...more });
  (function pair(tokens, els, at){
    let i = 0, box = null, open = 0;       // box: begun by html further up, and all of this is in it
    for(const t of tokens){
      const from = at, to = from + breaks(t.raw.trimEnd()) + 1, tag = MAKES[t.type];
      at += breaks(t.raw);
      if(t.type === "html" || box){
        const made = t.type === "html" ? madeBy(t.raw) : { n: 0, open: 0 };
        if(box) box.to = lines[to] ?? all;
        else if(made.n && els[i + made.n - 1]){ i += made.n; add(els[i - 1], from, to); box = out[out.length - 1]; }
        open += made.open;
        if(open <= 0){ box = null; open = 0; }
        continue;
      }
      // the parser may have put something more in between, never much
      let j = i;
      while(tag && j < i + 4 && els[j] && !tag.test(els[j].tagName)) j++;
      const el = tag && j < i + 4 && els[j];
      if(!el) continue;
      i = j + 1;
      if(t.type === "blockquote") pair(t.tokens, [...el.children], from);
      else if(t.type === "table") el.querySelectorAll("tr").forEach((tr, k)=> add(tr, from + (k && k + 1), from + k + (k ? 2 : 1)));
      else if(t.type === "code") add(el.querySelector("code") || el, from, to, { rows: breaks(t.text) + 1, fence: /^ {0,3}(`{3}|~{3})/.test(t.raw) ? 1 : 0 });
      else if(t.type !== "list") add(el, from, to, { head: t.type === "heading" });
      else {
        let line = from;
        t.items.forEach((it, k)=>{
          const li = el.children[k], mine = out.length;
          if(li){
            add(li, line, line + breaks(it.raw.trimEnd()) + 1);
            pair(it.tokens, [...li.children], line);
            // what is in it by itself: nothing, or the words before that
            const own = out[mine], next = out[mine + 1];
            if(next && next.from <= own.from) out.splice(mine, 1);
            else if(next){ own.end = next.el; own.to = next.from; }
          }
          line += breaks(it.raw);
        });
      }
    }
  })(tokens, readerBlocks(root), 0);
  return out;
}
const topOf = (p)=> p.el.getBoundingClientRect().top;
const bottomOf = (p)=> p.end ? p.end.getBoundingClientRect().top : p.el.getBoundingClientRect().bottom;

// Where in its text a book is being read: on the page, if it is there to be
// seen, or as its record has it.
export function readAt(f, text){
  const p = f.progress || {}, seen = pageDrawn() && activeFile === f;
  const chapters = chapterChunks(text, f.title), n = seen ? Math.min(chapterIdx, chapters.length - 1) : savedChapter(p, chapters).ch, src = chapters[n].text;
  let start = 0;
  chapters.slice(0, n + 1).forEach((c, i)=>{ start = text.indexOf(c.text, i && start + chapters[i - 1].text.length); });
  if(typeof marked === "undefined") return start;
  let all, piece, part;
  if(seen && activeChapters[n] && activeChapters[n].text === src){
    const y = readingLine();
    all = pieces(src, readInner);
    piece = all.find(x=> bottomOf(x) > y) || all[all.length - 1];
    if(piece) part = (y - topOf(piece)) / Math.max(1, bottomOf(piece) - topOf(piece));
  } else {
    const page = document.createElement("template"), place = savedPlace(p);
    page.innerHTML = renderChapterHtml(src);
    all = pieces(src, page.content);
    const blocks = readerBlocks(page.content), on = place && blocks[bookmarkBlock(place, blocks)];
    if(on) all = all.filter(x=> on.contains(x.el));
    // as many lines down as it was of the way
    let left = (on ? place.o : p.frac || 0) * all.reduce((n, x)=> n + x.to - x.from, 0);
    piece = all.find(x=> (left -= x.to - x.from) < 0) || all[all.length - 1];
    if(piece) part = 1 + left / (piece.to - piece.from);
  }
  if(!piece) return start;
  const lines = src.split("\n"), before = (line)=> start + lines.slice(0, line).reduce((n, l)=> n + l.length + 1, 0);
  part = Math.max(0, Math.min(1, part));
  if(piece.rows) return before(piece.from + piece.fence + Math.min(piece.rows - 1, Math.floor(part * piece.rows)));
  if(piece.head) return before(piece.from) + lines[piece.from].length;       // what is put in there comes under it
  // the start of the line or, in one that fills several on the screen, a word a little before
  const words = lines.slice(piece.from, piece.to).join("\n"), far = Math.floor(part * words.length);
  return before(piece.from) + Math.max(words.lastIndexOf("\n", far - 1) + 1, words.lastIndexOf(" ", far - 40) + 1, 0);
}

// The line being written, brought into sight in the preview: pane, and its
// parts by chapter (see editor.js).
export function showWritten(pane, parts, text, caret, glide){
  let part = parts[0], from = 0, next = 0;
  for(const p of parts){
    const at = text.indexOf(p.text, next);
    if(at > caret) break;
    part = p; from = at; next = at + p.text.length;
  }
  if(!part) return;
  const line = breaks(text.slice(from, caret)), on = pieces(part.text, part.el).filter(p=> p.from <= line).pop();
  if(!on) return;
  const lines = part.text.split("\n"), long = (a, b)=> lines.slice(a, b).join("\n").length;
  const part01 = on.rows ? (line - on.from - on.fence + .5) / on.rows : (long(on.from, line) + caret - text.lastIndexOf("\n", caret - 1)) / Math.max(1, long(on.from, on.to));
  const top = topOf(on), v = pane.getBoundingClientRect(), y = top + (bottomOf(on) - top) * Math.max(0, Math.min(1, part01)) - v.top;
  if(y < 48 || y > v.height - 48) pane.scrollTo({ top: pane.scrollTop + y - v.height / 2, behavior: glide && !still() ? "smooth" : "instant" });
}
