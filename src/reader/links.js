/* ---------------- links in a book ----------------
   "#…" is a place in the same text: an entry in its own list of contents, a
   note. Left to the browser it changed the address, which the app takes for
   the back button, and the reader was out on the shelf. A link to the web
   opens beside the book, not in its place. */
import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";
import { blockSnippet } from "./bookmarks.js";
import { readerBlocks } from "./highlights.js";
import { closeImageZoom } from "./image-zoom.js";
import { goToPlace, offerWayBack } from "./jump.js";
import { goTo } from "./place.js";
import { saveSoon } from "./progress.js";
import { activeChapters, activeFile, readInner } from "./reader.js";

// Every program makes its own link names out of a heading — spaces to dashes,
// this or that sign left out. The letters and digits are the same in all.
export const headKey = (s)=> String(s || "").normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, "");
export const HEADS = "h1, h2, h3, h4, h5, h6";
function named(root, name){
  return Array.from(root.querySelectorAll("[id], [name]")).find(el=> el.id === name || el.getAttribute("name") === name)
    || Array.from(root.querySelectorAll(HEADS)).find(h=> headKey(h.textContent) === headKey(name));
}
// { ch, b, o, t } for a name that isn't in the chapter on the page
function placeOf(name){
  const ch = activeChapters.findIndex(c=> !c.own && headKey(c.title) === headKey(name));
  if(ch >= 0) return { ch, b: 0, o: 0, t: "" };
  // a second heading of the same words is called "…-1", a third "…-2"
  const again = /^(.+)-(\d+)$/.exec(name), base = again && headKey(again[1]);
  let left = again ? Number(again[2]) : 0;
  for(let i = 0; i < activeChapters.length; i++){
    const page = document.createElement("template");
    page.innerHTML = activeChapters[i].html;
    let el = named(page.content, name);
    if(!el && base) el = Array.from(page.content.querySelectorAll(HEADS)).find(h=> headKey(h.textContent) === base && left-- === 0);
    if(!el) continue;
    while(el.parentNode !== page.content) el = el.parentNode;
    return { ch: i, b: Math.max(0, readerBlocks(page.content).indexOf(el)), o: 0, t: blockSnippet(el) };
  }
  return null;
}
function follow(name){
  const here = named(readInner, name), said = tr("link.followed");
  if(here){
    let block = here;
    while(block.parentNode && block.parentNode !== readInner) block = block.parentNode;
    const r = block.getBoundingClientRect(), o = r.height ? (here.getBoundingClientRect().top - r.top) / r.height : 0;
    offerWayBack(()=>{ goTo(block, o); saveSoon(); }, said);
    return;
  }
  const to = placeOf(name);
  if(to) offerWayBack(()=> goToPlace(to), said);
  else toast(tr("link.nowhere"));
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initLinks(){
  document.addEventListener("click", (e)=>{
    // also one in a drawing, or a part of a picture
    const a = e.target.closest && e.target.closest(".read-inner :is(a, area)");
    const to = a && (a.getAttribute("href") || a.getAttribute("xlink:href"));
    if(!to) return;
    if(/^(https?:)?\/\//i.test(to)){ a.setAttribute("target", "_blank"); a.setAttribute("rel", "noopener noreferrer"); return; }
    if(/^[a-z][a-z0-9+.-]*:/i.test(to)) return;        // mail, a telephone
    e.preventDefault();
    if(to[0] !== "#"){ toast(tr("link.file")); return; }
    let name = to.slice(1);
    try{ name = decodeURIComponent(name); }catch(err){}
    const preview = a.closest("#editorPreviewPane");
    if(preview){ const el = named(preview, name); if(el) el.scrollIntoView({ block: "start" }); return; }
    closeImageZoom();
    if(name && activeFile) follow(name);
  });
}
