import { Check, ChevronDown, Download } from "lucide-react";
import { useState } from "react";
import { canStayAwake, keepAwake, setKeepAwake } from "../../app/awake.js";
import { ACCENTS, setUiAccent, setUiTheme, uiAccent, uiTheme } from "../../app/theme.js";
import { appInstalled, installApp } from "../../app/install.js";
import { pickLanguage, pickedLanguage } from "../../app/language.js";
import { APP_VERSION, apkHref, checkForUpdate, inAndroidApp, showApkDownload, webIsBehind } from "../../app/update.js";
import { density } from "../../core/state.js";
import { setWritesLive, writesLive } from "../../editor/pane.js";
import { useApp } from "../../hooks/useApp.js";
import { penKnown, penWrites, setPenWrites } from "../../ink/pen.js";
import { LANG, LANGS, tr } from "../../lang/index.js";
import { exportBackup } from "../../library/backup.js";
import { signInWithGoogle, signOutOfCloud } from "../../sync/auth.js";
import { pickBackup } from "../../ui/files.js";
import { motion, setMotion } from "../../ui/motion.js";
import { closeDialog } from "../../ui/ui-state.js";
import { account, retrySync } from "../library/Account.jsx";
import { setView } from "../library/ShelfHead.jsx";
import { UpdateButton } from "../library/UpdateNotice.jsx";
import { Button } from "../ui/Button.jsx";
import { Dialog } from "../ui/Dialog.jsx";
import { Menu } from "../ui/Menu.jsx";
import { Segmented } from "../ui/Segmented.jsx";

// note: only what the name and the choices beside it don't say already
function Row({ title, note, children }){
  return <div className="set-row"><div className="set-label"><b>{title}</b>{note && <span>{note}</span>}</div>{children}</div>;
}
const opt = (...pairs)=> pairs.map(([value, label])=> ({ value, label }));

// each language by the name it has for itself
const nameOf = (l)=> new Intl.DisplayNames([l], { type: "language" }).of(l);
const languages = ()=> [
  { label: tr("settings.languageAuto"), checked: !pickedLanguage(), onSelect: ()=> pickLanguage("") }, "-",
  ...LANGS.map(l=> ({ label: nameOf(l), checked: l === pickedLanguage(), onSelect: ()=> pickLanguage(l) })),
];

function Screen(){
  return <>
    <Row title={tr("settings.language")}>
      <Menu items={languages} trigger={<Button id="languageBtn" lang={LANG}>{nameOf(LANG)}<ChevronDown className="icon" aria-hidden="true" /></Button>} />
    </Row>
    <Row title={tr("settings.theme")}>
      <Segmented label={tr("settings.theme")} value={uiTheme} onChange={setUiTheme} options={opt(["auto", tr("theme.auto")], ["light", tr("theme.light")], ["dark", tr("theme.dark")])} />
    </Row>
    <Row title={tr("settings.accent")}>
      <div className="swatches" role="radiogroup" aria-label={tr("settings.accent")}>
        {ACCENTS.map(a=> <button type="button" key={a.hex} role="radio" aria-checked={a.hex === uiAccent} aria-label={a.label} className={`swatch${a.hex === uiAccent ? " active" : ""}`} style={{ "--sw": a.hex }} onClick={()=> setUiAccent(a.hex)} />)}
      </div>
    </Row>
    <Row title={tr("settings.view")}>
      <Segmented label={tr("settings.view")} value={density === "compact" ? "compact" : "comfortable"} onChange={setView} options={opt(["comfortable", tr("view.covers")], ["compact", tr("view.list")])} />
    </Row>
    <Row title={tr("settings.motion")}>
      <Segmented label={tr("settings.motion")} value={motion} onChange={setMotion} options={opt(["off", tr("off")], ["normal", tr("motion.normal")], ["slow", tr("motion.slow")])} />
    </Row>
    <Row title={tr("settings.editor")} note={tr("settings.editorNote")}>
      <Segmented label={tr("settings.editor")} value={writesLive ? "on" : "off"} onChange={(v)=> setWritesLive(v === "on")} options={opt(["on", tr("on")], ["off", tr("off")])} />
    </Row>
    {penKnown() && <Row title={tr("settings.pen")} note={tr("settings.penNote")}>
      <Segmented label={tr("settings.pen")} value={penWrites ? "on" : "off"} onChange={(v)=> setPenWrites(v === "on")} options={opt(["on", tr("on")], ["off", tr("off")])} />
    </Row>}
    {canStayAwake && <Row title={tr("settings.awake")}>
      <Segmented label={tr("settings.awake")} value={keepAwake ? "on" : "off"} onChange={(v)=> setKeepAwake(v === "on")} options={opt(["on", tr("on")], ["off", tr("off")])} />
    </Row>}
  </>;
}
// what asking for a new version found, said where it was asked
const FOUND = {
  latest: <><Check aria-hidden="true" />{tr("update.latest")}</>,
  offline: tr("update.offline"),
  behind: tr("update.apkBelow"),
};
function App(){
  const behind = webIsBehind(), [found, setFound] = useState(null), busy = found === "asking";
  const check = async ()=>{
    setFound("asking");
    // long enough to be seen, however quick the answer
    const [answer] = await Promise.all([checkForUpdate(), new Promise(r=> setTimeout(r, 400))]);
    setFound(answer);
  };
  return <>
    {behind
      ? <Row title={tr("update.web")} note={tr("update.place")}><UpdateButton kind="primary" /></Row>
      : <Row title={tr("settings.version")} note={<>v{APP_VERSION}<span className="set-found" role="status">{FOUND[found] && <i key={found} className={found}>{FOUND[found]}</i>}</span></>}>
          <Button onClick={check} disabled={busy} id="checkUpdateBtn">{busy ? tr("update.checking") : tr("update.check")}</Button>
        </Row>}
    {!appInstalled() && <Row title={tr("settings.install")}><Button onClick={()=>{ closeDialog(); installApp(); }}>{tr("install")}</Button></Row>}
    {showApkDownload() && <Row title={tr("settings.apk")} note={inAndroidApp() && tr("settings.apkNote")}><a className="btn btn-ghost" href={apkHref()} download="study-shelf.apk"><Download className="icon" aria-hidden="true" />{tr("download")}</a></Row>}
  </>;
}
function Data(){
  const { user, confirmed, label, name } = account();
  return <>
    {user
      ? <Row title={name || tr("sync")} note={label}><div className="set-acts"><Button onClick={retrySync} disabled={!confirmed}>{tr("sync")}</Button><Button kind="plain" muted onClick={()=> signOutOfCloud()}>{tr("signOut")}</Button></div></Row>
      : <Row title={tr("sync")} note={tr("sync.why")}><Button onClick={()=> signInWithGoogle()}>{tr("signIn")}</Button></Row>}
    <Row title={tr("settings.backup")} note={tr("settings.backupNote")}><Button onClick={()=> exportBackup()}>{tr("create")}</Button></Row>
    <Row title={tr("settings.restore")} note={tr("settings.restoreNote")}><Button onClick={()=>{ closeDialog(); pickBackup(); }}>{tr("settings.pickFile")}</Button></Row>
  </>;
}
const TABS = [["screen", tr("settings.screen"), Screen], ["app", tr("settings.app"), App], ["data", tr("settings.data"), Data]];
/* All three are there, one over another, and only one is seen: the window
   keeps its size, and the row of tabs stays under the finger. */
export function Settings(){
  useApp();
  const [tab, setTab] = useState("screen");
  return (
    <Dialog title={tr("settings")} closable sheet className="settings-modal" onClose={closeDialog}>
      <Segmented label={tr("settings.parts")} className="wide" value={tab} onChange={setTab} options={opt(...TABS)} />
      <div className="set-panels">
        {TABS.map(([id, , Panel])=> <div key={id} className={`set-panel${id === tab ? " on" : ""}`} inert={id !== tab}><Panel /></div>)}
      </div>
    </Dialog>
  );
}
