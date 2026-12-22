import * as D from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { useLayer } from "../../hooks/useLayer.js";
import { IconButton } from "./Button.jsx";
/* A window over a dimmed screen. `alert` is for a question that shouldn't
   be dismissed by a stray click beside it. The dimming closes the window on
   its own click, not as the press begins: see Shield.jsx. */
const notOutside = (e)=> e.preventDefault();
export function Dialog({ title, hint, note, onClose, className = "", closable, alert, children }){
  useLayer(true, onClose);
  return (
    <D.Root open onOpenChange={(v)=>{ if(!v) onClose(); }}>
      <D.Portal>
        <D.Overlay className="scrim" onClick={alert ? undefined : onClose} />
        <D.Content className={`modal ${className}`} role={alert ? "alertdialog" : "dialog"} aria-describedby={undefined}
          onPointerDownOutside={notOutside} onInteractOutside={notOutside}>
          <div className="modal-head">
            <D.Title asChild><h4>{title}{hint && <span className="modal-hint"> · {hint}</span>}</h4></D.Title>
            {closable && <IconButton icon={X} label="닫기" muted onClick={onClose} />}
          </div>
          {note}
          {children}
        </D.Content>
      </D.Portal>
    </D.Root>
  );
}
