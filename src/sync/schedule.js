import { syncNow } from "./engine.js";
import {
  fb, syncDebounceTimer, setSyncDebounceTimer, syncInFlight, syncRetryTimer, setSyncRetryTimer,
  setSyncRetryDelay, syncRetryDelay, lastPublishedAt, seenCloudAt, remoteAtsDuringSync,
  setUnsubLibrary, unsubLibrary, authDebug, outOfStep
} from "./state.js";

/* ---- scheduling ------------------------------------------------------ */
// Local edits settle briefly before being pushed, so a burst of typing or
// a multi-file drop becomes one sync rather than a dozen.
// A sync already due sooner is kept: a slow-lane request (reading
// position) must not push back one that is nearly due.
let syncDueAt = 0;
export function scheduleSync(delay){
  if(!fb || !fb.currentUser) return;
  const due = Date.now() + (delay || 1500);
  if(syncDebounceTimer && syncDueAt && syncDueAt <= due) return;
  clearTimeout(syncDebounceTimer);
  syncDueAt = due;
  setSyncDebounceTimer(setTimeout(()=>{ setSyncDebounceTimer(null); syncDueAt = 0; syncNow(); }, due - Date.now()));
}
// whatever is waiting on the slow lane goes now: the app is being left
export function flushSync(){
  if(!syncDebounceTimer) return;
  clearTimeout(syncDebounceTimer);
  setSyncDebounceTimer(null); syncDueAt = 0;
  syncNow();
}
export function scheduleRetry(){
  clearTimeout(syncRetryTimer);
  setSyncRetryDelay(Math.min(syncRetryDelay ? syncRetryDelay * 2 : 5000, 300000));
  setSyncRetryTimer(setTimeout(syncNow, syncRetryDelay));
}
// Live listener on the library document: an upload or edit on another
// device lands here in about a second instead of waiting out the
// five-minute poll. Our own writes echo back through the same callback,
// hence both the pending-writes check and the updatedAt guard.
export function watchCloud(uid){
  stopWatchingCloud();
  try{
    const { doc, onSnapshot } = fb.fsMod;
    setUnsubLibrary(onSnapshot(doc(fb.db, "users", uid, "library", "main"), (snap)=>{
      if(snap.metadata.hasPendingWrites) return;
      const at = (snap.data() || {}).updatedAt || 0;
      if(at && at === lastPublishedAt) return;
      // A version arriving mid-sync is left for that sync to judge when it
      // ends. Scheduled straight away, the first snapshot after sign-in,
      // which is the very version that sync was reading, ran the whole
      // sync a second time on every launch.
      if(syncInFlight){ remoteAtsDuringSync.add(at); return; }
      if(at && at === seenCloudAt) return;
      outOfStep();
      scheduleSync(400);
    }, (e)=> authDebug("watching the cloud: "+e)));
  }catch(e){ authDebug("cloud not watched: "+e); }
}
export function stopWatchingCloud(){
  if(unsubLibrary){ try{ unsubLibrary(); }catch(e){} setUnsubLibrary(null); }
}
