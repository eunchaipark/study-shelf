import { files, searchQuery } from "../core/state.js";
import { S } from "../core/storage.js";
import { DOC_EXT_RE } from "../import/convert.js";
import { mapOutsideCode, chapterChunks } from "../reader/chapters.js";
import { readInner } from "../reader/reader.js";
import { fileContentTs } from "../sync/merge.js";
import { renderAll } from "../ui/store.js";

/* ---------------- searching inside the books -------------------------
   Search only ever looked at titles, which is the one thing you already
   remember. "그 내용 어디 있었지" meant opening books one by one.

   Bodies live in IndexedDB, far too slow to re-read on every keystroke, so
   each one is cached against the timestamp of the body it came from and
   dropped the moment that book is edited. The scan itself is cancellable:
   a newer query abandons the one in flight rather than racing it to the
   render. */
export const contentCache = new Map();   // id -> { ts, text, lower }
export let contentHits = [];             // [{ file, chapterIdx, chapterTitle, snippet, at }]
export let contentSearchRun = 0;
export let contentSearchTimer = null;
export let contentSearchBusy = false;
export const CONTENT_HIT_LIMIT = 60;
// One search over a large shelf would otherwise leave every book's text
// resident for the rest of the session, so the cache has a budget. Past
// it, the books already held stay and the rest are read as needed. It
// used to evict the oldest instead, and a search walks the shelf in the
// same order every time, so on a big shelf each read pushed out exactly
// the book the next query wanted first: every keystroke re-read every book.
export const CONTENT_CACHE_CHARS = 12000000;   // text plus its lowercase copy
export let contentCacheChars = 0;
export function dropCachedContent(id){
  const hit = contentCache.get(id);
  if(!hit) return;
  contentCacheChars -= hit.text.length * 2;
  contentCache.delete(id);
}
export async function contentEntry(f){
  const ts = fileContentTs(f);
  const hit = contentCache.get(f.id);
  if(hit && hit.ts === ts) return hit;
  dropCachedContent(f.id);
  const text = (await S.getText("file-content:"+f.id)) || "";
  // two scans can miss the same book at once; the second must not count
  // it into the budget again
  const raced = contentCache.get(f.id);
  if(raced && raced.ts === ts) return raced;
  dropCachedContent(f.id);
  const entry = { ts, text, lower: null };
  if(contentCacheChars + text.length * 2 <= CONTENT_CACHE_CHARS){
    contentCache.set(f.id, entry);
    contentCacheChars += text.length * 2;
  }
  return entry;
}
export async function contentFor(f){ return (await contentEntry(f)).text; }
// lowercased once per body, not once per query
export function lowerOf(entry){
  if(entry.lower === null) entry.lower = searchText(entry.text).toLowerCase();
  return entry.lower;
}
// The text as it reads, which is what a search is for: tags gone (a
// converted document's tables are HTML), "\[" as "[", and "&#36;" as "$".
// Matched against the stored text, a hit inside a table showed tag soup,
// and "$5" or "<표 3>" could never be found at all.
// Only tags that really are markup are taken out — the ones tables and
// Word's text arrive in, each within one line — and never inside code:
// "i<n" in a loop, or "List<String>", used to swallow everything up to the
// next ">" in the book, and what lay between could not be found.
export const SEARCH_ENTITIES = { amp: "&", lt: "<", gt: ">", quot: "\"", nbsp: " " };
export const SEARCH_TAG_RE = /<\/?(?:table|thead|tbody|tfoot|tr|td|th|caption|colgroup|col|p|br|img|span|div|strong|b|em|i|u|s|del|ins|sup|sub|a|ul|ol|li|h[1-6]|hr|mark|small|blockquote)\b[^>\n]*>/gi;
export function searchText(t){
  return mapOutsideCode(String(t), (seg)=>{
    // an escaped "\<b\>" is text, so escapes are held aside while tags go
    const kept = [];
    return seg
      .replace(/\\([\\`*_{}\[\]()#+\-.!|<>~$])/g, (m, c)=> "\u0000" + (kept.push(c) - 1) + "\u0001")
      .replace(SEARCH_TAG_RE, " ")
      .replace(/\u0000(\d+)\u0001/g, (m, i)=> kept[+i])
      .replace(/&(#\d{1,7}|#x[0-9a-fA-F]{1,6}|amp|lt|gt|quot|nbsp);/g, (m, e)=>{
        if(e[0] !== "#") return SEARCH_ENTITIES[e];
        const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
        return n > 0 && n <= 0x10FFFF ? String.fromCodePoint(n) : m;
      })
      .replace(/[ \t]{2,}/g, " ");
  });
}
export function plainish(t){
  return t
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/[*_`>|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
// A converted document's "*", ">" and "|" are its own characters, not
// markup (its markup is only headings, "- " items, bold lines and
// pictures), so they stay in its snippets: "<표 3.1-11>", "합계*".
export function docPlainish(t){
  return t
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/^\s*-\s+/gm, "")
    .replace(/\*\*/g, "")
    .replace(/\s+/g, " ")
    .trim();
}
/* The words around what was found, from the start of its paragraph or else
   of a word. SEAM holds the place of the word itself while its surroundings
   are tidied, so a space stays between them only where the book has one. */
const SEAM = "\u0001";
export function makeSnippet(text, at, len, clean){
  clean = clean || plainish;
  const para = text.lastIndexOf("\n\n", at);
  let start = para < 0 ? 0 : para + 2;
  const cut = at - start > 45;
  if(cut){
    start = at - 45;
    start += text.slice(start, at).search(/\s/) + 1;
  }
  const end = Math.min(text.length, at + len + 70);
  return {
    lead: (cut ? "…" : "") + clean(text.slice(start, at) + SEAM).replace(SEAM, ""),
    hit: text.slice(at, at + len),
    tail: clean(SEAM + text.slice(at + len, end)).replace(SEAM, "") + (end < text.length ? "…" : ""),
  };
}
export async function runContentSearch(q){
  const run = ++contentSearchRun;
  const needle = q.toLowerCase();
  contentSearchBusy = true;
  const out = [];
  for(const f of files){
    const entry = await contentEntry(f);
    if(run !== contentSearchRun) return;    // superseded by a newer query
    if(!lowerOf(entry).includes(needle)) continue;
    const chunks = chapterChunks(entry.text, f.title);
    for(let ci = 0; ci < chunks.length && out.length < CONTENT_HIT_LIMIT; ci++){
      const plain = searchText(chunks[ci].text);
      const at = plain.toLowerCase().indexOf(needle);
      if(at === -1) continue;
      out.push({
        file: f, chapterIdx: ci, chapterTitle: chunks[ci].title,
        snippet: makeSnippet(plain, at, needle.length, DOC_EXT_RE.test(f.name || "") ? docPlainish : plainish),
      });
    }
    if(out.length >= CONTENT_HIT_LIMIT) break;
  }
  if(run !== contentSearchRun) return;
  contentHits = out;
  contentSearchBusy = false;
  // the rail's result count includes these, so it is redrawn too
  renderAll();
}
export function scheduleContentSearch(){
  clearTimeout(contentSearchTimer);
  const q = searchQuery.trim();
  if(!q){
    contentSearchRun++;               // cancel anything in flight
    contentHits = [];
    contentSearchBusy = false;
    return;
  }
  contentSearchBusy = true;
  contentSearchTimer = setTimeout(()=> runContentSearch(q), 220);
}
/* Carried into the reader so the word can be marked and scrolled to,
   rather than dropping the reader at the top of a chapter and leaving the
   finding to be done twice. */
export let pendingSearchTerm = null;
export function highlightInChapter(term){
  if(!term) return null;
  const needle = term.toLowerCase();
  const walker = document.createTreeWalker(readInner, NodeFilter.SHOW_TEXT, {
    acceptNode(n){
      if(!n.nodeValue || n.nodeValue.toLowerCase().indexOf(needle) === -1) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    }
  });
  const nodes = [];
  let n;
  while((n = walker.nextNode())) nodes.push(n);
  let first = null;
  for(const node of nodes){
    const text = node.nodeValue, lower = text.toLowerCase();
    const frag = document.createDocumentFragment();
    let i = 0, at;
    while((at = lower.indexOf(needle, i)) !== -1){
      if(at > i) frag.appendChild(document.createTextNode(text.slice(i, at)));
      const mark = document.createElement("mark");
      mark.className = "search-hit";
      mark.textContent = text.slice(at, at + needle.length);
      frag.appendChild(mark);
      if(!first) first = mark;
      i = at + needle.length;
    }
    if(i < text.length) frag.appendChild(document.createTextNode(text.slice(i)));
    node.parentNode.replaceChild(frag, node);
  }
  return first;
}

// Other modules read these directly and change them through here.
export function setPendingSearchTerm(v){ return (pendingSearchTerm = v); }
