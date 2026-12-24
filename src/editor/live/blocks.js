/* ---------------- tables, formulas and html, as on the page ----------------
   What takes several lines to write and is one thing to look at is drawn by
   the reader itself (reader/chapters.js), in the place of its lines, until the
   caret comes to it. Pressed, it is there to be written in, at the cell that
   was pressed. A formula stays, under what is being typed. */
import { syntaxTree } from "@codemirror/language";
import { StateField } from "@codemirror/state";
import { Decoration, EditorView, WidgetType } from "@codemirror/view";
import { renderChapterHtml } from "../../reader/chapters.js";
import { editorPendingAssets } from "../editor.js";
import { arrived, moved, touching } from "./hand.js";

// what is drawn, and about how high it will be: so many lines of so much
const DRAWN = { Table: [44, -1], MathBlock: [30, 0], HTMLBlock: [30, 0] };
const heights = new Map();       // of what was drawn before, so that the page doesn't jump as it is come back to
class Block extends WidgetType {
  constructor(text, about, under){
    super(); this.text = text; this.about = about; this.under = under;
    this.pics = /!\[|<img/i.test(text) ? editorPendingAssets : null;
  }
  eq(o){ return o.text === this.text && o.under === this.under && o.pics === this.pics; }
  get estimatedHeight(){ return heights.get(this.text) || this.about; }
  toDOM(view){
    const el = document.createElement("div");
    el.className = "lv-made read-inner" + (this.under ? " lv-under" : "");
    try{ el.innerHTML = renderChapterHtml(this.text, this.pics); }
    // as it was typed, then: it is drawn while the page is scrolled too, and an error would leave that half done
    catch(e){ console.error(e); el.style.whiteSpace = "pre-wrap"; el.textContent = this.text; }
    const measure = ()=> view.requestMeasure({ read: ()=> el.offsetHeight, write: (h)=>{ if(h) heights.set(this.text, h); } });
    el.querySelectorAll("img").forEach(img=>{ img.onload = measure; });
    measure();
    return el;
  }
  ignoreEvent(e){ return e.type !== "mousedown" && e.type !== "click"; }      // these two are dealt with below
}

// all: [{ from, to, text, about }], whole lines, for what of them is in the tree
// so far. said: the addresses that are written apart from their words, "[1]: …"
const plain = (label)=> label.replace(/^\[|\]$/g, "").trim().replace(/\s+/g, " ").toLowerCase();
function find(state){
  const { doc } = state, all = [], said = new Map(), ready = typeof DOMPurify !== "undefined" && typeof marked !== "undefined";
  for(let n = syntaxTree(state).topNode.firstChild; n; n = n.nextSibling){
    if(n.name === "LinkReference"){
      const label = n.getChild("LinkLabel"), url = n.getChild("URL"), key = label && plain(doc.sliceString(label.from, label.to));
      if(key && url && !said.has(key)) said.set(key, doc.sliceString(url.from, url.to));
      continue;
    }
    const about = ready && DRAWN[n.name];
    if(!about || (n.name === "MathBlock" && typeof katex === "undefined")) continue;
    const text = doc.sliceString(n.from, n.to);
    // nothing to be seen: a comment, a place to jump to
    if(n.name === "HTMLBlock" && !/<(table|img|hr|svg|details)\b/i.test(text) && !/[^\s]/.test(text.replace(/<[^>]*>/g, ""))) continue;
    all.push({ from: doc.lineAt(n.from).from, to: doc.lineAt(n.to).to, text, about: about[0] * (text.split("\n").length + about[1]) + 12, stays: n.name === "MathBlock" });
  }
  return { all, said };
}
const draw = (all, state)=>{
  const near = touching(state);
  return Decoration.set(all.flatMap(b=> !near(b.from, b.to) ? Decoration.replace({ widget: new Block(b.text, b.about, false), block: true }).range(b.from, b.to)
    : b.stays ? Decoration.widget({ widget: new Block(b.text, b.about, true), block: true, side: 1 }).range(b.to) : []));
};
const drawn = StateField.define({
  create: (state)=>{ const { all, said } = find(state); return { all, said, set: draw(all, state) }; },
  update(v, tr){
    const { state, startState } = tr, again = tr.docChanged || syntaxTree(state) !== syntaxTree(startState) || tr.effects.some(e=> e.is(arrived));
    if(!again && !moved(tr)) return v;
    const { all, said } = again ? find(state) : v;
    return { all, said, set: draw(all, state) };
  },
  provide: (f)=> EditorView.decorations.from(f, v=> v.set),
});

// the address a label stands for, as in [words][label], if it is said anywhere
export const addressOf = (state, label)=> state.field(drawn).said.get(plain(label));

// the first of them from one place to another, going forward (dir 1) or back
export function drawnBetween(state, from, to, dir){
  let found = null;
  state.field(drawn, false)?.set.between(from, to, (a, b)=>{ if(b > a && a > from && b < to && (dir < 0 || !found)) found = { from: a, to: b }; });
  return found;
}

// where in the lines of a table the cell is that was pressed, else at its start
function placeIn(text, el, target){
  const cell = target.closest("th, td"), lines = text.split("\n");
  if(!cell || !el.contains(cell) || /^\s*</.test(text)) return 0;
  // the second line only says how the columns are set
  const row = [...el.querySelectorAll("tr")].indexOf(cell.parentNode), n = row && row + 1, line = lines[n] || "";
  // the bars between the cells, without those that are written in one
  const bars = [...line.matchAll(/\\.|\|/g)].filter(m=> m[0] === "|").map(m=> m.index), k = [...cell.parentNode.children].indexOf(cell) + (/^\s*\|/.test(line) ? 1 : 0);
  const from = k ? bars[k - 1] + 1 : 0, to = bars[k] ?? line.length;
  return lines.slice(0, n).reduce((sum, l)=> sum + l.length + 1, 0) + (from + line.slice(from, to).trimEnd().length || 0);
}
const press = EditorView.domEventHandlers({
  mousedown(e, view){
    const el = e.button === 0 && e.target.closest(".lv-made");
    if(!el) return false;
    e.preventDefault();
    const at = view.posAtDOM(el), b = view.state.field(drawn).all.find(b=> b.from <= at && at <= b.to);
    if(b) view.dispatch({ selection: { anchor: Math.min(b.to, b.from + placeIn(b.text, el, e.target)) }, userEvent: "select.pointer" });
    view.focus();
    return true;
  },
  // a link in it is there to be written, not to be followed (reader/links.js)
  click(e){
    if(!e.target.closest(".lv-made")) return false;
    e.stopPropagation();
    return true;
  },
});
export const blocks = [drawn, press];
