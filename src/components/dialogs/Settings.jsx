import { Check, Download } from "lucide-react";
import { useState } from "react";
import { canStayAwake, keepAwake, setKeepAwake } from "../../app/awake.js";
import { ACCENTS, setUiAccent, setUiTheme, uiAccent, uiTheme } from "../../app/theme.js";
import { appInstalled, installApp } from "../../app/install.js";
import { APP_VERSION, apkHref, checkForUpdate, inAndroidApp, showApkDownload, webIsBehind } from "../../app/update.js";
import { density } from "../../core/state.js";
import { useApp } from "../../hooks/useApp.js";
import { penKnown, penWrites, setPenWrites } from "../../ink/pen.js";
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
import { Segmented } from "../ui/Segmented.jsx";

// note: only what the name and the choices beside it don't say already
function Row({ title, note, children }){
  return <div className="set-row"><div className="set-label"><b>{title}</b>{note && <span>{note}</span>}</div>{children}</div>;
}
const opt = (...pairs)=> pairs.map(([value, label])=> ({ value, label }));

function Screen(){
  return <>
    <Row title="테마">
      <Segmented label="테마" value={uiTheme} onChange={setUiTheme} options={opt(["auto", "시스템"], ["light", "밝게"], ["dark", "어둡게"])} />
    </Row>
    <Row title="강조 색">
      <div className="swatches" role="radiogroup" aria-label="강조 색">
        {ACCENTS.map(a=> <button type="button" key={a.hex} role="radio" aria-checked={a.hex === uiAccent} aria-label={a.label} className={`swatch${a.hex === uiAccent ? " active" : ""}`} style={{ "--sw": a.hex }} onClick={()=> setUiAccent(a.hex)} />)}
      </div>
    </Row>
    <Row title="서재 보기">
      <Segmented label="서재 보기" value={density === "compact" ? "compact" : "comfortable"} onChange={setView} options={opt(["comfortable", "표지"], ["compact", "목록"])} />
    </Row>
    <Row title="움직임">
      <Segmented label="움직임" value={motion} onChange={setMotion} options={opt(["off", "끄기"], ["normal", "보통"], ["slow", "느리게"])} />
    </Row>
    {penKnown() && <Row title="펜이 닿으면 바로 쓰기" note="손가락으로는 그대로 읽어요">
      <Segmented label="펜이 닿으면 바로 쓰기" value={penWrites ? "on" : "off"} onChange={(v)=> setPenWrites(v === "on")} options={opt(["on", "켜기"], ["off", "끄기"])} />
    </Row>}
    {canStayAwake && <Row title="읽는 동안 화면 켜 두기">
      <Segmented label="읽는 동안 화면 켜 두기" value={keepAwake ? "on" : "off"} onChange={(v)=> setKeepAwake(v === "on")} options={opt(["on", "켜기"], ["off", "끄기"])} />
    </Row>}
  </>;
}
// what asking for a new version found, said where it was asked
const FOUND = {
  latest: <><Check aria-hidden="true" />최신 버전이에요</>,
  offline: "인터넷에 연결되면 확인할 수 있어요",
  behind: "새 설치 파일이 있어요. 아래에서 내려받을 수 있어요",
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
      ? <Row title="새 버전이 있어요" note="읽던 자리는 그대로예요"><UpdateButton kind="primary" /></Row>
      : <Row title="버전" note={<>v{APP_VERSION}<span className="set-found" role="status">{FOUND[found] && <i key={found} className={found}>{FOUND[found]}</i>}</span></>}>
          <Button onClick={check} disabled={busy} id="checkUpdateBtn">{busy ? "확인하는 중" : "업데이트 확인"}</Button>
        </Row>}
    {!appInstalled() && <Row title="앱으로 설치"><Button onClick={()=>{ closeDialog(); installApp(); }}>설치</Button></Row>}
    {showApkDownload() && <Row title="안드로이드 설치 파일" note={inAndroidApp() && "지우지 말고 지금 앱 위에 설치하세요"}><a className="btn btn-ghost" href={apkHref()} download="study-shelf.apk"><Download className="icon" aria-hidden="true" />내려받기</a></Row>}
  </>;
}
function Data(){
  const { user, confirmed, label, name } = account();
  return <>
    {user
      ? <Row title={name || "동기화"} note={label}><div className="set-acts"><Button onClick={retrySync} disabled={!confirmed}>동기화</Button><Button kind="plain" muted onClick={()=> signOutOfCloud()}>로그아웃</Button></div></Row>
      : <Row title="동기화" note="로그인하면 기기끼리 맞춰져요"><Button onClick={()=> signInWithGoogle()}>로그인</Button></Row>}
    <Row title="백업" note="책, 필기, 하이라이트 모두"><Button onClick={()=> exportBackup()}>만들기</Button></Row>
    <Row title="복원" note="지금 서재에 합쳐져요"><Button onClick={()=>{ closeDialog(); pickBackup(); }}>파일 고르기</Button></Row>
  </>;
}
const TABS = [["screen", "화면", Screen], ["app", "앱", App], ["data", "데이터", Data]];
/* All three are there, one over another, and only one is seen: the window
   keeps its size, and the row of tabs stays under the finger. */
export function Settings(){
  useApp();
  const [tab, setTab] = useState("screen");
  return (
    <Dialog title="설정" closable sheet className="settings-modal" onClose={closeDialog}>
      <Segmented label="설정 구역" className="wide" value={tab} onChange={setTab} options={opt(...TABS)} />
      <div className="set-panels">
        {TABS.map(([id, , Panel])=> <div key={id} className={`set-panel${id === tab ? " on" : ""}`} inert={id !== tab}><Panel /></div>)}
      </div>
    </Dialog>
  );
}
