import { files, libView, searchQuery, sortMode } from "../core/state.js";
import { currentParentId } from "./folders.js";

export function sortFiles(arr){
  const a = arr.slice();
  if(sortMode==="name") return a.sort((x,y)=> String(x.title||"").localeCompare(String(y.title||""), "ko"));
  if(sortMode==="added") return a.sort((x,y)=> (y.createdTs||y.updatedTs) - (x.createdTs||x.updatedTs));
  if(sortMode==="progress") return a.sort((x,y)=> (((y.progress&&y.progress.pct)||0)) - (((x.progress&&x.progress.pct)||0)));
  return a.sort((x,y)=> y.updatedTs - x.updatedTs); // 'recent'
}
// how far a book has been read, and the two shelves that follow from it
export const DONE_AT = 0.995;
export const bookPct = (f)=> (f && f.progress && typeof f.progress.pct === "number") ? f.progress.pct : 0;
export const isDone = (f)=> bookPct(f) >= DONE_AT;
export const isReading = (f)=>{ const p = bookPct(f); return p > 0 && p < DONE_AT; };
// the books being read, the last one first
export const readingNow = ()=> files.filter(isReading).sort((a, b)=> (b.updatedTs || 0) - (a.updatedTs || 0));
// the one 최근 읽은 순 puts first, without sorting them all
export const latest = ()=> files.reduce((a, b)=> (b.updatedTs || 0) > (a.updatedTs || 0) ? b : a);
/* ---------------- file list ---------------- */
export function visibleFiles(){
  if(searchQuery.trim()){
    const q = searchQuery.trim().toLowerCase();
    return sortFiles(files.filter(f=> String(f.title||"").toLowerCase().includes(q)));
  }
  if(libView==="all") return sortFiles(files);
  if(libView==="reading") return sortFiles(files.filter(isReading));
  if(libView==="done") return sortFiles(files.filter(isDone));
  if(libView==="uncategorized") return sortFiles(files.filter(f=>!f.folderId));
  const pid = currentParentId();
  return sortFiles(files.filter(f=>(f.folderId||null) === pid));
}
// renderFolderRail's search label wants the same list renderFileList is
// about to build; sorting and filtering the library twice per keystroke
// was pure duplication
export let visibleCache = null;
export function invalidateVisible(){ visibleCache = null; }
export function visibleFilesCached(){
  if(!visibleCache) visibleCache = visibleFiles();
  return visibleCache;
}
