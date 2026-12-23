// Brief non-blocking message, optionally with one action. Used for things
// the user should know about but must not be interrupted by mid-read —
// native alert() would steal focus and block the reader entirely.
import { ui, setUi } from "./ui-state.js";
// goes: its button leads to another page
let toastTimer = null, toastSeq = 0;
export function toast(msg, label, action, goes){
  const id = ++toastSeq;
  setUi({ toast: { id, msg, label, action, goes } });
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>{ if(ui.toast && ui.toast.id === id) closeToast(); }, label ? 12000 : 5000);
}
export function closeToast(){ clearTimeout(toastTimer); if(ui.toast) setUi({ toast: null }); }
// The editor opens: another page would only open underneath it.
export function closeWayOut(){ if(ui.toast && ui.toast.goes) closeToast(); }
