import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { createContext, useContext } from "react";
import { useLayer } from "../../hooks/useLayer.js";
import { tr } from "../../lang/index.js";
import { IconButton } from "./Button.jsx";
import { Grip } from "./Grip.jsx";
/* A window over a dimmed screen; a `sheet` comes up from the bottom of a
   phone instead. `alert` is for a question that shouldn't be dismissed by a
   stray click beside it. The dimming closes the window on its own click, not
   as the press begins: see Shield.jsx. */
const notOutside = (e)=> e.preventDefault();
// Where the keys were before any menu or window: they go back there when the
// last of them is gone, unless what was chosen has sent them somewhere else.
let home = null;
document.addEventListener("focusin", (e)=>{ if(!e.target.closest("[role=menu], [role=dialog], [role=alertdialog]")) home = e.target; });
const backHome = (e)=>{
  e.preventDefault();
  if(home && home.isConnected && (!document.activeElement || document.activeElement === document.body)) home.focus({ preventScroll: true });
};
// A window to look around in has the keys itself: on its 닫기 they would
// bring up that button's name, and Escape would only put the name away.
const itself = (e)=>{ e.preventDefault(); e.target.focus(); };
// true for the moment a window that was closed is still on its way out
export const Leaving = createContext(false);
export function Dialog({ title, hint, onClose, className = "", closable, alert, sheet, children }){
  const open = !useContext(Leaving);
  useLayer(open, onClose);
  return (
    <D.Root open={open} onOpenChange={(v)=>{ if(!v) onClose(); }}>
      <D.Portal>
        <D.Overlay className="scrim" onClick={alert ? undefined : onClose} />
        <D.Content className={`modal${sheet ? " sheet" : ""} ${className}`} role={alert ? "alertdialog" : "dialog"} aria-describedby={undefined}
          inert={!open} onPointerDownOutside={notOutside} onInteractOutside={notOutside} onCloseAutoFocus={backHome} onOpenAutoFocus={closable ? itself : undefined}>
          {sheet && <Grip onClose={onClose} />}
          <div className="modal-head">
            <D.Title asChild><h4>{title}{hint && <span className="modal-hint"> · {hint}</span>}</h4></D.Title>
            {closable && <IconButton icon={X} label={tr("close")} muted onClick={onClose} />}
          </div>
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
