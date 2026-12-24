import { local } from "../core/local.js";
import { editorOpen } from "../editor/editor.js";
import { tr } from "../lang/index.js";
import { saveProgress } from "../reader/progress.js";
import { setUi, ui } from "../ui/ui-state.js";

/* ---------------- version check ------------------------------------------
   The installed app, on a phone or on this computer, is this page. A new
   deploy is a new web version: the shelf says so, and 업데이트 reloads
   into it without uninstalling. The Android package is a separate file.
   A newer file installs on top of the same app (same signature, higher
   version) and leaves the books where they are. */
export const APP_VERSION = __APP_VERSION__;   // public/version.json, put in by the build
const ANDROID_PACKAGE = "io.github.eunchaipark.studyshelf";
// The package installed before the address carried a version number.
const ANDROID_BASELINE_CODE = 2;
let remoteVersion = null;
let lastUpdateCheck = 0;
// The package names itself as where the page was opened from, and gives its
// own version in the address (arrive.js clears that afterwards).
function rememberAndroidShell(){
  const from = /^android-app:\/\/([^/#]+)/.exec(document.referrer || ""), code = new URLSearchParams(location.search).get("shell") || "";
  if(from) local.set("shell.android.pkg", from[1]);
  if(/^\d+$/.test(code)) local.set("shell.android.code", code);
}
export function showApkDownload(){
  return /Android/i.test(navigator.userAgent || "") && (!inAndroidApp() || apkIsBehind());
}
export function inAndroidApp(){
  return local.get("shell.android.pkg") === ANDROID_PACKAGE || (document.referrer || "").indexOf("android-app://" + ANDROID_PACKAGE) === 0;
}
function installedAndroidCode(){
  return Number(local.get("shell.android.code")) || (inAndroidApp() ? ANDROID_BASELINE_CODE : 0);
}
export function webIsBehind(){
  return !!(remoteVersion && Number(remoteVersion.web) > Number(APP_VERSION));
}
function apkIsBehind(){
  if(!inAndroidApp() || !remoteVersion || !remoteVersion.android) return false;
  const code = Number(remoteVersion.android.versionCode);
  return Number.isFinite(code) && code > installedAndroidCode();
}
export function apkHref(){
  const u = remoteVersion && remoteVersion.android && remoteVersion.android.url;
  if(typeof u === "string" && /^downloads\/[\w.-]+\.apk$/.test(u)) return "./" + u;
  return "./downloads/study-shelf.apk";
}
function offerToken(){
  const web = remoteVersion && remoteVersion.web || "";
  const apk = remoteVersion && remoteVersion.android ? remoteVersion.android.versionCode : "";
  return web + ":" + apk;
}
function paintUpdateBanner(force){
  const web = webIsBehind();
  const apk = apkIsBehind();
  if(!web && !apk){ setUi({ update: null }); return; }
  if(!force && local.get("update.dismissed") === offerToken()){ setUi({ update: null }); return; }
  setUi({ update: { text: web ? tr("update.web") : tr("update.apk"), web, apk } });
}
export function dismissUpdate(){
  local.set("update.dismissed", offerToken());
  setUi({ update: null });
}
export async function applyWebUpdate(){
  if(ui.updating) return;
  setUi({ updating: true });      // fetching it can take a while; the reload ends it
  try{ await saveProgress(true); }catch(e){}
  try{
    const reg = await navigator.serviceWorker.getRegistration();
    if(reg) await reg.update();
  }catch(e){}
  // it took a while, and something is being written meanwhile: another time
  if(editorOpen()){ setUi({ updating: false }); return; }
  location.reload();
}
async function fetchRemoteVersion(){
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
