import { Dialogs } from "./components/dialogs/Dialogs.jsx";
import { Editor } from "./components/editor/Editor.jsx";
import { Library } from "./components/library/Library.jsx";
import { Reader } from "./components/reader/Reader.jsx";
import { Guard } from "./components/ui/Guard.jsx";
import { Menus } from "./components/ui/Menu.jsx";
import { TipProvider } from "./components/ui/Tip.jsx";
import { Toaster } from "./components/ui/Toaster.jsx";
import { handleFileBatch } from "./import/upload.js";
import { tr } from "./lang/index.js";
import { importBackup } from "./library/backup.js";

const BOOKS = ".md,.markdown,.txt,text/markdown,text/plain,.docx,.pdf,.hwpx,.hwp,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,.png,.jpg,.jpeg,.gif,.webp,.svg,image/*";
// the same file can be picked twice in a row only if the input forgets it
const take = (fn)=> (e)=>{ const list = Array.from(e.target.files || []); e.target.value = ""; if(list.length) fn(list); };

export function App(){
  return (
    <TipProvider>
      <Library />
      <Reader />
      <Editor />
      <div className="overlay" id="overlay" />
      <div className="drag-overlay" id="dragOverlay" aria-hidden="true">{tr("shelf.dropHere")}</div>
      <Guard quiet><Menus /></Guard>
      <Guard quiet><Dialogs /></Guard>
      <Toaster />
      <input type="file" id="fileInput" accept={BOOKS} multiple hidden onChange={take(handleFileBatch)} />
      <input type="file" id="restoreInput" accept=".json,application/json" hidden onChange={take((l)=> importBackup(l[0]))} />
    </TipProvider>
  );
}
