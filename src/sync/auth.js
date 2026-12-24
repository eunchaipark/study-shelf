import { loadScript } from "../core/load.js";
import { local } from "../core/local.js";
import { folders, files, storeFiles } from "../core/state.js";
import { tr } from "../lang/index.js";
import { lastChunkCount } from "./chunks.js";
import { syncNow } from "./engine.js";
import { cloudAssetsSig } from "./payloads.js";
import { watchCloud, stopWatchingCloud } from "./schedule.js";
import {
  firebaseConfig, FB_SDK, fb, setFb, inStep, outOfStep, setLastSyncTs, unbackedClaims, setLastAuthError, authDebug
} from "./state.js";
import { setSyncStatus } from "./status.js";
import { forgetUnsent } from "./unsent.js";
import { notify } from "../ui/store.js";
import { toast } from "../ui/toast.js";

// Firebase's own auth state takes a moment to load/restore on every fresh
// page load, so rendering the "로그인" button first (the honest state of
// `fb` at that instant) then swapping to the signed-in avatar once
// onAuthStateChanged catches up produces a visible flash on every refresh
// or reopen. Cache the last-known signed-in user's display info so the
// signed-in-looking UI can render immediately, before Firebase has even
// loaded, and be reconciled (or reverted) once the real state is known.
export let cachedAuthUser = null;
function cacheAuthUser(u){
  if(u) local.set("lastAuthUser", JSON.stringify({ displayName: u.displayName, email: u.email, photoURL: u.photoURL }));
  else local.del("lastAuthUser");
}
// True only once the *real* onAuthStateChanged has fired. `fb` itself
// turns non-null earlier than that (as soon as the SDK loads, with
// currentUser initialized to a null placeholder) — using `fb` alone to
// decide "resolved vs. still pending" was flashing the sign-in button
// during that gap, exactly the bug this whole cache was meant to avoid.
export let authResolved = false;
// Signed in, as far as is known yet, and what the other devices have done isn't.
export const syncAwaited = ()=> !inStep() && (authResolved ? !!(fb && fb.currentUser) : !!cachedAuthUser);
let firebaseLoadingPromise = null;
// The shelf on this device belongs to the account it last synced with.
// Signing in as someone else merged the two libraries and uploaded each
// into the other, with no way to separate them again — so that now takes
// a yes first.
function claimLibraryFor(user){
  const owner = local.get("libraryOwner");
  if(owner && owner !== user.uid && (files.length || folders.length)){
    const ok = confirm(tr("signIn.other", { who: user.email || tr("signIn.thisAccount") }));
    if(!ok) return false;
  }
  local.set("libraryOwner", user.uid);
  if(owner !== user.uid){
    unbackedClaims.clear(); lastChunkCount.clear(); cloudAssetsSig.clear();
    // what this device last had in common with the other cloud says nothing of this one
    forgetUnsent();
    if(owner) storeFiles({}).catch(()=>{});
  }
  return true;
}
export async function ensureFirebase(){
  if(fb) return fb;
  if(firebaseLoadingPromise) return firebaseLoadingPromise;
  firebaseLoadingPromise = (async ()=>{
    try{
      const [appMod, authMod, fsMod] = await Promise.all([
        import(FB_SDK + "firebase-app.js"),
        import(FB_SDK + "firebase-auth.js"),
        import(FB_SDK + "firebase-firestore.js"),
      ]);
      const app = appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      setFb({ app, auth, db, authMod, fsMod, currentUser: null });
      try{
        await authMod.setPersistence(auth, authMod.browserLocalPersistence);
      }catch(e){ authDebug("persistence not set: "+e); }
      authMod.onAuthStateChanged(auth, (user)=>{
        if(user && !claimLibraryFor(user)){ authMod.signOut(auth); return; }   // runs again, signed out
        fb.currentUser = user;
        authResolved = true;
        cacheAuthUser(user);
        notify();
        if(user){ watchCloud(user.uid); syncNow(); }
        else stopWatchingCloud();
      });
      return fb;
    }catch(e){
      authDebug("Firebase didn't load: "+e);
      // not remembered: the next sign-in tap or reconnect tries again
      firebaseLoadingPromise = null;
      return null;
    }
  })();
  return firebaseLoadingPromise;
}
// --- Google Identity Services (GIS) sign-in -----------------------------
// Firebase's own signInWithRedirect (used previously for mobile) sends the
// whole page away to accounts.google.com and back, relying on an
// IndexedDB marker surviving that multi-origin round trip to resume the
// sign-in on return. That never completed reliably on mobile (confirmed
// on both Samsung Internet and Chrome). GIS's token client instead opens
// its own popup and hands the access token back via a JS callback — the
// page itself never navigates away, so there's nothing that needs to
// survive a round trip. Same code path works for desktop and mobile.
const GOOGLE_CLIENT_ID = "777592814595-ngj3pemkrukeh95csua9ev0hdam5ip09.apps.googleusercontent.com";
let gisTokenClient = null;
// Loaded proactively at startup (not on click) so that by the time the
// user actually taps the button, requestAccessToken() below runs
// synchronously in direct response to that tap — some mobile browsers
// block the popup if it's opened after an `await`, since it no longer
// looks like a direct continuation of the user gesture.
export async function prepareGis(){
  try{
    await loadScript("https://accounts.google.com/gsi/client");
    if(!gisTokenClient){
      gisTokenClient = google.accounts.oauth2.initTokenClient({
        client_id: GOOGLE_CLIENT_ID,
        scope: "openid email profile",
        callback: onGisToken,
        error_callback: (err)=>{ authDebug("GIS popup: "+(err && (err.type||err.message) || err)); },
      });
    }
  }catch(e){
    authDebug("GIS not ready: "+e);
  }
}
async function onGisToken(resp){
  if(!resp || resp.error){ authDebug("GIS token: "+(resp && resp.error)); return; }
  authDebug("token here, signing in to Firebase");
  const inst = await ensureFirebase();
  if(!inst){ authDebug("no Firebase, sign-in given up"); return; }
  try{
    const credential = inst.authMod.GoogleAuthProvider.credential(null, resp.access_token);
    await inst.authMod.signInWithCredential(inst.auth, credential);
    setLastAuthError(null);
    authDebug("signed in to Firebase");
  }catch(e){
    authDebug("signInWithCredential: "+((e&&e.code)||e));
    setLastAuthError((e && e.code) || String(e));
    notify();
  }
}
export async function signInWithGoogle(){
  authDebug("sign-in asked for");
  if(!gisTokenClient) await prepareGis();
  if(!gisTokenClient){ toast(tr("signIn.unavailable")); return; }
  gisTokenClient.requestAccessToken();
}
export async function signOutOfCloud(){
  if(!fb) return;
  stopWatchingCloud();
  await fb.authMod.signOut(fb.auth);
  setLastSyncTs(0);
  outOfStep();
  setSyncStatus("");
}

// Ran as the page loaded; boot.js calls it once the elements are there.
export function initAuth(){
  cachedAuthUser = local.read("lastAuthUser");
}
