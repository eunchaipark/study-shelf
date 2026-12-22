import { initEditor } from "../editor/editor.js";
import { initSave } from "../editor/save.js";
import { initSplit } from "../editor/split.js";
import { loadLibrary, loadPrefs, markLibraryReady } from "../core/state.js";
import { initDrop } from "../import/drop.js";
import { initInk } from "../ink/ink.js";
import { initTools } from "../ink/tools.js";
import { initBars } from "../reader/bars.js";
import { initContentsPanel } from "../reader/contents-panel.js";
import { initFlow } from "../reader/flow.js";
import { initHighlights } from "../reader/highlights.js";
import { initImageZoom } from "../reader/image-zoom.js";
import { initLinks } from "../reader/links.js";
import { initNavigation } from "../reader/navigation.js";
import { initProgress, saveProgress } from "../reader/progress.js";
import { initReader, readScroll } from "../reader/reader.js";
import { initResize } from "../reader/resize.js";
import { applyReadStyle } from "../reader/type.js";
import { ensureFirebase, initAuth, prepareGis } from "../sync/auth.js";
import { syncNow } from "../sync/engine.js";
import { flushSync } from "../sync/schedule.js";
import { fb, lastSyncTs, setSyncRetryDelay, syncState, unsubLibrary } from "../sync/state.js";
import { setSyncStatus } from "../sync/status.js";
import { initKeyboard } from "../ui/keyboard.js";
import { onLayersChange } from "../ui/layers.js";
import { initOverlays } from "../ui/overlays.js";
import { renderAccount, renderAll } from "../ui/store.js";
import { ui } from "../ui/ui-state.js";
import { initAwake } from "./awake.js";
import { initBack, syncBackGuard } from "./back.js";
import { initInstall } from "./install.js";
import { applyUiTheme, initTheme, watchReaderTheme } from "./theme.js";
import { SW_VERSION, checkForUpdate, initUpdate } from "./update.js";

/* The page's elements are there (main.jsx has drawn them): connect the
   modules to them, in the order they have always been set up in. */
function connect(){
  initAuth();
  initTheme();
  initEditor();
  initSave();
  initSplit();
  initDrop();
  initReader();
  initFlow();
  initBars();
  initAwake();
  watchReaderTheme();
  initImageZoom();
  initLinks();
  initProgress();
  initNavigation();
  initContentsPanel();
  initHighlights();
  initInk();
  initTools();
  initResize();
  initOverlays();
  initKeyboard();
  onLayersChange(syncBackGuard);
  initBack();
  initInstall();
  initUpdate();
}

export function boot(){
  connect();
  /* ---------------- PWA: service worker registration ---------------- */
  // GitHub Pages serves sw.js with Cache-Control: max-age=600, so a plain
  // "./sw.js" registration can keep re-checking a stale cached copy for up
  // to 10 minutes after a deploy and never notice the update. Bumping this
  // query string on every deploy (alongside the cache names in sw.js) forces
  // a genuine network fetch every time, since the browser has never cached
  // that exact URL before.
  if(import.meta.env.PROD && "serviceWorker" in navigator){
    // Only offer when an *update* replaces an already-controlling worker.
    // sw.js calls clients.claim(), so controller becomes non-null right
    // after activation even on a brand-new install — without this check a
    // first-ever visit would look like an update.
    const hadControllerBeforeRegister = !!navigator.serviceWorker.controller;
    const register = ()=>{
      navigator.serviceWorker.register("./sw.js?v="+SW_VERSION).then(reg=>{
        let offered = false;
        reg.addEventListener("updatefound", ()=>{
          const installing = reg.installing;
          if(!installing) return;
          installing.addEventListener("statechange", ()=>{
            if(installing.state !== "activated" || !hadControllerBeforeRegister || offered) return;
            offered = true;
            // Applying it on the spot used to land mid-chapter, and the app
            // always comes back to the shelf. The shelf keeps the offer up
            // until it is applied — if there is one to make: a page that came
            // from the network is the new version, and brought this worker.
            checkForUpdate({ quiet: true, now: true });
          });
        });
      }).catch(()=>{});
    };
    if(document.readyState === "complete") register(); else window.addEventListener("load", register);
  }
  /* ---------------- init ---------------- */
  (async function init(){
    await loadLibrary();
    await loadPrefs();
    markLibraryReady();
    ui.ready = true;
    applyUiTheme();
    // the editor's preview reads the face too, and can be opened before any book
    applyReadStyle();
    renderAll();

    // cloud sync loads in the background — never blocks the local-first
    // startup above, and just leaves the "로그인" button in place if it
    // can't load (offline, blocked, etc.)
    renderAccount();
    ensureFirebase();
    prepareGis();
    // Coming back to the app checks in, unless a sync has only just run
    // and the live listener is up — it already reports every change. On a
    // laptop each click back into the window was a full sync.
    const syncOnReturn = ()=>{
      if(!fb || !fb.currentUser) return;
      if(unsubLibrary && Date.now() - lastSyncTs < 20000) return;
      syncNow();
    };
    // the reading position waits half a second after scrolling stops; the
    // app being put away doesn't wait, so it is saved first
    const flushProgress = ()=>{
      if(!readScroll._t) return Promise.resolve();
      clearTimeout(readScroll._t);
      readScroll._t = null;
      return saveProgress();
    };
    window.addEventListener("focus", syncOnReturn);
    document.addEventListener("visibilitychange", ()=>{
      if(document.visibilityState === "visible"){ syncOnReturn(); return; }
      flushProgress().then(()=>{ if(fb && fb.currentUser) flushSync(); });
    });
    window.addEventListener("pagehide", ()=>{ flushProgress(); flushSync(); });
    window.addEventListener("online", ()=>{
      setSyncRetryDelay(0);
      if(fb && fb.currentUser) syncNow();
      // Firebase or Google sign-in that failed to load while offline gets
      // another try now instead of staying broken until the app restarts
      else if(!fb){ ensureFirebase(); prepareGis(); }
    });
    window.addEventListener("offline", ()=>{ if(fb && fb.currentUser) setSyncStatus("offline"); });
    // a safety net behind the live listener, not the main path any more
    setInterval(()=>{ if(fb && fb.currentUser) syncNow(); }, 5*60*1000);
    // keep the "동기화됨 · n분 전" line honest while the menu sits open
    setInterval(()=>{ if(syncState === "synced") setSyncStatus("synced"); }, 60*1000);
  })();
}
