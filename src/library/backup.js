import {
  folders, files, customBg, setCustomBg, customText, setCustomText, readLine, setReadLine,
  readLineByScreen, setReadLineByScreen, setReadFamily, famOf, libraryReady, persistFolders,
  persistFiles, persistPrefs, prefsRecord, storeFiles
} from "../core/state.js";
import { bookData, readBook } from "../core/books.js";
import { pictureFor } from "../core/pictures.js";
import { S } from "../core/storage.js";
import { tr } from "../lang/index.js";
import { reconcileFolderTree } from "./folders.js";
import { holdMarks, markClock, markClocks, markKey, readMarks } from "../reader/marks.js";
import { mergeFontMaps, mergeKeyed, lineMap } from "../reader/reader.js";
import { applyReadStyle } from "../reader/type.js";
import {
  stableStr, mergeBookmarks, setBookmarks, fileContentTs, tombTs, fileTombstoned
} from "../sync/merge.js";
import { fb, pendingTombs, persistTombs } from "../sync/state.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

/* ---------------- taking your library with you ----------------------
   Everything lived in one browser's IndexedDB and one Firebase project,
   with no way out of either: nothing here could be read anywhere else,
   and nothing could be recovered if that project went away. A backup you
   cannot restore is only half a feature, so both directions are here. */
export function downloadBlob(filename, blob){
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(()=> URL.revokeObjectURL(url), 4000);
}
export const stamp = ()=>{
  const d = new Date();
  const p = n => String(n).padStart(2, "0");
  return d.getFullYear() + p(d.getMonth()+1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
};
// a filename the OS will actually accept, without losing the title
export function safeName(title){
  return String(title || tr("untitled")).replace(/[\\/:*?"<>|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) || tr("untitled");
}
// One self-contained .md: pictures are inlined, so the file opens with
// everything it needs in any editor rather than pointing at names that
// only ever existed inside this app.
export async function markdownOf(f){
  const { text, pics: assets } = await readBook(f);
  if(text == null) return null;
  let out = text;
  if(Object.keys(assets).length){
    // found the way the reader finds it, so the export carries each picture
    // the reader shows
    const lookup = (dest)=>{
      const d = dest.replace(/^<([\s\S]*)>$/, "$1");
      return /^(https?:|data:)/i.test(d) ? null : pictureFor(assets, d);
    };
    // alt text may carry escaped brackets (as mdLinkText writes them), and
    // a bare path one level of parentheses ("image(1).png")
    out = out.replace(/(!\[(?:\\.|[^\]\\\n])*\]\()(<[^>\n]*>|(?:[^()\s]|\([^()\s]*\))+)/g, (m, pre, dest)=>{ const url = lookup(dest); return url ? pre + url : m; });
    out = out.replace(/(<img\b[^>]*?\bsrc=["'])([^"']+)/gi, (m, pre, src)=>{ const url = lookup(src); return url ? pre + url : m; });
  }
  return out;
}
export async function exportFileAsMarkdown(f){
  const out = await markdownOf(f).catch(()=> null);
  if(out == null){ toast(tr("book.noText")); return; }
  downloadBlob(safeName(f.title) + ".md", new Blob([out], { type: "text/markdown;charset=utf-8" }));
}
async function buildBackup(){
  const content = {}, assets = {}, marks = { ink: {}, hl: {} }, books = [];
  // each record under the clocks of what goes in with it: a sync may change
  // both while the rest is gathered
  for(const f of files.slice()){
    const { text, pics, at } = await readBook(f), rec = { ...f, contentTs: text == null ? 0 : at };
    if(text != null) content[f.id] = text;
    if(Object.keys(pics).length) assets[f.id] = pics;
    for(const kind of ["ink", "hl"]){
      const clocks = rec[kind + "Ts"] = {};
      for(const idx of Object.keys(markClocks(kind, f))){
        const { list, at } = await readMarks(kind, f, Number(idx));
        clocks[idx] = at;
        if(list.length) marks[kind][f.id+":"+idx] = list;
      }
    }
    books.push(rec);
  }
  return {
    app: "study-shelf", version: 1, exportedAt: Date.now(),
    folders, files: books,
    prefs: prefsRecord(),
    content, assets, ...marks,
  };
}
export async function exportBackup(){
  toast(tr("backup.making"));
  try{
    const data = await buildBackup();
    downloadBlob("study-shelf-" + stamp() + ".json",
      new Blob([JSON.stringify(data)], { type: "application/json" }));
    const n = Object.keys(data.content).length, without = data.files.length - n;
    toast(tr("backup.done", { n }) + (without ? " · " + tr("backup.without", { n: without }) : ""));
  }catch(e){
    console.warn("backup failed", e);
    toast(tr("backup.failed"));
  }
}
// Keeps each backed-up chapter's marks only where they are newer than
// this device's. Returns whether anything was taken.
async function takeBackupMarks(rec, backupRec, marks){
  const newer = marks.filter(m=> Array.isArray(m.list) && Number.isInteger(m.idx) && m.idx >= 0)
    .map(m=> ({ ...m, at: markClock(m.kind, backupRec, m.idx) || backupRec.updatedTs || 1 }))
    .filter(m=> m.at > markClock(m.kind, rec, m.idx));
  if(!newer.length) return false;
  const putBack = holdMarks(rec, newer);
  try{ await storeFiles(Object.fromEntries(newer.map(m=> [markKey(m.kind, rec, m.idx), m.list]))); }
  catch(e){ putBack(); return false; }
  return true;
}
// Merges rather than replaces, and never deletes: restoring onto a device
// that has moved on since should not throw its newer work away.
export async function importBackup(file){
  let data;
  try{ data = JSON.parse(await file.text()); }
  catch(e){ toast(tr("backup.notRead")); return; }
  if(!data || data.app !== "study-shelf" || !Array.isArray(data.files)){
    toast(tr("backup.notOurs"));
    return;
  }
  await libraryReady;
  let added = 0, updated = 0;
  // A book deleted since the backup was made would be deleted again by
  // the next sync: its tombstone is newer than anything in the backup.
  // Restoring it is a decision made now, so it is dated now.
  let cloudTombs = {};
  if(fb && fb.currentUser){
    try{
      const snap = await fb.fsMod.getDoc(fb.fsMod.doc(fb.db, "users", fb.currentUser.uid, "library", "deleted"));
      if(snap.exists()) cloudTombs = snap.data().ids || {};
    }catch(e){}
  }
  // ink and highlights from the backup, by book
  const marksByFile = new Map();
  for(const kind of ["ink", "hl"]){
    for(const key of Object.keys(data[kind] || {})){
      const [fid, idx] = key.split(":");
      if(!marksByFile.has(fid)) marksByFile.set(fid, []);
      marksByFile.get(fid).push({ kind, idx: Number(idx), list: data[kind][key] });
    }
  }
  const folderById2 = new Map(folders.map(fo=> [fo.id, fo]));
  for(const fo of (data.folders || [])){
    const mine = folderById2.get(fo.id);
    if(!mine){
      folders.push(Object.assign({}, fo));
      // it may have been deleted since, like a book below
      delete pendingTombs.folders[fo.id];
      pendingTombs.revive[fo.id] = true;
    }
    else if((fo.updatedTs||0) > (mine.updatedTs||0)) Object.assign(mine, fo);
  }
  const fileById = new Map(files.map(f=> [f.id, f]));
  for(const f of data.files){
    const mine = fileById.get(f.id);
    const incomingNewer = !mine || (f.updatedTs||0) > (mine.updatedTs||0);
    // contentTs says which body this device holds, so it has to follow
    // the body that is actually kept. Copying it across with the rest of
    // the record could leave a body here labelled "none" (never uploaded
    // again) or "none" labelled as a body. The body also goes by its own
    // clock, as in sync: an older backup body never replaces a newer one.
    const myBodyTs = mine ? fileContentTs(mine) : 0;
    const body = data.content ? data.content[f.id] : null;
    const backupBodyTs = fileContentTs(f) || f.updatedTs || 1;
    let takeBody = body != null && (myBodyTs === 0 || backupBodyTs > myBodyTs);
    if(takeBody){
      const pics = data.assets && data.assets[f.id];
      try{ await S.putAll(bookData(f.id, body, pics)); }
      catch(e){ takeBody = false; } // not stored, so not claimed
    }
    const bodyTs = takeBody ? backupBodyTs : myBodyTs;
    // The clocks say what this device holds, so they are never copied
    // across with the rest of the record; each follows what is kept.
    const fields = Object.assign({}, f);
    // bookmarks are merged one by one below, as in sync, never copied over
    for(const k of ["contentTs", "inkTs", "hlTs", "inkChapters", "hlChapters", "bookmarks"]) delete fields[k];
    let rec = mine;
    let bmTook = false;
    if(!mine){
      rec = Object.assign(fields, { contentTs: bodyTs, inkTs: {}, hlTs: {}, inkChapters: [], hlChapters: [] });
      setBookmarks(rec, mergeBookmarks(f.bookmarks));
      if(pendingTombs.ids[f.id]) delete pendingTombs.ids[f.id];
      pendingTombs.revive[f.id] = true;
      const tomb = cloudTombs[f.id];
      if(tomb && fileTombstoned(tomb, rec)) rec.updatedTs = Math.max(rec.updatedTs || 0, tombTs(tomb) + 1);
      files.push(rec);
      added++;
    }
    else if(incomingNewer || takeBody){
      const prevProg = mine.progress;
      if(incomingNewer) Object.assign(mine, fields);
      if(incomingNewer){
        const fonts = mergeFontMaps(prevProg, f.progress, true);
        if(Object.keys(fonts).length){
          const base = (mine.progress && typeof mine.progress === "object") ? mine.progress : {};
          mine.progress = Object.assign({}, base, { fontByScreen: fonts });
        }
      }
      mine.contentTs = bodyTs;
      updated++;
    }
    if(mine){
      const merged = mergeBookmarks(mine.bookmarks, f.bookmarks);
      if(stableStr(merged) !== stableStr(mergeBookmarks(mine.bookmarks))){ setBookmarks(mine, merged); bmTook = true; }
    }
    // Ink and highlights go chapter by chapter on their own clocks, as in
    // sync. They used to be written over whatever was here, newer or not,
    // while the clocks stayed put — so the newer marks were gone and sync
    // couldn't even tell anything had changed.
    if((await takeBackupMarks(rec, f, marksByFile.get(f.id) || []) || bmTook) && mine && !(incomingNewer || takeBody)) updated++;
  }
  if(data.prefs){
    setReadLine(Number(data.prefs.readLine) || readLine);
    setReadLineByScreen(mergeKeyed(readLineByScreen, lineMap(data.prefs.readLineByScreen), true));
    const fam = famOf(data.prefs);
    if(fam) setReadFamily(fam);
    setCustomBg(data.prefs.customBg || customBg);
    setCustomText(data.prefs.customText || customText);
    await persistPrefs();
    applyReadStyle();
  }
  reconcileFolderTree();
  await persistTombs();
  await persistFolders();
  await persistFiles();
  renderAll();
  toast(tr("backup.restored", { added, updated }));
}
