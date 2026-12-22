/* ---------------- open books ----------------
   Every book opened stays open, like a page in a browser: a row of tabs
   along the top, or behind the title on a phone. Which ones they are is
   this device's own business and isn't synced; where each was left is, as
   it always has been, in the book's own record. */
import { readerScreenVisible } from "../app/screens.js";
import { files } from "../core/state.js";
import { notify } from "../ui/store.js";
import { leaveReader } from "./navigation.js";
import { activeFile, openBook } from "./reader.js";

const KEY = "reader.tabs", MOST = 10;
let tabs = [];      // [{ id, at }] in the order shown; at: when it was last on screen
try{
  const kept = JSON.parse(localStorage.getItem(KEY) || "[]");
  if(Array.isArray(kept)) tabs = kept.filter(t=> t && typeof t.id === "string").map(t=> ({ id: t.id, at: Number(t.at) || 0 })).slice(0, MOST);
}catch(e){}
function keep(){ try{ localStorage.setItem(KEY, JSON.stringify(tabs)); }catch(e){} }

const bookOf = (t)=> files.find(f=> f.id === t.id);
export function openTabs(){ return tabs.map(bookOf).filter(Boolean); }
export function noteTab(id){
  tabs = tabs.filter(bookOf);      // deleted since
  const t = tabs.find(x=> x.id === id);
  if(t) t.at = Date.now(); else tabs.push({ id, at: Date.now() });
  // one too many: the one not looked at for longest makes room
  while(tabs.length > MOST) tabs.splice(tabs.indexOf(tabs.reduce((a, b)=> b.at < a.at ? b : a)), 1);
  keep();
}
export function switchTab(id){ if(!activeFile || activeFile.id !== id || !readerScreenVisible()) openBook(id); }
export function stepTab(d){
  const list = openTabs(), i = list.findIndex(f=> activeFile && f.id === activeFile.id);
  if(list.length > 1 && i >= 0) switchTab(list[(i + d + list.length) % list.length].id);
}
export function closeTab(id){
  const list = openTabs(), i = list.findIndex(f=> f.id === id);
  tabs = tabs.filter(t=> t.id !== id);
  keep();
  if(activeFile && activeFile.id === id && readerScreenVisible()){
    // its neighbour takes the page; after the last one there is the shelf
    const next = list[i + 1] || list[i - 1];
    Promise.resolve(next && openBook(next.id)).then((ok)=>{ if(!ok) leaveReader(); });
  }
  notify();
}
export function closeOtherTabs(id){
  tabs = tabs.filter(t=> t.id === id);
  keep();
  if(activeFile && activeFile.id !== id) openBook(id);
  notify();
}
