import { saveProgress } from "../reader/progress.js";
import { toast } from "../ui/toast.js";
import { setUi } from "../ui/ui-state.js";

/* ---------------- version check ------------------------------------------
   The installed app, on a phone or on this computer, is this page. A new
   deploy is a new web version: the shelf says so, and 업데이트 reloads
   into it without uninstalling. The Android package is a separate file.
   A newer file installs on top of the same app (same signature, higher
   version) and leaves the books where they are. version.json "web",
   SW_VERSION and the cache names in sw.js move together. */
export const APP_VERSION = __APP_VERSION__;   // public/version.json, put in by the build
export const SW_VERSION = APP_VERSION;
export const ANDROID_PACKAGE = "io.github.eunchaipark.studyshelf";
// The package installed before the address carried a version number.
export const ANDROID_BASELINE_CODE = 2;
export let remoteVersion = null;
export let workerUpdateReady = false;
export let lastUpdateCheck = 0;
export function rememberAndroidShell(){
  const ref = document.referrer || "";
  const fromRef = ref.startsWith("android-app://") ? ref.slice("android-app://".length).split(/[/#]/)[0] : "";
  if(fromRef){
    try{ localStorage.setItem("shell.android.pkg", fromRef); }catch(e){}
  }
  let code = "";
  try{ code = new URLSearchParams(location.search).get("shell") || ""; }catch(e){}
  if(!/^\d+$/.test(code)) return;
  try{ localStorage.setItem("shell.android.code", code); }catch(e){}
  try{
    const u = new URL(location.href);
    u.searchParams.delete("shell");
    history.replaceState(history.state, "", u.pathname + u.search + u.hash);
  }catch(e){}
}
export function androidDevice(){
  return /Android/i.test(navigator.userAgent || "");
}
export function showApkDownload(){
  if(!androidDevice()) return false;
  if(!inAndroidApp()) return true;
  return apkIsBehind();
}
export function inAndroidApp(){
  let pkg = "";
  try{ pkg = localStorage.getItem("shell.android.pkg") || ""; }catch(e){}
  return pkg === ANDROID_PACKAGE || (document.referrer || "").indexOf("android-app://" + ANDROID_PACKAGE) === 0;
}
export function installedAndroidCode(){
  try{
    const s = localStorage.getItem("shell.android.code");
    if(/^\d+$/.test(s || "")) return Number(s);
  }catch(e){}
  return inAndroidApp() ? ANDROID_BASELINE_CODE : 0;
}
export function webIsBehind(){
  if(workerUpdateReady) return true;
  return !!(remoteVersion && Number(remoteVersion.web) > Number(APP_VERSION));
}
export function apkIsBehind(){
  if(!inAndroidApp() || !remoteVersion || !remoteVersion.android) return false;
  const code = Number(remoteVersion.android.versionCode);
  return Number.isFinite(code) && code > installedAndroidCode();
}
export function apkHref(){
  const u = remoteVersion && remoteVersion.android && remoteVersion.android.url;
  if(typeof u === "string" && /^downloads\/[\w.-]+\.apk$/.test(u)) return "./" + u;
  return "./downloads/study-shelf.apk";
}
export function offerToken(){
  const web = remoteVersion && remoteVersion.web || "";
  const apk = remoteVersion && remoteVersion.android ? remoteVersion.android.versionCode : "";
  return web + ":" + apk + ":" + (workerUpdateReady ? "1" : "0");
}
export function paintUpdateBanner(force){
  const web = webIsBehind();
  const apk = apkIsBehind();
  if(!web && !apk){ setUi({ update: null }); return; }
  let dismissed = false;
  try{ dismissed = localStorage.getItem("update.dismissed") === offerToken(); }catch(e){}
  if(!force && dismissed){ setUi({ update: null }); return; }
  const text = web && apk
    ? "새 버전이 있어요. 업데이트는 앱을 지우지 않고 최신 화면으로 바꾸고, 설치 파일은 그 앱 위에 다시 깔 수 있어요."
    : web
      ? "새 버전이 있어요. 앱을 지우지 않고 최신본으로 바꿀 수 있어요."
      : "새 설치 파일이 있어요. 앱을 지우지 말고 파일을 열면 지금 앱 위에 업데이트돼요.";
  setUi({ update: { text, web, apk } });
}
export function dismissUpdate(){
  try{ localStorage.setItem("update.dismissed", offerToken()); }catch(e){}
  setUi({ update: null });
}
export async function applyWebUpdate(){
  try{ await saveProgress(); }catch(e){}
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    if(reg) await reg.update();
  }catch(e){}
  location.reload();
}
export async function fetchRemoteVersion(){
  const res = await fetch("./version.json", { cache: "no-store" });
  if(!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  if(!data || typeof data.web !== "string") throw new Error("bad version");
  return data;
}
export async function checkForUpdate(opts){
  const quiet = !!(opts && opts.quiet);
  if(quiet && Date.now() - lastUpdateCheck < 30 * 60 * 1000) return;
  if(quiet && navigator.onLine === false) return;
  try{
    remoteVersion = await fetchRemoteVersion();
  }catch(e){
    if(quiet) lastUpdateCheck = Date.now();
    if(!quiet) toast("인터넷에 연결되면 최신 버전인지 확인할 수 있어요.");
    return;
  }
  lastUpdateCheck = Date.now();
  if(!webIsBehind() && !apkIsBehind()){
    setUi({ update: null });
    if(!quiet) toast("이미 최신 버전이에요. 앱을 지웠다 다시 깔 필요는 없어요.");
    return;
  }
  paintUpdateBanner(!quiet);
}

// Other modules read these directly and change them through here.
export function setWorkerUpdateReady(v){ return (workerUpdateReady = v); }

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initUpdate(){
  rememberAndroidShell();
  setTimeout(()=> checkForUpdate({quiet:true}), 1500);
  document.addEventListener("visibilitychange", ()=>{
    if(document.visibilityState === "visible") checkForUpdate({quiet:true});
  });
}
