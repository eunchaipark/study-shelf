/* Where the writer is. What is there is shown as it is typed, with its marks;
   everything else as it will read. It is the place the caret was last put:
   selecting goes on from there, and words that move aside under a finger or
   the pointer would make another selection of it. So nothing changes while a
   button of the mouse is down either, or for as long as a second press may
   follow, unless a key is pressed: a caret must never be in what is out of
   sight. While the writer is somewhere else on the page there is no such place. */
import { searchPanelOpen } from "@codemirror/search";
import { StateEffect, StateField } from "@codemirror/state";
import { EditorView, ViewPlugin } from "@codemirror/view";

const focus = StateEffect.define(), press = StateEffect.define();
const byKey = (tr)=> tr.docChanged || (tr.isUserEvent("select") && !tr.isUserEvent("select.pointer"));
// at: the place, seen: the one that is shown, -1 for none
const hand = StateField.define({
  create: (state)=> ({ on: false, held: false, at: state.selection.main.head, seen: -1 }),
  update(v, tr){
    let { on, held, at, seen } = v;
    for(const e of tr.effects){
      if(e.is(focus)) on = e.value;
      if(e.is(press)) held = e.value;
    }
    if(byKey(tr)) held = false;
    const { main } = tr.newSelection;
    at = main.empty ? main.head : tr.changes.mapPos(at, 1);
    seen = !held ? (on ? at : -1) : seen < 0 ? seen : tr.changes.mapPos(seen, 1);
    return on === v.on && held === v.held && at === v.at && seen === v.seen ? v : { on, held, at, seen };
  },
});
// Is it in from..to, or right beside it? Words that were looked for and found
// (find.jsx) are shown the same way, wherever they are.
export function touching(state){
  const { seen } = state.field(hand), { main } = state.selection;
  if(seen >= 0) return (from, to)=> from <= seen && seen <= to;
  return !main.empty && searchPanelOpen(state) ? (from, to)=> main.from <= to && main.to >= from : ()=> false;
}
// what is around the caret is still out of sight, as it was under the pointer
export const isHeld = (state)=> state.field(hand).held;
// what the formulas and the code are drawn with is here now (reader/tools.js)
export const arrived = StateEffect.define();
// what is shown is another now, though not a letter of the text is
export function moved(tr){
  const { state, startState } = tr, finding = searchPanelOpen(state);
  return state.field(hand).seen !== startState.field(hand).seen || finding !== searchPanelOpen(startState) || (finding && !!tr.selection) || tr.effects.some(e=> e.is(arrived));
}

const mouse = ViewPlugin.fromClass(class {
  constructor(view){
    this.view = view;
    this.down = (e)=>{
      if(e.button !== 0 || !view.contentDOM.contains(e.target)) return;
      clearTimeout(this.after);
      this.y = e.target.closest(".lv-made") ? e.clientY : 0;
      if(!view.state.field(hand).held) view.dispatch({ effects: press.of(true) });
    };
    this.up = ()=>{ clearTimeout(this.after); if(view.state.field(hand).held) this.after = setTimeout(this.release, 250); };
    view.dom.addEventListener("mousedown", this.down, true);
    window.addEventListener("mouseup", this.up);
    window.addEventListener("blur", this.up);
    // before the letter of it is there: that goes where the caret is on the screen
    this.release = this.release.bind(this);
    for(const begins of ["keydown", "compositionstart"]) view.contentDOM.addEventListener(begins, this.release, true);
  }
  release(){
    const { view, y } = this, effects = [press.of(false)];
    clearTimeout(this.after);
    if(!view.state.field(hand).held) return;
    // a table that opens is another height: the row that was pressed stays under the pointer
    if(y) effects.push(EditorView.scrollIntoView(view.state.selection.main.head, { y: "start", yMargin: y - view.scrollDOM.getBoundingClientRect().top - view.defaultLineHeight / 2 }));
    view.dispatch({ effects });
  }
  destroy(){
    clearTimeout(this.after);
    this.view.dom.removeEventListener("mousedown", this.down, true);
    window.removeEventListener("mouseup", this.up);
    window.removeEventListener("blur", this.up);
  }
});
// another window in front is not somewhere else on the page
const here = ()=> !!document.activeElement && document.activeElement.classList.contains("cm-content");
export const hands = [hand, mouse, EditorView.focusChangeEffect.of((state, on)=> focus.of(on || here()))];
