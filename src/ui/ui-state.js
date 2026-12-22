/* State that belongs to the screens alone: nothing here is synced, and only
   the sidebar's open/closed choice outlives the session. */
import { notify } from "./store.js";

export const SHELF_RAIL_KEY = "shelf.rail";
let railClosed = false;
try{ railClosed = localStorage.getItem(SHELF_RAIL_KEY) === "closed"; }catch(e){}

export const ui = {
  ready: false,            // the library has been read from this device
  railClosed,              // tablet and desktop: the sidebar is folded away
  navOpen: false,          // phones: the sidebar is out over the shelf
  dialog: null,            // { type, ...props }, see components/dialogs/Dialogs.jsx
  typeOpen: false,         // the reader's 글자와 배경 panel
  contentsTab: "toc",      // toc | bm
  picking: false,          // choosing several books
  picked: new Set(),       // their ids
  toast: null,             // { id, msg, label, action }
  update: null,            // { text, web, apk } while a new version is on offer
};
export function setUi(patch){ Object.assign(ui, patch); notify(); }

export function setRailClosed(closed){
  try{ localStorage.setItem(SHELF_RAIL_KEY, closed ? "closed" : "open"); }catch(e){}
  setUi({ railClosed: closed });
}

export function openDialog(type, props){ setUi({ dialog: { type, ...props } }); }
export function closeDialog(){ if(ui.dialog) setUi({ dialog: null }); }
