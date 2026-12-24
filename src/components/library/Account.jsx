import { LogOut, RefreshCw } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { tr } from "../../lang/index.js";
import { authResolved, cachedAuthUser, signInWithGoogle, signOutOfCloud } from "../../sync/auth.js";
import { syncNow } from "../../sync/engine.js";
import { fb, lastAuthError, setSyncRetryDelay, syncState } from "../../sync/state.js";
import { setSyncStatus, syncStatusLabel } from "../../sync/status.js";
import { Menu } from "../ui/Menu.jsx";
import { Tip } from "../ui/Tip.jsx";

export function retrySync(){
  setSyncRetryDelay(0);
  if(!navigator.onLine){ setSyncStatus("offline"); return; }
  syncNow();
}
/* Confirmed by Firebase, or an optimistic guess from last time while it is
   still loading: the guess shows the same face with "연결 중…", so nothing
   flashes when the real answer arrives. */
export function account(){
  const confirmed = !!(authResolved && fb && fb.currentUser);
  const user = confirmed ? fb.currentUser : (!authResolved && cachedAuthUser) || null;
  return { user, confirmed, state: confirmed ? (syncState || "synced") : "syncing", label: confirmed ? syncStatusLabel() : tr("sync.connecting"), name: user ? user.displayName || user.email || "" : "" };
}
function GoogleMark(){
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true"><path fill="#EA4335" d="M12 10.2v3.9h5.5c-.24 1.3-1.7 3.8-5.5 3.8-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.9 1.5l2.6-2.5C16.9 3.2 14.7 2.2 12 2.2 6.9 2.2 2.8 6.4 2.8 11.6S6.9 21 12 21c6.9 0 8.9-4.9 8.9-8.9 0-.6-.1-1.1-.2-1.6H12z" /></svg>;
}
// in its menu, and kept up while that is open
function Who(){
  useApp();
  const { state, label, name } = account();
  return <><div className="menu-account-id">{name}</div><div className={`menu-sync-line${state === "error" ? " error" : ""}`}>{label}</div></>;
}
/* small: the face or the G alone, where the words have no room. spare: the
   folded sidebar's own, there beside the open one's, and so without ids. */
export function Account({ small, spare, side = "top", align = "start" }){
  const id = (name)=> spare ? undefined : name;
  useApp();
  const { user, state, label } = account();
  if(!user) return (
    <div className="lib-account" id={id("railAccount")}>
      <Tip label={lastAuthError ? tr("signIn.failed", { why: lastAuthError }) : tr("signIn.google")} side="top">
        <button type="button" className={`account-signin-btn${small ? " small" : ""}`} id={id("signInBtn")} aria-label={small ? tr("signIn.google") : undefined} onClick={()=> signInWithGoogle()}>
          <GoogleMark />{!small && tr("signIn")}{lastAuthError && <span className="account-error-dot" />}
        </button>
      </Tip>
    </div>
  );
  return <>
    <div className="lib-account" id={id("railAccount")}>
      <Menu align={align} side={side} trigger={
        <button type="button" className={`account-avatar-wrap${small ? " small" : ""}`} id={id("accountMenuBtn")} aria-label={tr("account.menu", { state: label })}>
          <span className="account-face">
            {user.photoURL ? <img className="account-avatar" src={user.photoURL} alt="" /> : <span className="account-avatar" />}
            <span className={`account-sync-dot ${state}`} />
          </span>
        </button>}
        header={<Who />}
        items={[
          { label: tr("sync.now"), icon: RefreshCw, onSelect: (e)=>{ e.preventDefault(); retrySync(); } },
          "-",
          { label: tr("signOut"), icon: LogOut, onSelect: ()=> signOutOfCloud() },
        ]} />
    </div>
    {!small && <div className={`rail-sync ${state}`} id="railSync" role="status"><span>{label}</span></div>}
  </>;
}
