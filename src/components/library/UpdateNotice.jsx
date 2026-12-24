import { apkHref, applyWebUpdate, dismissUpdate } from "../../app/update.js";
import { tr } from "../../lang/index.js";
import { ui } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Grow } from "../ui/Grow.jsx";

// here and in 설정: once pressed, it says so until the page is loaded again
export function UpdateButton({ kind }){
  return <Button kind={kind} onClick={applyWebUpdate} disabled={ui.updating}>{ui.updating ? tr("update.doing") : tr("update.do")}</Button>;
}
export function UpdateNotice(){
  const u = ui.update;
  return <Grow>{u && (
    <div className="app-update" id="appUpdate" role="status">
      <p>{u.text}</p>
      <div className="app-update-actions">
        <Button kind="plain" onClick={dismissUpdate} disabled={ui.updating}>{tr("later")}</Button>
        {u.apk && <a className="btn btn-ghost" href={apkHref()} download="study-shelf.apk">{tr("update.apkFile")}</a>}
        {u.web && <UpdateButton />}
      </div>
    </div>
  )}</Grow>;
}
