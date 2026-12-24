/* Light or dark, and the accent colour. Device-local on purpose: the light
   in the room is not a property of the library, and syncing it would drag a
   phone's night setting onto a desktop at noon. index.html applies both
   before the first paint. */
import { $ } from "../core/dom.js";
import { local } from "../core/local.js";
import { tr } from "../lang/index.js";
import { readerScreen } from "../reader/reader.js";
import { recolour } from "../ui/motion.js";
import { notify } from "../ui/store.js";

export const ACCENTS = [
  { hex: "#A85F30", label: tr("accent.clay") },
  { hex: "#0071E3", label: tr("accent.blue") },
  { hex: "#4E7A5C", label: tr("accent.green") },
  { hex: "#44607E", label: tr("accent.navy") },
];
export let uiTheme = "auto";
export let uiAccent = ACCENTS[0].hex;
const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
export function resolvedUi(){
  return uiTheme === "auto" ? (darkQuery && darkQuery.matches ? "dark" : "light") : uiTheme;
}
// While a book is open the menus and panels over it are light or dark as its
// page is, whatever the app is set to. The reader's own bars are from the
// start; the rest waits until the reader covers the shelf, which would
// otherwise change colour in full view underneath it.
function pageUi(){
  const c = readerScreen && readerScreen.classList;
  return c && !["hidden", "screen-enter", "screen-leave"].some(x=> c.contains(x)) ? readerScreen.dataset.ui : "";
}
let applied = "";
export function applyUiTheme(){
  const resolved = pageUi() || resolvedUi();
  if(resolved === applied) return;
  applied = resolved;
  document.documentElement.dataset.ui = resolved;
  $("editorScreen").dataset.theme = resolved === "dark" ? "night" : "light";     // for the colours of code (reading.css)
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute("content", resolved === "dark" ? "#1C1C1E" : "#F7F7F8");
}
export function setUiTheme(value){
  uiTheme = value;
  local.set("uiTheme", value);
  recolour("ui", ()=>{ applyUiTheme(); notify(); });
}
export function setUiAccent(hex){
  uiAccent = hex;
  local.set("uiAccent", hex);
  recolour("accent", ()=>{ document.documentElement.style.setProperty("--accent", hex); notify(); });
}

// opening, closing and re-colouring the reader all show on its own element
export function watchReaderTheme(){
  new MutationObserver(applyUiTheme).observe(readerScreen, { attributes: true, attributeFilter: ["class", "data-ui"] });
}

export function initTheme(){
  uiTheme = local.get("uiTheme") || "auto";
  const a = local.get("uiAccent");
  if(ACCENTS.some(x=> x.hex === a)) uiAccent = a;
  if(darkQuery && darkQuery.addEventListener){
    darkQuery.addEventListener("change", ()=>{ if(uiTheme === "auto") recolour("ui", ()=>{ applyUiTheme(); notify(); }); });
  }
}
