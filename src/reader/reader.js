import { stayAwake } from "../app/awake.js";
import { syncBackGuard } from "../app/back.js";
import { isTabletUp, readerScreenVisible } from "../app/screens.js";
import { resolvedUi } from "../app/theme.js";
import { $ } from "../core/dom.js";
import { files, readLine, readLineByScreen } from "../core/state.js";
import { S } from "../core/storage.js";
import { escapeHtml } from "../core/text.js";
import { dropInk, loadInk, penMode, setInkStrokes } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { setPendingSearchTerm, pendingSearchTerm, highlightInChapter } from "../library/search.js";
import { showBars } from "./bars.js";
import { bookmarkBlock, refreshBookmarkUI } from "./bookmarks.js";
import { splitChapters } from "./chapters.js";
import { openDrawer, closeDrawer, tocStartsOpen } from "./contents-panel.js";
import { clearFlow, goInFlow, leaveFlow } from "./flow.js";
import { closeHlBar, forgetHighlights, highlightPlace, loadHighlights, readerBlocks } from "./highlights.js";
import { hintWide } from "./image-zoom.js";
import { offerWayBack } from "./jump.js";
import { flowing, paging, readMode } from "./mode.js";
import { landOnPage, playTurn } from "./pages.js";
import { goTo, goToFrac, measureInset, noteHold, scrollPane } from "./place.js";
import { savedPlace, saveProgress, updateProgress } from "./progress.js";
import { noteTab } from "./tabs.js";
import { READ_SIZE_MIN, READ_SIZE_MAX, applyFont, applyReadStyle, applyTheme } from "./type.js";
import { fileContentTs } from "../sync/merge.js";
import { bodyMissing } from "../sync/payloads.js";
import { still } from "../ui/motion.js";
import { notify } from "../ui/store.js";

/* ---------------- reader state ---------------- */
export let readerScreen;
export let libraryScreen;
export let readScroll;
export let readInner;     // the open chapter's text: #readInner, or its own sheet in 이어서
export let ribbonFill;
export let progressPct;
export let drawer;
export let activeFile = null;
export let activeChapters = [];
export let chapterIdx = 0;
export let fontSize = 18;
export let theme = "light";
// Bumped whenever a shelf/reader transition starts, so a leave that is
// still fading cannot hide a book the user has already opened again.
export let screenMotionToken = 0;
export function playScreenMotion(cls){
  readerScreen.classList.remove("screen-enter", "screen-leave");
  void readerScreen.offsetWidth;
  readerScreen.classList.add(cls);
}
export function afterScreenMotion(token, fn){
  const done = (e)=>{
    if(e && e.target !== readerScreen) return;
    readerScreen.removeEventListener("animationend", done);
    if(token !== screenMotionToken) return;
    screenMotionToken++;
    fn();
  };
  readerScreen.addEventListener("animationend", done);
  setTimeout(done, 520);
}
// Type size and line spacing follow the screen, not the book alone.
// A phone at 10px and a tablet at 18px are different choices. Reading
// position and the theme still travel with the book.
export const SCREEN_CLASSES = ["phone", "tablet", "desk"];
export const FONT_DEFAULT = 18;
export const LINE_CHOICES = [1.55, 1.85, 2.2];
export function screenClass(){
  const w = window.innerWidth;
  if(w < 720) return "phone";
  if(w < 1280) return "tablet";
  return "desk";
}
export function validFont(n){
  n = Number(n);
  if(!Number.isFinite(n)) return null;
  n = Math.round(n);
  if(n < READ_SIZE_MIN || n > READ_SIZE_MAX) return null;
  return n;
}
export function fontMap(p){
  const out = {};
  const src = p && p.fontByScreen;
  if(!src || typeof src !== "object") return out;
  for(const k of SCREEN_CLASSES){
    const n = validFont(src[k]);
    if(n != null) out[k] = n;
  }
  return out;
}
export function mergeFontMaps(localP, cloudP, cloudNewer){
  return mergeKeyed(fontMap(localP), fontMap(cloudP), cloudNewer);
}
export function mergeKeyed(localMap, cloudMap, cloudNewer){
  return cloudNewer ? Object.assign({}, localMap, cloudMap) : Object.assign({}, cloudMap, localMap);
}
export function lineMap(src){
  const out = {};
  if(!src || typeof src !== "object") return out;
  for(const k of SCREEN_CLASSES){
    const n = Number(src[k]);
    if(LINE_CHOICES.includes(n)) out[k] = n;
  }
  return out;
}
// The size saved before screens were split belongs to the screen the book
// is opened on. The others start at the default, so a phone's 10px does
// not become the tablet's size.
export function claimFontForScreen(p){
  if(!p || Object.keys(fontMap(p)).length) return;
  const shared = validFont(p.fontSize);
  if(shared == null) return;
  p.fontByScreen = { [screenClass()]: shared };
}
export function fontFor(p, cls){
  cls = cls || screenClass();
  const map = fontMap(p);
  if(map[cls] != null) return map[cls];
  if(Object.keys(map).length) return FONT_DEFAULT;
  return validFont(p && p.fontSize) || FONT_DEFAULT;
}
export function lineFor(cls){
  cls = cls || screenClass();
  if(readLineByScreen[cls] != null) return readLineByScreen[cls];
  if(Object.keys(readLineByScreen).length) return 1.85;
  const shared = Number(readLine);
  return LINE_CHOICES.includes(shared) ? shared : 1.85;
}
export let fontScreen = screenClass();
// The last few books opened, as they were split into chapters: going back and
// forth between two of them doesn't start over each time. Good for as long as
// the text and the title are what they were.
const atHand = new Map();
async function chaptersOf(f){
  const ts = fileContentTs(f), had = atHand.get(f.id);
  if(had && ts > 0 && had.ts === ts && had.title === f.title){ atHand.delete(f.id); atHand.set(f.id, had); return had.chapters; }
  const text = await S.getText("file-content:"+f.id);
  if(text == null) return null;
  const chapters = splitChapters(text, f.title, await S.getJSON("assets:"+f.id, null));
  atHand.delete(f.id);
  // read while a save or a sync was replacing it: used, but not kept
  if(fileContentTs(f) === ts) atHand.set(f.id, { ts, title: f.title, chapters });
  if(atHand.size > 4) atHand.delete(atHand.keys().next().value);
  return chapters;
}
let openSeq = 0;
// true once it is open
export async function openBook(id, targetChapter, mark){
  const f = files.find(x=>x.id===id);
  if(!f) return false;
  // The word being looked for belongs to this opening. Another book can be
  // asked for while this one is read from storage, and then only the last
  // one asked for opens.
  const seq = ++openSeq, term = pendingSearchTerm;
  const chapters = await chaptersOf(f);
  if(seq !== openSeq) return true;     // another one is on its way
  if(!chapters){ setPendingSearchTerm(null); bodyMissing(f); return false; }
  // the book this one takes the place of keeps its own, to the line
  if(activeFile && readerScreenVisible()){ clearTimeout(readScroll._t); saveProgress(); }
  closeHlBar();
  clearFlow();        // its marks are read afresh, even if it is the same book
  activeFile = f;
  activeChapters = chapters;
  setPendingSearchTerm(term);
  noteTab(id);
  if(!f.progress) f.progress = {};
  claimFontForScreen(f.progress);
  fontScreen = screenClass();
  fontSize = fontFor(f.progress);
  theme = (f.progress && f.progress.theme) || (resolvedUi() === "dark" ? "night" : "light");
  applyFont(); applyTheme(); applyReadStyle();

  notify();

  const fromShelf = readerScreen.classList.contains("hidden");
  const motionToken = ++screenMotionToken;
  readerScreen.classList.remove("hidden", "screen-enter", "screen-leave");
  showBars(true);
  setPenMode(false);
  syncBackGuard();
  // tablet+: the TOC is a side panel, not an overlay, and opens by itself
  // where it fits (see tocStartsOpen); phones keep the drawer closed until
  // the user taps the toc button. Between two open books it stays as it is.
  if(fromShelf || !isTabletUp()){ if(isTabletUp() && tocStartsOpen()) openDrawer(); else closeDrawer(); }
  const prog = f.progress || {};
  let frac = typeof prog.frac === "number" ? prog.frac : 0;
  // records written before the position was stored still carry the overall
  // percentage, which the chapter position can be recovered from — only
  // those: a real frac of 0 (the top of the chapter) was being replaced by
  // a guess, landing a chapter that fits one screen at its end
  if(typeof prog.frac !== "number" && typeof prog.pct === "number" && activeChapters.length){
    const derived = prog.pct * activeChapters.length - (prog.chapterIdx || 0);
    if(derived > 0 && derived < 1) frac = derived;
  }
  // opening a book is not a page turn, so it is not announced as one
  if(typeof targetChapter === "number") renderChapter(targetChapter, { mark, announce: false });
  else renderChapter(prog.chapterIdx || 0, { frac, at: savedPlace(prog), announce: false });
  // the arrow keys and Space scroll the page without its being clicked first
  readScroll.focus({ preventScroll: true });
  stayAwake();
  // the shelf stays underneath for the rise, then drops out of the tree
  if(fromShelf && !still()){
    playScreenMotion("screen-enter");
    afterScreenMotion(motionToken, ()=>{
      // The rise only has to sit above the shelf while it is moving. Left
      // on, that layer stays under the dimming scrim, and on a phone the
      // type-size controls come up blurred and untappable.
      readerScreen.classList.remove("screen-enter");
      if(!readerScreen.classList.contains("hidden")) libraryScreen.classList.add("hidden");
    });
  } else {
    libraryScreen.classList.add("hidden");
  }
  return true;
}
// A chapter that is nothing but its book's (or part's) title — what
// "# 제목" followed straight by "## 1장" makes — was a page with one line
// at the top and nothing under it. It is laid out as a title page. The
// line under the title is drawn by CSS from an attribute, so the text a
// highlight counts its place in is the same as before.
export function markCoverPage(el, idx){
  const blocks = readerBlocks(el);
  const cover = blocks.length === 1 && blocks[0].tagName === "H1";
  el.classList.toggle("cover", cover);
  delete el.dataset.sub;
  if(!cover || idx !== 0 || activeChapters.length < 2) return;
  const chars = activeChapters.reduce((n, c)=> n + (c.len || 0), 0);
  const mins = Math.round(chars / 500);   // about how fast Korean study text is read
  el.dataset.sub = (activeChapters.length - 1) + "개의 장" + (mins >= 1 ? " · 읽는 데 약 " + (mins >= 60 ? Math.floor(mins/60) + "시간" + (mins % 60 ? " " + (mins % 60) + "분" : "") : mins + "분") : "");
}
// Tables come out of the markdown renderer bare; give each one its own
// horizontal scroll box so a wide one scrolls in place instead of
// displacing the column around it.
export function wrapWideTables(root){
  root.querySelectorAll("table").forEach(t=>{
    if(t.parentElement && t.parentElement.classList.contains("table-scroll")) return;
    const wrap = document.createElement("div");
    wrap.className = "table-scroll";
    t.parentNode.insertBefore(wrap, t);
    wrap.appendChild(t);
  });
}
// A chapter's text into its element, the way the reader shows it.
export function drawChapter(el, idx){
  el.innerHTML = activeChapters[idx].html;
  el.dataset.ch = idx;
  el.style.paddingBottom = "";        // room a note in the last one needed (see ink.js)
  wrapWideTables(el);
  markCoverPage(el, idx);
}
export let chapterFlashTimer = null;
export let turnClassTimer = null;
export function showChapterFlash(html, edge){
  const el = $("chapterFlash");
  if(!el) return;
  el.classList.toggle("edge", !!edge);
  el.innerHTML = html;
  el.classList.add("show");
  clearTimeout(chapterFlashTimer);
  chapterFlashTimer = setTimeout(()=> el.classList.remove("show"), 1700);
}
export function announceChapter(dir){
  if(paging()){ playTurn(dir); return; }     // the chapter's name is on every page
  // elsewhere it is in the bar below, which the pen takes the place of
  if(penMode) showChapterFlash(
    '<span class="cf-n">'+(chapterIdx+1)+' / '+activeChapters.length+'</span>'+
    '<span class="cf-title">'+escapeHtml(activeChapters[chapterIdx].title)+'</span>', false);
  if(still()) return;
  readInner.classList.remove("turn-next","turn-prev");
  void readInner.offsetWidth;              // restart the animation
  readInner.classList.add(dir > 0 ? "turn-next" : "turn-prev");
  // animationend is the usual way out, but it never arrives when the page is
  // put away meanwhile — and the class carries a will-change on an element
  // as tall as the whole chapter
  clearTimeout(turnClassTimer);
  turnClassTimer = setTimeout(()=> readInner.classList.remove("turn-next", "turn-prev"), 1200);
}
export function announceEdge(dir){
  showChapterFlash(dir > 0 ? "마지막 장이에요" : "첫 장이에요", true);
}
export function goChapter(delta){
  const next = chapterIdx + delta;
  if(next < 0 || next > activeChapters.length - 1){ announceEdge(delta); return; }
  offerWayBack(()=> renderChapter(next));
}
/* Shows a chapter: from its start, or from a place in it — at, the words
   themselves ({ b, o, t }, see progress.js), mark, one of its highlights, or
   frac, how far down.
   Two renders can overlap: the highlights and ink are read from storage
   after the text is in, and a second turn can land during that wait. The
   older render then painted the older chapter's highlights and ink onto
   the newer chapter's text — so each render checks, after every wait,
   that it is still the one that matters. */
export let renderSeq = 0;
let drawn = null;       // the chapters (activeChapters) the page was drawn from
// false while another book is being put in: what is measured then is the old one
export const pageDrawn = ()=> !!activeFile && drawn === activeChapters && readerScreenVisible();
export async function renderChapter(idx, { frac = 0, at = null, mark = null, announce = true } = {}){
  const seq = ++renderSeq, f = activeFile, cameFrom = chapterIdx;
  const to = Math.max(0, Math.min(idx, activeChapters.length-1));
  // Taken whether or not it is found. A term matched in the raw markdown
  // can be missing from the rendered page (inside a link address, a
  // formula, code split up by colouring), and left waiting it marked the
  // word on some later page, in some other book.
  const searchTerm = pendingSearchTerm;
  setPendingSearchTerm(null);
  drawn = activeChapters;
  measureInset();
  if(flowing()) goInFlow(to);
  else {
    // The last chapter's marks are let go of now, not after the reads
    // below: in between, the old strokes sat paired with the new chapter,
    // and an undo or a save in that gap filed them under it.
    chapterIdx = to;
    forgetHighlights();
    dropInk();
    setInkStrokes([], -1);
    drawChapter(readInner, to);
  }
  // gathered before anything waits: a picture that finishes loading during
  // the reads below would otherwise never be counted
  const pending = Array.from(readInner.querySelectorAll("img")).filter(im=> !im.complete);
  const hit = searchTerm ? highlightInChapter(searchTerm) : null;
  const blocks = readerBlocks(), place = mark ? highlightPlace(mark, blocks) : at && blocks.length ? { el: blocks[bookmarkBlock(at, blocks)], o: at.o || 0 } : null;
  // Everything moves at once, without the pane's smooth scrolling: the text
  // was just replaced wholesale, and gliding from wherever the last chapter
  // had been scrolled to read as the page lurching.
  if(paging()) landOnPage(frac, hit ? { el: hit, o: 0 } : place);
  else if(hit){
    // land on the word that was searched for, not the top of its chapter
    const r = hit.getBoundingClientRect(), pane = readScroll.getBoundingClientRect();
    scrollPane(readScroll.scrollTop + r.top - pane.top - (readScroll.clientHeight - r.height) / 2);
    noteHold();
  }
  else if(place) goTo(place.el, place.o);
  else goToFrac(frac, pending);
  // The turn is announced here, the instant the new text is in place —
  // not after the awaits below. Run at the end it played *after* the new
  // chapter was already on screen, so the column jumped sideways and slid
  // back, which is the opposite of arriving.
  if(announce && cameFrom !== to && !flowing()) announceChapter(to > cameFrom ? 1 : -1);
  if(announce && !paging()) showBars(true);
  notify();   // the contents, the chapter controls
  refreshBookmarkUI();
  updateProgress();
  // A saved position still waiting on pictures isn't saved again yet:
  // measured now, before they have any height, it reads short — and a
  // chapter that fits one screen without them read as 0%, overwriting
  // the real place for good.
  if(!((frac || at || mark) && pending.length)) saveProgress();
  hintWide();
  if(flowing()) return;     // each chapter there brings its own marks
  await loadHighlights(f, to, readInner, ()=> seq === renderSeq);
  if(seq === renderSeq) await loadInk(f, to, ()=> seq === renderSeq);
}
// The way of reading was changed: the same words, laid out the new way.
export function redrawFor(place){
  if(!flowing()){ leaveFlow(); readInner = $("readInner"); }
  else { dropInk(); $("readInner").replaceChildren(); }
  readerScreen.dataset.mode = readMode();
  renderChapter(chapterIdx, { at: place, announce: false });
}

// Other modules read these directly and change them through here.
export function setActiveFile(v){ return (activeFile = v); }
export function setReadInner(v){ return (readInner = v); }
export function setChapterIdx(v){ return (chapterIdx = v); }
export function setFontSize(v){ return (fontSize = v); }
export function setTheme(v){ return (theme = v); }
export function setScreenMotionToken(v){ return (screenMotionToken = v); }
export function setFontScreen(v){ return (fontScreen = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initReader(){
  readerScreen = $("readerScreen");
  libraryScreen = $("libraryScreen");
  readScroll = $("readScroll");
  readInner = $("readInner");
  ribbonFill = $("ribbonFill");
  progressPct = $("progressPct");
  drawer = $("drawer");
  readerScreen.dataset.mode = readMode();
  readInner.addEventListener("animationend", (e)=>{
    if(e.animationName === "chap-in-next" || e.animationName === "chap-in-prev"){
      readInner.classList.remove("turn-next", "turn-prev");
    }
  });
}
