import { flushDraft, keepDraft, leaveDraft } from "../editor/draft.js";
import { initEditor } from "../editor/editor.js";
import { initSave } from "../editor/save.js";
import { initSplit } from "../editor/split.js";
import { whenIdle } from "../core/load.js";
import { files, loadLibrary, loadPrefs, markLibraryReady } from "../core/state.js";
import { initDrop } from "../import/drop.js";
import { initInk } from "../ink/ink.js";
import { initPen } from "../ink/pen.js";
import { initTools } from "../ink/tools.js";
import { initBars } from "../reader/bars.js";
import { initContentsPanel } from "../reader/contents-panel.js";
import { initFlow } from "../reader/flow.js";
import { initHighlights } from "../reader/highlights.js";
import { initImageZoom } from "../reader/image-zoom.js";
import { initLinks } from "../reader/links.js";
import { initNavigation } from "../reader/navigation.js";
import { initPinch } from "../reader/pinch.js";
import { flushProgress, followAwhile, initProgress } from "../reader/progress.js";
import { followPlace, initReader } from "../reader/reader.js";
import { initResize } from "../reader/resize.js";
import { pageTools } from "../reader/tools.js";
import { applyReadStyle } from "../reader/type.js";
import { ensureFirebase, initAuth, prepareGis } from "../sync/auth.js";
import { syncNow } from "../sync/engine.js";
import { flushSync } from "../sync/schedule.js";
import { fb, lastSyncTs, outOfStep, setSyncRetryDelay, syncState, unsubLibrary } from "../sync/state.js";
import { setSyncStatus } from "../sync/status.js";
import { initKeyboard } from "../ui/keyboard.js";
import { onLayersChange } from "../ui/layers.js";
import { initOverlays } from "../ui/overlays.js";
import { renderAll } from "../ui/store.js";
import { setUi, ui } from "../ui/ui-state.js";
import { arrive, noteLeaving } from "./arrive.js";
import { initAwake } from "./awake.js";
import { initBack, syncBackGuard } from "./back.js";
import { appInstalled, initInstall } from "./install.js";
import { applyUiTheme, initTheme, watchReaderTheme } from "./theme.js";
import { APP_VERSION, checkForUpdate, initUpdate } from "./update.js";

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
  initPen();
  initTools();
  initPinch();
  initResize();
  initOverlays();
  initKeyboard();
  onLayersChange(syncBackGuard);
  initBack();
  initInstall();
  initUpdate();
}

// Asks that a browser short of space clears something else away first. Not
// where it would put the question to the reader (Firefox, in a tab).
function keepForGood(){
  if(files.length && navigator.storage && navigator.storage.persist && (navigator.userAgentData || appInstalled())) navigator.storage.persist().catch(()=>{});
}

export function boot(){
  connect();
  /* ---------------- PWA: service worker registration ---------------- */
  // GitHub Pages lets the browser keep sw.js for ten minutes, so by its plain
  // name an old copy could answer for a new one. With the version in the
  // address it is one the browser has never seen.
  if(import.meta.env.PROD && "serviceWorker" in navigator){
    // Only offer when an *update* replaces an already-controlling worker.
    // sw.js calls clients.claim(), so controller becomes non-null right
    // after activation even on a brand-new install — without this check a
    // first-ever visit would look like an update.
    const hadControllerBeforeRegister = !!navigator.serviceWorker.controller;
    const register = ()=>{
      navigator.serviceWorker.register("./sw.js?v="+APP_VERSION).then(reg=>{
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
    try{ await Promise.all([loadLibrary(), loadPrefs()]); }
    catch(e){ console.warn("shelf not read", e); applyUiTheme(); setUi({ unread: true }); return; }
    markLibraryReady();
    ui.ready = true;
    applyUiTheme();
    // the editor's preview reads the face too, and can be opened before any book
    applyReadStyle();
    renderAll();
    arrive();
    whenIdle(()=> pageTools().catch(()=>{}));     // at hand before the first book is opened
    whenIdle(keepForGood);

    // cloud sync loads in the background — never blocks the local-first
    // startup above, and just leaves the "로그인" button in place if it
    // can't load (offline, blocked, etc.)
    ensureFirebase();
    prepareGis();
    // Coming back to the app checks in, unless a sync has only just run
    // and the live listener is up — it already reports every change. On a
    // laptop each click back into the window was a full sync.
    const justSynced = ()=> !!unsubLibrary && Date.now() - lastSyncTs < 20000;
    const syncOnReturn = ()=>{ if(fb && fb.currentUser && !justSynced()) syncNow(); };
    window.addEventListener("focus", syncOnReturn);
    document.addEventListener("visibilitychange", ()=>{
      if(document.visibilityState === "visible"){
        if(!justSynced()) outOfStep(1000);
        followAwhile();
        followPlace();
        syncOnReturn();
        return;
      }
      noteLeaving();
      flushDraft();
      flushProgress().then(()=>{ if(fb && fb.currentUser) flushSync(); });
    });
    window.addEventListener("pagehide", ()=>{ noteLeaving(); leaveDraft(); flushProgress(); flushSync(); });
    window.addEventListener("pageshow", (e)=>{ if(e.persisted) keepDraft(); });
    window.addEventListener("online", ()=>{
      setSyncRetryDelay(0);
      if(fb && fb.currentUser) syncNow();
      // Firebase or Google sign-in that failed to load while offline gets
      // another try now instead of staying broken until the app restarts
      else if(!fb){ ensureFirebase(); prepareGis(); }
    });
    window.addEventListener("offline", ()=>{ outOfStep(); if(fb && fb.currentUser) setSyncStatus("offline"); });
    // a safety net behind the live listener, not the main path any more
    setInterval(()=>{ if(fb && fb.currentUser) syncNow(); }, 5*60*1000);
    // keep the "동기화됨 · n분 전" line honest while the menu sits open
    setInterval(()=>{ if(syncState === "synced") setSyncStatus("synced"); }, 60*1000);
  })();
}
