import { stayAwake } from "../app/awake.js";
import { syncBackGuard } from "../app/back.js";
import { isTabletUp, readerScreenVisible } from "../app/screens.js";
import { resolvedUi } from "../app/theme.js";
import { readBook } from "../core/books.js";
import { $, setLang } from "../core/dom.js";
import { files, readLine, readLineByScreen } from "../core/state.js";
import { escapeHtml, langOf } from "../core/text.js";
import { dropInk, forgetInk, inkDrawing, loadInk, penMode } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { LANG, tr } from "../lang/index.js";
import { showBars } from "./bars.js";
import { bookmarkBlock, currentAnchor, refreshBookmarkUI } from "./bookmarks.js";
import { splitChapters } from "./chapters.js";
import { openDrawer, closeDrawer, tocStartsOpen } from "./contents-panel.js";
import { endFind, find, findFrom, setFindQuery, showSpot, spotOnPage } from "./find.js";
import { clearFlow, goInFlow, leaveFlow } from "./flow.js";
import { closeHlBar, forgetHighlights, highlightPlace, hlBarEl, loadHighlights, readerBlocks, selectionSpans } from "./highlights.js";
import { hintWide } from "./image-zoom.js";
import { offerWayBack } from "./jump.js";
import { matchChapters } from "./match.js";
import { flowing, paging, readMode } from "./mode.js";
import { watchWheel } from "./navigation.js";
import { landOnPage, playTurn } from "./pages.js";
import { goTo, goToFrac, measureInset, picturesComing, whenIn } from "./place.js";
import {
  atPlace, followAwhile, followNoLonger, leaveProgress, noteOpened, placeElsewhere, placeKept, placeMoved, savedChapter, savedPlace, saveDue, saveProgress,
  saveSoon, updateProgress
} from "./progress.js";
import { noteTab } from "./tabs.js";
import { pageTools } from "./tools.js";
import { READ_SIZE_MIN, READ_SIZE_MAX, applyFont, applyReadStyle, applyTheme } from "./type.js";
import { fileContentTs } from "../sync/merge.js";
import { bodyMissing } from "../sync/payloads.js";
import { textsComing } from "../sync/state.js";
import { still } from "../ui/motion.js";
import { notify } from "../ui/store.js";
import { toast } from "../ui/toast.js";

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
export let activeLang = null;       // what the open book is written in (see langOf)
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
const FONT_DEFAULT = 18;
export const LINE_CHOICES = [1.55, 1.85, 2.2];
export function screenClass(){
  const w = window.innerWidth;
  if(w < 720) return "phone";
  if(w < 1280) return "tablet";
  return "desk";
}
function validFont(n){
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
function claimFontForScreen(p){
  if(!p || Object.keys(fontMap(p)).length) return;
  const shared = validFont(p.fontSize);
  if(shared == null) return;
  p.fontByScreen = { [screenClass()]: shared };
}
export function fontFor(p, cls = screenClass()){
  const map = fontMap(p);
  if(map[cls] != null) return map[cls];
  if(Object.keys(map).length) return FONT_DEFAULT;
  return validFont(p && p.fontSize) || FONT_DEFAULT;
}
export function lineFor(cls = screenClass()){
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
export async function chaptersOf(f){
  const ts = fileContentTs(f), had = atHand.get(f.id);
  if(had && ts > 0 && had.ts === ts && had.title === f.title){ atHand.delete(f.id); atHand.set(f.id, had); return had; }
  const { text, pics, at } = await readBook(f);
  if(text == null) return null;
  await pageTools(text);
  const got = { ts: at, title: f.title, lang: langOf(text), chapters: splitChapters(text, f.title, pics) };
  atHand.delete(f.id);
  atHand.set(f.id, got);
  if(atHand.size > 4) atHand.delete(atHand.keys().next().value);
  return got;
}
/* The open book's text can be changed on another device. What is on the page
   is then how it was, and a mark made on it would be filed under a chapter
   that may be another one by now. The new text takes its place, with the same
   words on the same line, as soon as nothing is being written or picked out. */
let textTs = 0;         // the clock of the text activeChapters were made from
function takeText(got){
  activeChapters = got.chapters;
  textTs = got.ts;
  activeLang = got.lang;
  setLang(readScroll, activeLang);
}
export const textBehind = ()=> pageDrawn() && fileContentTs(activeFile) !== textTs;
const busyOnPage = ()=> !!inkDrawing || !!hlBarEl || selectionSpans().length > 0;
let renewTimer = null;
export async function renewText(){
  clearTimeout(renewTimer);
  if(!textBehind()) return;
  const f = activeFile, was = activeChapters, got = busyOnPage() ? null : await chaptersOf(f).catch(()=> null);
  if(activeFile !== f || activeChapters !== was) return;     // opened again meanwhile
  if(!got || busyOnPage()){ renewTimer = setTimeout(renewText, 1000); return; }
  const p = placeElsewhere() ? f.progress : null, looking = find.q;
  const to = p ? savedChapter(p, got.chapters).ch : matchChapters(was, got.chapters).get(chapterIdx);
  const place = p ? { frac: p.frac || 0, at: savedPlace(p) } : { at: currentAnchor() };
  // the record has this page's own place, by a number that is another chapter's now
  const recount = !p && placeKept() && to !== undefined && to !== chapterIdx;
  takeText(got);
  toast(tr("reader.renewed"));
  const drawn = renderChapter(to === undefined ? chapterIdx : to, { ...place, announce: false, keep: saveDue() || recount });
  if(p) atPlace();
  if(looking) setFindQuery(looking);
  await drawn;
  followPlace();
}
/* A sync has been in, or the app has been come back to. Has another device
   read on in this book, the page goes there too: see progress.js for when.
   early: the sync has only just begun to bring things in. */
export function followPlace(early){
  if(!pageDrawn() || textBehind()) return;
  if(placeElsewhere()){
    if(busyOnPage()) return;
    const p = activeFile.progress, { ch, sure } = savedChapter(p, activeChapters), at = savedPlace(p), here = currentAnchor();
    // in a text that isn't here yet: with it, or where the words are in this one
    if(textsComing.has(activeFile.id) && (early || !sure)){ followAwhile(Infinity); return; }
    // (the same words, saved again there, are no move)
    if(!(ch === chapterIdx && at && here && at.b === here.b && Math.abs(at.o - here.o) < .1))
      offerWayBack(()=> renderChapter(ch, { frac: p.frac || 0, at, announce: false, keep: false }), tr("reader.followed"), tr("undo"));
    atPlace();
  }
  followNoLonger();
  if(!saveDue()) saveProgress();
}
// Which chapter a mark belongs to that was being made on this page when the
// text was changed: the new text is put in, and it is where its words went.
export async function chapterOnceRenewed(ch){
  if(!textBehind()) return ch;
  const was = activeChapters;
  await renewText();
  const to = activeChapters === was ? undefined : matchChapters(was, activeChapters).get(ch);
  return to === undefined ? ch : to;
}
let openSeq = 0;
/* Opens a book where it was left, or at a chapter — at one of its highlights
   (mark), or at a word that was searched for. True once it is open.
   byItself: nobody asked for it, the app is back where it was. */
export async function openBook(id, targetChapter, { mark, word, byItself } = {}){
  const f = files.find(x=>x.id===id);
  if(!f) return false;
  // Another book can be asked for while this one is read from storage: only
  // the last one asked for opens.
  const seq = ++openSeq;
  let got;
  try{ got = await chaptersOf(f); }
  catch(e){
    console.warn("book not opened", e);
    if(seq === openSeq) toast(tr(navigator.onLine ? "reader.notOpened" : "reader.notOpenedOffline"));
    return false;
  }
  if(seq !== openSeq) return true;     // another one is on its way
  if(!got){ bodyMissing(f); return false; }
  // the book this one takes the place of keeps its own, to the line
  if(activeFile && readerScreenVisible()) saveProgress(true);
  closeHlBar();
  endFind();
  clearFlow();        // its marks are read afresh, even if it is the same book
  activeFile = f;
  takeText(got);
  noteTab(id);
  if(!f.progress) f.progress = {};
  claimFontForScreen(f.progress);
  fontScreen = screenClass();
  fontSize = fontFor(f.progress);
  theme = (f.progress && f.progress.theme) || (resolvedUi() === "dark" ? "night" : "light");
  applyFont(); applyTheme(); applyReadStyle();
  noteOpened(byItself);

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
  if(typeof targetChapter === "number") renderChapter(targetChapter, { mark, word: word && { q: word, n: 0 }, announce: false });
  else {
    const { ch, sure } = savedChapter(prog, activeChapters);
    renderChapter(ch, { frac, at: savedPlace(prog), announce: false, keep: false });
    atPlace(sure || !textsComing.has(id));
    saveProgress();
  }
  if(word) findFrom(word, targetChapter);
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
// how many letters of a study text are read in a minute, about
const READ_IN_A_MINUTE = { ko: 500, ja: 500, "zh-Hans": 350, "zh-Hant": 350 };
// A chapter that is nothing but its book's (or part's) title — what
// "# 제목" followed straight by "## 1장" makes — was a page with one line
// at the top and nothing under it. It is laid out as a title page. The
// line under the title is drawn by CSS from an attribute, so the text a
// highlight counts its place in is the same as before.
function markCoverPage(el, idx){
  const blocks = readerBlocks(el);
  const cover = blocks.length === 1 && blocks[0].tagName === "H1";
  el.classList.toggle("cover", cover);
  delete el.dataset.sub;
  if(!cover || idx !== 0 || activeChapters.length < 2) return;
  const chars = activeChapters.reduce((n, c)=> n + c.text.length, 0);
  const mins = Math.round(chars / (READ_IN_A_MINUTE[activeLang ?? LANG] || 1100));
  const h = Math.floor(mins / 60), m = mins % 60, time = tr(!h ? "time.minutes" : m ? "time.both" : "time.hours", { h, m });
  el.dataset.sub = tr("cover.chapters", { n: activeChapters.length - 1 }) + (mins >= 1 ? " · " + tr("cover.time", { time }) : "");
}
// A chapter's text into its element, the way the reader shows it.
export function drawChapter(el, idx){
  el.innerHTML = activeChapters[idx].html;
  el.dataset.ch = idx;
  el.style.paddingBottom = "";        // room a note in the last one needed (see ink.js)
  markCoverPage(el, idx);
}
let chapterFlashTimer = null;
let turnClassTimer = null;
function showChapterFlash(html, edge){
  const el = $("chapterFlash");
  if(!el) return;
  el.classList.toggle("edge", !!edge);
  el.innerHTML = html;
  el.classList.add("show");
  clearTimeout(chapterFlashTimer);
  chapterFlashTimer = setTimeout(()=> el.classList.remove("show"), 1700);
}
function announceChapter(dir){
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
export const flash = (words)=> showChapterFlash(words, true);
export function announceEdge(dir){ flash(dir > 0 ? tr("edge.last") : tr("edge.first")); }
export function goChapter(delta){
  const next = chapterIdx + delta;
  if(next < 0 || next > activeChapters.length - 1){ announceEdge(delta); return; }
  offerWayBack(()=> renderChapter(next));
}
/* Shows a chapter: from its start, or from a place in it — at, the words
   themselves ({ b, o, t }, see progress.js), mark, one of its highlights,
   word, what is being looked for ({ q, n }, see find.js), or frac, how far
   down. keep: false when it wasn't the reader who moved — someone reading on
   another device would be brought back to here.
   Two renders can overlap: the highlights and ink are read from storage
   after the text is in, and a second turn can land during that wait. The
   older render then painted the older chapter's highlights and ink onto
   the newer chapter's text — so each render checks, after every wait,
   that it is still the one that matters. */
let renderSeq = 0;
let drawn = null;       // the chapters (activeChapters) the page was drawn from
// false while another book is being put in: what is measured then is the old one
export const pageDrawn = ()=> !!activeFile && drawn === activeChapters && readerScreenVisible();
export async function renderChapter(idx, { frac = 0, at = null, mark = null, word = null, announce = true, keep = true } = {}){
  const seq = ++renderSeq, f = activeFile, cameFrom = chapterIdx;
  const to = Math.max(0, Math.min(idx, activeChapters.length-1));
  drawn = activeChapters;
  measureInset();
  if(flowing()) goInFlow(to);
  else {
    // The last chapter's marks are let go of now, not after the reads
    // below: in between, the old strokes sat paired with the new chapter,
    // and an undo or a save in that gap filed them under it.
    chapterIdx = to;
    forgetHighlights();
    forgetInk();
    drawChapter(readInner, to);
  }
  // gathered before anything waits: a picture that finishes loading during
  // the reads below would otherwise never be counted
  const pending = picturesComing();
  const spot = word ? spotOnPage(word) : null;
  const blocks = readerBlocks(), place = mark ? highlightPlace(mark, blocks) : at && blocks.length ? { el: blocks[bookmarkBlock(at, blocks)], o: at.o || 0 } : null;
  // Everything moves at once, without the pane's smooth scrolling: the text
  // was just replaced wholesale, and gliding from wherever the last chapter
  // had been scrolled to read as the page lurching.
  if(spot) showSpot(spot, true);
  else if(paging()) landOnPage(frac, place);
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
  if(!keep) leaveProgress();
  else {
    placeMoved();
    if((frac || at || mark || word) && pending.length) whenIn(pending, ()=>{ if(seq === renderSeq) saveSoon(); });
    else saveProgress();
  }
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
  watchWheel();
  renderChapter(chapterIdx, { at: place, announce: false, keep: false });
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
