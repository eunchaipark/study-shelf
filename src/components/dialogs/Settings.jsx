import { Download } from "lucide-react";
import { useState } from "react";
import { ACCENTS, setUiAccent, setUiTheme, uiAccent, uiTheme } from "../../app/theme.js";
import { appInstalled, installApp } from "../../app/install.js";
import { APP_VERSION, apkHref, applyWebUpdate, checkForUpdate, inAndroidApp, showApkDownload, webIsBehind } from "../../app/update.js";
import { density } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { exportBackup } from "../../library/backup.js";
import { signInWithGoogle, signOutOfCloud } from "../../sync/auth.js";
import { pickBackup } from "../../ui/files.js";
import { closeDialog } from "../../ui/ui-state.js";
import { account, retrySync } from "../library/Account.jsx";
import { setView } from "../library/ShelfHead.jsx";
import { Button } from "../ui/Button.jsx";
import { Dialog } from "../ui/Dialog.jsx";
import { Segmented } from "../ui/Segmented.jsx";

function Row({ title, note, children }){
  return <div className="set-row"><div className="set-label"><b>{title}</b>{note && <span>{note}</span>}</div>{children}</div>;
}
const opt = (...pairs)=> pairs.map(([value, label])=> ({ value, label }));

function Screen(){
  return <>
    <Row title="테마" note="책의 배경은 책 안에서 따로 골라요">
      <Segmented label="테마" value={uiTheme} onChange={setUiTheme} options={opt(["auto", "시스템"], ["light", "밝게"], ["dark", "어둡게"])} />
    </Row>
    <Row title="강조 색" note="선택한 것과 주요 버튼, 링크에 쓰여요">
      <div className="swatches" role="radiogroup" aria-label="강조 색">
        {ACCENTS.map(a=> <button type="button" key={a.hex} role="radio" aria-checked={a.hex === uiAccent} aria-label={a.label} className={`swatch${a.hex === uiAccent ? " active" : ""}`} style={{ "--sw": a.hex }} onClick={()=> setUiAccent(a.hex)} />)}
      </div>
    </Row>
    <Row title="서재 보기" note="표지로 늘어놓거나, 한 줄씩 적어요">
      <Segmented label="서재 보기" value={density === "compact" ? "compact" : "comfortable"} onChange={setView} options={opt(["comfortable", "표지"], ["compact", "목록"])} />
    </Row>
  </>;
}
function App(){
  const behind = webIsBehind(), [busy, setBusy] = useState(false);
  const check = async ()=>{ setBusy(true); try{ await checkForUpdate(); } finally { setBusy(false); } };
  return <>
    {behind
      ? <Row title="새 버전이 있어요" note="앱을 지우지 않고 최신본으로 바꿔요. 읽던 자리는 그대로예요"><Button kind="primary" onClick={applyWebUpdate}>업데이트</Button></Row>
      : <Row title="버전" note={`지금 v${APP_VERSION}`}><Button onClick={check} disabled={busy}>업데이트 확인</Button></Row>}
    {!appInstalled() && <Row title="앱으로 설치" note="홈 화면이나 작업 표시줄에서 바로 열어요"><Button onClick={()=>{ closeDialog(); installApp(); }}>설치</Button></Row>}
    {showApkDownload() && <Row title="안드로이드 설치 파일" note={inAndroidApp() ? "앱을 지우지 말고 파일을 열면 업데이트돼요" : "휴대폰에 직접 설치해요"}><a className="btn btn-ghost" href={apkHref()} download="study-shelf.apk"><Download className="icon" aria-hidden="true" />내려받기</a></Row>}
  </>;
}
function Data(){
  const { user, confirmed, label, name } = account();
  return <>
    {user
      ? <Row title={name || "동기화"} note={label}><div className="set-acts"><Button onClick={retrySync} disabled={!confirmed}>동기화</Button><Button kind="plain" muted onClick={()=> signOutOfCloud()}>로그아웃</Button></div></Row>
      : <Row title="동기화" note="로그인한 기기끼리 책과 읽던 자리를 맞춰요"><Button onClick={()=> signInWithGoogle()}>로그인</Button></Row>}
    <Row title="백업 파일 만들기" note="책, 필기, 하이라이트를 파일 하나로 저장해요"><Button onClick={()=> exportBackup()}>백업</Button></Row>
    <Row title="백업에서 복원" note="백업 파일에 있는 책을 서재에 합쳐요"><Button onClick={()=>{ closeDialog(); pickBackup(); }}>복원</Button></Row>
  </>;
}
const TABS = { screen: Screen, app: App, data: Data };
export function Settings(){
  useApp();
  const [tab, setTab] = useState("screen"), Panel = TABS[tab];
  return (
    <Dialog title="설정" closable className="settings-modal" onClose={closeDialog}>
      <Segmented label="설정 구역" className="wide" value={tab} onChange={setTab} options={opt(["screen", "화면"], ["app", "앱"], ["data", "데이터"])} />
      <div className="set-panel"><Panel /></div>
    </Dialog>
  );
}
