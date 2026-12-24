/* ---------------- as it will read, in the place it is written ----------------
   Headings large, bold words bold, a picture where its name is: worked out for
   the part on the screen, from the tree the text is parsed into. The marks that
   make it so are out of sight until the caret comes to them (hand.js). */
import { syntaxTree } from "@codemirror/language";
import { RangeSet } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, WidgetType } from "@codemirror/view";
import { pictureFor } from "../../core/pictures.js";
import { editorPendingAssets } from "../editor.js";
import { addressOf } from "./blocks.js";
import { codeColours } from "./colours.js";
import { moved, touching } from "./hand.js";
import { columnOf } from "./lists.js";

const HEAD = /^(?:ATX|Setext)Heading([1-6])$/;
const WORDS = { StrongEmphasis: "lv-strong", Emphasis: "lv-em", Strikethrough: "lv-strike", InlineCode: "lv-code", Autolink: "lv-link" };
const FAINT = { HTMLTag: 1, Comment: 1, Entity: 1, LinkReference: 1, ProcessingInstruction: 1 };
const kept = new Map();
const once = (key, make)=>{ if(!kept.has(key)) kept.set(key, make()); return kept.get(key); };
const words = (c)=> once(c, ()=> Decoration.mark({ class: c }));
const line = (c, style)=> once(c + "|" + style, ()=> Decoration.line({ class: c, attributes: style ? { style } : {} }));

class Gone extends WidgetType {
  eq(){ return true; }
  toDOM(){ return Object.assign(document.createElement("span"), { className: "lv-gone" }); }
  ignoreEvent(){ return false; }
}
class Dot extends WidgetType {
  eq(){ return true; }
  toDOM(){ return Object.assign(document.createElement("span"), { className: "lv-dot", textContent: "•" }); }
  ignoreEvent(){ return false; }
}
class Box extends WidgetType {
  constructor(on){ super(); this.on = on; }
  eq(o){ return o.on === this.on; }
  toDOM(view){
    const slot = Object.assign(document.createElement("span"), { className: "lv-box-in" }), box = Object.assign(document.createElement("input"), { type: "checkbox", checked: this.on, className: "lv-box", tabIndex: -1 });
    box.addEventListener("mousedown", (e)=> e.preventDefault());
    box.addEventListener("click", (e)=>{
      e.preventDefault();
      const at = view.posAtDOM(slot), was = view.state.sliceDoc(at, at + 3);
      if(/^\[[ xX]\]$/.test(was)) view.dispatch({ changes: { from: at + 1, to: at + 2, insert: was[1] === " " ? "x" : " " }, userEvent: "input" });
    });
    slot.append(box);
    return slot;
  }
  ignoreEvent(){ return true; }
}
class Picture extends WidgetType {
  constructor(src, alt){ super(); this.src = src; this.alt = alt; }
  eq(o){ return o.src === this.src && o.alt === this.alt; }
  toDOM(view){
    const el = Object.assign(document.createElement("span"), { className: "lv-pic" });
    el.append(Object.assign(document.createElement("img"), { alt: this.alt, src: this.src, draggable: false, onload: ()=> view.requestMeasure() }));
    return el;
  }
  ignoreEvent(){ return false; }
}
class Formula extends WidgetType {
  constructor(text){ super(); this.text = text; }
  eq(o){ return o.text === this.text; }
  toDOM(){
    const el = document.createElement("span"), block = this.text.startsWith("$$"), n = block ? 2 : 1;
    el.className = block ? "lv-formula lv-block" : "lv-formula";
    try{ el.innerHTML = katex.renderToString(this.text.slice(n, -n), { throwOnError: false, displayMode: block }); }
    catch(e){ el.textContent = this.text; }
    return el;
  }
  ignoreEvent(){ return false; }
}
const gone = Decoration.replace({ widget: new Gone() }), DOT = Decoration.replace({ widget: new Dot() });
const BOX = { true: Decoration.replace({ widget: new Box(true) }), false: Decoration.replace({ widget: new Box(false) }) };
// Where a link or a picture leads: what is in it, or what is said of its label
// elsewhere. Without either it is no link, only words in brackets.
function addressIn(state, node){
  const url = node.getChild("URL"), label = node.getChild("LinkLabel"), [open, shut] = node.getChildren("LinkMark");
  if(url) return state.sliceDoc(url.from, url.to);
  if(!shut) return "";
  return addressOf(state, label && label.to - label.from > 2 ? state.sliceDoc(label.from, label.to) : state.sliceDoc(open.to, shut.from)) || "";
}
// what a picture's address stands for: one that came with the text, or one on the web
function pictureOf(state, node){
  const src = addressIn(state, node).replace(/^<|>$/g, "").replace(/\\([<>\\()])/g, "$1");
  if(!src) return null;
  return /^(https?:|data:image\/)/i.test(src) ? src : pictureFor(editorPendingAssets, src) || null;
}

function draw(view){
  const { state } = view, { doc } = state, near = touching(state), out = [], solid = [], lists = new Map();
  const put = (deco, from, to)=>{ if(from < to) out.push(deco.range(from, to)); };
  // something else in its place: never where the caret is in the midst of it
  const swap = (deco, from, to)=>{ if(!near(from + 1, to - 1)) put(deco, from, to); };
  // out of sight; never over the end of a line
  const hide = (from, to)=> swap(gone, from, Math.min(to, doc.lineAt(from).to));
  const nearLine = (at)=>{ const l = doc.lineAt(at); return near(l.from, l.to); };
  const ends = (node, l)=> (l.from <= node.from ? " lv-first" : "") + (l.to >= node.to ? " lv-last" : "");
  const spaces = (at)=>{ let n = 0; while(doc.sliceString(at + n, at + n + 1) === " ") n++; return n; };
  // to the end of the spaces after a mark, or, where the caret is among them, of the first
  const after = (at)=>{ const end = at + spaces(at); return near(at + 1, end - 1) ? at + 1 : end; };
  for(const { from, to } of view.visibleRanges){
    const lines = (node, fn)=>{
      const last = doc.lineAt(Math.min(node.to, to)).number;
      for(let n = doc.lineAt(Math.max(node.from, from)).number; n <= last; n++) fn(doc.line(n));
    };
    syntaxTree(state).iterate({ from, to, enter(node){
      const { name } = node, head = HEAD.exec(name);
      if(head){ lines(node, l=> out.push(line("lv-h lv-h" + head[1]).range(l.from))); return; }
      if(WORDS[name]) put(words(WORDS[name]), node.from, node.to);
      else if(FAINT[name]) put(words("lv-faint"), node.from, node.to);
      switch(name){
        case "HeaderMark": {
          if(nearLine(node.from)) put(words("lv-mark"), node.from, node.to);
          else if(!node.node.prevSibling) hide(node.from, node.to + spaces(node.to));
          else hide(node.from - (doc.sliceString(node.from - 1, node.from) === " " ? 1 : 0), node.to);      // the ones some put after it too
          return;
        }
        case "EmphasisMark": case "StrikethroughMark": case "CodeMark": case "CodeInfo": {
          const all = node.node.parent;
          if(near(all.from, all.to)) put(words("lv-mark"), node.from, node.to); else hide(node.from, node.to);
          return;
        }
        case "Link": {
          const marks = node.node.getChildren("LinkMark");
          if(!addressIn(state, node.node) || marks.length < 2) return;
          put(words("lv-link"), node.from, node.to);
          if(near(node.from, node.to)){ put(words("lv-mark"), node.from, marks[0].to); put(words("lv-mark"), marks[1].from, node.to); }
          else { hide(node.from, marks[0].to); hide(marks[1].from, node.to); }
          return;
        }
        case "LinkMark": if(node.node.parent.name === "Autolink" && !near(node.node.parent.from, node.node.parent.to)) hide(node.from, node.to); return;
        case "URL": if(node.node.parent.name !== "Link" && node.node.parent.name !== "Image") put(words("lv-link"), node.from, node.to); return;
        case "Image": {
          const src = pictureOf(state, node.node), shown = src && !nearLine(node.from);
          if(shown){ hide(node.from, node.to); if(doc.lineAt(node.from).text.trim().length === node.to - node.from) out.push(line("lv-only").range(doc.lineAt(node.from).from)); }
          else put(words("lv-mark"), node.from, node.to);
          if(src) out.push(Decoration.widget({ widget: new Picture(src, state.sliceDoc(node.from + 2, node.to).split("](")[0]), side: 1 }).range(node.to));
          return false;
        }
        case "InlineMath":
          if(near(node.from, node.to) || typeof katex === "undefined") put(words("lv-math"), node.from, node.to);
          else swap(Decoration.replace({ widget: new Formula(state.sliceDoc(node.from, node.to)) }), node.from, node.to);
          return;
        case "Escape": if(!near(node.from, node.to)) hide(node.from, node.from + 1); return;
        case "HardBreak":          // two spaces, or a sign that can be seen
          if(doc.sliceString(node.from, node.from + 1) !== "\\") return;
          if(near(node.from, node.from + 1)) put(words("lv-mark"), node.from, node.from + 1); else hide(node.from, node.from + 1);
          return;
        case "HorizontalRule": {
          if(near(node.from, node.to)){ put(words("lv-mark"), node.from, node.to); return; }
          out.push(line("lv-rule").range(doc.lineAt(node.from).from));
          hide(node.from, node.to);
          return;
        }
        case "Blockquote": {
          let deep = 1;
          for(let p = node.node.parent; p; p = p.parent) if(p.name === name) deep++;
          lines(node, l=> out.push(line("lv-quote" + (deep > 1 ? "" : ends(node, l)), `--q:${deep}`).range(l.from)));
          return;
        }
        case "QuoteMark":
          if(nearLine(node.from)) put(words("lv-mark"), node.from, node.to); else hide(node.from, node.to + Math.min(1, spaces(node.to)));
          return;
        case "FencedCode": case "CodeBlock": {
          lines(node, l=> out.push(line("lv-pre" + ends(node, l)).range(l.from)));
          for(const [a, b, c] of codeColours(state, node.node, near(node.from, node.to))) if(b > from && a < to) put(words(c), a, b);
          return;
        }
        // these are drawn whole (blocks.js), or being written: then as they are typed
        case "MathBlock": case "MathOpen": case "Table": case "HTMLBlock": case "CommentBlock":
          lines(node, l=> out.push(line("lv-raw").range(l.from)));
          return false;
        case "ListItem": {
          // the lines of it, from where its words begin; those of one further in say so themselves, later
          let deep = 0;
          for(let p = node.node.parent; p; p = p.parent) if(p.name === name) deep++;
          const start = doc.lineAt(node.from).from, text = columnOf(state, node.node);
          lines(node, l=> lists.set(l.from, { deep: deep + 1, first: l.from === start, text }));
          return;
        }
        case "ListMark": {
          const item = node.node.parent, task = item.getChild("Task"), box = task && task.getChild("TaskMarker");
          if(box){
            if(near(node.from, node.to) || near(box.from, box.to)) put(words("lv-no"), node.from, node.to);
            else { hide(node.from, box.from); swap(BOX[/x/i.test(state.sliceDoc(box.from, box.to))], box.from, after(box.to)); }
            if(/x/i.test(state.sliceDoc(box.from, box.to))) put(words("lv-done"), box.to, task.to);
          }
          else if(near(node.from, node.to)) put(words("lv-no"), node.from, node.to);
          else if(/\d/.test(state.sliceDoc(node.from, node.to))){ put(words("lv-no"), node.from, node.to); hide(node.to, after(node.to)); }
          else if(spaces(node.to)) swap(DOT, node.from, after(node.to));
          return;
        }
      }
    } });
  }
  // A list is moved in by its depth, not by its spaces: they are out of the way, and the caret steps over them.
  for(const [at, l] of lists){
    out.push(line(l.first ? "lv-in lv-item" : "lv-in", `--in:${l.deep}`).range(at));
    const text = doc.lineAt(at).text, lead = Math.min(/^\s*/.exec(text)[0].length, l.first ? Infinity : l.text);
    if(lead && lead < text.length && !near(at + 1, at + lead - 1)){ put(gone, at, at + lead); solid.push(gone.range(at, at + lead)); }
  }
  return { decorations: Decoration.set(out, true), solid: RangeSet.of(solid, true) };
}

export const looks = ViewPlugin.fromClass(class {
  constructor(view){ this.set(draw(view)); }
  set({ decorations, solid }){ this.decorations = decorations; this.solid = solid; }
  update(u){
    const { state, startState, view } = u;
    // letters being put together (한글) stay in the very element they are typed
    // in, where that is what the browser has them in (elsewhere: EditContext)
    const tied = view.composing && !view.contentDOM.editContext;
    if(u.docChanged && tied) this.set({ decorations: this.decorations.map(u.changes), solid: this.solid.map(u.changes) });
    else if(u.docChanged || u.viewportChanged || syntaxTree(state) !== syntaxTree(startState) || this.stale || u.transactions.some(moved)) this.set(draw(view));
    this.stale = tied;
  }
}, {
  decorations: (v)=> v.decorations,
  provide: (plugin)=> EditorView.atomicRanges.of(view=> { const v = view.plugin(plugin); return v ? v.solid : RangeSet.empty; }),
});
