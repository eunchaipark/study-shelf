import { readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import {
  folders, setFolders, files, setFiles, setSortMode, sortMode, setDensity, density, setCustomBg,
  customBg, setCustomText, customText, setReadLine, readLine, readLineByScreen,
  setReadLineByScreen, setReadFamily, famMarked, famOf, prefsMarked, setPrefsMarked, prefsRecord,
  storeFiles
} from "../core/state.js";
import { bookKeys } from "../core/books.js";
import { S } from "../core/storage.js";
import { settledTitle } from "../core/text.js";
import { tr } from "../lang/index.js";
import { reconcileFolderTree } from "../library/folders.js";
import { dropCachedContent } from "../library/search.js";
import { refreshBookmarkUI } from "../reader/bookmarks.js";
import { chapterShown } from "../reader/flow.js";
import { hlTsMap } from "../reader/highlights.js";
import { markClock, markKey, refreshMarks } from "../reader/marks.js";
import {
  readerScreen, activeFile, setActiveFile, followPlace, fontMap, mergeFontMaps, mergeKeyed, lineMap
} from "../reader/reader.js";
import { applyReadStyle } from "../reader/type.js";
import {
  stableStr, librarySig, publishedSig, publishTimes, publishAllowed, mergeBookmarks, setBookmarks,
  fileContentTs, inkTsMap, tombTs, tombstoned, fileTombstoned
} from "./merge.js";
import { pushContentToCloud, pullContentFromCloud, pushMarks, pullMarks, deleteCloudPayloads } from "./payloads.js";
import { scheduleSync, scheduleRetry } from "./schedule.js";
import {
  fb, prefsUpdatedTs, setPrefsUpdatedTs, syncInFlight, setSyncInFlight, setSyncQueued, syncQueued,
  syncRetryTimer, setSyncRetryDelay, setLastSyncTs, setLastPublishedAt, lastPublishedAt,
  setSeenCloudAt, seenCloudAt, remoteAtsDuringSync, libraryRev, pendingTombs, persistTombs,
  unbackedClaims, UNBACKED_RECHECK_MS, revivedSent, inStep, outOfStep, setReadFrom, textsComing
} from "./state.js";
import { friendlySyncError, setSyncStatus } from "./status.js";
import { forgetUnsent, madeOn, spent } from "./unsent.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

/* ---- the sync itself ------------------------------------------------- */
export async function syncNow(){
  if(!fb || !fb.currentUser) return;
  if(syncInFlight){ setSyncQueued(true); return; }
  if(!navigator.onLine){ setSyncStatus("offline"); return; }
  setSyncInFlight(true);
  remoteAtsDuringSync.clear();
  clearTimeout(syncRetryTimer);
  setSyncStatus("syncing");
  const uid = fb.currentUser.uid;
  const startedAt = Date.now();
  let openMarksChanged = false;
  let failures = 0;
  let firstFailure = null;
  const revAtStart = libraryRev;
  let readAt = 0;
  // the listener told of a library, meanwhile, that this pass hasn't read
  const unseenRemote = ()=> [...remoteAtsDuringSync].some(at=> at !== readAt && at !== seenCloudAt && at !== lastPublishedAt);
  let publishHeldBack = false;
  const fail = (e, what, ...where)=>{ failures++; firstFailure = firstFailure || e; console.warn(what, ...where, e); };
  try{
    const { doc, getDoc, setDoc } = fb.fsMod;
    const libRef = doc(fb.db, "users", uid, "library", "main");
    const delRef = doc(fb.db, "users", uid, "library", "deleted");
    const prefsRef = doc(fb.db, "users", uid, "prefs", "main");
    // what this device holds before the merge touches it, so a pass that
    // changes nothing here can skip rewriting and redrawing the shelf
    const localSigBefore = librarySig(folders, files);

    const [libSnap, delSnap, prefsSnap] = await Promise.all([ getDoc(libRef), getDoc(delRef), getDoc(prefsRef) ]);
    const cloud = libSnap.exists() ? libSnap.data() : {};
    readAt = cloud.updatedAt || 0;
    setSeenCloudAt(readAt);
    const cloudFiles = cloud.files || [];
    const cloudFolders = cloud.folders || [];
    const delData = delSnap.exists() ? delSnap.data() : {};
    // restores this pass acts on (one made while it runs waits for the next)
    const revivedIds = Object.keys(pendingTombs.revive);
    // this device's own deletes count before the cloud has heard of them
    const fileTombs = Object.assign({}, delData.ids || {});
    const folderTombs = Object.assign({}, delData.folders || {});
    for(const [id, t] of Object.entries(pendingTombs.ids)) if(tombTs(fileTombs[id]) < t.ts) fileTombs[id] = t;
    for(const [id, t] of Object.entries(pendingTombs.folders)) if(tombTs(folderTombs[id]) < t.ts) folderTombs[id] = t;

    // ---- folders: newer updatedTs wins, tombstones suppress ----
    const folderMap = new Map();
    folders.forEach(fo=> folderMap.set(fo.id, fo));
    cloudFolders.forEach(c=>{
      const l = folderMap.get(c.id);
      if(!l) folderMap.set(c.id, Object.assign({}, c));
      else if((c.updatedTs||0) > (l.updatedTs||0)) Object.assign(l, c); // in place: keeps references live
    });
    const mergedFolders = Array.from(folderMap.values()).filter(fo=>{
      const tomb = folderTombs[fo.id], gone = tombstoned(tomb, fo.updatedTs||0);
      // restored from a backup here since, as for a book below
      if(gone && pendingTombs.revive[fo.id]){ fo.updatedTs = tombTs(tomb) + 1; return true; }
      return !gone;
    });

    // ---- files ----
    const localById = new Map(files.map(f=>[f.id, f]));
    const cloudById = new Map(cloudFiles.map(f=>[f.id, f]));
    const allIds = new Set([...localById.keys(), ...cloudById.keys()]);

    const pullContent = [], pushContent = [], markPulls = [], markPushes = [];
    const cloudContentTs = {};  // id -> newest body timestamp the cloud holds
    // id -> { chapterIdx: newest timestamp the cloud holds }, for handwriting and for text highlights
    const cloudMarks = { ink: {}, hl: {} };
    const mergedFiles = [];
    const purged = [];
    const contradicted = [];    // [id, { claim, said }] published as "no body" this pass
    const ghosts = [];          // cloud entries hidden here but published back unchanged

    for(const id of allIds){
      const l = localById.get(id), c = cloudById.get(id);
      // Every clock is read off both sides *before* merging: the merge
      // overwrites the local record's fields in place. The highlight
      // clocks used to be read after it, so whenever the other device's
      // record was the newer one, both sides looked equal and highlights
      // simply never moved in either direction.
      const lContent = l ? fileContentTs(l) : 0;
      const cContent = c ? fileContentTs(c) : 0;
      const lInk = l ? inkTsMap(l) : {}, cInk = c ? inkTsMap(c) : {};
      const lHl = l ? hlTsMap(l) : {}, cHl = c ? hlTsMap(c) : {};
      const lInkCh = l ? l.inkChapters : undefined, lHlCh = l ? l.hlChapters : undefined;
      const lBm = l ? l.bookmarks : undefined;

      // Merge into the existing local object whenever there is one, so a
      // book open in the reader (activeFile) keeps pointing at a record
      // that is still part of `files` — replacing the array with fresh
      // cloud objects orphaned it, and every later progress or ink save
      // on that orphan was silently dropped.
      let rec;
      if(l && c){
        const lProg = l.progress;
        const cloudFonts = fontMap(c.progress);
        const cloudNewer = (c.updatedTs||0) > (l.updatedTs||0);
        if(cloudNewer) Object.assign(l, c);
        // A newer reading position must not wipe the other screen's type
        // size. Each side keeps the sizes the other never set. The union
        // has to move past the cloud's clock, or the comparison below sees
        // the cloud's own copy and never sends the size it was missing.
        const fonts = mergeFontMaps(lProg, c.progress, cloudNewer);
        if(Object.keys(fonts).length){
          const base = (l.progress && typeof l.progress === "object") ? l.progress : {};
          l.progress = Object.assign({}, base, { fontByScreen: fonts });
        }
        if(stableStr(fontMap(l.progress)) !== stableStr(cloudFonts) && (l.updatedTs||0) <= (c.updatedTs||0)){
          l.updatedTs = (c.updatedTs||0) + 1;
        }
        // which chapters hold marks *here* is this device's to say; the
        // pulls below add to it as marks arrive
        if(lInkCh === undefined) delete l.inkChapters; else l.inkChapters = lInkCh;
        if(lHlCh === undefined) delete l.hlChapters; else l.hlChapters = lHlCh;
        rec = l;
      } else if(l) rec = l;
      else { rec = Object.assign({}, c); rec.inkChapters = []; rec.hlChapters = []; }
      const cBmClean = c ? mergeBookmarks(c.bookmarks) : [];
      setBookmarks(rec, mergeBookmarks(lBm, cBmClean));

      // A deleted book comes back only if edited after the delete — and
      // only if there is a book to bring back. With no body here and none
      // in the cloud (its upload never landed, and the one device that held
      // it deleted it), "coming back" made a shelf entry nobody can open.
      const tomb = fileTombs[id];
      // restored from a backup here after being deleted: the restore is the
      // newer decision, whatever the tombstone says
      if(tomb && pendingTombs.revive[id] && (rec.updatedTs || 0) <= tombTs(tomb)) rec.updatedTs = tombTs(tomb) + 1;
      const ghost = !!tomb && !fileTombstoned(tomb, rec) && lContent === 0 && cContent === 0;
      if(tomb && (ghost || fileTombstoned(tomb, rec))){
        // what this device stores, by its own clocks — the merged record may
        // carry the cloud's by now, and keys missed here outlive the book
        if(l) purged.push({ id, ink: Object.keys(lInk), hl: Object.keys(lHl) });
        // A ghost is hidden here but its library entry is passed through as
        // the cloud has it: a device on the older version keeps such a book,
        // and removing the entry made the two rewrite the library at each
        // other for as long as that device ran.
        if(ghost && c) ghosts.push(c);
        continue;
      }
      // Kept against a tombstone because ink, highlights or the text were
      // edited after the delete. The older version weighs only updatedTs
      // against a tombstone and would delete it again, so updatedTs is moved
      // past the delete — once, and then every version agrees it stays.
      if(tomb && (rec.updatedTs || 0) <= tombTs(tomb)) rec.updatedTs = tombTs(tomb) + 1;
      // Bookmarks the cloud's copy lacks or holds differently (made here,
      // or carried here by a device that does know them). A version without bookmarks takes a
      // record only when it is newer than its own, so the record is moved
      // one step past the cloud's — once, and then every version agrees.
      if(c && stableStr(rec.bookmarks || []) !== stableStr(c.bookmarks || []) && (rec.updatedTs || 0) <= (c.updatedTs || 0)) rec.updatedTs = (c.updatedTs || 0) + 1;
      // A title another device saved with markup in it reads clean here
      // too — on this device only, clock untouched, as at launch. Whether
      // the library needs publishing ignores that difference (see
      // publishedSig), so it never sets two devices rewriting at each other.
      const tidy = settledTitle(rec.title);
      if(tidy && tidy !== rec.title) rec.title = tidy;
      // Kept despite a tombstone: edited here after the delete. The device
      // that deleted it removes the book's documents from the cloud once
      // its tombstone is in, so what the library still claims may already
      // be gone. Whatever this device holds for it goes up again, once.
      // (Only for a recent delete: a tombstone stays in the cloud for good,
      // and a book revived long ago needn't be re-sent every session — if
      // its documents really are missing, the device that finds so says.)
      const recentTomb = !!tomb && typeof tomb.at === "number" && Date.now() - tomb.at < 7*24*3600*1000;
      const revived = recentTomb && !!l && !revivedSent.has(id);
      if(revived) revivedSent.add(id);
      const cloudSays = (lt, ct)=> (revived && lt > 0) ? 0 : ct;

      // content and ink each resolve on their own clock, so reading a
      // book on one device cannot roll back an unsynced edit made on another
      const cBody = cloudSays(lContent, cContent);
      rec.contentTs = lContent;
      if(cBody > lContent) pullContent.push({ rec, ts: cBody });
      else if(lContent > cBody) pushContent.push({ rec, ts: lContent });
      cloudContentTs[id] = cBody;

      for(const [kind, mine, theirs] of [["ink", lInk, cInk], ["hl", lHl, cHl]]){
        const local = {}, cloud = {};
        for(const k of new Set([...Object.keys(mine), ...Object.keys(theirs)])){
          const lt = mine[k]||0, ct = cloudSays(lt, theirs[k]||0);
          local[k] = lt;
          cloud[k] = ct;
          // Changed here since the two were the same, and there as well: what
          // is there comes down first, whichever is the newer.
          const from = madeOn(markKey(kind, rec, k), lt), lts = from === null ? lt : from;
          // (claimed to be none: whoever says so couldn't read what is there)
          const job = { kind, rec, idx:+k, ts:ct, lts, again:revived || !ct };
          if(ct > lts && ct !== lt) markPulls.push(job);
          else if(lt > ct || from !== null) markPushes.push(job);
        }
        rec[kind + "Ts"] = local;
        cloudMarks[kind][id] = cloud;
      }

      mergedFiles.push(rec);
    }

    // Adopted before the first await below: from here on a file created
    // mid-sync is pushed straight into the array this sync writes back,
    // instead of into one that is about to be replaced.
    setFolders(mergedFolders);
    setFiles(mergedFiles);

    // the merge can leave cycles and orphans behind — see reconcileFolderTree
    reconcileFolderTree();
    textsComing.clear();
    for(const job of pullContent) textsComing.add(job.rec.id);
    // where another device has read on to: not only when all of this is through
    if(mergedFiles.includes(activeFile)) followPlace(true);

    for(const p of purged){ dropCachedContent(p.id); forgetUnsent(p.id); }
    await S.del(...purged.flatMap(p=> bookKeys(p.id, p)));

    // Every transfer is isolated. One book too large for a document, or a
    // blip on a single request, must not take the rest of the sync down
    // with it — least of all the library write below, whose failure is
    // what used to make the entire library invisible on other devices.
    // what a job for a list of marks came back with
    const settleMarks = (job, got)=>{
      cloudMarks[job.kind][job.rec.id][job.idx] = got.ver;
      // there is more here than the cloud really holds: that is sent now
      if(markClock(job.kind, job.rec, job.idx) > got.ver) markPushes.push(job);
    };
    // one for a chapter on the page has to reach the reader too
    const seen = (job)=>{ if(job.took && activeFile && job.rec.id === activeFile.id && chapterShown(job.idx)) openMarksChanged = true; };
    const marksMissing = (job, e)=>{ cloudMarks[job.kind][job.rec.id][job.idx] = 0; fail(e, job.kind+" pull failed", job.rec.id, job.idx); };
    // A book the library claims isn't there, or not all of it. Publishing what
    // the cloud really holds — nothing — is what makes the device holding it
    // upload it again.
    // The same claim may be back straight away: from a client on the old code
    // each time, or once, when another device's list was written over the
    // correction. So it is said again, waiting twice as long every time, and
    // never on every pass, which had two devices rewriting the library at each
    // other. (The fetch still runs every pass: a real re-upload is seen at
    // once.) It is remembered only once the library write carrying it lands: a
    // correction that failed to send had been counted as made, and nothing
    // tried again for five minutes.
    const notThere = (job)=>{
      const id = job.rec.id, seen = unbackedClaims.get(id), said = seen && seen.claim === job.ts ? seen.said : 0;
      if(said && Date.now() - seen.at < Math.min(UNBACKED_RECHECK_MS, 5000 * 2 ** said)) return;
      contradicted.push([id, { claim: job.ts, said: said + 1 }]);
      cloudContentTs[id] = 0;
    };
    for(const job of pullContent){
      const id = job.rec.id;
      const localTs = job.rec.contentTs || 0;
      // they come in with it, or not at all in this pass
      const marks = markPulls.filter(m=> m.rec === job.rec);
      const leave = (held)=> marks.forEach(m=>{ m.held = held; });
      leave(true);
      try{
        const got = await pullContentFromCloud(uid, job.rec, job.ts, localTs, marks);
        textsComing.delete(id);
        if(!got.owed) unbackedClaims.delete(id);
        cloudContentTs[id] = got.ver;
        // changed here while it came down: the next pass has another look
        if(got.superseded) continue;
        if(got.stale){
          // the cloud really holds something no newer than ours: say what
          // it holds, and send ours in this same pass
          if(localTs > got.ver) pushContent.push({ rec: job.rec, ts: localTs });
          leave(false);
          continue;
        }
        // chapterCount is left as the record has it. Recounting here, with
        // no clock moving, made two devices that counted differently (a
        // book uploaded by an older splitter) rewrite the library at each
        // other for good.
        // to the page at once: there may be other books to wait for
        if(got.news && activeFile && activeFile.id === id) refreshMarks();
        for(const m of marks){
          if(m.got) settleMarks(m, m.got); else marksMissing(m, new Error(tr("sync.missing")));
          seen(m);
        }
        if(got.owed){
          if(got.owed.cloudMissing) notThere(job);
          fail(got.owed, "pictures not there", id);
        }
      }catch(e){
        if(e && e.cloudMissing){
          leave(false);
          // if the device holding a body is this one, send it now
          if(localTs > 0){ cloudContentTs[id] = 0; pushContent.push({ rec: job.rec, ts: localTs }); continue; }
          notThere(job);
        }
        fail(e, "content pull failed", id);
      }
    }
    for(const job of pushContent){
      try{
        await pushContentToCloud(uid, job.rec, job.ts, cloudContentTs[job.rec.id] || 0);
        cloudContentTs[job.rec.id] = job.ts;
      }catch(e){
        // deleted while its upload was waiting: nothing went wrong
        if(!files.some(x=> x.id === job.rec.id)) continue;
        fail(e, "content push failed", job.rec.id);
      }
    }
    for(const job of markPulls){
      if(job.held) continue;
      try{ settleMarks(job, await pullMarks(job, uid)); }
      catch(e){
        if(e && e.cloudMissing) marksMissing(job, e);
        else fail(e, job.kind+" pull failed", job.rec.id, job.idx);
      }
      seen(job);
    }
    for(const job of markPushes){
      try{ cloudMarks[job.kind][job.rec.id][job.idx] = await pushMarks(job, uid); }
      catch(e){ if(files.includes(job.rec)) fail(e, job.kind+" push failed", job.rec.id, job.idx); }
      seen(job);
    }

    // ---- this device's deletes, told to the cloud ----
    // Written before the library: a device that reads the library without
    // a book must also be able to read why it is gone, or it takes the
    // absence for a book of its own to upload again.
    const tombIds = Object.keys(pendingTombs.ids), tombFolderIds = Object.keys(pendingTombs.folders);
    if(tombIds.length || tombFolderIds.length){
      const liveIds = new Set(files.map(f=> f.id)), liveFolders = new Set(folders.map(fo=> fo.id));
      const patch = {}, flushed = [];
      for(const id of tombIds){
        const t = pendingTombs.ids[id];
        // edited on another device since it was deleted here: it stays
        if(liveIds.has(id)){ delete pendingTombs.ids[id]; continue; }
        (patch.ids = patch.ids || {})[id] = { ts: Math.max(t.ts, tombTs(delData.ids && delData.ids[id])), at: t.at, v: 2 };
        flushed.push([id, t]);   // the tombstone itself, held across the awaits below
      }
      for(const id of tombFolderIds){
        const t = pendingTombs.folders[id];
        if(liveFolders.has(id)){ delete pendingTombs.folders[id]; continue; }
        (patch.folders = patch.folders || {})[id] = { ts: Math.max(t.ts, tombTs(delData.folders && delData.folders[id])), at: t.at };
      }
      try{
        // merged on the server, entry by entry: two devices deleting at
        // the same time used to each overwrite the other's whole list
        if(patch.ids || patch.folders) await setDoc(delRef, patch, { merge: true });
        for(const id of Object.keys(patch.folders || {})) delete pendingTombs.folders[id];
        for(const [id, t] of flushed){
          t.written = true;
          try{
            await deleteCloudPayloads(uid, id, t);
            if(pendingTombs.ids[id] === t) delete pendingTombs.ids[id];
          }catch(e){ fail(e, "cloud delete failed", id); }   // the tombstone stands; the leftovers go next time
        }
      }catch(e){ fail(e, "tombstone write failed"); }
      await persistTombs();
    }
    // Deletes the cloud hasn't been told about yet — the tombstone write
    // failed, or the delete came while this pass ran — keep their library
    // entries as the cloud has them. Published without them and without
    // the reason, the other device took them for books of its own to
    // upload again, and the two went round in circles.
    for(const c of cloudFiles){
      const t = pendingTombs.ids[c.id];
      if(t && !t.written) ghosts.push(c);
    }
    const keptFolders = cloudFolders.filter(c=> pendingTombs.folders[c.id] && !folders.some(fo=> fo.id === c.id));

    // `files` *is* mergedFiles, so anything created while the transfers
    // ran is already in the payload — but its body has not been uploaded,
    // so a follow-up pass is still owed.
    if(libraryRev !== revAtStart) setSyncQueued(true);

    const localChanged = libraryRev !== revAtStart || librarySig(folders, files) !== localSigBefore;
    // (or only what was noted of unsent marks that have arrived)
    if(localChanged || spent.size) await storeFiles({ "app:folders": folders }).catch(()=>{});

    // The published record advertises what the *cloud* holds, which stays
    // newer than the local copy whenever a pull failed — publishing the
    // local timestamp there would tell every device the cloud had rolled
    // back, and the newer body would be lost.
    // A record that joined mid-sync has no cloud-side entry at all, so it
    // publishes 0 and the next pass sees local > cloud and uploads it.
    // Built from the live arrays, not the merged snapshot: a book deleted
    // while this pass ran must not be published back.
    const liveNow = new Set(files.map(f=> f.id));
    const payloadFiles = files.map(f=> Object.assign({}, f, {
      contentTs: cloudContentTs[f.id] || 0,
      inkTs: cloudMarks.ink[f.id] || {},
      hlTs: cloudMarks.hl[f.id] || {},
    })).concat(ghosts.filter((g, k)=> !liveNow.has(g.id) && ghosts.findIndex(x=> x.id === g.id) === k));
    const payloadFolders = folders.concat(keptFolders);

    // Skip a no-op write. Besides saving quota on the periodic poll, this
    // is what keeps the live listener from ping-ponging: two devices that
    // already agree stop rewriting the document at each other.
    if(publishedSig(payloadFolders, payloadFiles) !== publishedSig(cloudFolders, cloudFiles)){
      if(publishAllowed()){
        publishTimes.push(Date.now());
        setLastPublishedAt(Date.now());
        await setDoc(libRef, { folders: payloadFolders, files: payloadFiles, updatedAt: lastPublishedAt });
        setSeenCloudAt(lastPublishedAt);
        for(const [id, c] of contradicted) unbackedClaims.set(id, { ...c, at: Date.now() });
      } else {
        console.warn("library publish held back: too many in a minute");
        publishHeldBack = true;
      }
    }

    // a restore marker has done its work once a pass has published past it
    if(revivedIds.length && !publishHeldBack){
      for(const id of revivedIds) delete pendingTombs.revive[id];
      await persistTombs();
    }

    // prefs: last-writer-wins by timestamp
    const cloudPrefs = prefsSnap.exists() ? prefsSnap.data() : null;
    // At the same clock both are the same save, but only the cloud's copy
    // may still carry the mark (see prefsMarked): then it is the one to read.
    const cloudNewer = cloudPrefs && ((cloudPrefs.updatedTs||0) > prefsUpdatedTs
      || ((cloudPrefs.updatedTs||0) === prefsUpdatedTs && !prefsMarked && famMarked(cloudPrefs)));
    if(cloudNewer){
      setSortMode(cloudPrefs.sortMode || sortMode);
      setDensity(cloudPrefs.density || density);
      setCustomBg(cloudPrefs.customBg || customBg);
      setCustomText(cloudPrefs.customText || customText);
      setReadLine(Number(cloudPrefs.readLine) || readLine);
      const mergedLines = mergeKeyed(readLineByScreen, lineMap(cloudPrefs.readLineByScreen), true);
      const linesChanged = stableStr(mergedLines) !== stableStr(lineMap(cloudPrefs.readLineByScreen));
      setReadLineByScreen(mergedLines);
      const fam = famOf(cloudPrefs);
      if(fam) setReadFamily(fam);
      // a spacing this screen had and the cloud never set still has to go
      // up, or the next newer save from the other screen drops it
      setPrefsUpdatedTs(linesChanged ? (cloudPrefs.updatedTs||0) + 1 : cloudPrefs.updatedTs);
      setPrefsMarked(true);
      await S.set("app:prefs", prefsRecord());
      if(linesChanged) await setDoc(prefsRef, prefsRecord());
      renderAll();   // the shelf's order and view came with them
      applyReadStyle();
    } else if(!cloudPrefs || (cloudPrefs.updatedTs||0) < prefsUpdatedTs){
      await setDoc(prefsRef, prefsRecord());
    }

    // the reader holds a direct reference to its file; if the merge
    // dropped that record entirely, send the user back to the library
    // rather than leave a book open on a record that no longer exists
    if(activeFile){
      const still = files.find(x=> x.id === activeFile.id);
      if(still) setActiveFile(still);
      else if(!readerScreen.classList.contains("hidden")){
        // being returned to the shelf with no explanation reads as the app
        // throwing you out, so say what happened
        $("backBtn").click();
        toast(tr("sync.bookGone"));
      }
    }

    if(localChanged) renderAll();
    setLastSyncTs(Date.now());
    if(unseenRemote()) outOfStep(); else setReadFrom(startedAt);
    // Only a clean pass resets the backoff. Resetting it before every
    // retry kept a failure that won't clear by itself retrying every five
    // seconds for as long as the app stayed open.
    if(!failures) setSyncRetryDelay(0);
    const why = failures && friendlySyncError(firstFailure);
    setSyncStatus(failures ? "error" : "synced",
      failures ? why ? tr("sync.whyItems", { why, n: failures }) : tr("sync.items", { n: failures }) : null);
    if(failures) scheduleRetry();

    // Marks for a chapter on the page arrived: the reader has to show them.
    // (It would not save its older list over them: see reader/marks.js.)
    if(openMarksChanged) refreshMarks();
    followPlace();
    // bookmarks made on the other device, or taken out there
    if(localChanged && activeFile && readerScreenVisible()) refreshBookmarkUI();
  }catch(e){
    console.warn("sync failed", e);
    outOfStep();
    setSyncStatus("error", friendlySyncError(e));
    scheduleRetry();
  }finally{
    setSyncInFlight(false);
    // Another pass only for something this one didn't cover: a local
    // change made while it ran, a library version it never read, or that the
    // app was away since it began. The focus and visibility events of a single
    // resume used to buy two full passes back to back.
    const unseen = unseenRemote();
    remoteAtsDuringSync.clear();
    if(syncQueued){
      setSyncQueued(false);
      if(libraryRev !== revAtStart || unseen || !inStep()) scheduleSync(600);
    } else if(unseen) scheduleSync(600);
    if(publishHeldBack) scheduleSync(30000);   // the write it skipped, once things calm down
  }
}
