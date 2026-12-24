/* Looking for words in what is being written. Only the part of a text that is
   on the screen is there for the browser to look through, so Ctrl+F is the
   editor's own here. */
import { SearchQuery, closeSearchPanel, findNext, findPrevious, getSearchQuery, openSearchPanel, search, setSearchQuery } from "@codemirror/search";
import { EditorView, keymap } from "@codemirror/view";
import { ChevronDown, ChevronUp, Search, X } from "lucide-react";
import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { IconButton } from "../../components/ui/Button.jsx";
import { tr } from "../../lang/index.js";

const MOST = 999;
function FindBar({ view, said }){
  // the first from where the writer is on, and still that one when a letter is added to it
  const look = (e)=>{
    const { state } = view, query = new SearchQuery({ search: e.target.value, literal: true }), effects = [setSearchQuery.of(query)], { from } = state.selection.main;
    let hit = query.valid ? query.getCursor(state, from).next() : { done: true };
    if(hit.done && query.valid) hit = query.getCursor(state).next();
    if(hit.done) return view.dispatch({ effects, selection: { anchor: from } });
    effects.push(EditorView.scrollIntoView(hit.value.from, { y: "center" }));
    view.dispatch({ effects, selection: { anchor: hit.value.from, head: hit.value.to } });
  };
  const keys = (e)=>{
    if(e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
    e.preventDefault();
    if(e.key === "Escape") closeSearchPanel(view); else (e.shiftKey ? findPrevious : findNext)(view);
  };
  return <>
    <div className="search-field">
      <Search className="icon" aria-hidden="true" />
      <input type="text" main-field="true" aria-label={tr("find.inText")} placeholder={tr("find.inText")} autoComplete="off" enterKeyHint="search" value={getSearchQuery(view.state).search} onChange={look} onKeyDown={keys} />
      <span className="lv-count" role="status">{said}</span>
    </div>
    <IconButton icon={ChevronUp} label={tr("find.prev")} onClick={()=> findPrevious(view)} />
    <IconButton icon={ChevronDown} label={tr("find.next")} onClick={()=> findNext(view)} />
    <IconButton icon={X} label={tr("find.end")} onClick={()=> closeSearchPanel(view)} />
  </>;
}
function panel(view){
  const dom = Object.assign(document.createElement("div"), { className: "lv-find" }), root = createRoot(dom);
  let hits = [], doc = null, query = null, later = null;
  // how many there are, and which of them is the one that was gone to
  const count = ()=>{
    const { state } = view, now = getSearchQuery(state);
    if(state.doc !== doc || now !== query){
      doc = state.doc; query = now; hits = [];
      if(query.valid) for(const all = query.getCursor(state); hits.length <= MOST;){ const { value, done } = all.next(); if(done) break; hits.push(value.from); }
    }
    const at = hits.indexOf(state.selection.main.from) + 1;
    return !query.valid ? "" : hits.length > MOST ? MOST + "+" : at && !state.selection.main.empty ? at + "/" + hits.length : String(hits.length);
  };
  const draw = ()=>{ clearTimeout(later); flushSync(()=> root.render(<FindBar view={view} said={count()} />)); };
  draw();
  return {
    dom, top: true,
    mount(){ const field = dom.querySelector("input"); field.focus(); field.select(); },
    update(u){
      if(u.docChanged){ clearTimeout(later); later = setTimeout(draw, 200); }
      else if(u.selectionSet || getSearchQuery(u.state) !== getSearchQuery(u.startState)) draw();
    },
    destroy(){ clearTimeout(later); root.unmount(); },
  };
}
export const finder = [search({ createPanel: panel, literal: true }), keymap.of([
  { key: "Mod-f", run: openSearchPanel },
  { key: "F3", run: findNext, shift: findPrevious, preventDefault: true },
  { key: "Mod-g", run: findNext, shift: findPrevious, preventDefault: true },
  { key: "Escape", run: closeSearchPanel },
])];
