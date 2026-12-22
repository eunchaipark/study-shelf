import { syncBackGuard } from "../app/back.js";
import { $ } from "../core/dom.js";
import { files, persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { labelTitle, genId } from "../core/text.js";
import {
  editorScreen, editorTitleInput, editorTextarea, editingFileId, setEditingFileId,
  editorOriginalTitle, setEditorOriginalTitle, editorOriginalText, setEditorOriginalText,
  editorReturnScreen, editorPendingAssets, editorOpenedContentTs, editorSaving, setEditorSaving,
  closeEditor, editorIsDirty, applyEditorPreviewState, scheduleEditorPreviewRefresh
} from "./editor.js";
import { mdRefersTo } from "../import/upload.js";
import { newBookFolderId } from "../library/folders.js";
import { dropCachedContent, plainish } from "../library/search.js";
import { chapterChunks } from "../reader/chapters.js";
import { hlTsMap } from "../reader/highlights.js";
import { libraryScreen, activeFile, openBook } from "../reader/reader.js";
import { mergeBookmarks, setBookmarks, fileContentTs, inkTsMap } from "../sync/merge.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

export let editorResizeTimer = null;
/* Highlights and handwriting are filed under their chapter's position.
   An edit that added or removed a chapter ahead of them — even one line
   above the first heading, which creates a "들어가며" chapter — left every
   mark after it painted onto the wrong chapter. Old chapters are matched
   to new ones by what they contain: the same text, else a title found
   once on each side, else most of their lines carried over. Order is not
   assumed, so two chapters swapped still find each other. */
export function chapterLines(t){ return t.split("\n").map(s=> s.trim()).filter(s=> s.length > 3); }
// the share of a's lines that also appear in b
export function linesKept(a, b){
  const la = chapterLines(a);
  if(!la.length) return 0;
  const lb = new Set(chapterLines(b));
  let n = 0;
  for(const l of la) if(lb.has(l)) n++;
  return n / la.length;
}
export function matchChapters(oldChunks, newChunks){
  const map = new Map(), used = new Set();   // old index -> new index
  const take = (i, j)=>{ map.set(i, j); used.add(j); };
  const byText = new Map();
  newChunks.forEach((c, j)=>{ if(!byText.has(c.text)) byText.set(c.text, []); byText.get(c.text).push(j); });
  oldChunks.forEach((c, i)=>{ const js = byText.get(c.text); if(js && js.length) take(i, js.shift()); });
  const count = (list, key)=> list.filter(x=> x.title === key).length;
  const oldLeft = ()=> oldChunks.map((c, i)=> ({ i, title: c.title })).filter(x=> !map.has(x.i));
  const newLeft = ()=> newChunks.map((c, j)=> ({ j, title: c.title })).filter(x=> !used.has(x.j));
  const ol = oldLeft(), nl = newLeft();
  for(const o of ol){
    if(count(ol, o.title) !== 1 || count(nl, o.title) !== 1) continue;
    const n = nl.find(x=> x.title === o.title);
    if(!used.has(n.j)) take(o.i, n.j);
  }
  for(const o of oldLeft()){
    let best = -1, bestScore = 0.5;
    for(const n of newLeft()){
      const s = linesKept(oldChunks[o.i].text, newChunks[n.j].text);
      if(s > bestScore){ best = n.j; bestScore = s; }
    }
    if(best >= 0) take(o.i, best);
  }
  return map;
}
// Moves each chapter's marks to its new position. Every slot that
// changed gets a fresh clock, so sync carries the move to the other
// devices instead of their old copies coming back. Nothing is ever
// dropped: a chapter with no counterpart (merged into another, or
// rewritten past recognition) hands each highlight to the chapter that
// now holds its words, and its ink to the chapter that took most of its
// text — or leaves both where they were when that slot is still free.
export async function moveChapterMarks(f, oldChunks, newChunks, map){
  const now = Date.now(), oldCount = oldChunks.length, newCount = newChunks.length;
  if(!newCount) return;
  const plainNew = newChunks.map(c=> plainish(c.text));
  for(const kind of ["hl", "ink"]){
    const tsMap = kind === "hl" ? hlTsMap(f) : inkTsMap(f);
    const field = kind + "Chapters";
    const held = [...new Set([...Object.keys(tsMap).map(Number), ...(f[field] || [])])].filter(i=> i < oldCount);
    const lists = new Map();
    for(const i of held){
      const list = await S.getJSON(kind + ":" + f.id + ":" + i, []);
      if(Array.isArray(list) && list.length) lists.set(i, list);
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
          const words = h && h.text ? plainish(h.text) : "";
          let at = -1;
          if(words) plainNew.forEach((t, j)=>{ if(t.includes(words) && (at < 0 || Math.abs(j - i) < Math.abs(at - i))) at = j; });
          add(at >= 0 ? at : homeFor(i), [h]);
        }
      } else add(homeFor(i), list);
    }
    const nextTs = Object.assign({}, tsMap);
    const chapters = new Set(f[field] || []);
    const changed = [...new Set([...lists.keys(), ...dest.keys()])]
      .filter(j=> JSON.stringify(dest.get(j) || []) !== JSON.stringify(lists.get(j) || []));
    // clocks first, so a download of one of these chapters checking in
    // between knows it has been overtaken (see saveHighlights)
    for(const j of changed){
      nextTs[j] = now;
      if(dest.get(j) && dest.get(j).length) chapters.add(j); else chapters.delete(j);
    }
    f[kind + "Ts"] = nextTs;
    f[field] = [...chapters].sort((a, b)=> a - b);
    // arrivals first, departures after: a write that fails part-way
    // leaves a mark in two places rather than in none
    for(const j of changed){
      const list = dest.get(j);
      if(list && list.length) await S.put(kind + ":" + f.id + ":" + j, list);
    }
    for(const j of changed){
      if(!(dest.get(j) && dest.get(j).length)) await S.del(kind + ":" + f.id + ":" + j);
    }
  }
}
// Bookmarks follow their chapter the way marks do: to where it went, or
// to the chapter that now holds the words they were put on. A moved one
// gets a fresh time so the move reaches the other devices.
export function moveBookmarks(f, newChunks, map){
  const all = mergeBookmarks(f.bookmarks);
  if(!newChunks.length || !all.some(m=> !m.del)) return;
  const plainNew = newChunks.map(c=> plainish(c.text));
  let changed = false;
  const out = all.map(m=>{
    if(m.del) return m;
    let to = map.get(m.ch);
    if(to === undefined){
      const words = m.t ? plainish(m.t) : "";
      let at = -1;
      if(words) plainNew.forEach((t, j)=>{ if(t.includes(words) && (at < 0 || Math.abs(j - m.ch) < Math.abs(at - m.ch))) at = j; });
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
export async function saveEditorFileNow(){
  const title = labelTitle(editorTitleInput.value) || "제목 없음";
  const text = editorTextarea.value;
  const chapters = chapterChunks(text, title);
  const usedAssets = {};
  Object.keys(editorPendingAssets).forEach(name=>{ if(mdRefersTo(text, name)) usedAssets[name] = editorPendingAssets[name]; });
  const hasAssets = Object.keys(usedAssets).length > 0;
  const existing = editingFileId ? files.find(x=>x.id===editingFileId) : null;
  const originalVanished = !!editingFileId && !existing;
  // A sync brought in a newer version of this book while the editor was
  // open. Saving over it would erase that edit on every device without a
  // word, so this one is kept beside it as a copy instead.
  const changedElsewhere = !!existing && fileContentTs(existing) !== editorOpenedContentTs;
  // The text is stored before anything else moves. A write that failed
  // used to close the editor as though it had worked — the text was gone —
  // and advance the clock, so sync then sent the old body as the new one.
  const failed = ()=> toast("저장하지 못했어요 · 기기 저장 공간을 확인해주세요");
  const now = Date.now();
  if(existing && !changedElsewhere){
    const f = existing;
    // The clock moves the moment the write starts, not after it: a
    // download checking in between saw the old clock, wrote the other
    // device's text over this save, and the save then stamped that text
    // as its own — the typing was gone everywhere. Put back on failure.
    const was = { contentTs: f.contentTs, updatedTs: f.updatedTs };
    f.contentTs = now; f.updatedTs = now;
    try{ await S.put("file-content:"+f.id, text); }
    catch(e){ f.contentTs = was.contentTs; f.updatedTs = was.updatedTs; failed(); return; }
    if(hasAssets){ try{ await S.put("assets:"+f.id, usedAssets); }catch(e){} }
    else await S.del("assets:"+f.id);
    dropCachedContent(f.id);
    const oldChunks = chapterChunks(editorOriginalText, editorOriginalTitle.trim() || f.title);
    const map = matchChapters(oldChunks, chapters);
    try{ await moveChapterMarks(f, oldChunks, chapters, map); }catch(e){ console.warn("moving marks failed", e); }
    moveBookmarks(f, chapters, map);
    if(f.progress && typeof f.progress.chapterIdx === "number"){
      const to = map.get(f.progress.chapterIdx);
      let idx = to !== undefined ? to : f.progress.chapterIdx;
      idx = Math.max(0, Math.min(idx, chapters.length - 1));
      f.progress.chapterIdx = idx;   // travels with updatedTs, set below
    }
    f.title = title;
    f.chapterCount = chapters.length;
    f.updatedTs = now;
    f.contentTs = now;
    await persistFiles();
  } else {
    // reached for a genuinely new file, or because the one being edited
    // was deleted or changed underneath us; keeping the work as a new
    // file is then the only outcome that loses nothing
    const id = genId();
    try{ await S.put("file-content:"+id, text); }catch(e){ failed(); return; }
    if(hasAssets){ try{ await S.put("assets:"+id, usedAssets); }catch(e){} }
    files.push({
      id, name: title+".md",
      title: changedElsewhere ? labelTitle(title + " (사본)") : title,
      folderId: changedElsewhere ? (existing.folderId || null) : newBookFolderId(),
      chapterCount: chapters.length,
      createdTs: now,
      updatedTs: now,
      contentTs: now,
      progress: { chapterIdx: 0, pct: 0 }
    });
    await persistFiles();
  }
  if(originalVanished) toast("원본이 다른 기기에서 삭제돼서, 새 파일로 저장했어요");
  else if(changedElsewhere) toast("다른 기기에서 이 책이 수정돼서, 사본으로 저장했어요");
  const savedId = (originalVanished || changedElsewhere) ? null : editingFileId;
  const returnToReader = editorReturnScreen==="reader" && activeFile && savedId && activeFile.id===savedId;
  setEditorOriginalTitle(editorTitleInput.value);
  setEditorOriginalText(editorTextarea.value);
  editorScreen.classList.add("hidden");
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
  editorTextarea.addEventListener("input", scheduleEditorPreviewRefresh);
  editorTitleInput.addEventListener("input", scheduleEditorPreviewRefresh);
  window.addEventListener("resize", ()=>{
    clearTimeout(editorResizeTimer);
    editorResizeTimer = setTimeout(()=>{
      if(!editorScreen.classList.contains("hidden")) applyEditorPreviewState();
    }, 150);
  });
  $("editorBackBtn").addEventListener("click", ()=>{
    if(editorIsDirty() && !confirm("저장하지 않은 내용이 있어요. 나가시겠어요?")) return;
    closeEditor();
  });
}
