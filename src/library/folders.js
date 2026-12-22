import { later } from "../core/clock.js";
import {
  folders, files, libView, setLibView, folderPath, setFolderPath, expandedFolders, persistFolders,
  persistFiles
} from "../core/state.js";
import { renderAll } from "../ui/store.js";

/* ---------------- folder tree helpers ---------------- */
export function currentParentId(){ return folderPath.length ? folderPath[folderPath.length-1] : null; }
// A new book goes where the user is looking. 전체 and 미분류 leave the
// folder trail behind, and filing into it there put the book somewhere
// off screen.
export function newBookFolderId(){ return libView === "browse" ? currentParentId() : null; }
export function folderById(id){ return folders.find(f=>f.id===id); }
export function childFolders(parentId){ return folders.filter(f=>(f.parentId||null)===(parentId||null)); }
/* The tree is walked recursively in several places (the sidebar render,
   descendantFolderIds, folderPathLabel), all of which assume it really is
   a tree. Merging two libraries can break that assumption in two ways, and
   neither device did anything wrong on its own:

     - a cycle: A moves 가 into 나 while B moves 나 into 가. Each move is
       legal where it was made, and each device's own guard sees nothing
       to refuse. Merged, the walks never terminate — the sidebar render
       recurses until the stack dies, and the library will not open again
       after a reload either, because the data is still that shape.
     - an orphan: A deletes a folder while B is putting things inside it.
       The tombstone removes the folder everywhere, but the subfolder and
       the files that pointed at it survive with a parent that is gone, so
       they render nowhere at all — a book still counted under 전체 but
       reachable from no folder.

   Repairing costs one pass and only touches records that are already
   broken. Timestamps are bumped so the repair itself propagates instead
   of being overwritten by the copy that caused it. */
export function reconcileFolderTree(){
  const byId = new Map(folders.map(fo=> [fo.id, fo]));
  let changed = false;
  const now = Date.now();

  for(const fo of folders){
    if(!fo.parentId) continue;
    // parent gone: bring it up to the root rather than lose it
    if(!byId.has(fo.parentId)){
      fo.parentId = null; fo.updatedTs = now; changed = true;
      continue;
    }
    // walk up; anything that comes back to itself is a cycle
    const seen = new Set([fo.id]);
    let cur = byId.get(fo.parentId);
    while(cur){
      if(seen.has(cur.id)){ fo.parentId = null; fo.updatedTs = now; changed = true; break; }
      seen.add(cur.id);
      cur = cur.parentId ? byId.get(cur.parentId) : null;
    }
  }
  for(const f of files){
    if(f.folderId && !byId.has(f.folderId)){ f.folderId = null; f.updatedTs = now; changed = true; }
  }
  // and don't leave the breadcrumb standing somewhere that no longer exists
  const stranded = folderPath.findIndex(id=> !byId.has(id));
  if(stranded !== -1){
    setFolderPath(folderPath.slice(0, stranded));
    if(!folderPath.length && libView === "browse") setLibView("all");
  }
  expandedFolders.forEach(id=>{ if(!byId.has(id)) expandedFolders.delete(id); });
  return changed;
}
export function descendantFolderIds(id){
  const out=[id];
  childFolders(id).forEach(c=> out.push(...descendantFolderIds(c.id)));
  return out;
}
/* Every folder row asks for its subtree's file count, and each answer used
   to re-walk that subtree (childFolders scans all folders per step) and
   then scan every file — so drawing the sidebar cost roughly folders x
   files, repeated per row. One pass now counts direct children and rolls
   the totals up from the leaves, and the render reuses it. */
export let folderCountCache = null;
export function invalidateFolderCounts(){ folderCountCache = null; }
export function folderCounts(){
  if(folderCountCache) return folderCountCache;
  const direct = new Map(), kids = new Map();
  for(const fo of folders){
    direct.set(fo.id, 0);
    const p = fo.parentId || null;
    if(!kids.has(p)) kids.set(p, []);
    kids.get(p).push(fo.id);
  }
  for(const f of files){
    if(f.folderId && direct.has(f.folderId)) direct.set(f.folderId, direct.get(f.folderId) + 1);
  }
  const total = new Map();
  const walk = (id)=>{
    if(total.has(id)) return total.get(id);
    let n = direct.get(id) || 0;
    for(const k of (kids.get(id) || [])) n += walk(k);
    total.set(id, n);
    return n;
  };
  // reconcileFolderTree guarantees no cycles, so this terminates
  for(const fo of folders) walk(fo.id);
  folderCountCache = total;
  return total;
}
export function folderFileCount(id){ return folderCounts().get(id) || 0; }
export function folderPathLabel(id){
  const parts=[];
  let cur = folderById(id);
  while(cur){ parts.unshift(cur.name); cur = cur.parentId ? folderById(cur.parentId) : null; }
  return parts.join(" › ");
}
export function folderAncestorPath(id){
  const path=[];
  let cur = folderById(id);
  while(cur){ path.unshift(cur.id); cur = cur.parentId ? folderById(cur.parentId) : null; }
  return path;
}
export function moveFileToFolder(f, folderId){
  f.folderId = folderId || null;
  f.updatedTs = later(f.updatedTs);
  persistFiles();
}
export function moveFolderToParent(folderId, newParentId){
  const fo = folderById(folderId);
  if(!fo || folderId === newParentId) return;
  if(newParentId && descendantFolderIds(folderId).includes(newParentId)) return; // no cycles
  fo.parentId = newParentId || null;
  fo.updatedTs = later(fo.updatedTs);
  persistFolders();
}
// shared drop handler for both the tree and the 미분류 chip — reads
// whichever payload type dragstart attached (see file-card / tree-item
// dragstart handlers) and routes to the matching move function
export function handleTreeDrop(e, targetFolderId){
  const fileId = e.dataTransfer.getData("application/x-ss-file");
  const folderId = e.dataTransfer.getData("application/x-ss-folder");
  if(fileId){
    const f = files.find(x=>x.id===fileId);
    if(f) moveFileToFolder(f, targetFolderId);
  } else if(folderId){
    moveFolderToParent(folderId, targetFolderId);
  }
  if(targetFolderId) expandedFolders.add(targetFolderId); // reveal what just landed there
  renderAll();
}
