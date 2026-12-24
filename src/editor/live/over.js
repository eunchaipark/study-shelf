/* Writing over what is selected. Left to it, the browser takes out what is on
   the screen, and there is more to the text than that — marks that are out of
   sight, a table that is drawn — so the letters after the first one went to some
   other place. Here what is selected goes first, and they come to an empty one. */
import { EditorView } from "@codemirror/view";
import { isHeld } from "./hand.js";

// (with an EditContext, on Android, nothing is written on the screen itself)
const chosen = ({ state, contentDOM })=> !state.selection.main.empty && !contentDOM.editContext;
const clear = (view)=>{
  const { from, to } = view.state.selection.main;
  view.dispatch({ changes: { from, to }, userEvent: "input.type.compose" });
};
// the keys that begin a letter that is put together (한글)
const LETTER = /^(Key|Digit|Numpad|Minus|Equal|Bracket|Semicolon|Quote|Comma|Period|Slash|Back(quote|slash)|Intl)/;
// Not those that make another word of the one selected (한자): that one is needed.
let turns = false;
export const over = EditorView.domEventHandlers({
  mousedown(){ turns = false; },
  keydown(e, view){
    turns = (e.keyCode === 229 || e.key === "HanjaMode") && !!e.code && !LETTER.test(e.code);       // on some keyboards it is the right Ctrl
    if(e.keyCode === 229 && !e.isComposing && LETTER.test(e.code) && !e.ctrlKey && !e.altKey && !e.metaKey && chosen(view)) clear(view);
  },
  // where no key is told of before it (Safari)
  compositionstart(e, view){ if(!turns && chosen(view)) clear(view); },
  beforeinput(e, view){
    // or right after a press and without a key (an emoji): nothing was told that
    // the caret is among marks that are out of sight (hand.js)
    const pressed = isHeld(view.state) && !view.composing && !view.contentDOM.editContext;
    if(e.inputType !== "insertText" || e.data === null || !e.cancelable || !(pressed || chosen(view))) return false;
    view.dispatch(view.state.replaceSelection(e.data), { scrollIntoView: true, userEvent: "input.type" });
    return true;
  },
});
