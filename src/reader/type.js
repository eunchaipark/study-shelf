import {
  customBg, setCustomBg, customText, setCustomText, readLine, setReadLine, readLineByScreen,
  readFamily, setReadFamily, READ_FAMILIES, isReadFamily, persistPrefs
} from "../core/state.js";
import { readMode, storeMode } from "./mode.js";
import { placeNow } from "./place.js";
import { flushProgress, saveProgress } from "./progress.js";
import {
  readerScreen, readScroll, setFontSize, fontSize, theme, setTheme, SCREEN_CLASSES,
  LINE_CHOICES, screenClass, lineFor, pageDrawn, redrawFor
} from "./reader.js";
import { relaid } from "./resize.js";
import { serifFace } from "./tools.js";
import { fadeIn, recolour } from "../ui/motion.js";
import { notify } from "../ui/store.js";

export const READ_SIZE_MIN = 10, READ_SIZE_MAX = 26;
export const clampSize = (n)=> Math.max(READ_SIZE_MIN, Math.min(READ_SIZE_MAX, n));
export function applyFont(){
  setFontSize(clampSize(fontSize));
  document.documentElement.style.setProperty("--read-size", fontSize+"px");
  notify();
  relaid();
}
export function applyReadStyle(){
  const line = lineFor();
  if(readFamily !== "sans") serifFace();
  document.documentElement.style.setProperty("--read-line", String(line));
  document.documentElement.style.setProperty("--read-font", isReadFamily(readFamily) ? READ_FAMILIES[readFamily] : READ_FAMILIES.sans);
  notify();
  // both reflow the text: the same words stay where they are being read
  relaid();
}
// a page of one's own colours is light or dark by how bright it looks
function darkPage(){
  if(theme !== "custom") return theme === "night";
  const [r, g, b] = [1, 3, 5].map(i=> parseInt(customBg.slice(i, i + 2), 16));
  return r * .299 + g * .587 + b * .114 < 110;
}
export function applyTheme(){
  readerScreen.dataset.theme = theme;
  readerScreen.dataset.ui = darkPage() ? "dark" : "light";
  if(theme === "custom"){
    readerScreen.style.setProperty("--read-bg", customBg);
    readerScreen.style.setProperty("--read-text", customText);
  } else {
    readerScreen.style.removeProperty("--read-bg");
    readerScreen.style.removeProperty("--read-text");
  }
  notify();
}
// "직접" theme: colors are a global preference (shared across every book),
// picking either one live-previews and switches the active book to it.
let customThemeSaveTimer = null;
function scheduleCustomThemeSave(){
  clearTimeout(customThemeSaveTimer);
  customThemeSaveTimer = setTimeout(()=>{ saveProgress(); persistPrefs(); }, 150);
}

/* ---- what the 글자와 읽기 방식 panel does ---- */
// another way of reading, from the same words on
export function chooseMode(mode){
  if(mode === readMode()) return;
  const place = pageDrawn() ? placeNow() : null;
  flushProgress();
  storeMode(mode);
  if(pageDrawn()) redrawFor(place);
  fadeIn(readScroll);
  notify();
}
// more: another step may follow right behind this one
export function stepFont(by, more){ setFontSize(fontSize + by); applyFont(); if(!more) saveProgress(); }
export function chooseLine(choice){
  if(!Object.keys(readLineByScreen).length){
    const shared = LINE_CHOICES.includes(Number(readLine)) ? Number(readLine) : 1.85;
    for(const k of SCREEN_CLASSES) readLineByScreen[k] = shared;
  }
  readLineByScreen[screenClass()] = choice;
  setReadLine(choice);
  applyReadStyle();
  persistPrefs();
  saveProgress();
}
export function chooseFamily(family){ setReadFamily(family); applyReadStyle(); fadeIn(readScroll); persistPrefs(); saveProgress(); }
export function chooseTheme(name){ setTheme(name); recolour("ui", applyTheme); saveProgress(); }
// picking either colour live-previews it and switches the open book to it
export function chooseCustom(patch){
  if(patch.bg) setCustomBg(patch.bg);
  if(patch.text) setCustomText(patch.text);
  setTheme("custom");
  applyTheme();
  scheduleCustomThemeSave();
}
