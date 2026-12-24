import { firstTime, wasTold } from "../core/hints.js";
import { tr } from "../lang/index.js";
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
  if(installedHere){ toast(tr("install.already")); return; }
  if(appInstalled()){ toast(tr("install.running")); return; }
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
    ? tr("install.inApp", { choice: tr(ios ? "install.openSafari" : "install.openBrowser") })
    : iosOther
      ? tr("install.iosOther")
      : ipad
        ? tr("install.ipad")
        : ios
          ? tr("install.iphone")
          : samsung
            ? tr("install.samsung")
            : android
              ? tr("install.android")
              : macSafari
                ? tr("install.mac")
                : firefox
                  ? tr("install.firefox")
                  : edge
                    ? tr("install.edge")
                    : tr("install.chrome");
  // iPhone and iPad give a home-screen app its own storage, apart from
  // Safari's: it opens empty and signed out (so does a Mac's Dock web app)
  const note = ios || macSafari ? tr("install.apart", { browser: iosOther ? tr("install.browser") : "Safari" }) : "";
  openDialog("install", { steps, note, android });
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initInstall(){
  const offered = (e)=>{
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
      if(firstTime("install")) toast(tr("install.offer"), tr("install"), installApp);
    };
    installHintTimer = setTimeout(offer, 4000);
  };
  if(window.installOffer) offered(window.installOffer);      // it came before the app did (index.html)
  window.addEventListener("beforeinstallprompt", offered);
  window.addEventListener("appinstalled", ()=>{
    installPrompt = null;
    installedHere = true;
    clearTimeout(installHintTimer); installHintTimer = null;
    toast(tr("install.installed"));
  });
}
