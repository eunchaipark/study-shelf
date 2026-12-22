/* A page is read without touching the screen, which then goes dark in the
   middle of it. While a book is open the screen is kept on, until nobody
   has scrolled or turned a page for ten minutes. */
import { notify } from "../ui/store.js";
import { readerScreenVisible } from "./screens.js";

const KEY = "reader.awake", IDLE_MS = 10 * 60 * 1000;
export const canStayAwake = "wakeLock" in navigator;
export let keepAwake = true;
try{ keepAwake = localStorage.getItem(KEY) !== "off"; }catch(e){}

let lock = null, asking = false, idle = null;
// Called at every sign that someone is reading.
export function stayAwake(){
  if(!canStayAwake || !keepAwake) return;
  clearTimeout(idle);
  idle = setTimeout(letSleep, IDLE_MS);
  if(lock || asking || document.visibilityState !== "visible") return;
  asking = true;
  navigator.wakeLock.request("screen").then((l)=>{
    asking = false;
    lock = l;
    // the system takes it back when the app is put away
    l.addEventListener("release", ()=>{ if(lock === l) lock = null; });
    if(!keepAwake || !readerScreenVisible()) letSleep();
  }, ()=>{ asking = false; });     // refused: a low battery, say
}
export function letSleep(){
  clearTimeout(idle);
  const l = lock;
  lock = null;
  if(l) l.release().catch(()=>{});
}
export function setKeepAwake(on){
  keepAwake = on;
  try{ localStorage.setItem(KEY, on ? "on" : "off"); }catch(e){}
  if(!on) letSleep(); else if(readerScreenVisible()) stayAwake();
  notify();
}
export function initAwake(){
  document.addEventListener("visibilitychange", ()=>{ if(document.visibilityState === "visible" && readerScreenVisible()) stayAwake(); });
}
