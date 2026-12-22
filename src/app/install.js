import { editorScreenVisible, readerScreenVisible } from "./screens.js";
import { toast } from "../ui/toast.js";
import { openDialog, ui } from "../ui/ui-state.js";

/* ---------------- installing it as an app --------------------------------
   The site already is an app — it works offline and keeps its own window
   once installed — but the only way in was a browser menu few people
   open. Chrome, Edge and Samsung Internet hand over an install prompt to
   show from our own button; Safari has none, so there the button explains
   the two taps instead. */
export let installPrompt = null;
export let installedHere = false;   // installed from this tab, which itself stays a tab
export let installHintTimer = null;
export function appInstalled(){
  return installedHere || !!((window.matchMedia && (matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: window-controls-overlay)").matches))
    || navigator.standalone === true);
}
export async function installApp(){
  if(installedHere){ toast("이미 설치했어요 · 홈 화면이나 바탕화면의 아이콘으로 열 수 있어요"); return; }
  if(appInstalled()){ toast("이미 앱으로 열려 있어요"); return; }
  if(installPrompt){
    const p = installPrompt;
    try{
      await p.prompt();
      installPrompt = null;         // shown: a prompt can be used only once
      await p.userChoice;
      return;
    }catch(e){
      // refused (no tap behind it, or already used): the steps instead
      console.warn("install prompt refused", e);
    }
  }
  openInstallHelp();
}
export function openInstallHelp(){
  const ua = navigator.userAgent || "";
  const ipad = /iPad/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const ios = ipad || /iPhone|iPod/i.test(ua);
  const samsung = /SamsungBrowser/i.test(ua);
  const android = /Android/i.test(ua);
  // a browser inside another app (KakaoTalk, Naver, Instagram…) can't install
  const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|; wv\)/i.test(ua);
  const iosOther = ios && /CriOS|FxiOS|EdgiOS|Whale/i.test(ua);
  const firefox = /Firefox\//i.test(ua) && !android && !ios;
  const edge = /Edg\//i.test(ua);
  const macSafari = !ios && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\/|Firefox|Whale/i.test(ua);
  const steps = inApp
    ? "지금은 다른 앱 안의 화면이라 설치할 수 없어요. 메뉴(<b>⋮</b> 또는 <b>···</b>)에서 <b>" + (ios ? "Safari로 열기" : "다른 브라우저로 열기") + "</b>를 고른 다음, 그 브라우저에서 다시 <b>앱으로 설치</b>를 눌러주세요."
    : iosOther
      ? "주소창 옆의 <b>공유</b> 버튼(네모에서 화살표가 나오는 모양)을 누르고 <b>홈 화면에 추가</b>를 고르세요. 보이지 않으면 Safari에서 열어 같은 방법으로 추가할 수 있어요."
      : ipad
        ? "Safari 위쪽의 <b>공유</b> 버튼(네모에서 화살표가 나오는 모양)을 누르고 <b>홈 화면에 추가</b>를 고르세요."
        : ios
          ? "Safari의 <b>공유</b> 버튼(네모에서 화살표가 나오는 모양 · 아래쪽에 있거나 <b>···</b> 메뉴 안에 있어요)을 누르고 <b>홈 화면에 추가</b>를 고르세요."
          : samsung
            ? "아래쪽 <b>메뉴(≡)</b>를 누르고 <b>현재 페이지 추가 → 홈 화면</b>을 고르세요."
            : android
              ? "오른쪽 위 <b>⋮ 메뉴</b>를 누르고 <b>앱 설치</b>(또는 <b>홈 화면에 추가</b>)를 고르세요."
              : macSafari
                ? "메뉴 막대의 <b>파일 → Dock에 추가</b>를 고르세요. (macOS Sonoma 이상)"
                : firefox
                  ? "Firefox는 앱 설치를 지원하지 않아요. <b>크롬</b>이나 <b>엣지</b>에서 이 주소를 열고 설치해주세요. Firefox에서 즐겨찾기로 열어도 인터넷 없이 읽을 수 있어요."
                  : edge
                    ? "주소창 오른쪽의 <b>앱 설치 아이콘</b>을 누르거나, <b>··· 메뉴 → 앱 → 이 사이트를 앱으로 설치</b>를 고르세요."
                    : "주소창 오른쪽 끝의 <b>설치 아이콘</b>(모니터에 화살표 모양)을 누르거나, <b>⋮ 메뉴 → 전송, 저장 및 공유 → 앱 설치</b>를 고르세요.";
  // iPhone and iPad give a home-screen app its own storage, apart from
  // Safari's: it opens empty and signed out (so does a Mac's Dock web app)
  const browser = iosOther ? "브라우저" : "Safari";
  const note = ios || macSafari
    ? "설치하면 아이콘으로 바로 열리고, 인터넷이 없어도 읽을 수 있어요. 다만 설치한 앱은 " + browser + "와 저장 공간을 따로 써서 처음엔 서재가 비어 있어요. 앱에서 <b>로그인</b>을 한 번 더 하면 책이 내려와요. 로그인하지 않고 " + browser + "에만 넣은 책은 옮겨지지 않아요."
    : "설치하면 아이콘으로 바로 열리고, 인터넷이 없어도 읽을 수 있어요. 로그인과 동기화도 그대로예요. 새 버전이 있으면 설정의 <b>앱</b>에서 업데이트하세요. 앱을 지우지 않고 최신본으로 바뀝니다." +
      (android ? " 휴대폰은 <b>설치 파일</b>로 한 번 깔아 두면, 다음 파일은 그 앱 위에 업데이트돼요." : "");
  openDialog("install", { steps, note, android });
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initInstall(){
  window.addEventListener("beforeinstallprompt", (e)=>{
    e.preventDefault();
    installPrompt = e;
    // said once, the first time the browser says it could be installed —
    // and only counted as said once it is actually on screen: not over the
    // open reader, and not in place of another message (a finished
    // conversion's) that is still showing
    let told = false;
    try{ told = !!localStorage.getItem("hint.install"); }catch(err){}
    if(told || appInstalled() || installHintTimer) return;
    let tries = 0;
    const offer = ()=>{
      installHintTimer = null;
      if(!installPrompt || appInstalled() || installedHere) return;
      if(readerScreenVisible() || editorScreenVisible() || ui.toast){
        if(++tries < 30) installHintTimer = setTimeout(offer, 6000);
        return;
      }
      try{ localStorage.setItem("hint.install", "1"); }catch(err){}
      toast("앱으로 설치하면 아이콘으로 바로 열고, 인터넷 없이도 읽을 수 있어요", "설치", installApp);
    };
    installHintTimer = setTimeout(offer, 4000);
  });
  window.addEventListener("appinstalled", ()=>{
    installPrompt = null;
    installedHere = true;
    clearTimeout(installHintTimer); installHintTimer = null;
    toast("앱으로 설치했어요 · 홈 화면이나 바탕화면의 아이콘으로 열 수 있어요");
  });
}
