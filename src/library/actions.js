/* What the menus and windows do to books and folders. */
import { later } from "../core/clock.js";
import { S } from "../core/storage.js";
import {
  expandedFolders, files, folderPath, folders, persistFiles, persistFolders, setFiles, setFolderPath, setFolders, setLibView
} from "../core/state.js";
import { genId, labelTitle } from "../core/text.js";
import { hlTsMap } from "../reader/highlights.js";
import { pendingTombs, persistTombs, tombFor } from "../sync/state.js";
import { renderAll } from "../ui/store.js";
import { descendantFolderIds } from "./folders.js";
import { dropCachedContent } from "./search.js";

const bookById = (id)=> files.find(f=> f.id === id);

export function renameBook(id, value){
  const f = bookById(id), title = labelTitle(value);
  if(!f || !title) return false;
  f.title = title;
  f.updatedTs = later(f.updatedTs);
  persistFiles();
  renderAll();
  return true;
}

export function moveBooks(ids, folderId){
  let moved = 0;
  for(const id of ids){
    const f = bookById(id);
    if(!f || (f.folderId || null) === (folderId || null)) continue;
    f.folderId = folderId || null;
    f.updatedTs = later(f.updatedTs);
    moved++;
  }
  if(moved){ persistFiles(); renderAll(); }
  return moved;
}

// One book or many, the same way. The records are looked up now: a sync may
// have brought newer ones in since the menu was opened, and a tombstone made
// from the older one would lose to the edit it never saw.
export async function deleteBooks(ids){
  const gone = [];
  for(const id of ids){
    const f = bookById(id);
    if(!f) continue;
    // recorded before anything else, and kept until a sync has told the
    // cloud — whenever that is — so the delete can't be lost on the way
    const tomb = tombFor(f);
    pendingTombs.ids[f.id] = tomb;
    delete pendingTombs.revive[f.id];   // deleted again since it was restored
    gone.push({ f, tomb });
  }
  if(!gone.length) return 0;
  const goneIds = new Set(gone.map(g=> g.f.id));
  setFiles(files.filter(x=> !goneIds.has(x.id)));
  renderAll();
  await persistTombs();
  await persistFiles(400);
  // In one transaction, and queued before that sync can begin: a book edited
  // on another device comes back with its marks, and one-by-one deletes still
  // running by then would erase what had just been restored. For the same
  // reason a book already back on the shelf is left alone.
  const keys = [];
  for(const { f, tomb } of gone){
    dropCachedContent(f.id);
    if(bookById(f.id)) continue;
    keys.push("file-content:"+f.id, "assets:"+f.id);
    for(const idx of tomb.ink) keys.push("ink:"+f.id+":"+idx);
    for(const idx of Object.keys(hlTsMap(f))) keys.push("hl:"+f.id+":"+idx);
  }
  await S.del(...keys);
  return gone.length;
}

export function createFolder(value, parentId){
  const name = value.trim();
  if(!name) return false;
  folders.push({id:genId(), name, parentId: parentId || null, updatedTs: Date.now()});
  persistFolders();
  if(parentId) expandedFolders.add(parentId);
  renderAll();
  return true;
}

export function renameFolder(id, value){
  const fo = folders.find(x=> x.id === id), name = value.trim();
  if(!fo || !name) return false;
  fo.name = name;
  fo.updatedTs = later(fo.updatedTs);
  persistFolders();
  renderAll();
  return true;
}

// Into another folder, or to the top; not into itself or one of its own.
export function moveFolder(id, parentId){
  const fo = folders.find(x=> x.id === id), to = parentId || null;
  if(!fo || (fo.parentId || null) === to || descendantFolderIds(id).includes(to)) return;
  fo.parentId = to;
  fo.updatedTs = later(fo.updatedTs);
  persistFolders();
  if(to) expandedFolders.add(to);      // to be seen where it went
  renderAll();
}

// what deleting a folder would take with it, for the question asked first
export function folderContents(id){
  const ids = new Set(descendantFolderIds(id));
  return { ids, books: files.filter(f=> f.folderId && ids.has(f.folderId)).length, subfolders: ids.size > 1 };
}
export async function deleteFolder(id){
  const { ids } = folderContents(id);
  files.forEach(f=>{ if(f.folderId && ids.has(f.folderId)){ f.folderId = null; f.updatedTs = later(f.updatedTs); } });
  const removed = folders.filter(fo=> ids.has(fo.id));
  setFolders(folders.filter(fo=> !ids.has(fo.id)));
  if(folderPath.some(x=> ids.has(x))){
    const path = folderPath.slice(0, folderPath.findIndex(x=> ids.has(x)));
    setFolderPath(path);
    setLibView(path.length ? "browse" : "all");
  }
  expandedFolders.delete(id);
  const now = Date.now();
  removed.forEach(fo=>{ pendingTombs.folders[fo.id] = { ts: fo.updatedTs || now, at: now }; });
  renderAll();
  await persistTombs();
  await persistFiles();
  await persistFolders();
}
