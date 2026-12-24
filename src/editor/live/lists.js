/* ---------------- the lines of a list ----------------
   The mark of an item is drawn as what it stands for — a dot, a number, a box
   to tick — and what a line is moved in by is out of sight (looks.js). So a
   line of a list begins where its words do: for the arrows and a click, and
   for what is taken away. */
import { syntaxTree } from "@codemirror/language";
import { EditorSelection, EditorState } from "@codemirror/state";

// [all, what is before it, the mark, its number, the sign after that, spaces, a box]
const ITEM = /^(\s*(?:>\s?)*\s*)([-*+]|(\d{1,9})([.)]))(\s+)(\[[ xX]\]\s+)?/;
// the innermost of these the place is in
export function within(state, at, ...names){
  for(let n = syntaxTree(state).resolveInner(at, -1); n; n = n.parent) if(names.includes(n.name)) return n;
  return null;
}
// the item that begins in a line, and the mark it begins with (m, see ITEM)
export function itemAt(state, line){
  const m = ITEM.exec(line.text), mark = m && syntaxTree(state).resolveInner(line.from + m[1].length, 1);
  return mark && mark.name === "ListMark" && mark.parent.name === "ListItem" ? { m, node: mark.parent } : null;
}
export const itemIn = (state, node)=> itemAt(state, state.doc.lineAt(node.from));
// how far in the words of an item begin, and with them what else is in it
export function columnOf(state, node){
  const mark = node.getChild("ListMark"), line = state.doc.lineAt(node.from);
  return mark ? mark.to - line.from + Math.max(1, /^ */.exec(line.text.slice(mark.to - line.from))[0].length) : 2;
}
// { from, to }: what is before the words in a line of a list; null for any other line
export function before(state, line){
  const item = itemAt(state, line);
  if(item) return { from: line.from + /^(?:\s*>)*/.exec(line.text)[0].length, to: line.from + item.m[0].length, item };
  const lead = /^\s*/.exec(line.text)[0].length, node = lead && lead < line.length && within(state, line.from + lead, "ListItem");
  return node ? { from: line.from, to: line.from + Math.min(lead, columnOf(state, node)), item: null } : null;
}

// Wherever a caret is put that would be before the words, it is at the first of them.
export const startAtWords = EditorState.transactionFilter.of(tr=>{
  const { main } = tr.newSelection;
  if(!tr.selection || tr.docChanged || !main.empty) return tr;
  const at = main.head, b = before(tr.startState, tr.startState.doc.lineAt(at));
  return b && at >= b.from && at < b.to ? [tr, { selection: EditorSelection.create([EditorSelection.cursor(b.to, 1, undefined, main.goalColumn)]) }] : tr;
});
