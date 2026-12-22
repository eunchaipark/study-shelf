/* Every menu in the app. The items are plain data, drawn by one renderer,
   so the ⋯ button, a right-click and the sort order cannot drift apart.
     { label, icon, hint, onSelect, danger, checked, items }  or  "-"
     or  { heading }, the name of the choices under it
   checked: true/false makes it a choice with a tick; items opens beside it. */
import * as Context from "@radix-ui/react-context-menu";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { useLayer } from "../../hooks/useLayer.js";
import { Shield } from "./Shield.jsx";

function Items({ kit: K, items }){
  return items.map((it, i)=>{
    if(it === "-") return <K.Separator key={i} className="menu-divider" />;
    if(it.heading) return <K.Label key={i} className="menu-heading">{it.heading}</K.Label>;
    const Icon = it.icon;
    if(it.items) return (
      <K.Sub key={i}>
        <K.SubTrigger className="menu-item">
          {Icon && <Icon className="icon" aria-hidden="true" />}<span className="menu-label">{it.label}</span>
          <ChevronRight className="chev" aria-hidden="true" />
        </K.SubTrigger>
        <K.Portal>
          <K.SubContent className="menu-pop sub" sideOffset={2} alignOffset={-5} collisionPadding={8}><Items kit={K} items={it.items} /></K.SubContent>
        </K.Portal>
      </K.Sub>
    );
    const body = <>
      {it.checked === undefined ? (Icon && <Icon className="icon" aria-hidden="true" />) : <span className="mark">{it.checked && <Check aria-hidden="true" />}</span>}
      <span className="menu-label">{it.label}</span>
      {it.hint && <span className="kbd">{it.hint}</span>}
    </>;
    const cls = `menu-item${it.danger ? " danger" : ""}`;
    return it.checked === undefined
      ? <K.Item key={i} className={cls} onSelect={it.onSelect}>{body}</K.Item>
      : <K.CheckboxItem key={i} className={cls} checked={it.checked} onSelect={it.onSelect}>{body}</K.CheckboxItem>;
  });
}
// Focus goes back to the button — unless the item opened a window, which has
// taken the focus for itself.
const keepNewFocus = (e)=>{ if(document.querySelector("[role=dialog],[role=alertdialog]")) e.preventDefault(); };

/* A menu is, to React, inside the book or folder it was opened from, and what
   happens in it would be passed on to that: a press held in the menu opened
   the right-click menu over it, or started picking books. It is marked as
   dealt with — on React's event alone: the page still has to see the press,
   that is how a menu tells inside from outside. */
const inside = {
  onPointerDown: (e)=>{ e.defaultPrevented = true; },
  onContextMenu: (e)=> e.preventDefault(),
};

/* What the menu offers is worked out as it opens, and stays while it closes:
   without it the menu would fold up empty. */
function useItems(open, items){
  const last = useRef(null);
  if(open) last.current = typeof items === "function" ? items() : items;
  return last.current;
}

export function Menu({ trigger, items, header, align = "end", side = "bottom", onOpenChange }){
  const [open, setOpen] = useState(false);
  const change = (v)=>{ setOpen(v); if(onOpenChange) onOpenChange(v); };
  const list = useItems(open, items);
  useLayer(open, ()=> change(false));
  return <>
    {open && <Shield onClose={()=> change(false)} />}
    <Dropdown.Root open={open} onOpenChange={change} modal={false}>
      <Dropdown.Trigger asChild>{trigger}</Dropdown.Trigger>
      <Dropdown.Portal>
        <Dropdown.Content className="menu-pop" align={align} side={side} sideOffset={4} collisionPadding={8} onCloseAutoFocus={keepNewFocus} {...inside}>
          {header}
          {list && <Items kit={Dropdown} items={list} />}
        </Dropdown.Content>
      </Dropdown.Portal>
    </Dropdown.Root>
  </>;
}
export function RightClickMenu({ items, disabled, children }){
  const [open, setOpen] = useState(false), list = useItems(open, items);
  // Radix has no "close" for this one from outside; Escape is what it listens for
  const close = ()=> document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  useLayer(open, close);
  return <>
    {open && <Shield onClose={close} />}
    <Context.Root onOpenChange={setOpen} modal={false}>
      <Context.Trigger asChild disabled={disabled}>{children}</Context.Trigger>
      <Context.Portal>
        <Context.Content className="menu-pop" collisionPadding={8} onCloseAutoFocus={keepNewFocus} {...inside}>
          {list && <Items kit={Context} items={list} />}
        </Context.Content>
      </Context.Portal>
    </Context.Root>
  </>;
}
