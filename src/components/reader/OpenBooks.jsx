import * as D from "@radix-ui/react-dialog";
import * as P from "@radix-ui/react-popover";
import { Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { files } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { useGlide } from "../../hooks/useGlide.js";
import { useLayer } from "../../hooks/useLayer.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { tr } from "../../lang/index.js";
import { progressWords } from "../../library/covers.js";
import { bookPct } from "../../library/view.js";
import { touchFirst } from "../../reader/bars.js";
import { activeFile, openBook, readScroll } from "../../reader/reader.js";
import { closeOtherTabs, closeTab, openTabs, switchTab } from "../../reader/tabs.js";
import { setUi, ui } from "../../ui/ui-state.js";
import { Cover } from "../library/Cover.jsx";
import { IconButton } from "../ui/Button.jsx";
import { Grip } from "../ui/Grip.jsx";
import { RightClickMenu } from "../ui/Menu.jsx";
import { SearchField } from "../ui/SearchField.jsx";
import { Shield } from "../ui/Shield.jsx";

/* The books that are open, and the way to one more, without going back to
   the shelf in between. A row of tabs where there is room for one; on a
   phone the title is the button, with how many are open beside it. */
const isOpen = (f)=> !!activeFile && f.id === activeFile.id;

function Tabs({ list }){
  const row = useRef(null), on = activeFile && activeFile.id;
  useGlide(row, list.map(f=> f.id).join());
  // the one being read is always in sight, however many there are
  useEffect(()=>{ const el = row.current && row.current.querySelector(".tab.on"); if(el) el.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [on, list.length]);
  const menu = (f)=> [
    { label: tr("tabs.close"), onSelect: ()=> closeTab(f.id) },
    ...(list.length > 1 ? [{ label: tr("tabs.closeOthers"), onSelect: ()=> closeOtherTabs(f.id) }] : []),
  ];
  return (
    <div className="tabs" role="tablist" aria-label={tr("tabs")} ref={row}>
      {list.map(f=> (
        <RightClickMenu key={f.id} items={()=> menu(f)}>
          <div className={`tab${isOpen(f) ? " on" : ""}`} data-id={f.id} onAuxClick={(e)=>{ if(e.button === 1){ e.preventDefault(); closeTab(f.id); } }} onMouseDown={(e)=>{ if(e.button === 1) e.preventDefault(); }}>
            <button type="button" role="tab" aria-selected={isOpen(f)} className="tab-name" title={f.title} onClick={()=> switchTab(f.id)}><span id={isOpen(f) ? "bookTitleTop" : undefined}>{f.title}</span></button>
            <button type="button" className="tab-x" aria-label={tr("tabs.closeBook", { title: f.title })} onClick={()=>{ closeTab(f.id); readScroll.focus({ preventScroll: true }); }}><X className="icon" aria-hidden="true" /></button>
          </div>
        </RightClickMenu>
      ))}
    </div>
  );
}

function Row({ f, onPick, onClose }){
  return (
    <div className={`doc-row${isOpen(f) ? " on" : ""}`}>
      <button type="button" className="doc-go" aria-current={isOpen(f) ? "true" : undefined} onClick={onPick}>
        <Cover f={f} />
        <span className="doc-name">{f.title}</span>{bookPct(f) > 0 && <span className="doc-pct">{progressWords(f)}</span>}
      </button>
      {onClose && <IconButton icon={X} label={tr("close")} muted onClick={onClose} />}
    </div>
  );
}
// The open ones, unless they are in a row of tabs already, and the rest of
// the shelf.
function Picker({ list, tabs, close }){
  const [q, setQ] = useState(""), want = q.trim().toLowerCase();
  const rest = files.filter(f=> want ? String(f.title || "").toLowerCase().includes(want) : !list.includes(f))
    .sort((a, b)=> (b.updatedTs || 0) - (a.updatedTs || 0)).slice(0, want ? 40 : 15);
  const go = (f)=>{ close(true); if(!isOpen(f)) openBook(f.id); };
  return <>
    <SearchField className="doc-search" label={tr("tabs.search")} value={q} onChange={setQ} onKeyDown={(e)=>{ if(e.key === "Enter" && rest[0]) go(rest[0]); }} />
    <div className="doc-list">
      {!want && !tabs && list.length > 0 && <>
        <h5>{tr("tabs")}</h5>
        {list.map(f=> <Row key={f.id} f={f} onPick={()=> go(f)} onClose={()=>{ if(list.length === 1) close(); closeTab(f.id); }} />)}
      </>}
      {rest.length > 0 && !want && <h5>{tr("tabs.fromShelf")}</h5>}
      {rest.map(f=> <Row key={f.id} f={f} onPick={()=> go(f)} />)}
      {!rest.length && (want || tabs) && <p className="doc-none">{want ? tr("tabs.none") : tr("tabs.allOpen")}</p>}
    </div>
  </>;
}

const notOutside = (e)=> e.preventDefault();   // the sheet's own backdrop closes it
// not in the search field: on a phone that brings up the keyboard
const itself = (e)=>{ e.preventDefault(); e.target.focus({ preventScroll: true }); };
export function OpenBooks(){
  useApp();
  const phone = usePhone(), open = ui.booksOpen, list = openTabs(), picked = useRef(false);
  const change = (v)=>{ picked.current = false; setUi({ booksOpen: v }); };
  // The keys go to the page of the book that was picked, not back to the
  // button this was opened with.
  const close = (went)=>{ picked.current = !!went; setUi({ booksOpen: false }); };
  const after = (e)=>{ if(picked.current) e.preventDefault(); };
  useLayer(open, ()=> close());
  if(phone) return (
    <D.Root open={open} onOpenChange={change}>
      <D.Trigger asChild>
        <button type="button" className="title-btn" id="booksBtn" aria-controls={open ? "booksPop" : undefined} aria-label={tr("tabs.count", { title: activeFile ? activeFile.title : "", n: list.length })}>
          <span className="title" id="bookTitleTop">{activeFile ? activeFile.title : ""}</span>
          <span className="tab-count" aria-hidden="true">{list.length}</span>
        </button>
      </D.Trigger>
      <D.Portal>
        <D.Overlay className="scrim" onClick={()=> close()} />
        <D.Content className="pop sheet docs" id="booksPop" aria-describedby={undefined} onPointerDownOutside={notOutside} onInteractOutside={notOutside} onCloseAutoFocus={after} onOpenAutoFocus={itself}>
          <Grip onClose={()=> close()} /><D.Title className="sr-only">{tr("tabs")}</D.Title><Picker list={list} close={close} />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return (
    <div className="tab-strip">
      <Tabs list={list} />
      {open && <Shield onClose={()=> close()} />}
      <P.Root open={open} onOpenChange={change}>
        <P.Trigger asChild><IconButton icon={Plus} label={tr("tabs.another")} id="booksBtn" muted aria-controls={open ? "booksPop" : undefined} /></P.Trigger>
        <P.Portal><P.Content className="pop docs" id="booksPop" align="start" sideOffset={8} collisionPadding={8} aria-label={tr("tabs.another")} onCloseAutoFocus={after} onOpenAutoFocus={(e)=>{ if(touchFirst()) itself(e); }}><Picker list={list} tabs close={close} /></P.Content></P.Portal>
      </P.Root>
    </div>
  );
}
