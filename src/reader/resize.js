import { readerScreenVisible } from "../app/screens.js";
import { resizeInkCanvas } from "../ink/ink.js";
import {
  readScroll, drawer, activeFile, setFontSize, screenClass, fontFor, fontScreen, setFontScreen
} from "./reader.js";
import { applyFont, applyReadStyle } from "./type.js";

// A rotation reflows the chapter to a different height, and the same
// scrollTop is then a different place in the text; the fraction read is
// what to keep. Height-only changes (the keyboard, the browser's own
// bars) leave the reflow alone and only refresh the ink surface. Both
// wait for the burst of resize events a rotation fires to settle.
export let readerLastFrac = 0, readerLastWidth = window.innerWidth, resizeSettleTimer = null;

// Other modules read these directly and change them through here.
export function setReaderLastFrac(v){ return (readerLastFrac = v); }
export function setReaderLastWidth(v){ return (readerLastWidth = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initResize(){
  window.addEventListener("resize", ()=>{
    if(!readerScreenVisible()) return;
    clearTimeout(resizeSettleTimer);
    resizeSettleTimer = setTimeout(()=>{
      if(!readerScreenVisible()) return;
      // a phone turned sideways, or a window dragged across 720 or 1280,
      // is a different screen: its own type size and line spacing, then the
      // reflow below keeps the place in the chapter
      const nextScreen = screenClass();
      if(nextScreen !== fontScreen){
        setFontScreen(nextScreen);
        if(activeFile) setFontSize(fontFor(activeFile.progress, nextScreen));
        applyFont();
        applyReadStyle();
      }
      // the ink surface first: until it is laid out for the new width it
      // can still be holding the page at the old height
      resizeInkCanvas();
      if(window.innerWidth !== readerLastWidth){
        readerLastWidth = window.innerWidth;
        const max = Math.max(0, readScroll.scrollHeight - readScroll.clientHeight);
        readScroll.scrollTo({ top: Math.round(readerLastFrac * max), behavior: "instant" });
      }
    }, 120);
  });
  // tablet: the TOC panel's width animates (open/close), which reflows how
  // much room the reading column actually has — resync the ink canvas once
  // that animation settles rather than mid-transition.
  drawer.addEventListener("transitionend", (e)=>{
    if(e.propertyName === "width" && readerScreenVisible()) resizeInkCanvas();
  });
}
