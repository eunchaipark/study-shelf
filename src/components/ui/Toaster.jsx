import { X } from "lucide-react";
import { createPortal } from "react-dom";
import { useApp } from "../../hooks/useApp.js";
import { usePresence } from "../../hooks/usePresence.js";
import { tr } from "../../lang/index.js";
import { closeToast } from "../../ui/toast.js";
import { ui } from "../../ui/ui-state.js";
/* On the page itself, not inside the app: windows and the dimming behind them
   are on the page too, and lay over everything in the app. A message that
   came while 설정 was open was a blur under it. */
export function Toaster(){
  useApp();
  const { shown: t, leaving, ref } = usePresence(ui.toast);
  return createPortal(
    <div id="toastHost" role="status" aria-live="polite">
      {t && (
        <div className={`toast${leaving ? " leaving" : ""}`} key={t.id} ref={ref} inert={leaving}>
          <span className="toast-msg">{t.msg}</span>
          {t.label && <button type="button" className="toast-action" onClick={()=>{ closeToast(); if(t.action) t.action(); }}>{t.label}</button>}
          <button type="button" className="toast-close" aria-label={tr("close")} onClick={closeToast}><X className="icon" aria-hidden="true" /></button>
        </div>
      )}
    </div>, document.body);
}
