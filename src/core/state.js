import { S } from "./storage.js";
import { settledTitle } from "./text.js";
import { reconcileFolderTree } from "../library/folders.js";
import { lineMap } from "../reader/reader.js";
import { fileContentTs } from "../sync/merge.js";
import { scheduleSync } from "../sync/schedule.js";
import { setPrefsUpdatedTs, prefsUpdatedTs, bumpLibraryRev, setPendingTombs } from "../sync/state.js";

/* ---------------- library state ---------------- */
export let folders = [];   // [{id, name, parentId}]  parentId=null -> root-level folder
export let files = [];     // [{id, name, title, folderId, chapterCount, createdTs, updatedTs, progress:{chapterIdx,fontSize,fontByScreen,theme}}]
export let libView = "all";    // 'all' | 'reading' | 'done' | 'uncategorized' | 'browse' (inside a folder)
export let folderPath = [];    // folder id trail for the drill-down view; [] = library root
export let expandedFolders = new Set(); // tablet/desktop tree view: which folder ids are expanded
export let searchQuery = "";   // when non-empty, overrides libView with a flat title search
export let sortMode = "recent"; // 'recent' | 'name' | 'added' | 'progress'
export let density = "comfortable"; // 'comfortable' | 'compact'
export let customBg = "#faf9f6";   // reader "직접" theme colors — global, shared across books
export let customText = "#1d1e21";
export let readLine = 1.85;        // the spacing last chosen
export let readLineByScreen = {};  // phone / tablet / desk each keep their own once set
export let readFamily = "sans";    // typeface is a reading habit, shared across books and screens
// what each typeface choice sets the text in. A version that doesn't know
// a choice falls back to its own default and leaves the synced setting alone.
export const READ_FAMILIES = {
  serif: "'Noto Serif KR', serif",
  maru: "'MaruBuri', 'Noto Serif KR', serif",
  sans: "var(--sans-font)",
};
export const isReadFamily = (v)=> typeof v === "string" && Object.prototype.hasOwnProperty.call(READ_FAMILIES, v);
// 명조 was the default until the whole app went over to one face, so a
// saved "serif" doesn't say anyone chose it. Settings saved since carry
// famV: 2, and only a 명조 saved with it is a choice; one without it — from
// before, or from a device not yet updated — reads as 고딕. Read the same
// way everywhere and never written back on its own, so no device's clock
// moves and a choice made elsewhere can't be overwritten by it.
export const FAM_V = 2;
export const famMarked = (p)=> !!p && (Number(p.famV) || 0) >= FAM_V;   // a later version's mark counts too
export function famOf(p){
  if(!p || !isReadFamily(p.readFamily)) return null;
  return (p.readFamily === "serif" && !famMarked(p)) ? "sans" : p.readFamily;
}
// whether the settings saved here carry the mark. A device still on the
// old version that took a marked 명조 from the cloud kept it here without
// the mark, under the cloud's own clock; updated, it would read 고딕 and,
// the clocks being equal, never look at the cloud's copy again.
export let prefsMarked = false;
export let turnMotion = "";        // "" until loaded, then off | normal | slow
// IndexedDB's initial open+read is async, so a file dropped/uploaded in the
// first instant after page load could otherwise race loadLibrary()'s
// reassignment of `files` and get silently overwritten. Anything that
// pushes into `files`/`folders` awaits this first.
export let markLibraryReady;
export const libraryReady = new Promise(resolve => { markLibraryReady = resolve; });
export async function loadLibrary(){
  folders = await S.getJSON("app:folders", []);
  files = await S.getJSON("app:files", []);
  const tombs = await S.getJSON("app:pendingTombs", null);
  setPendingTombs({ ids: (tombs && tombs.ids) || {}, folders: (tombs && tombs.folders) || {}, revive: (tombs && tombs.revive) || {} });
  // a library saved in a broken shape must not be able to hang the app on
  // every subsequent launch
  // titles saved before they were being cleaned still carry the markup
  // The clock is left alone: moved, a book deleted elsewhere under the old
  // clock read as edited after the delete and came back. Sync doesn't
  // count a cleanup-only difference as a change (publishedSig).
  let filesFixed = false;
  files.forEach(f=>{
    const clean = settledTitle(f.title);
    if(clean && clean !== f.title){ f.title = clean; filesFixed = true; }
  });
  // A record's contentTs says which body this device holds. A sync that
  // failed to download a book used to leave that clock reading as if it
  // had succeeded, so the book sat on the shelf, unopenable, and was never
  // fetched again. Nothing is syncing yet at this point, so correcting
  // the clock here can't race a download or an upload.
  const bodyKeys = await S.keys("file-content:");
  if(bodyKeys){
    const haveBody = new Set(bodyKeys);
    files.forEach(f=>{
      if(fileContentTs(f) > 0 && !haveBody.has("file-content:"+f.id)){ f.contentTs = 0; filesFixed = true; }
      // The reverse: a body here under a clock that says "none". The older
      // version stored a download before fetching its pictures and, when
      // that fetch failed, never set the clock — so the body was neither
      // used nor ever uploaded, and could be thrown away as missing. The
      // oldest possible version keeps it: any real one in the cloud still
      // wins, and if the cloud has none, this one goes up.
      else if(f.contentTs === 0 && haveBody.has("file-content:"+f.id)){ f.contentTs = 1; filesFixed = true; }
    });
  }
  const reconciled = reconcileFolderTree();
  if(reconciled) await S.setJSON("app:folders", folders);
  if(filesFixed || reconciled) await S.setJSON("app:files", files);
}
export async function persistFolders(){ bumpLibraryRev(); await S.setJSON("app:folders", folders); scheduleSync(); }
export async function persistFiles(syncDelay){ bumpLibraryRev(); await S.setJSON("app:files", files); scheduleSync(syncDelay); }
export async function loadPrefs(){
  const prefs = await S.getJSON("app:prefs", {});
  sortMode = prefs.sortMode || "recent";
  density = prefs.density || "comfortable";
  customBg = prefs.customBg || "#faf9f6";
  customText = prefs.customText || "#1d1e21";
  readLine = Number(prefs.readLine) || 1.85;
  readLineByScreen = lineMap(prefs.readLineByScreen);
  readFamily = famOf(prefs) || "sans";
  // never chosen: take the system's word for it
  turnMotion = ["off","normal","slow"].includes(prefs.turnMotion) ? prefs.turnMotion
    : ((window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) ? "off" : "normal");
  setPrefsUpdatedTs(prefs.updatedTs || 0);
  prefsMarked = famMarked(prefs);
}
export async function persistPrefs(){
  setPrefsUpdatedTs(Date.now());
  prefsMarked = true;
  await S.setJSON("app:prefs", {sortMode, density, customBg, customText, readLine, readLineByScreen, readFamily, famV: FAM_V, turnMotion, updatedTs: prefsUpdatedTs});
  scheduleSync();
}

// Other modules read these directly and change them through here.
export function setFolders(v){ return (folders = v); }
export function setFiles(v){ return (files = v); }
export function setLibView(v){ return (libView = v); }
export function setFolderPath(v){ return (folderPath = v); }
export function setSearchQuery(v){ return (searchQuery = v); }
export function setSortMode(v){ return (sortMode = v); }
export function setDensity(v){ return (density = v); }
export function setCustomBg(v){ return (customBg = v); }
export function setCustomText(v){ return (customText = v); }
export function setReadLine(v){ return (readLine = v); }
export function setReadLineByScreen(v){ return (readLineByScreen = v); }
export function setReadFamily(v){ return (readFamily = v); }
export function setPrefsMarked(v){ return (prefsMarked = v); }
export function setTurnMotion(v){ return (turnMotion = v); }
