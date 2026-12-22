import { syncBackGuard } from "../app/back.js";
import { readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { S } from "../core/storage.js";
import { isOsFileDrag } from "../import/drop.js";
import { readFileAsDataURL, IMAGE_EXT_RE } from "../import/upload.js";
import { penMode } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { chapterChunks, renderChapterHtml } from "../reader/chapters.js";
import { refreshMarks } from "../reader/marks.js";
import { readerScreen, libraryScreen, activeFile, readScroll } from "../reader/reader.js";
import { fitScreen, relaid } from "../reader/resize.js";
import { fileContentTs } from "../sync/merge.js";
import { bodyMissing } from "../sync/payloads.js";
import { afterMotion } from "../ui/motion.js";
import { closeAllOverlays } from "../ui/overlays.js";
import { renderAll } from "../ui/store.js";
import { openDialog } from "../ui/ui-state.js";

/* ---------------- md editor (new file + edit existing) ---------------- */
export let editorScreen;
export let editorTitleInput;
export let editorTextarea;
export let editorPreviewScroll;
export let editorPreviewPane;
export let editingFileId = null;
export let editorOriginalTitle = "";
export let editorOriginalText = "";
export let editorPreviewOn = false;
export let editorReturnScreen = "library"; // where to go back to: "library" or "reader" (opened editor from mid-read)
export let editorPendingAssets = {}; // filename -> data URL; existing assets when editing, newly attached ones added on top
// the body version the editor was opened on: if a sync brings in a newer
// one while the editor is open, saving over it would erase that edit
export let editorOpenedContentTs = 0;
export let editorSaving = false;
export let editorPreviewParts = [];  // [{ text, el }] per chapter, so typing re-renders only the chapter typed in
export async function openEditor(f){
  closeAllOverlays();
  // A book whose text hasn't arrived used to open as an empty editor, and
  // saving it published that emptiness as the newest version — erasing
  // the book on every device.
  const body = f ? await S.getText("file-content:"+f.id) : "";
  if(f && body == null){ bodyMissing(f); return; }
  editorReturnScreen = readerScreenVisible() ? "reader" : "library";
  if(penMode) setPenMode(false);       // left on under the editor, it took the first press of the back button
  editingFileId = f ? f.id : null;
  editorOpenedContentTs = f ? fileContentTs(f) : 0;
  editorTitleInput.value = f ? f.title : "";
  editorOriginalTitle = editorTitleInput.value;
  editorTextarea.value = body;
  editorOriginalText = editorTextarea.value;
  editorPendingAssets = f ? (await S.getJSON("assets:"+f.id, {})) : {};
  editorPreviewParts = [];
  editorPreviewPane.innerHTML = "";
  editorPreviewOn = false;
  editorTextarea.style.flex = "";
  editorPreviewScroll.style.flex = "";
  applyEditorPreviewState();
  raiseEditor();
  editorTextarea.focus();
  syncBackGuard();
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
  if(editorReturnScreen==="reader" && activeFile){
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
  return editorTextarea.value !== editorOriginalText || editorTitleInput.value !== editorOriginalTitle;
}
// desktop has room to show source and rendered preview side by side —
// no need to toggle between them there, see the 960px CSS breakpoint
export function isEditorSplitView(){ return window.innerWidth >= 960; }
// Every pause in typing used to rebuild the whole book — markdown, math,
// code colouring — which made a long book stutter in the side-by-side
// view. Each chapter keeps its rendered element for as long as its text
// is unchanged, so only the one being typed in is rendered again.
export function renderEditorPreviewContent(){
  const chunks = chapterChunks(editorTextarea.value, editorTitleInput.value.trim() || "제목 없음");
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
}
export function insertAtCursor(textarea, text){
  const start = textarea.selectionStart, end = textarea.selectionEnd;
  textarea.value = textarea.value.slice(0, start) + text + textarea.value.slice(end);
  textarea.selectionStart = textarea.selectionEnd = start + text.length;
  textarea.focus();
}
// CommonMark only accepts a bare link destination with no whitespace and
// balanced parentheses. A Windows/Android screenshot is named things like
// "스크린샷 2026-01-01 (1).png", which has both — and marked then renders
// the whole line as literal text, so the picture simply never appeared.
// Angle brackets are the escape hatch the spec provides.
export function mdLinkDest(name){
  return /[\s()<>]/.test(name) ? "<" + name.replace(/([<>\\])/g, "\\$1") + ">" : name;
}
export function mdLinkText(name){
  return name.replace(/([\[\]\\])/g, "\\$1");
}
// Two files can arrive under one name (two folders' worth of
// "screenshot.png"); without this the second overwrote the first and both
// references in the document resolved to the same picture.
export function uniqueAssetName(name){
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
export async function attachEditorImages(imgFiles){
  if(!imgFiles.length) return;
  const inserts = [];
  for(const imf of imgFiles){
    try{
      const url = await readFileAsDataURL(imf);
      const name = uniqueAssetName(imf.name);
      editorPendingAssets[name] = url;
      inserts.push("!["+mdLinkText(name.replace(/\.[^.]+$/,""))+"]("+mdLinkDest(name)+")");
    }catch(err){}
  }
  if(inserts.length){
    const needsLeadingBreak = editorTextarea.value.length && !editorTextarea.value.endsWith("\n");
    insertAtCursor(editorTextarea, (needsLeadingBreak ? "\n" : "") + inserts.join("\n") + "\n");
    // a chapter that already named this picture renders differently now
    editorPreviewParts = [];
    scheduleEditorPreviewRefresh();
  }
}
export let editorBody;
export function applyEditorPreviewState(){
  if(isEditorSplitView()){
    editorTextarea.classList.remove("hidden");
    editorPreviewScroll.classList.remove("hidden");
    renderEditorPreviewContent();
    return;
  }
  editorTextarea.classList.toggle("hidden", editorPreviewOn);
  editorPreviewScroll.classList.toggle("hidden", !editorPreviewOn);
  $("editorPreviewBtn").textContent = editorPreviewOn ? "편집" : "미리보기";
  if(editorPreviewOn){
    renderEditorPreviewContent();
    editorPreviewScroll.scrollTop = 0;
  }
}
export let editorPreviewDebounce = null;
export function scheduleEditorPreviewRefresh(){
  if(!editorOpen()) return;
  if(!isEditorSplitView() && !editorPreviewOn) return; // preview pane not visible right now, nothing to refresh
  clearTimeout(editorPreviewDebounce);
  editorPreviewDebounce = setTimeout(renderEditorPreviewContent, 250);
}

// Other modules read these directly and change them through here.
export function setEditingFileId(v){ return (editingFileId = v); }
export function setEditorOriginalTitle(v){ return (editorOriginalTitle = v); }
export function setEditorOriginalText(v){ return (editorOriginalText = v); }
export function setEditorSaving(v){ return (editorSaving = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initEditor(){
  editorScreen = $("editorScreen");
  editorTitleInput = $("editorTitleInput");
  editorTextarea = $("editorTextarea");
  editorPreviewScroll = $("editorPreviewScroll");
  editorPreviewPane = $("editorPreviewPane");
  $("editorImageBtn").addEventListener("click", ()=> $("editorImageInput").click());
  $("editorImageInput").addEventListener("change", (e)=>{
    const imgFiles = Array.from(e.target.files).filter(f=> IMAGE_EXT_RE.test(f.name));
    e.target.value = "";
    attachEditorImages(imgFiles);
  });
  editorBody = document.querySelector(".editor-body");
  editorBody.addEventListener("dragover", (e)=>{
    if(!isOsFileDrag(e)) return;
    e.preventDefault();
    editorBody.classList.add("drag-over");
  });
  editorBody.addEventListener("dragleave", (e)=>{
    if(e.target===editorBody || !editorBody.contains(e.relatedTarget)) editorBody.classList.remove("drag-over");
  });
  editorBody.addEventListener("drop", (e)=>{
    if(!isOsFileDrag(e)) return;
    e.preventDefault();
    editorBody.classList.remove("drag-over");
    const imgFiles = Array.from(e.dataTransfer.files || []).filter(f=> IMAGE_EXT_RE.test(f.name));
    attachEditorImages(imgFiles);
  });
  // pasting an image (e.g. a screenshot copied to the clipboard) attaches
  // it the same way — browsers give pasted images a blank/generic name, so
  // synthesize one instead of relying on file.name
  editorTextarea.addEventListener("paste", (e)=>{
    const items = Array.from(e.clipboardData && e.clipboardData.items || []);
    const imgItems = items.filter(it=> it.kind==="file" && it.type.startsWith("image/"));
    if(!imgItems.length) return; // let normal text paste proceed
    e.preventDefault();
    const imgFiles = imgItems.map((it,i)=>{
      const blob = it.getAsFile();
      const ext = (it.type.split("/")[1] || "png").replace("jpeg","jpg");
      return new File([blob], "pasted-image-"+Date.now()+(i?"-"+i:"")+"."+ext, {type: it.type});
    });
    attachEditorImages(imgFiles);
  });
  $("editorPreviewBtn").addEventListener("click", ()=>{ editorPreviewOn = !editorPreviewOn; applyEditorPreviewState(); });
}
