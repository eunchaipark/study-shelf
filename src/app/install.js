import { firstTime, wasTold } from "../core/hints.js";
import { editorScreenVisible, readerScreenVisible } from "./screens.js";
import { toast } from "../ui/toast.js";
import { openDialog, ui } from "../ui/ui-state.js";

/* ---------------- installing it as an app --------------------------------
   The site already is an app — it works offline and keeps its own window
   once installed — but the only way in was a browser menu few people
   open. Chrome, Edge and Samsung Internet hand over an install prompt to
   show from our own button; Safari has none, so there the button explains
   the two taps instead. */
let installPrompt = null;
let installedHere = false;   // installed from this tab, which itself stays a tab
let installHintTimer = null;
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
const isIpad = ()=> /iPad/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const appleTouch = ()=> isIpad() || /iPhone|iPod/i.test(navigator.userAgent);
// a browser inside another app (KakaoTalk, Naver, Instagram…) can neither install nor print
export const inApp = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|FB_IAB|Line\/|DaumApps|everytimeApp|; wv\)/i.test(navigator.userAgent);
function openInstallHelp(){
  const ua = navigator.userAgent || "", ipad = isIpad(), ios = appleTouch();
  const samsung = /SamsungBrowser/i.test(ua);
  const android = /Android/i.test(ua);
  const iosOther = ios && /CriOS|FxiOS|EdgiOS|Whale/i.test(ua);
  const firefox = /Firefox\//i.test(ua) && !android && !ios;
  const edge = /Edg\//i.test(ua);
  const macSafari = !ios && /Macintosh/.test(ua) && /Safari\//.test(ua) && !/Chrome|Chromium|Edg\/|Firefox|Whale/i.test(ua);
  const steps = inApp
    ? "다른 앱 안에서는 설치할 수 없어요. 메뉴(<b>⋮</b> 또는 <b>···</b>)에서 <b>" + (ios ? "Safari로 열기" : "다른 브라우저로 열기") + "</b>를 고른 다음 다시 눌러 주세요."
    : iosOther
      ? "주소창 옆의 <b>공유</b> 버튼(네모에서 화살표가 나오는 모양)을 누르고 <b>홈 화면에 추가</b>를 고르세요. 보이지 않으면 Safari에서 열어 주세요."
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
                  ? "Firefox에서는 설치할 수 없어요. <b>크롬</b>이나 <b>엣지</b>에서 이 주소를 열어 주세요."
                  : edge
                    ? "주소창 오른쪽의 <b>앱 설치 아이콘</b>을 누르거나, <b>··· 메뉴 → 앱 → 이 사이트를 앱으로 설치</b>를 고르세요."
                    : "주소창 오른쪽 끝의 <b>설치 아이콘</b>(모니터에 화살표 모양)을 누르거나, <b>⋮ 메뉴 → 전송, 저장 및 공유 → 앱 설치</b>를 고르세요.";
  // iPhone and iPad give a home-screen app its own storage, apart from
  // Safari's: it opens empty and signed out (so does a Mac's Dock web app)
  const browser = iosOther ? "브라우저" : "Safari";
  const note = ios || macSafari
    ? "설치한 앱은 " + browser + "와 저장 공간이 달라 처음엔 비어 있어요. 앱에서 로그인하면 책이 내려오고, 로그인 없이 " + browser + "에만 넣은 책은 옮겨지지 않아요."
    : "";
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
    if(wasTold("install") || appInstalled() || installHintTimer) return;
    let tries = 0;
    const offer = ()=>{
      installHintTimer = null;
      if(!installPrompt || appInstalled()) return;
      if(readerScreenVisible() || editorScreenVisible() || ui.toast){
        if(++tries < 30) installHintTimer = setTimeout(offer, 6000);
        return;
      }
      if(firstTime("install")) toast("앱으로 설치할 수 있어요", "설치", installApp);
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
