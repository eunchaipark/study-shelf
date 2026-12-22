/* What ties the app's data to its screens. The data lives in plain modules
   (core/state.js, sync/, reader/…) and is changed there; a change is
   announced here, and every component using useApp() draws again. */
import { invalidateFolderCounts } from "../library/folders.js";
import { invalidateVisible } from "../library/view.js";

let version = 0;
const listeners = new Set();
export function subscribe(fn){ listeners.add(fn); return ()=> listeners.delete(fn); }
export function getVersion(){ return version; }
export function notify(){
  version++;
  for(const fn of [...listeners]) fn();
}

// the books, the folders or what is being shown changed
export function renderAll(){ invalidateFolderCounts(); invalidateVisible(); notify(); }
// names the data modules already call
export const renderFileList = notify;
export const renderAccount = notify;
export const paintRailSync = notify;
