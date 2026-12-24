/* ---------------- writing it as it will read ----------------
   The other field a text can be written in (see pane.js): headings are large
   as they are typed, a table is a table and a picture is seen, in one column
   as wide as the page. What is kept is the same text, letter by letter; how it
   looks is laid over it (looks.js, blocks.js). It rests on CodeMirror 6, which
   sees to the caret, to what keyboards of every kind put in, and to a long
   text being there only as far as it is on the screen. */
import { EditorState } from "@codemirror/state";
import { EditorView, dropCursor, placeholder } from "@codemirror/view";
import { tr } from "../../lang/index.js";
import { pageTools } from "../../reader/tools.js";
import { blocks } from "./blocks.js";
import { finder } from "./find.jsx";
import { arrived, hands } from "./hand.js";
import { keys } from "./keys.js";
import { looks } from "./looks.js";
import { over } from "./over.js";
import { markdown } from "./syntax.js";

// What the editor uses of the plain field is here by the same names.
export function makeField(host, changed){
  let has = "";                 // of what the formulas and the code need to be drawn, what was asked for
  const tools = (text)=>{
    const wants = "." + (text.includes("`") || has.includes("`") ? "`" : "") + (text.includes("$") || has.includes("$") ? "$" : "");
    if(wants === has) return;
    has = wants;
    pageTools(wants).then(()=> view.dispatch({ effects: arrived.of(null) })).catch(()=>{ has = ""; });
  };
  const parts = (dressed)=> [
    markdown, hands, over, dressed ? [looks, blocks] : [], keys, finder, dropCursor(),
    EditorView.lineWrapping,
    placeholder(tr("editor.placeholder")),
    // the keyboard of a phone helps with words here as it does in any field
    EditorView.contentAttributes.of({ "aria-label": tr("editor.body"), autocorrect: "on", autocapitalize: "sentences" }),
    EditorView.updateListener.of(u=>{
      if(!u.docChanged) return;
      u.changes.iterChanges((a, b, c, d, put)=> tools(put.toString()));
      changed();
    }),
  ];
  const always = parts(true), fresh = (doc)=> EditorState.create({ doc, extensions: always });
  const toCaret = (y)=> view.dispatch({ effects: EditorView.scrollIntoView(view.state.selection.main.head, { y, yMargin: 48 }) });
  // beside the column is as good a place to press as in it
  const beside = (e)=>{
    if(e.button !== 0 || e.target !== view.scrollDOM || e.offsetX >= view.scrollDOM.clientWidth) return;
    e.preventDefault();
    view.dispatch({ selection: { anchor: view.posAtCoords({ x: e.clientX, y: e.clientY }, false) } });
    view.focus();
  };
  // Every text has a view of its own: given another text, one goes on telling
  // the keyboard of a phone about the text before it. What was written counts:
  // if it can't be drawn it is drawn anew, and if it can't be then either, the
  // letters are there as they were typed.
  let view = null;
  const make = (state)=>{
    host.replaceChildren();
    return new EditorView({ state, parent: host, dispatchTransactions(all, v){
      try{ v.update(all); }
      catch(e){ console.error(e); show(all[all.length - 1].state); toCaret("center"); changed(); }
    } });
  };
  const show = (state)=>{
    const had = !!view && view.hasFocus;
    if(view) view.destroy();
    try{ view = make(state); }
    catch(e){ console.error(e); view = make(EditorState.create({ doc: state.doc, selection: state.selection, extensions: parts(false) })); }
    view.scrollDOM.addEventListener("mousedown", beside);
    if(had) view.focus();
  };
  show(fresh(""));
  // the keyboard came up over the line that is being written
  let height = 0;
  new ResizeObserver(()=>{
    const now = host.clientHeight;
    if(now && now < height && view.hasFocus) toCaret("nearest");
    height = now;
  }).observe(host);

  let text = "", of = view.state.doc;
  return {
    el: host,
    get value(){ const { doc } = view.state; if(doc !== of) text = (of = doc).toString(); return text; },
    set value(v){ show(fresh(v)); tools(v); },
    get selectionStart(){ return view.state.selection.main.from; },
    setSelectionRange(from, to){ const most = view.state.doc.length; view.dispatch({ selection: { anchor: Math.min(from, most), head: Math.min(to, most) } }); },
    focus(){ view.focus(); },
    toCaret(){ toCaret("center"); },
    // as if it were typed
    insert(put){ view.dispatch(view.state.replaceSelection(put), { scrollIntoView: true, userEvent: "input.paste" }); },
    // where something was let go over the text
    pointTo(x, y){ view.dispatch({ selection: { anchor: view.posAtCoords({ x, y }, false) } }); },
    // its letters are another size now
    relaid(){ view.requestMeasure(); },
  };
}
