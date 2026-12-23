/* Files dragged in from the computer. Anywhere but in the editor, which takes
   pictures for its text (editor.js), they go on the shelf; a book let go over
   one that is open is opened there and then. */
import { editorScreenVisible, readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import { handleFileBatch, takeIn } from "./upload.js";

// What is moved about on the shelf carries types of its own (useDropTarget.js).
export const holdsFiles = (e)=> !!e.dataTransfer && e.dataTransfer.types.includes("Files");
// A picture dragged off a page counts as a file too, with that page's HTML along.
const fromComputer = (e)=> !e.dataTransfer.types.includes("text/html");

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initDrop(){
  // "dragover" keeps coming, twice a second at the least, for as long as they
  // are held over the window: once it doesn't, they are gone.
  const sign = $("dragOverlay");
  let timer = null;
  const gone = (ms)=>{ clearTimeout(timer); timer = setTimeout(()=> sign.classList.remove("show"), ms); };
  const on = (type, fn)=> document.addEventListener(type, (e)=>{ if(holdsFiles(e)) fn(e); });
  const ours = (e)=> !editorScreenVisible() && fromComputer(e);
  // Wanted or not, they are never left to the browser: it would open the file
  // in place of the app. (What the editor takes it has already said so.)
  on("dragover", (e)=>{
    if(ours(e)){ sign.classList.add("show"); gone(600); }
    else if(!e.defaultPrevented) e.dataTransfer.dropEffect = "none";
    e.preventDefault();
  });
  on("dragleave", (e)=>{ if(!e.relatedTarget) gone(100); });     // out of the window
  on("drop", (e)=>{
    e.preventDefault();
    gone(0);
    if(ours(e)) (readerScreenVisible() ? takeIn : handleFileBatch)([...e.dataTransfer.files]);
  });
}
