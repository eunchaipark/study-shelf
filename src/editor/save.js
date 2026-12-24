import { syncBackGuard } from "../app/back.js";
import { readerScreenVisible } from "../app/screens.js";
import { bookData } from "../core/books.js";
import { later } from "../core/clock.js";
import { picturesIn } from "../core/pictures.js";
import { files, keepFiles, setFiles } from "../core/state.js";
import { labelTitle, genId } from "../core/text.js";
import { tr } from "../lang/index.js";
import {
  editorOpen, lowerEditor, editorTitleInput, editorTextarea, editorField, editingFileId, setEditingFileId,
  editorOriginalTitle, setEditorOriginalTitle, editorOriginalText, setEditorOriginalText,
  editorReturnScreen, editorPendingAssets, editorOpenedContentTs, editorSaving, goOnFrom, setEditorSaving,
  applyEditorPreviewState, opening, scheduleEditorPreviewRefresh
} from "./editor.js";
import { keepDraft } from "./draft.js";
import { newBookFolderId } from "../library/folders.js";
import { dropCachedContent, plainish } from "../library/search.js";
import { isDone } from "../library/view.js";
import { chapterChunks, headingOf } from "../reader/chapters.js";
import { holdMarks, markClock, markClocks, readMarks } from "../reader/marks.js";
import { linesKept, matchChapters } from "../reader/match.js";
import { savedChapter, savedPlace } from "../reader/progress.js";
import { libraryScreen, activeFile, openBook } from "../reader/reader.js";
import { mergeBookmarks, setBookmarks, fileContentTs } from "../sync/merge.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

let editorResizeTimer = null;
// of the chapters that hold these words, the nearest to where they were; -1 for none
const chapterWith = (plain, words, from)=> !words ? -1 : plain.reduce((at, t, j)=> t.includes(words) && (at < 0 || Math.abs(j - from) < Math.abs(at - from)) ? j : at, -1);
// Where each chapter's marks go: the lists that are other ones once the text
// is newChunks, [{ kind, idx, list, from }]. Every slot that changes is saved with a
// fresh clock, so sync carries the move to the other devices instead of their
// old copies coming back. Nothing is ever dropped: a chapter with no
// counterpart (merged into another, or rewritten past recognition) hands each
// highlight to the chapter that now holds its words, and its ink to the
// chapter that took most of its text — or leaves both where they were when
// that slot is still free.
async function movedMarks(f, oldChunks, newChunks, map){
  const oldCount = oldChunks.length, newCount = newChunks.length, moved = [];
  if(!newCount) return moved;
  const plainNew = newChunks.map(c=> plainish(c.text));
  for(const kind of ["hl", "ink"]){
    const held = [...new Set([...Object.keys(markClocks(kind, f)).map(Number), ...(f[kind + "Chapters"] || [])])].filter(i=> i < oldCount);
    const lists = new Map();
    for(const i of held){
      const { list } = await readMarks(kind, f, i);
      if(list.length) lists.set(i, list);
    }
    if(![...lists.keys()].some(i=> map.get(i) !== i)) continue;   // nothing moves
    const arriving = new Set([...lists.keys()].filter(i=> map.has(i)).map(i=> map.get(i)));
    const homeFor = (i)=>{
      let best = -1, bestScore = 0;
      newChunks.forEach((c, j)=>{ const s = linesKept(oldChunks[i].text, c.text); if(s > bestScore){ best = j; bestScore = s; } });
      if(best >= 0) return best;
      return (i < newCount && !arriving.has(i)) ? i : Math.min(i, newCount - 1);
    };
    const dest = new Map();
    const add = (j, items)=>{ if(!dest.has(j)) dest.set(j, []); dest.get(j).push(...items); };
    for(const [i, list] of lists){
      if(map.has(i)){ add(map.get(i), list); continue; }
      if(kind === "hl"){
        for(const h of list){
          const at = chapterWith(plainNew, plainish((h && h.text) || ""), i);
          add(at >= 0 ? at : homeFor(i), [h]);
        }
      } else add(homeFor(i), list);
    }
    for(const idx of new Set([...lists.keys(), ...dest.keys()])){
      const list = dest.get(idx) || [], from = lists.get(idx) || [];
      if(JSON.stringify(list) !== JSON.stringify(from)) moved.push({ kind, idx, list, from });
    }
  }
  return moved;
}
const markClocksOf = (f)=> JSON.stringify([markClocks("hl", f), markClocks("ink", f)]);
// Bookmarks follow their chapter the way marks do: to where it went, or
// to the chapter that now holds the words they were put on. A moved one
// gets a fresh time so the move reaches the other devices.
function moveBookmarks(f, newChunks, map){
  const all = mergeBookmarks(f.bookmarks);
  if(!newChunks.length || !all.some(m=> !m.del)) return;
  const plainNew = newChunks.map(c=> plainish(c.text));
  let changed = false;
  const out = all.map(m=>{
    if(m.del) return m;
    let to = map.get(m.ch);
    if(to === undefined){
      const at = chapterWith(plainNew, plainish(m.t || ""), m.ch);
      to = at >= 0 ? at : m.ch;
    }
    to = Math.max(0, Math.min(to, newChunks.length - 1));
    if(to === m.ch) return m;
    changed = true;
    // One past its own time, not the clock's: enough to replace the copy
    // that still points at the old chapter, but not to outrank a removal
    // another device made meanwhile (stamped "now", the move brought a
    // bookmark deleted offline back to life), nor to lose to a copy made
    // on a device whose clock runs ahead.
    return Object.assign({}, m, { ch: to, ts: m.ts + 1 });
  });
  if(changed) setBookmarks(f, out);
}
export async function saveEditorFile(){
  // a second tap while the first save was still writing made a second copy
  if(editorSaving) return;
  setEditorSaving(true);
  try{ await saveEditorFileNow(); }
  finally{ setEditorSaving(false); }
}
async function saveEditorFileNow(){
  // Looked up once, now: before all of it is stored this text may have been left,
  // and what the editor says of itself be about another book.
  const begun = opening, id = editingFileId, openedTs = editorOpenedContentTs, oldText = editorOriginalText, oldTitle = editorOriginalTitle;
  const named = editorTitleInput.value, title = labelTitle(named) || tr("untitled");
  const text = editorField.value;
  const chapters = chapterChunks(text, title);
  const pics = picturesIn(text, editorPendingAssets);
  // What moves along with the text is worked out before anything is changed,
  // and again if marks came in from another device meanwhile.
  let f, changedElsewhere, was = [], map = null, moved = [], seen = null;
  for(;;){
    f = id ? files.find(x=> x.id === id) : null;
    // A sync brought in a newer version of this book while the editor was
    // open. Saving over it would erase that edit on every device without a
    // word, so this one is kept beside it as a copy instead.
    changedElsewhere = !!f && fileContentTs(f) !== openedTs;
    if(!f || changedElsewhere || seen === markClocksOf(f)) break;
    seen = markClocksOf(f);
    was = chapterChunks(oldText, oldTitle.trim() || f.title);
    map = matchChapters(was, chapters);
    moved = await movedMarks(f, was, chapters, map).catch((e)=>{ console.warn("marks not moved", e); return []; });
  }
  const originalVanished = !!id && !f;
  // All of it is stored or nothing is, in one write begun the moment the
  // clocks move. Stored one after the other, an app closed in between was left
  // with the new text and the old chapters' marks; and a download checking in
  // between saw the old clock and wrote another device's text over this one.
  // A write that failed used to close the editor as though it had worked.
  let kept = f;            // what it is stored as
  const now = f ? later(Math.max(fileContentTs(f), f.updatedTs || 0)) : Date.now();
  if(f && !changedElsewhere){
    const { contentTs, updatedTs, title: name, chapterCount, progress: p, bookmarks } = f;
    const putBack = holdMarks(f, moved.map(m=> ({ ...m, at: later(markClock(m.kind, f, m.idx)) })));
    moveBookmarks(f, chapters, map);
    if(p && typeof p.chapterIdx === "number"){
      // the words that were being read are looked for in the chapter they went to
      const from = savedChapter(p, was).ch, to = map.has(from) ? map.get(from) : savedChapter(p, chapters).ch;
      // read to the end is read to the end, unless there is more after it now
      const part = Math.max(0, Math.min(1, (p.pct || 0) * was.length - p.chapterIdx));
      const pct = isDone(f) && chapters.length - to <= was.length - from ? p.pct : (to + part) / chapters.length;
      f.progress = { ...p, chapterIdx: to, pct, ...(savedPlace(p) && { at: { ...p.at, c: to, h: headingOf(chapters[to]) } }) };
    }
    Object.assign(f, { title, chapterCount: chapters.length, contentTs: now, updatedTs: now });
    try{ await keepFiles(bookData(f.id, text, pics), pics ? [] : ["assets:"+f.id]); }
    catch(e){
      putBack();
      if(f.contentTs === now) f.contentTs = contentTs;
      if(f.updatedTs === now){ Object.assign(f, { title: name, chapterCount, updatedTs, progress: p }); setBookmarks(f, bookmarks || []); }
      return;
    }
    dropCachedContent(f.id);
  } else {
    // reached for a genuinely new file, or because the one being edited
    // was deleted or changed underneath us; keeping the work as a new
    // file is then the only outcome that loses nothing
    const rec = {
      id: genId(), name: title+".md",
      title: changedElsewhere ? labelTitle(tr("editor.copyOf", { title })) : title,
      folderId: changedElsewhere ? (f.folderId || null) : newBookFolderId(),
      chapterCount: chapters.length,
      createdTs: now,
      updatedTs: now,
      contentTs: now,
      progress: { chapterIdx: 0, pct: 0 }
    };
    files.push(kept = rec);
    try{ await keepFiles(bookData(rec.id, text, pics)); }
    catch(e){ setFiles(files.filter(x=> x !== rec)); return; }
  }
  if(originalVanished) toast(tr("editor.savedAsNew"));
  else if(changedElsewhere) toast(tr("editor.savedAsCopy"));
  const savedId = (originalVanished || changedElsewhere) ? null : id;
  // It was left while it was being stored, and another text may have been begun
  // since: that one stays open, and its draft is kept.
  if(begun !== opening){
    if(!editorOpen() && readerScreenVisible() && activeFile && f && activeFile.id === f.id) await openBook(f.id);
    else renderAll();
    return;
  }
  // More was written since: it stays open, on what is stored now.
  if(editorField.value !== text || editorTitleInput.value !== named){
    goOnFrom(kept.id, now, named, text);
    keepDraft();
    renderAll();
    return;
  }
  const returnToReader = editorReturnScreen==="reader" && activeFile && savedId && activeFile.id===savedId;
  setEditorOriginalTitle(editorTitleInput.value);
  setEditorOriginalText(editorField.value);
  lowerEditor();
  setEditingFileId(null);
  if(returnToReader){
    await openBook(savedId); // re-reads the just-saved content into the reader
  } else {
    libraryScreen.classList.remove("hidden");
    renderAll();
    syncBackGuard();
  }
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initSave(){
  for(const field of [editorTextarea, editorTitleInput]) field.addEventListener("input", ()=>{ scheduleEditorPreviewRefresh(field === editorTextarea); keepDraft(); });
  window.addEventListener("resize", ()=>{
    clearTimeout(editorResizeTimer);
    editorResizeTimer = setTimeout(()=>{
      if(editorOpen()) applyEditorPreviewState();
    }, 150);
  });
}
