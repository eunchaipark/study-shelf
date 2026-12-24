import { LOCALE, tr } from "../lang/index.js";
import { lastSyncTs, syncState, setSyncState, syncErrorMsg, setSyncErrorMsg } from "./state.js";
import { notify } from "../ui/store.js";

/* ---- status reporting ------------------------------------------------
   A failing sync used to show up only as a 10px dot's tooltip, which on a
   phone is unreachable — so "it just isn't syncing" was invisible. The
   account menu now states the real status in words and offers a retry. */
const AGO = new Intl.RelativeTimeFormat(LOCALE, { style: "short" });
export function relTime(ts){
  if(!ts) return "";
  const diff = Date.now() - ts;
  if(diff < 45000) return tr("time.now");
  if(diff < 3600000) return AGO.format(-Math.round(diff/60000), "minute");
  if(diff < 86400000) return AGO.format(-Math.round(diff/3600000), "hour");
  return new Date(ts).toLocaleDateString(LOCALE, {month:"numeric", day:"numeric"});
}
export function friendlySyncError(e){
  const code = (e && e.code) || "";
  const msg = String((e && e.message) || e || "");
  if(code === "permission-denied" || /insufficient permissions/i.test(msg))
    return tr("sync.denied");
  if(code === "unauthenticated") return tr("sync.expired");
  if(code === "unavailable" || /offline|network|failed to fetch/i.test(msg))
    return tr("sync.noServer");
  if(/resource-exhausted|quota/i.test(code + " " + msg)) return tr("sync.quota");
  return msg.slice(0, 60) || null;
}
export function syncStatusLabel(){
  if(syncState === "offline") return tr("sync.offline");
  if(syncState === "syncing") return tr("sync.busy");
  if(syncState === "error")   return syncErrorMsg ? tr("sync.failedWhy", { why: syncErrorMsg }) : tr("sync.failed");
  if(syncState === "synced")  return lastSyncTs ? tr("sync.doneAt", { when: relTime(lastSyncTs) }) : tr("sync.done");
  return tr("sync.connecting");
}
export function setSyncStatus(state, msg){
  setSyncState(state);
  setSyncErrorMsg(msg || null);
  notify();
}
