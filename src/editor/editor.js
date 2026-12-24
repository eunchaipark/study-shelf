import { syncBackGuard } from "../app/back.js";
import { readerScreenVisible } from "../app/screens.js";
import { tr } from "../lang/index.js";
import { dropDraft, keepDraft, keepDraftPics } from "./draft.js";
import { readBook } from "../core/books.js";
import { $, setLang } from "../core/dom.js";
import { langOf } from "../core/text.js";
import { holdsFiles } from "../import/drop.js";
import { readFileAsDataURL, IMAGE_EXT_RE } from "../import/upload.js";
import { penMode } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { chapterChunks, renderChapterHtml } from "../reader/chapters.js";
import { refreshMarks } from "../reader/marks.js";
import { flushProgress } from "../reader/progress.js";
import { readerScreen, libraryScreen, activeFile, openBook, readScroll } from "../reader/reader.js";
import { fitScreen, relaid } from "../reader/resize.js";
import { pageTools } from "../reader/tools.js";
import { bodyMissing } from "../sync/payloads.js";
import { afterMotion } from "../ui/motion.js";
import { closeAllOverlays } from "../ui/overlays.js";
import { renderAll } from "../ui/store.js";
import { closeWayOut, toast } from "../ui/toast.js";
import { openDialog } from "../ui/ui-state.js";
import { initPane, liveField, writesLive } from "./pane.js";
import { readAt, showWritten } from "./spot.js";

/* ---------------- md editor (new file + edit existing) ---------------- */
let editorScreen;
export let editorTitleInput;
export let editorTextarea;
export let editorField;       // the one it is written in: the plain one, or the new one (pane.js)
let editorPreviewScroll;
let editorPreviewPane;
export let editingFileId = null;
export let editorOriginalTitle = "";
export let editorOriginalText = "";
let editorPreviewOn = false;
export let editorReturnScreen = "library"; // where to go back to: "library" or "reader" (opened editor from mid-read)
export let editorPendingAssets = {}; // filename -> data URL; existing assets when editing, newly attached ones added on top
// the body version the editor was opened on: if a sync brings in a newer
// one while the editor is open, saving over it would erase that edit
export let editorOpenedContentTs = 0;
export let editorSaving = false;
let editorPreviewParts = [];  // [{ text, el }] per chapter, so typing re-renders only the chapter typed in
// the book that is read, as far as there is one on the screen: one on its way
// back to the shelf is closed already
const reading = ()=> readerScreenVisible() && !readerScreen.classList.contains("screen-leave") && activeFile ? activeFile.id : null;
// words in it that are not saved: no other text takes their place
const busy = ()=> editorOpen() && editorIsDirty();
let asked = 0;
// one more each time a text is opened, and closed: what takes a while can tell
// whether it is still the one it was begun for (save.js)
export let opening = 0;
let storedHere = null;        // the book, once some of what is written is stored and the editor is still open
/* f: the book, or null for a new one. draft: what had been written before the
   app was closed under it (see draft.js). True once it is open, false if it
   can't be. null if meanwhile another text was asked for or another book
   opened: putting this one there then would take what is being written. */
export async function openEditor(f, draft){
  if(busy() || (draft && asked)) return null;       // a draft is looked for as the app starts, and somebody was faster
  const turn = ++asked, from = reading();
  closeAllOverlays();
  closeWayOut();
  // A book whose text hasn't arrived used to open as an empty editor, and
  // saving it published that emptiness as the newest version — erasing
  // the book on every device.
  let book = { text: "", pics: {}, at: 0 };
  if(f){
    try{ book = await readBook(f); }
    catch(e){ console.warn("book not read", e); toast(tr("editor.notOpened")); return false; }
    if(book.text == null){ bodyMissing(f); return false; }
  }
  const live = writesLive ? await liveField($("editorLive"), writtenLive) : null;
  if(turn !== asked || reading() !== from || busy()) return null;
  opening++;
  storedHere = null;
  editorField = live || editorTextarea;
  editorScreen.classList.toggle("live", !!live);
  editorReturnScreen = from ? "reader" : "library";
  if(editorReturnScreen === "reader") flushProgress();
  if(penMode) setPenMode(false);       // left on under the editor, it took the first press of the back button
  // a book deleted since is still the one it belongs to: saving it says so
  editingFileId = f ? f.id : (draft && draft.id) || null;
  editorOpenedContentTs = book.at;
  editorTitleInput.value = f ? f.title : "";
  editorOriginalTitle = editorTitleInput.value;
  // before the text: the new field draws them as soon as it has it
  editorPendingAssets = draft ? { ...book.pics, ...draft.pics } : book.pics;
  editorField.value = book.text;
  editorOriginalText = editorField.value;
  if(draft){
    editorTitleInput.value = draft.title || "";
    editorField.value = draft.text;
    // the version it was begun on: a newer one that came in since is kept too
    editorOpenedContentTs = draft.openedTs || 0;
  }
  inOwnLanguage();
  editorPreviewParts = [];
  editorPreviewPane.innerHTML = "";
  editorPreviewOn = false;
  // left alone, a caret starts at the end of what was put in
  const at = draft ? draft.caret || 0 : f ? readAt(f, editorField.value) : 0;
  editorField.setSelectionRange(at, at);
  applyEditorPreviewState();
  raiseEditor();
  editorField.focus();
  if(live) live.toCaret();
  syncBackGuard();
  return true;
}
// what is written in it, in the letters of its own language, before it and in the preview
function inOwnLanguage(){
  const lang = langOf(editorField.value);
  for(const el of [editorField.el || editorTextarea, editorPreviewPane]) setLang(el, lang);
  if(editorField.relaid) editorField.relaid();
}
// The new field has no preview to be made again: only its letters are seen to,
// once enough is written to tell the language by.
let writtenTimer = null;
function writtenLive(){
  keepDraft();
  clearTimeout(writtenTimer);
  writtenTimer = setTimeout(()=>{ if(editorOpen()) inOwnLanguage(); }, 700);
}
/* The editor comes up over the screen it was opened from and goes back down
   to it, as a book does over the shelf. That screen is only put away once it
   is covered; going down, .leaving already counts as closed. */
function raiseEditor(){
  const s = editorScreen;
  s.classList.remove("hidden", "leaving");
  s.classList.add("arriving");
  s.inert = false;
  afterMotion(s, ()=>{
    if(!s.classList.contains("arriving")) return;     // closed again on its way up
    s.classList.remove("arriving");
    libraryScreen.classList.add("hidden");
    readerScreen.classList.add("hidden");
  });
}
export function lowerEditor(){
  const s = editorScreen;
  opening++;
  dropDraft();
  s.classList.remove("arriving");
  s.classList.add("leaving");
  s.inert = true;
  afterMotion(s, ()=>{
    if(!s.classList.contains("leaving")) return;      // opened again on its way down
    s.classList.remove("leaving");
    s.classList.add("hidden");
    s.inert = false;
  });
}
export function editorOpen(){ return !!editorScreen && !editorScreen.classList.contains("hidden") && !editorScreen.classList.contains("leaving"); }
// the way out by the back button or 닫기: not over something half written
export function askToCloseEditor(){ if(editorIsDirty()) openDialog("leaveEditor"); else closeEditor(); }
// discard path (back button, nothing saved) — storage is unchanged, so
// just reveal whichever screen was showing before, no reload needed
export function closeEditor(){
  lowerEditor();
  editingFileId = null;
  if(editorReturnScreen==="reader" && activeFile && storedHere === activeFile.id) openBook(storedHere);       // it is another text now
  else if(editorReturnScreen==="reader" && activeFile){
    readerScreen.classList.remove("hidden");
    // Marks may have arrived while the editor covered the reader (a hidden
    // reader isn't refreshed), and the screen may have been turned.
    fitScreen();
    relaid();
    refreshMarks();
    readScroll.focus({ preventScroll: true });
  } else {
    libraryScreen.classList.remove("hidden");
    renderAll();
  }
  syncBackGuard();
}
export function editorIsDirty(){
  return editorField.value !== editorOriginalText || editorTitleInput.value !== editorOriginalTitle;
}
// desktop has room to show source and rendered preview side by side —
// no need to toggle between them there, see the 960px CSS breakpoint
function isEditorSplitView(){ return window.innerWidth >= 960; }
// Every pause in typing used to rebuild the whole book — markdown, math,
// code colouring — which made a long book stutter in the side-by-side
// view. Each chapter keeps its rendered element for as long as its text
// is unchanged, so only the one being typed in is rendered again.
// follow: to where the caret is — it was just put there, or what is before it
// typed. Otherwise the preview stays where it was scrolled to.
async function renderEditorPreviewContent(follow, glide){
  try{ await pageTools(editorTextarea.value); }
  catch(e){ toast(tr("editor.noPreview")); return; }
  inOwnLanguage();
  const chunks = chapterChunks(editorTextarea.value, editorTitleInput.value.trim() || tr("untitled"));
  const byText = new Map();
  for(const p of editorPreviewParts){
    if(!byText.has(p.text)) byText.set(p.text, []);
    byText.get(p.text).push(p);
  }
  const next = chunks.map(c=>{
    const same = byText.get(c.text);
    if(same && same.length) return same.shift();
    const el = document.createElement("div");
    el.innerHTML = renderChapterHtml(c.text, editorPendingAssets);
    return { text: c.text, el };
  });
  editorPreviewPane.replaceChildren(...next.map(p=> p.el));
  editorPreviewParts = next;
  if(follow) showWritten(editorPreviewScroll, next, editorTextarea.value, editorTextarea.selectionStart, glide);
}
// as if it were typed, so that it can be undone
function insertAtCursor(text){
  const field = editorField;
  field.focus();
  if(field.insert) field.insert(text);
  else if(!document.execCommand("insertText", false, text)) field.setRangeText(text, field.selectionStart, field.selectionEnd, "end");
}
// CommonMark only accepts a bare link destination with no whitespace and
// balanced parentheses. A Windows/Android screenshot is named things like
// "스크린샷 2026-01-01 (1).png", which has both — and marked then renders
// the whole line as literal text, so the picture simply never appeared.
// Angle brackets are the escape hatch the spec provides.
function mdLinkDest(name){
  return /[\s()<>]/.test(name) ? "<" + name.replace(/([<>\\])/g, "\\$1") + ">" : name;
}
function mdLinkText(name){
  return name.replace(/([\[\]\\])/g, "\\$1");
}
// Two files can arrive under one name (two folders' worth of
// "screenshot.png"); without this the second overwrote the first and both
// references in the document resolved to the same picture.
function uniqueAssetName(name){
  if(editorPendingAssets[name] === undefined) return name;
  const dot = name.lastIndexOf(".");
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : "";
  let n = 2;
  while(editorPendingAssets[stem + "-" + n + ext] !== undefined) n++;
  return stem + "-" + n + ext;
}
// shared by the 이미지 button, dropping image files onto the editor, and
// pasting an image (e.g. a screenshot) straight from the clipboard
async function attachEditorImages(imgFiles){
  if(!imgFiles.length) return;
  const inserts = [];
  for(const imf of imgFiles){
    try{
      const url = await readFileAsDataURL(imf);
      const name = uniqueAssetName(imf.name);
      editorPendingAssets = { ...editorPendingAssets, [name]: url };     // others now: what shows pictures is drawn again (live/blocks.js)
      inserts.push("!["+mdLinkText(name.replace(/\.[^.]+$/,""))+"]("+mdLinkDest(name)+")");
    }catch(err){}
  }
  if(inserts.length){
    const at = editorField.selectionStart, needsLeadingBreak = at > 0 && editorField.value[at - 1] !== "\n";
    insertAtCursor((needsLeadingBreak ? "\n" : "") + inserts.join("\n") + "\n");
    // a chapter that already named this picture renders differently now
    editorPreviewParts = [];
    scheduleEditorPreviewRefresh(true);
    keepDraftPics();
  }
}
let editorBody;
export function applyEditorPreviewState(){
  if(editorField !== editorTextarea) return;      // there is none
  const shown = !editorPreviewScroll.classList.contains("hidden") && editorPreviewParts.length > 0;
  if(isEditorSplitView()){
    editorTextarea.classList.remove("hidden");
    editorPreviewScroll.classList.remove("hidden");
    renderEditorPreviewContent(!shown);
    return;
  }
  editorTextarea.classList.toggle("hidden", editorPreviewOn);
  editorPreviewScroll.classList.toggle("hidden", !editorPreviewOn);
  $("editorPreviewBtn").textContent = editorPreviewOn ? tr("editor.edit") : tr("editor.preview");
  if(editorPreviewOn) renderEditorPreviewContent(!shown);
}
let editorPreviewDebounce = null;
let editorFollow = false;
export function scheduleEditorPreviewRefresh(follow){
  if(!editorOpen() || editorField !== editorTextarea) return;
  editorFollow = editorFollow || follow;
  if(!isEditorSplitView() && !editorPreviewOn) return; // preview pane not visible right now, nothing to refresh
  clearTimeout(editorPreviewDebounce);
  editorPreviewDebounce = setTimeout(()=>{ renderEditorPreviewContent(editorFollow, true); editorFollow = false; }, 250);
}

// Other modules read these directly and change them through here.
export function setEditingFileId(v){ return (editingFileId = v); }
// what is stored now is what is edited from here on: its id, version, title and text
export function goOnFrom(id, ts, title, text){ editingFileId = storedHere = id; editorOpenedContentTs = ts; editorOriginalTitle = title; editorOriginalText = text; }
export function setEditorOriginalTitle(v){ return (editorOriginalTitle = v); }
export function setEditorOriginalText(v){ return (editorOriginalText = v); }
export function setEditorSaving(v){ return (editorSaving = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initEditor(){
  editorScreen = $("editorScreen");
  editorTitleInput = $("editorTitleInput");
  editorField = editorTextarea = $("editorTextarea");
  editorPreviewScroll = $("editorPreviewScroll");
  editorPreviewPane = $("editorPreviewPane");
  $("editorImageBtn").addEventListener("click", ()=> $("editorImageInput").click());
  $("editorImageInput").addEventListener("change", (e)=>{
    const imgFiles = Array.from(e.target.files).filter(f=> IMAGE_EXT_RE.test(f.name));
    e.target.value = "";
    attachEditorImages(imgFiles);
  });
  // Files are taken here before the field they are over hears of them: the new
  // one would read them itself, and put what is in them into the text.
  editorBody = document.querySelector(".editor-body");
  editorBody.addEventListener("dragover", (e)=>{
    if(!holdsFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    editorBody.classList.add("drag-over");
  }, true);
  editorBody.addEventListener("dragleave", (e)=>{
    if(e.target===editorBody || !editorBody.contains(e.relatedTarget)) editorBody.classList.remove("drag-over");
  });
  editorBody.addEventListener("drop", (e)=>{
    if(!holdsFiles(e)) return;
    e.preventDefault();
    e.stopPropagation();
    editorBody.classList.remove("drag-over");
    const imgFiles = [...e.dataTransfer.files].filter(f=> IMAGE_EXT_RE.test(f.name));
    if(!imgFiles.length){ toast(tr("editor.imagesOnly")); return; }
    if(editorField.pointTo) editorField.pointTo(e.clientX, e.clientY);
    attachEditorImages(imgFiles);
  }, true);
  // pasting an image (e.g. a screenshot copied to the clipboard) attaches
  // it the same way — browsers give pasted images a blank/generic name, so
  // synthesize one instead of relying on file.name
  editorBody.addEventListener("paste", (e)=>{
    const items = Array.from(e.clipboardData && e.clipboardData.items || []);
    const imgItems = items.filter(it=> it.kind==="file" && it.type.startsWith("image/"));
    if(!imgItems.length) return; // let normal text paste proceed
    e.preventDefault();
    e.stopPropagation();
    const imgFiles = imgItems.map((it,i)=>{
      const blob = it.getAsFile();
      const ext = (it.type.split("/")[1] || "png").replace("jpeg","jpg");
      return new File([blob], "pasted-image-"+Date.now()+(i?"-"+i:"")+"."+ext, {type: it.type});
    });
    attachEditorImages(imgFiles);
  }, true);
  $("editorPreviewBtn").addEventListener("click", ()=>{ editorPreviewOn = !editorPreviewOn; applyEditorPreviewState(); });
  initPane();
}
