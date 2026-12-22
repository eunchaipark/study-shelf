import { $ } from "../core/dom.js";
import { editorScreen } from "../editor/editor.js";

export function editorScreenVisible(){ return !editorScreen.classList.contains("hidden"); }
export function readerScreenVisible(){ return !$("readerScreen").classList.contains("hidden"); }
// At tablet width+ the TOC is an in-flow side panel, not an overlay, so it
// doesn't need the dimming #overlay (and shouldn't block taps on the reader
// behind it — there is no "behind" once it's part of the layout).
export function isTabletUp(){ return window.innerWidth >= 720; }
