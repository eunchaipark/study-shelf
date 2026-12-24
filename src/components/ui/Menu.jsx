/* Every menu in the app. The items are plain data, drawn by one renderer,
   so the ⋯ button, a right-click and the sort order cannot drift apart.
     { label, icon, hint, onSelect, danger, checked, items }  or  "-"
     or  { heading }, the name of the choices under it
   checked: true/false makes it a choice with a tick; items opens beside it.
   There is one menu, at the root of the app, and whoever asks for it says
   where it goes. With two of its own for every book, they were most of the
   work of drawing a large shelf. */
import * as M from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import { cloneElement, useEffect, useLayoutEffect, useState } from "react";
import { useApp } from "../../hooks/useApp.js";
import { useLayer } from "../../hooks/useLayer.js";
import { useLongPress } from "../../hooks/useLongPress.js";
import { Shield } from "./Shield.jsx";

function Items({ items }){
  return items.map((it, i)=>{
    if(it === "-") return <M.Separator key={i} className="menu-divider" />;
    if(it.heading) return <M.Label key={i} className="menu-heading">{it.heading}</M.Label>;
    const Icon = it.icon;
    if(it.items) return (
      <M.Sub key={i}>
        <M.SubTrigger className="menu-item">
          {Icon && <Icon className="icon" aria-hidden="true" />}<span className="menu-label">{it.label}</span>
          <ChevronRight className="chev" aria-hidden="true" />
        </M.SubTrigger>
        <M.Portal>
          <M.SubContent className="menu-pop sub" sideOffset={2} alignOffset={-5} collisionPadding={8}><Items items={it.items} /></M.SubContent>
        </M.Portal>
      </M.Sub>
    );
    const body = <>
      {it.checked === undefined ? (Icon && <Icon className="icon" aria-hidden="true" />) : <span className="mark">{it.checked && <Check aria-hidden="true" />}</span>}
      <span className="menu-label">{it.label}</span>
      {it.hint && <span className="kbd">{it.hint}</span>}
    </>;
    const cls = `menu-item${it.danger ? " danger" : ""}`;
    return it.checked === undefined
      ? <M.Item key={i} className={cls} onSelect={it.onSelect}>{body}</M.Item>
      : <M.CheckboxItem key={i} className={cls} checked={it.checked} onSelect={it.onSelect}>{body}</M.CheckboxItem>;
  });
}

/* ---- the one there is ----
   on: the element it was asked for on · box: where on the screen · back: what
   the focus goes back to · items: worked out as it opens, and kept while it
   closes, or it would fold up empty. */
let show = null, asked = 0;
const ask = ({ items, ...it })=> show({ ...it, items: typeof items === "function" ? items() : items, open: true, n: ++asked });
export function Menus(){
  useApp();
  const [m, setM] = useState({ items: [], box: {}, open: false });
  const open = m.open, close = ()=> setM((now)=> ({ ...now, open: false }));
  useLayoutEffect(()=>{ show = setM; }, []);
  // What it is about can go away under it: a book deleted on another device.
  // Known once the shelf has been drawn, where such a card is inert, on its
  // way out (useGlide).
  useLayoutEffect(()=>{ if(open && (!m.on.isConnected || m.on.closest("[inert]"))) close(); });
  // a screen that is turned puts its button somewhere else (its height alone
  // changes with a keyboard on its way out)
  useEffect(()=>{
    if(!open) return;
    const w = window.innerWidth, turned = ()=>{ if(window.innerWidth !== w) close(); };
    window.addEventListener("resize", turned);
    return ()=> window.removeEventListener("resize", turned);
  }, [open]);
  // its button hears of it however it came to close, by another menu too
  useEffect(()=> open ? m.onClose : undefined, [open, m.n]);
  useLayer(open, close);
  // The focus goes back — unless the item opened a window or a place to type
  // in, or another menu has been asked for: those have taken it for themselves.
  const back = (e)=>{
    e.preventDefault();
    if(m.n !== asked || document.querySelector("[role=dialog],[role=alertdialog]") || document.activeElement.matches("input, textarea, [contenteditable]")) return;
    m.back.focus({ preventScroll: true });
  };
  const { x: left, y: top, width, height } = m.box;
  return <>
    {open && <Shield onClose={close} />}
    <M.Root open={open} onOpenChange={(v)=>{ if(!v) close(); }} modal={false}>
      <M.Trigger asChild><span className="menu-at" aria-hidden="true" style={{ left, top, width, height }} /></M.Trigger>
      <M.Portal key={m.n}>
        <M.Content className="menu-pop" id="menu" aria-labelledby={undefined} aria-label={m.label} align={m.align} side={m.side} sideOffset={m.gap} collisionPadding={8}
          onCloseAutoFocus={back} onContextMenu={(e)=> e.preventDefault()}>
          {m.header}
          <Items items={m.items} />
        </M.Content>
      </M.Portal>
    </M.Root>
  </>;
}

// under its button
export function Menu({ trigger, items, header, align = "end", side = "bottom" }){
  const [open, setOpen] = useState(false);
  const unfold = (e)=>{
    const on = e.currentTarget;
    e.preventDefault();
    if(open || on.disabled) return;      // the click that ends the press it opened on
    setOpen(true);
    ask({ on, back: on, box: on.getBoundingClientRect(), items, header, align, side, gap: 4, label: on.getAttribute("aria-label") || on.textContent, onClose: ()=> setOpen(false) });
  };
  return cloneElement(trigger, {
    "aria-haspopup": "menu", "aria-expanded": open, "aria-controls": open ? "menu" : undefined, "data-state": open ? "open" : "closed",
    // under a mouse as its button goes down, like menus everywhere; a finger
    // that comes down on it may only be scrolling
    onPointerDown: (e)=>{ if(e.pointerType === "mouse" && e.button === 0 && !e.ctrlKey) unfold(e); },
    onClick: unfold,
    onKeyDown: (e)=>{ if(e.key === "ArrowDown") unfold(e); },
  });
}
// where the pointer is
const atPoint = (on, x, y, items)=> ask({ on, back: document.activeElement, box: { x, y, width: 0, height: 0 }, items, align: "start", side: "right", gap: 2 });
export function menuAt(e, items){
  if(e.defaultPrevented) return;
  e.preventDefault();
  atPoint(e.currentTarget, e.clientX, e.clientY, items);
}
// around something a right-click, or a finger held on it, opens a menu on
export function RightClickMenu({ items, children }){
  const press = useLongPress((p)=> atPoint(p.on, p.x, p.y, items), true);
  return cloneElement(children, { ...press, onContextMenu: (e)=>{ press.onContextMenu(e); menuAt(e, items); } });
}
