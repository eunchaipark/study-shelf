/* State that belongs to the screens alone: nothing here is synced, and only
   the way the sidebar was left outlives the session. */
import { local } from "../core/local.js";
import { notify } from "./store.js";

export const PHONE = "(max-width:719px)", WIDE = "(min-width:960px)";
const fits = (query)=> window.matchMedia(query).matches;
/* The sidebar is open, or folded to a strip of icons. Remembered apart for a
   wide window and a narrow one: a tablet held upright hasn't the room for it
   that it has on its side, so what was chosen for one says nothing about the
   other. */
const RAIL_KEYS = { wide: "shelf.rail", narrow: "shelf.rail.narrow" };
const rail = { wide: local.get(RAIL_KEYS.wide) || "open", narrow: local.get(RAIL_KEYS.narrow) || "closed" };
const room = ()=> fits(WIDE) ? "wide" : "narrow";
export function setRailClosed(closed){
  const k = room();
  rail[k] = closed ? "closed" : "open";
  local.set(RAIL_KEYS[k], rail[k]);
  notify();
}
/* How the shelf is laid out on this screen —
     phone: the places along the bottom, under the thumb
     rail:  the same places in a strip down the side
     side:  the whole sidebar, folders and all */
export function shelfLayout(){ return fits(PHONE) ? "phone" : rail[room()] === "closed" ? "rail" : "side"; }

export const ui = {
  ready: false,            // the library has been read from this device
  unread: false,           // or couldn't be, and nothing is to be put in its place
  dialog: null,            // { type, ...props }, see components/dialogs/Dialogs.jsx
  typeOpen: false,         // the reader's 글자와 읽기 방식 panel
  booksOpen: false,        // its list of open books
  contentsTab: "toc",      // toc | bm | hl
  picking: false,          // choosing several books
  picked: new Set(),       // their ids
  toast: null,             // { id, msg, label, action, goes }
  update: null,            // { text, web, apk } while a new version is on offer
  updating: false,         // and once it has been taken
};
export function setUi(patch){ Object.assign(ui, patch); notify(); }

// n: each window opened is a new one, with nothing left over from the last
let opened = 0;
export function openDialog(type, props){ setUi({ dialog: { type, n: ++opened, ...props } }); }
export function closeDialog(){ if(ui.dialog) setUi({ dialog: null }); }
