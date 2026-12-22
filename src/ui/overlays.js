/* The dimming behind the panel that slides in on a phone (the reader's
   contents), and the calls the reading code makes to put floating things
   away. Menus and windows dim and close by themselves. */
import { $ } from "../core/dom.js";
import { isTabletUp, readerScreenVisible } from "../app/screens.js";
import { syncBackGuard } from "../app/back.js";
import { closeDrawer } from "../reader/contents-panel.js";
import { drawer } from "../reader/reader.js";
import { closeLayers } from "./layers.js";
import { ui, setUi } from "./ui-state.js";

function overlayIsNeeded(){
  // the contents drawer keeps its open class after a book is closed, so a
  // later check on a phone would otherwise leave the backdrop over the shelf
  return drawer.classList.contains("show") && !isTabletUp() && readerScreenVisible();
}
export function syncOverlay(){ $("overlay").classList.toggle("show", overlayIsNeeded()); syncBackGuard(); }
export function showOverlay(){ $("overlay").classList.add("show"); queueMicrotask(syncBackGuard); }
export function closeAllOverlays(){ closeLayers(); syncOverlay(); }

export function openSettings(){ setUi({ typeOpen: true }); }
export function closeSettings(){ if(ui.typeOpen) setUi({ typeOpen: false }); }

export function initOverlays(){
  $("overlay").addEventListener("click", ()=>{ if(!isTabletUp()) closeDrawer(); });
}
