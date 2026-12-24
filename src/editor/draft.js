/* ---------------- what is being written ----------------
   A phone closes an app in the background when it wants the room, and a tab
   can be closed by mistake: what had been typed and not saved went with it.
   It is kept on the device as it is typed, and is back in the editor when
   the app next starts. Saving it, or leaving it on purpose, lets go of it.
   Each window keeps its own, and holds a lock of the same name for as long
   as it is there: a draft nobody holds was left behind. */
import { files } from "../core/state.js";
import { S } from "../core/storage.js";
import { genId } from "../core/text.js";
import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";
import { editingFileId, editorField, editorIsDirty, editorOpen, editorOpenedContentTs, editorPendingAssets, editorTitleInput, openEditor } from "./editor.js";

const TEXT = "app:draft:", PICS = "app:draftPics:", ME = genId();
let timer = null, letGo = null;
function hold(){
  if(letGo || !navigator.locks) return;
  const held = new Promise(r=>{ letGo = r; });
  navigator.locks.request(TEXT + ME, ()=> held).catch(()=>{});
}
function store(){
  clearTimeout(timer);
  timer = null;
  if(!editorOpen()) return Promise.resolve();
  if(!editorIsDirty()) return S.del(TEXT + ME);
  hold();
  return S.set(TEXT + ME, {
    id: editingFileId, title: editorTitleInput.value, text: editorField.value, caret: editorField.selectionStart,
    openedTs: editorOpenedContentTs, ts: Date.now()
  });
}
export function keepDraft(){ if(!timer) timer = setTimeout(store, 700); }
// the app is being put away: now
export function flushDraft(){ if(timer) store(); }
// The window is going. The browser may set the page aside whole, for the back
// button, and the lock with it: coming back, it is taken again (keepDraft).
export function leaveDraft(){
  flushDraft();
  if(letGo) letGo();
  letGo = null;
}
// pictures are large, and change only when one is put in
export function keepDraftPics(){ hold(); S.set(PICS + ME, editorPendingAssets); keepDraft(); }
export function dropDraft(){
  clearTimeout(timer);
  timer = null;
  return S.del(TEXT + ME, PICS + ME);
}

// The last one left behind, and the window it was written in.
async function leftBehind(){
  const keys = await S.keys(TEXT);
  if(!keys || !keys.length) return null;
  let writing = [];
  try{ writing = (await navigator.locks.query()).held.map(l=> l.name); }catch(e){}
  let last = null;
  for(const k of keys){
    const d = writing.includes(k) ? null : await S.get(k);
    if(d && typeof d.text === "string" && (!last || d.ts > last.ts)) last = { ...d, by: k.slice(TEXT.length) };
  }
  return last;
}
// True if there was one, and it is open again; or it waits for the next start,
// as something else was opened before it could be.
export async function restoreDraft(){
  const d = await leftBehind();
  if(!d) return false;
  const f = d.id ? files.find(x=> x.id === d.id) : null, old = [TEXT + d.by, PICS + d.by];
  // saved after all, just before the app went away
  if(f && f.title === d.title && await S.get("file-content:"+f.id) === d.text){ S.del(...old); return false; }
  d.pics = await S.get(PICS + d.by);
  const opened = await openEditor(f, d);
  if(!opened) return opened === null;
  // this window's own from here on
  if(d.pics) keepDraftPics();
  await store();
  S.del(...old);
  toast(tr("editor.draftBack"));
  return true;
}
