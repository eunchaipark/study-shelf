// Moving between shelves, searching them, and picking books on them.
import { syncBackGuard } from "../app/back.js";
import { folderPath, libView, searchQuery, setFolderPath, setLibView, setSearchQuery, expandedFolders } from "../core/state.js";
import { folderAncestorPath } from "../library/folders.js";
import { scheduleContentSearch } from "../library/search.js";
import { visibleFilesCached } from "../library/view.js";
import { closeLibDrawer } from "./overlays.js";
import { renderAll } from "./store.js";
import { ui, setUi } from "./ui-state.js";

const toTop = ()=>{ const el = document.getElementById("libMain"); if(el) el.scrollTop = 0; };

export function search(q){
  if(q === searchQuery) return;
  setSearchQuery(q);
  scheduleContentSearch();
  renderAll();
}
// a shelf picked from the sidebar: the whole of it, from the top
export function showShelf(view, path){
  if(searchQuery){ setSearchQuery(""); scheduleContentSearch(); }
  setLibView(view);
  setFolderPath(path || []);
  ui.picking = false; ui.picked = new Set();
  closeLibDrawer();
  renderAll();
  syncBackGuard();
  toTop();
}
export function showFolder(id){ expandedFolders.add(id); showShelf("browse", folderAncestorPath(id)); }
export function goUp(){
  if(libView === "browse" && folderPath.length > 1) showShelf("browse", folderPath.slice(0, -1));
  else showShelf("all");
}

let lastPicked = null;
// picking is something "back" closes, so the guard has to hear of it
function setPicks(picking, picked){ setUi({ picking, picked }); syncBackGuard(); }
export function startPicking(id){
  lastPicked = id || null;
  setPicks(true, new Set(id ? [id] : []));
}
export function stopPicking(){ if(ui.picking) setPicks(false, new Set()); }
export function togglePicked(id){
  const next = new Set(ui.picked);
  if(!next.delete(id)) next.add(id);
  lastPicked = id;
  setPicks(true, next);
}
// shift: everything between the last one picked and this one
export function pickThrough(id){
  const ids = visibleFilesCached().map(f=> f.id);
  const a = ids.indexOf(lastPicked), b = ids.indexOf(id);
  if(a < 0 || b < 0){ togglePicked(id); return; }
  setPicks(true, new Set([...ui.picked, ...ids.slice(Math.min(a, b), Math.max(a, b) + 1)]));
}
export function pickAll(){
  const ids = visibleFilesCached().map(f=> f.id);
  setUi({ picked: ids.every(id=> ui.picked.has(id)) ? new Set() : new Set(ids) });
}
