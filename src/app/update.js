import { editorOpen } from "../editor/editor.js";
import { saveProgress } from "../reader/progress.js";
import { setUi, ui } from "../ui/ui-state.js";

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
  return web + ":" + apk;
}
export function paintUpdateBanner(force){
  const web = webIsBehind();
  const apk = apkIsBehind();
  if(!web && !apk){ setUi({ update: null }); return; }
  let dismissed = false;
  try{ dismissed = localStorage.getItem("update.dismissed") === offerToken(); }catch(e){}
  if(!force && dismissed){ setUi({ update: null }); return; }
  setUi({ update: { text: web ? "새 버전이 있어요" : "새 설치 파일이 있어요. 지금 앱 위에 설치돼요", web, apk } });
}
export function dismissUpdate(){
  try{ localStorage.setItem("update.dismissed", offerToken()); }catch(e){}
  setUi({ update: null });
}
export async function applyWebUpdate(){
  if(ui.updating) return;
  setUi({ updating: true });      // fetching it can take a while; the reload ends it
  try{ await saveProgress(); }catch(e){}
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    if(reg) await reg.update();
  }catch(e){}
  // it took a while, and something is being written meanwhile: another time
  if(editorOpen()){ setUi({ updating: false }); return; }
  location.reload();
}
export async function fetchRemoteVersion(){
  const res = await fetch("./version.json", { cache: "no-store" });
  if(!res.ok) throw new Error(String(res.status));
  const data = await res.json();
  if(!data || typeof data.web !== "string") throw new Error("bad version");
  return data;
}
// Says what it found — "latest", "behind" or "offline" — for 설정 to show
// beside the button that asked. quiet: nobody asked, and it is not done more
// than twice an hour, unless there is a reason to look now.
export async function checkForUpdate({ quiet = false, now = false } = {}){
  if(quiet && !now && Date.now() - lastUpdateCheck < 30 * 60 * 1000) return;
  if(quiet && navigator.onLine === false) return;
  try{
    remoteVersion = await fetchRemoteVersion();
  }catch(e){
    if(quiet) lastUpdateCheck = Date.now();
    return "offline";
  }
  lastUpdateCheck = Date.now();
  if(!webIsBehind() && !apkIsBehind()){
    setUi({ update: null });
    return "latest";
  }
  paintUpdateBanner(!quiet);
  return "behind";
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initUpdate(){
  rememberAndroidShell();
  setTimeout(()=> checkForUpdate({quiet:true}), 1500);
  document.addEventListener("visibilitychange", ()=>{
    if(document.visibilityState === "visible") checkForUpdate({quiet:true});
  });
}
