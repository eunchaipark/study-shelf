import { S } from "../core/storage.js";
import { hlTsMap } from "../reader/highlights.js";
import { inkTsMap } from "./merge.js";

/* ---------------- cloud sync (Firebase) ----------------
   Optional enhancement layered on top of the local-first IndexedDB store:
   if Firebase fails to load (offline, blocked, etc.) the app just runs in
   local-only mode, same as before this feature existed. Firestore layout,
   all scoped under users/{uid}/:
     library/main     -> { folders, files, updatedAt }
     library/deleted  -> { ids: {fileId: {ts}}, folders: {folderId: {ts}} }
     prefs/main       -> { sortMode, density, customBg, customText, readLine, readLineByScreen, readFamily, famV, updatedTs }
     content/{fileId} -> chunked string: the markdown body
     assets/{fileId}  -> chunked string: JSON map of filename -> data URL
     ink/{fileId}_{chapterIdx} -> chunked string: the chapter's strokes (ink-wire.js)
     hl/{fileId}_{chapterIdx}  -> chunked string: JSON list of its highlights

   Every large payload goes through writeChunked/readChunked because
   Firestore caps one document at 1 MiB, and book text, pasted images and
   ink strokes each exceed that on their own.

   Merge rules. A file carries independent clocks so one kind of change
   can never roll back another:
     updatedTs  - title/folder/progress; bumped by merely reading a book
     contentTs  - the markdown body and its images; bumped only on save
     inkTs[idx] - handwriting, per chapter
     hlTs[idx]  - text highlights, per chapter
   Deletions are tombstones holding the record's *own* timestamp as of the
   deletion, so resolving one never depends on two devices' clocks
   agreeing. */
export const firebaseConfig = {
  apiKey: "AIzaSyB6wHcqUil-hvoQAuD-XcDUFETYeP0AXwM",
  authDomain: "study-shelf-f3e2b.firebaseapp.com",
  projectId: "study-shelf-f3e2b",
  storageBucket: "study-shelf-f3e2b.firebasestorage.app",
  messagingSenderId: "777592814595",
  appId: "1:777592814595:web:2528d75d24b7a3ed3d2236"
};
export const FB_SDK = "https://www.gstatic.com/firebasejs/12.16.0/";
export let fb = null; // { auth, db, authMod, fsMod, currentUser } once loaded; null if unavailable
export let prefsUpdatedTs = 0;
export let syncDebounceTimer = null;
export let syncInFlight = false;
export let syncQueued = false;
export let syncRetryTimer = null;
export let syncRetryDelay = 0;
export let lastSyncTs = 0;
/* In step with the other devices: a sync has been through that was begun after
   the last moment there was reason to doubt it — the app was started, come back
   to, offline, or told of a library it hasn't read — and none is overdue, as
   after a laptop has slept. */
let doubtAt = 0, readFrom = -1;
export const inStep = ()=> readFrom >= doubtAt && Date.now() - lastSyncTs < 6*60*1000;
export function outOfStep(ago = 0){ doubtAt = Date.now() - ago; }
export function setReadFrom(v){ readFrom = v; }
export const textsComing = new Set();   // books with a newer text up there than is here
export let syncState = "";          // "" | syncing | synced | error | offline
export let syncErrorMsg = null;
export let lastPublishedAt = 0;     // updatedAt of the library doc *we* last wrote
export let seenCloudAt = 0;         // updatedAt of the library version the last sync read or wrote
export const remoteAtsDuringSync = new Set();  // versions the listener reported while a sync ran
export let unsubLibrary = null;
// Bumped on every local library mutation. syncNow snapshots it before its
// first await and re-checks after, so a file added mid-sync can't be lost
// to a merged snapshot that was computed before it existed.
export let libraryRev = 0;
export function bumpLibraryRev(){ libraryRev++; }
/* Deletes the cloud hasn't recorded yet:
     { ids: { fileId: { ts, at, ink:[idx], hl:[idx] } }, folders: { folderId: { ts, at } } }
   Kept in IndexedDB until a sync has written them. They used to live
   only in memory and be written on the side, best effort, after every
   one of the book's documents had been deleted — so a delete made
   offline, signed out, or just before the app closed never reached the
   cloud, and the book came back. Even online, the library was published
   without the book seconds before the reason it was gone, and the other
   device took the absence for a book it had to upload again. A sync now
   writes these before it publishes the library. */
// revive: books and folders restored from a backup here, which must outrank a tombstone
// the cloud may hold for them — the restore can happen offline, where
// there is no tombstone to read and step past
export let pendingTombs = { ids: {}, folders: {}, revive: {} };
export async function persistTombs(){ await S.set("app:pendingTombs", pendingTombs); }
// the newest change to a record that a delete has to outrank: the record
// itself, its text, its ink or its highlights (ink and highlight saves
// don't touch updatedTs, so they were ignored, and a book marked up on
// one device after being deleted on the other vanished with its marks)
export function lastEditTs(f){
  let t = Math.max(f.updatedTs || 0, typeof f.contentTs === "number" ? f.contentTs : 0);
  for(const v of Object.values(inkTsMap(f))) if(v > t) t = v;
  for(const v of Object.values(hlTsMap(f))) if(v > t) t = v;
  return t;
}
export function tombFor(f){
  return {
    ts: lastEditTs(f) || Date.now(), at: Date.now(), v: 2,
    ink: [...new Set([...(f.inkChapters || []), ...Object.keys(inkTsMap(f)).map(Number)])],
    hl: Object.keys(hlTsMap(f)).map(Number),
  };
}
// id -> { claim, said, at }: a body the library said the cloud had, which
// this session found missing and has published as missing, how often and
// when last. The same claim is contradicted again after a while, which gets
// longer each time, up to the window here (see engine.js).
export const unbackedClaims = new Map();
export const UNBACKED_RECHECK_MS = 5*60*1000;
// books this session kept despite a tombstone, whose data it has re-sent
export const revivedSent = new Set();
export let lastAuthError = null; // surfaced in the account rail so sign-in failures aren't silent
export function authDebug(msg){
  console.log("[auth]", msg);
}

// Other modules read these directly and change them through here.
export function setFb(v){ return (fb = v); }
export function setPrefsUpdatedTs(v){ return (prefsUpdatedTs = v); }
export function setSyncDebounceTimer(v){ return (syncDebounceTimer = v); }
export function setSyncInFlight(v){ return (syncInFlight = v); }
export function setSyncQueued(v){ return (syncQueued = v); }
export function setSyncRetryTimer(v){ return (syncRetryTimer = v); }
export function setSyncRetryDelay(v){ return (syncRetryDelay = v); }
export function setLastSyncTs(v){ return (lastSyncTs = v); }
export function setSyncState(v){ return (syncState = v); }
export function setSyncErrorMsg(v){ return (syncErrorMsg = v); }
export function setLastPublishedAt(v){ return (lastPublishedAt = v); }
export function setSeenCloudAt(v){ return (seenCloudAt = v); }
export function setUnsubLibrary(v){ return (unsubLibrary = v); }
export function setPendingTombs(v){ return (pendingTombs = v); }
export function setLastAuthError(v){ return (lastAuthError = v); }
