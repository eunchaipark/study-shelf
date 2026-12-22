import { X } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { closeToast } from "../../ui/toast.js";
import { ui } from "../../ui/ui-state.js";
export function Toaster(){
  useApp();
  const t = ui.toast;
  return (
    <div id="toastHost" role="status" aria-live="polite">
      {t && (
        <div className="toast" key={t.id}>
          <span className="toast-msg">{t.msg}</span>
          {t.label && <button type="button" className="toast-action" onClick={()=>{ closeToast(); if(t.action) t.action(); }}>{t.label}</button>}
          <button type="button" className="toast-close" aria-label="닫기" onClick={closeToast}><X className="icon" aria-hidden="true" /></button>
        </div>
      )}
    </div>
  );
}
