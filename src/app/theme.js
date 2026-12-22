/* Light or dark, and the accent colour. Device-local on purpose: the light
   in the room is not a property of the library, and syncing it would drag a
   phone's night setting onto a desktop at noon. index.html applies both
   before the first paint. */
import { readerScreen } from "../reader/reader.js";
import { notify } from "../ui/store.js";

export const ACCENTS = [
  { hex: "#A85F30", label: "흙색" },
  { hex: "#0071E3", label: "파랑" },
  { hex: "#4E7A5C", label: "초록" },
  { hex: "#44607E", label: "남색" },
];
export let uiTheme = "auto";
export let uiAccent = ACCENTS[0].hex;
export const darkQuery = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
export function resolvedUi(){
  return uiTheme === "auto" ? (darkQuery && darkQuery.matches ? "dark" : "light") : uiTheme;
}
// A book read on the night page takes the bars, menus and panels around it
// into the dark too, whatever the app is set to, and only while it is open.
function readingAtNight(){
  const c = readerScreen && readerScreen.classList;
  return !!c && readerScreen.dataset.theme === "night" && !c.contains("hidden") && !c.contains("screen-leave");
}
let applied = "";
export function applyUiTheme(){
  const resolved = readingAtNight() ? "dark" : resolvedUi();
  if(resolved === applied) return;
  applied = resolved;
  document.documentElement.dataset.ui = resolved;
  const meta = document.querySelector('meta[name="theme-color"]');
  if(meta) meta.setAttribute("content", resolved === "dark" ? "#1C1C1E" : "#F7F7F8");
}
export function setUiTheme(value){
  uiTheme = value;
  try{ localStorage.setItem("uiTheme", uiTheme); }catch(e){}
  applyUiTheme();
  notify();
}
export function setUiAccent(hex){
  uiAccent = hex;
  try{ localStorage.setItem("uiAccent", hex); }catch(e){}
  document.documentElement.style.setProperty("--accent", hex);
  notify();
}

// opening, closing and re-colouring the reader all show on its own element
export function watchReaderTheme(){
  new MutationObserver(applyUiTheme).observe(readerScreen, { attributes: true, attributeFilter: ["class", "data-theme"] });
}

export function initTheme(){
  try{
    uiTheme = localStorage.getItem("uiTheme") || "auto";
    const a = localStorage.getItem("uiAccent");
    if(ACCENTS.some(x=> x.hex === a)) uiAccent = a;
  }catch(e){}
  if(darkQuery && darkQuery.addEventListener){
    darkQuery.addEventListener("change", ()=>{ if(uiTheme === "auto"){ applyUiTheme(); notify(); } });
  }
}
