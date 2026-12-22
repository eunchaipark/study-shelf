import {
  customBg, setCustomBg, customText, setCustomText, readLine, setReadLine, readLineByScreen,
  readFamily, setReadFamily, READ_FAMILIES, isReadFamily, turnMotion, setTurnMotion, persistPrefs
} from "../core/state.js";
import { resizeInkCanvas } from "../ink/ink.js";
import { saveProgress } from "./progress.js";
import {
  readerScreen, readScroll, setFontSize, fontSize, theme, setTheme, SCREEN_CLASSES,
  LINE_CHOICES, screenClass, lineFor, announceChapter
} from "./reader.js";
import { notify } from "../ui/store.js";

export const READ_SIZE_MIN = 10, READ_SIZE_MAX = 26;
export function applyFont(){
  setFontSize(Math.max(READ_SIZE_MIN, Math.min(READ_SIZE_MAX, fontSize)));
  document.documentElement.style.setProperty("--read-size", fontSize+"px");
  notify();
  resizeInkCanvas();
}
export const TURN_DURATION = { off: "0s", normal: "0.48s", slow: "0.8s" };
export function applyReadStyle(){
  document.documentElement.dataset.turn = turnMotion || "normal";
  document.documentElement.style.setProperty("--turn-dur", TURN_DURATION[turnMotion] || TURN_DURATION.normal);
  const line = lineFor();
  document.documentElement.style.setProperty("--read-line", String(line));
  document.documentElement.style.setProperty("--read-font", isReadFamily(readFamily) ? READ_FAMILIES[readFamily] : READ_FAMILIES.sans);
  notify();
  // both reflow the text, which is exactly what stroke anchoring is for
  resizeInkCanvas();
}
export function applyTheme(){
  readerScreen.setAttribute("data-theme", theme);
  if(theme === "custom"){
    readScroll.style.setProperty("--read-bg", customBg);
    readScroll.style.setProperty("--read-text", customText);
  } else {
    readScroll.style.removeProperty("--read-bg");
    readScroll.style.removeProperty("--read-text");
  }
  notify();
}
// "직접" theme: colors are a global preference (shared across every book),
// picking either one live-previews and switches the active book to it.
export let customThemeSaveTimer = null;
export function scheduleCustomThemeSave(){
  clearTimeout(customThemeSaveTimer);
  customThemeSaveTimer = setTimeout(()=>{ saveProgress(); persistPrefs(); }, 150);
}

/* ---- what the 글자와 배경 panel does ---- */
export function stepFont(by){ setFontSize(fontSize + by); applyFont(); saveProgress(); }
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
export function chooseFamily(family){ setReadFamily(family); applyReadStyle(); persistPrefs(); saveProgress(); }
export function chooseTurn(motion){
  setTurnMotion(motion);
  applyReadStyle();
  persistPrefs();
  // show what it now feels like, without leaving the chapter
  announceChapter(1);
}
export function chooseTheme(name){ setTheme(name); applyTheme(); saveProgress(); }
// picking either colour live-previews it and switches the open book to it
export function chooseCustom(patch){
  if(patch.bg) setCustomBg(patch.bg);
  if(patch.text) setCustomText(patch.text);
  setTheme("custom");
  applyTheme();
  scheduleCustomThemeSave();
}
