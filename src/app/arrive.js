/* ---------------- how the app was opened ----------------
   With its icon: on the shelf, or where it was left when the system closed
   it in the background with a book or a note open. With a file, shared from
   another app or opened with this one: that file, on the shelf and open. Or
   with one of the shortcuts under the icon (see manifest.json). */
import { local } from "../core/local.js";
import { files } from "../core/state.js";
import { restoreDraft } from "../editor/draft.js";
import { openEditor } from "../editor/editor.js";
import { handleFileBatch, takeIn } from "../import/upload.js";
import { tr } from "../lang/index.js";
import { latest, readingNow } from "../library/view.js";
import { activeFile, openBook } from "../reader/reader.js";
import { toast } from "../ui/toast.js";
import { openDialog } from "../ui/ui-state.js";
import { readerScreenVisible } from "./screens.js";

const LEFT = "app.left", GOOD_FOR = 12 * 3600000;
// { book, at }: what was on the screen when the app was put away
export function noteLeaving(){
  if(activeFile && readerScreenVisible()) local.set(LEFT, JSON.stringify({ book: activeFile.id, at: Date.now() }));
  else local.del(LEFT);
}
// good for one start: a book the app can't open must not close it every time
function bookLeft(){
  const { book, at } = local.read(LEFT) || {};
  local.del(LEFT);
  return Date.now() - at < GOOD_FOR && files.some(f=> f.id === book) ? book : null;
}

/* ---- shared with the app ----
   The worker puts it aside in a cache of its own (see sw.js), and there it
   stays until it is on the shelf, or known not to get there. Closed half-way,
   short of room, without the connection to fetch what reads it: at the next
   start it is taken in again, three times at most. What came together is
   taken in together, by one window at a time. */
const SHARED = "seojae-shared", TRIES = 3;
async function takeShared(asked){
  try{
    if(!(await caches.has(SHARED))) return asked ? nothingShared() : undefined;
    const cache = await caches.open(SHARED);
    if(asked && !(await cache.keys()).length) return nothingShared();
    const take = async ()=>{
      const sets = new Map();
      for(const key of await cache.keys()){ const at = key.url.replace(/-\d+$/, ""); sets.set(at, [...(sets.get(at) || []), key]); }
      // the last first: that is what the app was opened for
      for(const keys of [...sets.keys()].sort().reverse().map(at=> sets.get(at))){
        const list = await again(cache, keys), left = [];
        if(!list.size) continue;
        await (asked ? takeIn : handleFileBatch)([...list.keys()], left);
        asked = false;
        for(const [file, key] of list) if(!left.includes(file)) await cache.delete(key);
      }
    };
    await (navigator.locks ? navigator.locks.request(SHARED, take) : take());
  }catch(e){ console.warn("shared files not read", e); if(asked) nothingShared(); }
}
const nothingShared = ()=> toast(tr("arrive.notShared"));
// The files under these names, each counted as tried once more before it is.
async function again(cache, keys){
  const list = new Map();
  for(const key of keys){
    const res = await cache.match(key), tried = res ? Number(res.headers.get("x-tried")) || 0 : TRIES;
    if(tried >= TRIES){ await cache.delete(key); continue; }
    const type = res.headers.get("content-type") || "", name = res.headers.get("x-name") || "", blob = await res.blob();
    await cache.put(key, new Response(blob, { headers: { "content-type": type, "x-name": name, "x-tried": String(tried + 1) } }));
    list.set(new File([blob], decodeURIComponent(name), { type }), key);
  }
  return list;
}

export async function arrive(){
  const asked = new URLSearchParams(location.search), left = bookLeft();
  // asked for once: loading the page again is not asking again
  if(location.search) history.replaceState(history.state, "", location.pathname);
  if("launchQueue" in window) launchQueue.setConsumer((launch)=>{
    if(launch.files && launch.files.length) Promise.all(launch.files.map(h=> h.getFile())).then(takeIn, ()=> toast(tr("arrive.notOpened")));
  });
  const open = asked.get("open"), shared = asked.has("shared");
  if(open === "settings") openDialog("settings");
  if(open === "last"){ const f = readingNow()[0] || (files.length && latest()); if(f) openBook(f.id, undefined, { byItself: true }); }
  // a note half written comes first: a file goes on the shelf behind it (one
  // the app was opened with comes through the queue)
  else if(!(await restoreDraft()) && !shared && !asked.has("file")){
    if(open === "note") openEditor(null);
    else if(left) openBook(left, undefined, { byItself: true });
  }
  if(shared || navigator.onLine) takeShared(shared);
}
