import { readerScreenVisible, isTabletUp } from "./screens.js";
import { editorScreen, closeEditor, editorIsDirty } from "../editor/editor.js";
import { penMode } from "../ink/ink.js";
import { setPenMode } from "../ink/tools.js";
import { closeDrawer } from "../reader/contents-panel.js";
import { imgZoomEl, closeImageZoom } from "../reader/image-zoom.js";
import { leaveReader } from "../reader/navigation.js";
import { drawer } from "../reader/reader.js";
import { closeTopLayer, layersOpen } from "../ui/layers.js";
import { closeLibDrawer, libDrawerOpen } from "../ui/overlays.js";
import { stopPicking } from "../ui/shelf-nav.js";
import { ui } from "../ui/ui-state.js";

/* ---------------- the hardware back button ------------------------------
   A single-page app has no history of its own, so the phone's back button
   — the most reflexive gesture there is — had exactly one thing it could
   do: leave. Pressing it while reading closed the app.

   One sentinel entry is kept on the history stack for as long as anything
   is open that back should close (a modal, the tool sheet, pen mode, the
   TOC, the editor, the reader itself). Consuming it closes the topmost of
   those, and if something is still open the sentinel is pushed again, so
   the next press closes the next thing. When the last one closes — by
   back or by its own button — the sentinel is taken back off, so from the
   shelf a single press leaves the app the way it always did. */
export let backGuardArmed = false;   // is our sentinel on the stack right now
export let backGuardSkip = false;    // we called history.back() ourselves: ignore that popstate
// whatever is open, topmost first, each with the way to close it
export function backTargets(){
  const out = [];
  if(imgZoomEl) out.push(closeImageZoom);
  if(layersOpen()) out.push(closeTopLayer);
  if(libDrawerOpen()) out.push(closeLibDrawer);
  if(penMode) out.push(()=> setPenMode(false));
  if(drawer.classList.contains("show") && !isTabletUp()) out.push(closeDrawer);
  if(!editorScreen.classList.contains("hidden")) out.push(()=>{
    if(editorIsDirty() && !confirm("저장하지 않은 내용이 있어요. 나가시겠어요?")) return;
    closeEditor();
  });
  else if(readerScreenVisible()) out.push(leaveReader);
  else if(ui.picking) out.push(stopPicking);
  return out;
}
export function syncBackGuard(){
  let open;
  try{ open = backTargets().length > 0; }catch(e){ return; }   // called before the reader is wired up
  // Our own history.back() is still on its way. Closing one menu and
  // opening another in the same moment (rename from the ⋯ menu) used to
  // push the new sentinel first; the back then landed beneath it, so the
  // next press left the app. Decided again once that back has landed.
  if(backGuardSkip) return;
  if(open && !backGuardArmed){
    backGuardArmed = true;
    try{ history.pushState({ ss: 1 }, ""); }catch(e){}
  } else if(!open && backGuardArmed){
    backGuardArmed = false;
    takeSentinelBack();
  }
}
export let backGuardSkipToken = 0;
export function takeSentinelBack(){
  backGuardSkip = true;
  const token = ++backGuardSkipToken;
  try{ history.back(); }catch(e){ backGuardSkip = false; return; }
  // should its popstate never come, the guard must not stay switched off
  // (only this call's own wait: a later one's is its own business)
  setTimeout(()=>{ if(backGuardSkip && token === backGuardSkipToken){ backGuardSkip = false; syncBackGuard(); } }, 1500);
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initBack(){
  window.addEventListener("popstate", ()=>{
    if(backGuardSkip){ backGuardSkip = false; syncBackGuard(); return; }
    backGuardArmed = false;                       // the sentinel was just consumed
    const targets = backTargets();
    if(!targets.length) return;                   // nothing to close: let the browser leave
    targets[0]();
    syncBackGuard();                              // re-arm if there is more to close
  });
  // a sentinel left behind by a reload has no state behind it any more —
  // take it off so the first press after a reload is not a dead one
  if(history.state && history.state.ss) takeSentinelBack();
}
