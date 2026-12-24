/* ---------------- the field a text is written in ----------------
   There are two. The plain one shows the text as it is typed, and a preview
   beside it or in its place. The new one (live/) shows it as it will read,
   right where it is written. Which one is picked in the settings, for this
   device. The new one is larger than all the rest of the editor, so it is only
   fetched where it is used, and where it doesn't arrive the plain one is there. */
import { whenIdle } from "../core/load.js";
import { local } from "../core/local.js";
import { notify } from "../ui/store.js";

const KEY = "editor.live";
export let writesLive = local.get(KEY) === "on";
const fetchLive = ()=> import("./live/live.js");
export function setWritesLive(on){
  writesLive = on;
  local.set(KEY, on ? "on" : "off");
  if(on) fetchLive().catch(()=>{});
  notify();
}

// Whoever wants to write waits no longer than this for it.
const PATIENCE = 1500;
let made = null;
// the new one, put into host; null for the plain one
export async function liveField(host, changed){
  if(!writesLive) return null;
  try{
    const { makeField } = made ? {} : await Promise.race([fetchLive(), new Promise((_, no)=> setTimeout(no, PATIENCE, new Error("too slow")))]);
    return made ||= makeField(host, changed);
  }catch(e){ console.warn("editor not loaded", e); return null; }
}
// The worker doesn't keep it with the rest (vite.config.js): asked for once by
// every new version, it is there without a connection too.
export function initPane(){ if(writesLive) whenIdle(()=> fetchLive().catch(()=>{})); }
