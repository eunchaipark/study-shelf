/* What the keys do that they don't in a plain field: a list goes on by itself,
   Tab moves an item in, a block that was begun gets its end, the arrows go into
   what is drawn whole, and the usual letters with Ctrl put marks around what is
   selected. */
import { defaultKeymap, history, historyKeymap, insertNewline } from "@codemirror/commands";
import { EditorSelection } from "@codemirror/state";
import { keymap } from "@codemirror/view";
import { drawnBetween } from "./blocks.js";
import { before, itemAt, itemIn, startAtWords, within } from "./lists.js";

const put = (view, changes, at)=>{ view.dispatch({ changes, selection: at === undefined ? undefined : { anchor: at }, scrollIntoView: true, userEvent: "input" }); return true; };
const take = (view, from, to)=>{ view.dispatch({ changes: { from, to }, scrollIntoView: true, userEvent: "delete" }); return true; };
const go = (view, at)=>{ view.dispatch({ selection: { anchor: at }, scrollIntoView: true, userEvent: "select" }); return true; };
// the caret, if that is all there is, and the line it is in
const here = ({ state })=>{ const { head, empty } = state.selection.main; return { state, at: head, line: state.doc.lineAt(head), empty }; };

const QUOTED = /^(\s*>)+ ?/;
function newLine(view){
  const { state, at, line, empty } = here(view);
  if(!empty) return insertNewline(view);
  const block = within(state, at, "FencedCode", "MathBlock", "MathOpen", "HTMLBlock", "Table");
  if(block) return block.name === "FencedCode" || block.name === "MathOpen" ? inBlock(view, block, line, at) : insertNewline(view);
  const item = itemAt(state, line), m = item && item.m;
  if(item && at >= line.from + m[1].length + m[2].length){
    // nothing in it: that was the last one, and the next line is one further out
    if(!line.text.slice(m[0].length).trim()) return put(view, outer(state, item.node, line, m));
    const next = m[3] ? Number(m[3]) + 1 + m[4] : m[2], lead = "\n" + m[1] + next + m[5] + (m[6] ? "[ ] " : "");
    const skip = /^ */.exec(state.doc.sliceString(at, line.to))[0].length;
    return put(view, [{ from: at, to: at + skip, insert: lead }, ...(m[3] ? renumber(state, item.node, Number(m[3]) + 1, m[4]) : [])], at + lead.length);
  }
  const q = QUOTED.exec(line.text);
  if(q && at >= line.from + q[0].length && within(state, at, "Blockquote")){
    if(!line.text.slice(q[0].length).trim()) return put(view, { from: line.from, to: line.to }, line.from);
    return put(view, { from: at, insert: "\n" + q[0] }, at + 1 + q[0].length);
  }
  // in the lines after an item's first it goes on as far in as they are
  const lead = within(state, at, "ListItem") ? /^\s*/.exec(line.text)[0] : "";
  return lead ? put(view, { from: at, insert: "\n" + lead }, at + 1 + lead.length) : insertNewline(view);
}
// the numbers after a new one, as far as they went up one by one
function renumber(state, node, n, sign){
  const out = [];
  for(let it = node.nextSibling; it; it = it.nextSibling){
    const mark = it.name === "ListItem" && it.getChild("ListMark");
    if(!mark || state.sliceDoc(mark.from, mark.to) !== n + sign) break;
    out.push({ from: mark.from, to: mark.to, insert: ++n + sign });
  }
  return out;
}
function outer(state, node, line, m){
  const up = node.parent.parent, over = up && up.name === "ListItem" && itemIn(state, up);
  if(!over) return { from: line.from + m[1].length, to: line.to };
  const M = over.m, sign = M[3] ? Number(M[3]) + 1 + M[4] : M[2];
  return { from: line.from, to: line.to, insert: M[1] + sign + M[5] + (m[6] ? "[ ] " : "") };
}
// Code goes on as far in as it is. The line that begins a block gets one that
// ends it, or all the text after it would be part of it.
function inBlock(view, node, line, at){
  const { state } = view, lead = /^\s*/.exec(line.text)[0], first = state.doc.lineAt(node.from).number === line.number;
  const sign = node.name === "MathOpen" ? "$$" : /^\s*(`{3,}|~{3,})/.exec(line.text)?.[1];
  const open = node.name === "MathOpen" || node.getChildren("CodeMark").length < 2;
  if(first && (!open || !sign || at !== line.to)) return insertNewline(view);
  return put(view, { from: at, insert: "\n" + lead + (first ? "\n" + lead + sign : "") }, at + 1 + lead.length);
}

// The lines of code that are selected, two letters in or out; not the ones around
// it, nor what puts all of it into a list or a quote.
function shift(view, code, dir){
  const { state } = view, { from, to } = state.selection.main, { doc } = state, changes = [], own = code.from - doc.lineAt(code.from).from;
  const last = doc.lineAt(Math.max(from, to > from && to === doc.lineAt(to).from ? to - 1 : to)).number;
  for(let n = Math.max(doc.lineAt(from).number, doc.lineAt(code.from).number + 1); n <= last; n++){
    const l = doc.line(n);
    if(l.to >= code.to && code.getChildren("CodeMark").length > 1) break;
    const at = Math.min(own, /^[\s>]*/.exec(l.text)[0].length), rest = l.text.slice(at), out = /^(?:\t| {1,2})/.exec(rest);
    if(dir > 0 && rest.trim()) changes.push({ from: l.from + at, insert: "  " });
    if(dir < 0 && out) changes.push({ from: l.from + at, to: l.from + at + out[0].length });
  }
  view.dispatch({ changes, scrollIntoView: true, userEvent: dir > 0 ? "input.indent" : "delete.dedent" });
  return true;
}
// An item, and what is in it, one step in or out: as far as the words of the
// one it goes under begin.
const step = (dir)=> (view)=>{
  const { state } = view, { from, to } = state.selection.main, line = state.doc.lineAt(from);
  const code = within(state, from === to ? from : from + 1, "FencedCode");
  if(code) return dir > 0 && from === to ? put(view, { from, insert: "  " }, from + 2) : shift(view, code, dir);
  const item = itemAt(state, line);
  if(!item) return false;
  const { m, node } = item, last = state.doc.lineAt(Math.max(node.to, to)).number, changes = [];
  let by = 0;
  if(dir > 0){
    const over = node.prevSibling && node.prevSibling.name === "ListItem" && itemIn(state, node.prevSibling);
    if(!over) return true;               // the first of a list has nothing to go under
    by = over.m[2].length + over.m[5].length;
  } else {
    const up = node.parent.parent, over = up && up.name === "ListItem" && itemIn(state, up);
    if(!over) return true;
    by = m[1].length - over.m[1].length;
  }
  for(let n = line.number; n <= last; n++){
    const l = state.doc.line(n);
    if(dir > 0 ? l.length : /^\s/.test(l.text)) changes.push(dir > 0 ? { from: l.from, insert: " ".repeat(by) } : { from: l.from, to: l.from + Math.min(by, /^\s*/.exec(l.text)[0].length) });
  }
  if(dir > 0 && m[3]) changes.push({ from: line.from + m[1].length, to: line.from + m[1].length + m[3].length, insert: "1" });
  view.dispatch({ changes, scrollIntoView: true, userEvent: dir > 0 ? "input.indent" : "delete.dedent" });
  return true;
};
// At the first word of an item its mark goes, and the word stays where it is;
// then the line joins the one before it. Delete at the end of that one does both.
function back(view){
  const { state, at, line, empty } = here(view), b = empty && before(state, line);
  if(!b || at !== b.to) return false;
  return b.item ? take(view, line.from + b.item.m[1].length, at) : take(view, Math.max(0, line.from - 1), at);
}
function forth(view){
  const { state, at, line, empty } = here(view), b = empty && at === line.to && line.number < state.doc.lines && before(state, state.doc.line(line.number + 1));
  return b ? take(view, at, b.to) : false;
}
// from there to the end of the line before
function left(view){
  const { state, at, line, empty } = here(view), b = empty && before(state, line);
  return !b || at !== b.to ? false : b.from ? go(view, b.from - 1) : true;
}
// Up and down go past what is drawn whole: here they go into it.
const into = (dir)=> (view)=>{
  const { state, at, empty } = here(view), to = empty && view.moveVertically(state.selection.main, dir > 0).head;
  const block = empty && drawnBetween(state, Math.min(at, to), Math.max(at, to), dir);
  return block ? go(view, dir > 0 ? block.from : state.doc.lineAt(block.to).from) : false;
};

// how many stars there are at the beginning, or the end; three are both marks
const stars = (text, atEnd)=> (atEnd ? /\**$/ : /^\**/).exec(text)[0].length;
const marked = (k, n)=> n > 1 ? k > 1 : k % 2 === 1;
const around = (sign)=> (view)=>{
  const { state } = view, n = sign.length;
  view.dispatch(state.changeByRange(r=>{
    const by = (d)=> EditorSelection.range(r.anchor + d, r.head + d), text = state.sliceDoc(r.from, r.to);
    // off again, where they are right around it or its first and last letters
    if(marked(Math.min(stars(state.sliceDoc(Math.max(0, r.from - 3), r.from), true), stars(state.sliceDoc(r.to, r.to + 3))), n)) return { changes: [{ from: r.from - n, to: r.from }, { from: r.to, to: r.to + n }], range: by(-n) };
    if(/[^*]/.test(text) && marked(Math.min(stars(text), stars(text, true)), n)) return { changes: [{ from: r.from, to: r.from + n }, { from: r.to - n, to: r.to }], range: EditorSelection.range(r.from, r.to - 2 * n) };
    return { changes: [{ from: r.from, insert: sign }, { from: r.to, insert: sign }], range: by(n) };
  }), { scrollIntoView: true, userEvent: "input" });
  return true;
};
function link(view){
  const { from, to } = view.state.selection.main;
  view.dispatch({ changes: [{ from, insert: "[" }, { from: to, insert: "](https://)" }], selection: { anchor: to + 3, head: to + 11 }, scrollIntoView: true, userEvent: "input" });
  return true;
}

export const keys = [history(), startAtWords, keymap.of([
  { key: "Enter", run: newLine },
  { key: "Backspace", run: back }, { key: "Delete", run: forth },
  { key: "ArrowLeft", run: left }, { key: "Ctrl-ArrowLeft", mac: "Alt-ArrowLeft", run: left },
  { key: "ArrowDown", run: into(1) }, { key: "ArrowUp", run: into(-1) },
  { key: "Tab", run: step(1) }, { key: "Shift-Tab", run: step(-1) },
  { key: "Mod-b", run: around("**") }, { key: "Mod-i", run: around("*") }, { key: "Mod-k", run: link },
  ...historyKeymap, ...defaultKeymap,
])];
