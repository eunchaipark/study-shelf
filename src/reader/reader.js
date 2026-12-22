import { syncBackGuard } from "../app/back.js";
import { isTabletUp } from "../app/screens.js";
import { resolvedUi } from "../app/theme.js";
import { $ } from "../core/dom.js";
import { files, readLine, readLineByScreen } from "../core/state.js";
import { S } from "../core/storage.js";
import { escapeHtml } from "../core/text.js";
import {
  setInkStrokes, penMode, setInkDrawing, setInkActivePointerId, setInkRedoStack, loadInkForChapter,
  setupInkCanvas, resizeInkCanvas
} from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { setPendingSearchTerm, pendingSearchTerm, highlightInChapter } from "../library/search.js";
import { refreshBookmarkUI } from "./bookmarks.js";
import { splitChapters } from "./chapters.js";
import { openDrawer, closeDrawer, tocStartsOpen } from "./contents-panel.js";
import {
  setHighlights, highlights, hlBarEl, loadHighlightsForChapter, readerBlocks, paintHighlights
} from "./highlights.js";
import { updateProgress, saveProgress } from "./progress.js";
import { setReaderLastWidth } from "./resize.js";
import { READ_SIZE_MIN, READ_SIZE_MAX, applyFont, applyReadStyle, applyTheme } from "./type.js";
import { bodyMissing } from "../sync/payloads.js";
import { notify } from "../ui/store.js";

/* ---------------- reader state ---------------- */
export let readerScreen;
export let libraryScreen;
export let readScroll;
export let readInner;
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
export function pageMotion(){ return document.documentElement.dataset.turn !== "off"; }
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
export async function openBook(id, targetChapter){
  const f = files.find(x=>x.id===id);
  if(!f) return;
  const text = await S.getText("file-content:"+id);
  if(text==null){ setPendingSearchTerm(null); bodyMissing(f); return; }
  const assetMap = await S.getJSON("assets:"+id, null);
  activeFile = f;
  activeChapters = splitChapters(text, f.title, assetMap);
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
  setReaderChrome(true);
  setPenMode(false);
  syncBackGuard();
  // tablet+: the TOC is a side panel, not an overlay, and opens by itself
  // where it fits (see tocStartsOpen); phones keep the drawer closed until
  // the user taps the toc button
  if(isTabletUp() && tocStartsOpen()) openDrawer(); else closeDrawer();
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
  setReaderLastWidth(window.innerWidth);   // resizes while the shelf showed weren't tracked
  // opening a book is not a page turn, so it is not announced as one
  if(typeof targetChapter === "number") renderChapter(targetChapter, true, 0, false);
  else renderChapter(prog.chapterIdx || 0, true, frac, false);
  // the shelf stays underneath for the rise, then drops out of the tree
  if(fromShelf && pageMotion()){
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
}
// A chapter that is nothing but its book's (or part's) title — what
// "# 제목" followed straight by "## 1장" makes — was a page with one line
// at the top and nothing under it. It is laid out as a title page. The
// line under the title is drawn by CSS from an attribute, so the text a
// highlight counts its place in is the same as before.
export function markCoverPage(){
  const blocks = readerBlocks();
  const cover = blocks.length === 1 && blocks[0].tagName === "H1";
  readInner.classList.toggle("cover", cover);
  delete readInner.dataset.sub;
  if(!cover || chapterIdx !== 0 || activeChapters.length < 2) return;
  const chars = activeChapters.reduce((n, c)=> n + (c.len || 0), 0);
  const mins = Math.round(chars / 500);   // about how fast Korean study text is read
  readInner.dataset.sub = (activeChapters.length - 1) + "개의 장" + (mins >= 1 ? " · 읽는 데 약 " + (mins >= 60 ? Math.floor(mins/60) + "시간" + (mins % 60 ? " " + (mins % 60) + "분" : "") : mins + "분") : "");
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
// Images have no height until they load, so the chapter is shorter at the
// moment it is first laid out than it will be a beat later: the ink surface
// gets sized to the wrong height and a restored reading position lands
// short. Re-apply both once the pictures are actually in — but only if the
// reader hasn't already moved, so this never yanks the page.
export function settleChapterMedia(imgs, startFrac, settledAt, seq){
  if(!imgs.length) return;
  let left = imgs.length;
  const done = ()=>{
    if(--left > 0) return;
    // turned to another chapter meanwhile: this one's pictures don't
    // get to move that one's page
    if(seq !== renderSeq) return;
    resizeInkCanvas();
    if(startFrac && Math.abs(readScroll.scrollTop - settledAt) < 2){
      const max = Math.max(0, readScroll.scrollHeight - readScroll.clientHeight);
      readScroll.scrollTo({ top: Math.round(startFrac * max), behavior: "instant" });
    }
    updateProgress();
  };
  imgs.forEach(im=>{
    if(im.complete){ done(); return; }   // finished while the marks were being read
    im.addEventListener("load", done, { once:true });
    im.addEventListener("error", done, { once:true });
  });
}
export let readerChromeHidden = false;
export function setReaderChrome(show){
  if(readerChromeHidden === !show) return;
  const topbar = readerScreen.querySelector(".topbar");
  const before = readScroll.scrollTop;
  // a hidden bar measures 0, so read its height while it is showing:
  // before the toggle when hiding, after it when bringing it back
  let topH = show ? 0 : (topbar ? topbar.offsetHeight : 0);
  readerChromeHidden = !show;
  readerScreen.classList.toggle("chrome-hidden", readerChromeHidden);
  if(show) topH = topbar ? topbar.offsetHeight : 0;
  // the pane's top edge just moved by the bar's height; move the content
  // the same amount so the line under the finger stays under the finger
  readScroll.scrollTo({ top: Math.max(0, before + (show ? topH : -topH)), behavior: "instant" });
  resizeInkCanvas();
}
// what a tap must not be mistaken for: a link, a picture, a highlight,
// a control, the end of a text selection, or a pen stroke
export let tapHadSelection = false, tapHadBar = false;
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
  showChapterFlash(
    '<span class="cf-n">'+(chapterIdx+1)+' / '+activeChapters.length+'</span>'+
    '<span class="cf-title">'+escapeHtml(activeChapters[chapterIdx].title)+'</span>', false);
  readInner.classList.remove("turn-next","turn-prev");
  void readInner.offsetWidth;              // restart the animation
  readInner.classList.add(dir > 0 ? "turn-next" : "turn-prev");
  // animationend is the usual way out, but it never arrives when motion is
  // reduced (the animation is switched off) — and the class carries a
  // will-change on an element as tall as the whole chapter
  clearTimeout(turnClassTimer);
  turnClassTimer = setTimeout(()=> readInner.classList.remove("turn-next", "turn-prev"), 1200);
}
export function announceEdge(dir){
  showChapterFlash(dir > 0 ? "마지막 장이에요" : "첫 장이에요", true);
}
export function goChapter(delta){
  const next = chapterIdx + delta;
  if(next < 0 || next > activeChapters.length - 1){ announceEdge(delta); return; }
  renderChapter(next);
}
// Two renders can overlap: the highlights and ink are read from storage
// after the text is in, and a second turn can land during that wait. The
// older render then painted the older chapter's highlights and ink onto
// the newer chapter's text — so each render checks, after every wait,
// that it is still the one that matters.
export let renderSeq = 0;
export let renderedMarksKey = null;   // book:chapter whose marks are in memory
export async function renderChapter(idx, resetScroll, startFrac, announce){
  const seq = ++renderSeq;
  const cameFrom = chapterIdx;
  chapterIdx = Math.max(0, Math.min(idx, activeChapters.length-1));
  // A different chapter lets go of the last one's marks now, not after
  // the reads below: in between, the old strokes sat paired with the new
  // chapter, and an undo or a save in that gap filed them under it.
  const marksKey = (activeFile ? activeFile.id : "") + ":" + chapterIdx;
  if(marksKey !== renderedMarksKey){
    renderedMarksKey = marksKey;
    setHighlights([]); setInkStrokes([]); setInkRedoStack([]);
    setInkDrawing(null); setInkActivePointerId(null);
  }
  readInner.innerHTML = activeChapters[chapterIdx].html;
  wrapWideTables(readInner);
  markCoverPage();
  // gathered before anything waits: a picture that finishes loading during
  // the reads below would otherwise never be counted, and the correction
  // its height needs never made
  const pendingImgs = Array.from(readInner.querySelectorAll("img")).filter(im=> !im.complete);
  // Taken whether or not it is found. A term matched in the raw markdown
  // can be missing from the rendered page (inside a link address, a
  // formula, code split up by colouring), and left waiting it marked the
  // word on some later page, in some other book.
  const searchTerm = pendingSearchTerm;
  setPendingSearchTerm(null);
  const firstHit = searchTerm ? highlightInChapter(searchTerm) : null;
  // The turn is announced here, the instant the new text is in place —
  // not after the awaits below. Run at the end it played *after* the new
  // chapter was already on screen, so the column jumped sideways and slid
  // back, which is the opposite of arriving.
  if(announce !== false && cameFrom !== chapterIdx) announceChapter(chapterIdx > cameFrom ? 1 : -1);
  // .read-scroll has scroll-behavior:smooth (for deliberate jumps like
  // this one, in principle) but the content was just replaced wholesale —
  // "smoothly" animating from wherever the old chapter had scrolled to
  // down through the brand-new chapter's content read as the page
  // lurching backwards on every chapter change. Instant here; smooth is
  // still what TOC/other explicit scrollIntoView-style jumps get.
  if(resetScroll !== false){
    // startFrac is only passed when reopening a book: the shelf already
    // says "60% 읽음", so landing at the top of the chapter every time
    // threw away a position the app had gone to the trouble of recording
    const max = Math.max(0, readScroll.scrollHeight - readScroll.clientHeight);
    readScroll.scrollTo({ top: startFrac ? Math.round(startFrac * max) : 0, behavior: "instant" });
  }
  if(firstHit){
    // land on the word that was searched for, not the top of its chapter
    firstHit.scrollIntoView({ block: "center", behavior: "instant" });
  }
  notify();   // the contents, the chapter controls
  refreshBookmarkUI();
  updateProgress();
  // A saved position still waiting on pictures isn't saved again yet:
  // measured now, before they have any height, it reads short — and a
  // chapter that fits one screen without them read as 0%, overwriting
  // the real place for good.
  if(!(startFrac && pendingImgs.length)) saveProgress();
  await loadHighlightsForChapter();
  if(seq !== renderSeq) return;
  if(highlights.length) paintHighlights();
  await loadInkForChapter();
  if(seq !== renderSeq) return;
  setupInkCanvas();
  settleChapterMedia(pendingImgs, startFrac, readScroll.scrollTop, seq);
}

// Other modules read these directly and change them through here.
export function setActiveFile(v){ return (activeFile = v); }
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
  readScroll.addEventListener("pointerdown", ()=>{
    const sel = window.getSelection();
    tapHadSelection = !!(sel && !sel.isCollapsed);
    tapHadBar = !!hlBarEl;
  });
  readScroll.addEventListener("click", (e)=>{
    if(penMode || tapHadSelection || tapHadBar) return;
    if(!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches)) return;
    const t = e.target;
    if(t && t.closest && t.closest("a, img, mark, button, input, select, textarea, .table-scroll, canvas")) return;
    setReaderChrome(readerChromeHidden);
  });
  // there is nowhere further to go — say so instead of doing nothing
  readInner.addEventListener("animationend", (e)=>{
    if(e.animationName === "chap-in-next" || e.animationName === "chap-in-prev"){
      readInner.classList.remove("turn-next", "turn-prev");
    }
  });
}
