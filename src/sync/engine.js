import { readerScreenVisible } from "../app/screens.js";
import { $ } from "../core/dom.js";
import {
  folders, setFolders, files, setFiles, setSortMode, sortMode, setDensity, density, setCustomBg,
  customBg, setCustomText, customText, setReadLine, readLine, readLineByScreen,
  setReadLineByScreen, setReadFamily, readFamily, FAM_V, famMarked, famOf, prefsMarked,
  setPrefsMarked, setTurnMotion, turnMotion
} from "../core/state.js";
import { S } from "../core/storage.js";
import { settledTitle } from "../core/text.js";
import { refreshOpenChapterMarks } from "../ink/ink.js";
import { reconcileFolderTree } from "../library/folders.js";
import { dropCachedContent } from "../library/search.js";
import { refreshBookmarkUI } from "../reader/bookmarks.js";
import { hlTsMap } from "../reader/highlights.js";
import {
  readerScreen, activeFile, setActiveFile, chapterIdx, fontMap, mergeFontMaps, mergeKeyed, lineMap,
  openBook
} from "../reader/reader.js";
import { applyReadStyle } from "../reader/type.js";
import {
  stableStr, librarySig, publishedSig, publishTimes, publishAllowed, mergeBookmarks, setBookmarks,
  fileContentTs, inkTsMap, tombTs, tombstoned, fileTombstoned
} from "./merge.js";
import {
  pushContentToCloud, pullContentFromCloud, pushHlToCloud, pullHlFromCloud, pushInkToCloud,
  pullInkFromCloud, deleteCloudPayloads
} from "./payloads.js";
import { scheduleSync, scheduleRetry } from "./schedule.js";
import {
  fb, prefsUpdatedTs, setPrefsUpdatedTs, syncInFlight, setSyncInFlight, setSyncQueued, syncQueued,
  syncRetryTimer, setSyncRetryDelay, setLastSyncTs, setLastPublishedAt, lastPublishedAt,
  setSeenCloudAt, seenCloudAt, remoteAtsDuringSync, libraryRev, pendingTombs, persistTombs,
  unbackedClaims, UNBACKED_RECHECK_MS, revivedSent
} from "./state.js";
import { friendlySyncError, setSyncStatus } from "./status.js";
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
  const openFileId = activeFile ? activeFile.id : null;
  let openContentChanged = false;
  let openMarksChanged = false;
  let failures = 0;
  let firstFailure = null;
  const revAtStart = libraryRev;
  let readAt = 0;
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
    const mergedFolders = Array.from(folderMap.values())
      .filter(fo=> !tombstoned(folderTombs[fo.id], fo.updatedTs||0));

    // ---- files ----
    const localById = new Map(files.map(f=>[f.id, f]));
    const cloudById = new Map(cloudFiles.map(f=>[f.id, f]));
    const allIds = new Set([...localById.keys(), ...cloudById.keys()]);

    const pullContent = [], pushContent = [], pullInk = [], pushInk = [], pullHl = [], pushHl = [];
    const cloudContentTs = {};  // id -> newest body timestamp the cloud holds
    const cloudInkTs = {};      // id -> { chapterIdx: newest ink timestamp the cloud holds }
    const cloudHlTs = {};       // the same, for text highlights
    const mergedFiles = [];
    const purged = [];
    const contradicted = [];    // [id, claim] published as "no body" this pass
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

      const localInk = {}, cloudInk = {};
      for(const k of new Set([...Object.keys(lInk), ...Object.keys(cInk)])){
        const lt = lInk[k]||0, ct = cloudSays(lt, cInk[k]||0);
        localInk[k] = lt;
        cloudInk[k] = ct;
        if(ct > lt) pullInk.push({ rec, idx:+k, ts:ct, lts:lt });
        else if(lt > ct) pushInk.push({ rec, idx:+k, ts:lt });
      }
      rec.inkTs = localInk;
      cloudInkTs[id] = cloudInk;

      const localHl = {}, cloudHl = {};
      for(const k of new Set([...Object.keys(lHl), ...Object.keys(cHl)])){
        const lt = lHl[k]||0, ct = cloudSays(lt, cHl[k]||0);
        localHl[k] = lt;
        cloudHl[k] = ct;
        if(ct > lt) pullHl.push({ rec, idx:+k, ts:ct, lts:lt });
        else if(lt > ct) pushHl.push({ rec, idx:+k, ts:lt });
      }
      rec.hlTs = localHl;
      cloudHlTs[id] = cloudHl;

      mergedFiles.push(rec);
    }

    // Adopted before the first await below: from here on a file created
    // mid-sync is pushed straight into the array this sync writes back,
    // instead of into one that is about to be replaced.
    setFolders(mergedFolders);
    setFiles(mergedFiles);

    // the merge can leave cycles and orphans behind — see reconcileFolderTree
    reconcileFolderTree();

    for(const p of purged){
      dropCachedContent(p.id);
      await S.del("file-content:"+p.id);
      await S.del("assets:"+p.id);
      for(const idx of p.ink) await S.del("ink:"+p.id+":"+idx);
      for(const idx of p.hl) await S.del("hl:"+p.id+":"+idx);
    }

    // Every transfer is isolated. One book too large for a document, or a
    // blip on a single request, must not take the rest of the sync down
    // with it — least of all the library write below, whose failure is
    // what used to make the entire library invisible on other devices.
    for(const job of pullContent){
      const id = job.rec.id;
      const localTs = job.rec.contentTs || 0;
      try{
        const got = await pullContentFromCloud(uid, job.rec, localTs);
        unbackedClaims.delete(id);
        if(got.superseded){ cloudContentTs[id] = got.ver != null ? got.ver : job.ts; continue; }
        if(got.stale){
          // the cloud really holds something no newer than ours: say what
          // it holds, and send ours in this same pass
          cloudContentTs[id] = got.ver;
          if(localTs > got.ver) pushContent.push({ rec: job.rec, ts: localTs });
          continue;
        }
        const ts = got.ver != null ? got.ver : job.ts;
        cloudContentTs[id] = ts;
        // a save landing during the write above is the newer of the two
        if(fileContentTs(job.rec) !== localTs) continue;
        job.rec.contentTs = ts;
        // chapterCount is left as the record has it. Recounting here, with
        // no clock moving, made two devices that counted differently (a
        // book uploaded by an older splitter) rewrite the library at each
        // other for good.
        if(id === openFileId) openContentChanged = true;
      }catch(e){
        if(e && e.cloudMissing){
          // if the device holding a body is this one, send it now
          if(localTs > 0){ cloudContentTs[id] = 0; pushContent.push({ rec: job.rec, ts: localTs }); continue; }
          // Otherwise publish what the cloud really holds — nothing —
          // which is what makes the device holding it upload it again.
          // Once per claim, though: a client still on the old code puts
          // the claim straight back, and correcting it on every pass had
          // the two rewriting the library at each other. The fetch above
          // still runs every pass, so a real re-upload is picked up at once.
          const seen = unbackedClaims.get(id);
          if(!(seen && seen.claim === job.ts && Date.now() - seen.at < UNBACKED_RECHECK_MS)){
            // remembered only once the library write carrying it lands: a
            // correction that failed to send had been counted as made, and
            // nothing tried again for five minutes
            contradicted.push([id, job.ts]);
            cloudContentTs[id] = 0;
          }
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
    // a pull for the chapter on screen has to reach the reader too
    const onScreen = (job)=> activeFile && job.rec.id === activeFile.id && job.idx === chapterIdx;
    // what a mark pull found, applied to one kind's clocks; true if stored
    const settleMarkPull = (job, got, cloudTs, pushList, kind)=>{
      const ver = got.ver != null ? got.ver : job.ts;
      if(cloudTs[job.rec.id]) cloudTs[job.rec.id][job.idx] = ver;
      if(got.stale){
        // ours is at least as new as what the cloud really holds: send it
        if(job.lts > got.ver) pushList.push({ rec: job.rec, idx: job.idx, ts: job.lts });
        return false;
      }
      // marked here meanwhile: those are newer, and the next pass sends them
      if(got.superseded || (job.rec[kind + "Ts"][job.idx] || 0) !== job.lts) return false;
      job.rec[kind + "Ts"][job.idx] = ver;
      const field = kind + "Chapters";
      const set = new Set(job.rec[field] || []);
      if(got.n > 0) set.add(job.idx); else set.delete(job.idx);
      job.rec[field] = Array.from(set).sort((a,b)=>a-b);
      return true;
    };
    for(const job of pullInk){
      try{
        const got = await pullInkFromCloud(uid, job.rec, job.idx, job.lts);
        if(settleMarkPull(job, got, cloudInkTs, pushInk, "ink") && onScreen(job)) openMarksChanged = true;
      }catch(e){
        if(e && e.cloudMissing && cloudInkTs[job.rec.id]) cloudInkTs[job.rec.id][job.idx] = 0;
        fail(e, "ink pull failed", job.rec.id, job.idx);
      }
    }
    for(const job of pushInk){
      try{
        await pushInkToCloud(uid, job.rec, job.idx, job.ts);
        if(cloudInkTs[job.rec.id]) cloudInkTs[job.rec.id][job.idx] = job.ts;
      }catch(e){ if(files.includes(job.rec)) fail(e, "ink push failed", job.rec.id, job.idx); }
    }
    for(const job of pullHl){
      try{
        const got = await pullHlFromCloud(uid, job.rec, job.idx, job.lts);
        if(settleMarkPull(job, got, cloudHlTs, pushHl, "hl") && onScreen(job)) openMarksChanged = true;
      }catch(e){
        if(e && e.cloudMissing && cloudHlTs[job.rec.id]) cloudHlTs[job.rec.id][job.idx] = 0;
        fail(e, "highlight pull failed", job.rec.id, job.idx);
      }
    }
    for(const job of pushHl){
      try{
        await pushHlToCloud(uid, job.rec, job.idx, job.ts);
        if(cloudHlTs[job.rec.id]) cloudHlTs[job.rec.id][job.idx] = job.ts;
      }catch(e){ if(files.includes(job.rec)) fail(e, "highlight push failed", job.rec.id, job.idx); }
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
    if(localChanged){
      await S.setJSON("app:folders", folders);
      await S.setJSON("app:files", files);
    }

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
      inkTs: cloudInkTs[f.id] || {},
      hlTs: cloudHlTs[f.id] || {},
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
        for(const [id, claim] of contradicted) unbackedClaims.set(id, { claim, at: Date.now() });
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
      if(["off","normal","slow"].includes(cloudPrefs.turnMotion)) setTurnMotion(cloudPrefs.turnMotion);
      // a spacing this screen had and the cloud never set still has to go
      // up, or the next newer save from the other screen drops it
      setPrefsUpdatedTs(linesChanged ? (cloudPrefs.updatedTs||0) + 1 : cloudPrefs.updatedTs);
      setPrefsMarked(true);
      const prefsDoc = {sortMode, density, customBg, customText, readLine, readLineByScreen, readFamily, famV: FAM_V, turnMotion, updatedTs: prefsUpdatedTs};
      await S.setJSON("app:prefs", prefsDoc);
      if(linesChanged) await setDoc(prefsRef, prefsDoc);
      renderAll();   // the shelf's order and view came with them
      applyReadStyle();
    } else if(!cloudPrefs || (cloudPrefs.updatedTs||0) < prefsUpdatedTs){
      await setDoc(prefsRef, {sortMode, density, customBg, customText, readLine, readLineByScreen, readFamily, famV: FAM_V, turnMotion, updatedTs: prefsUpdatedTs});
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
        toast("이 책이 다른 기기에서 삭제돼서 서재로 돌아왔어요");
      }
    }

    if(localChanged) renderAll();
    setLastSyncTs(Date.now());
    // Only a clean pass resets the backoff. Resetting it before every
    // retry kept a failure that won't clear by itself retrying every five
    // seconds for as long as the app stayed open.
    if(!failures) setSyncRetryDelay(0);
    setSyncStatus(failures ? "error" : "synced",
      failures ? (friendlySyncError(firstFailure) || (failures+"개 항목 실패")) + " (" + failures + "개)" : null);
    if(failures) scheduleRetry();

    // Marks for the chapter on screen arrived: the reader has to show
    // them, and — more to the point — hold them, since its next stroke or
    // highlight saves the chapter's whole list and saving the stale one
    // erased what had just come in.
    if(openMarksChanged && activeFile && activeFile.id === openFileId) refreshOpenChapterMarks();
    // bookmarks made on the other device, or taken out there
    if(localChanged && activeFile && readerScreenVisible()) refreshBookmarkUI();

    // don't yank the page out from under someone mid-paragraph: offer the
    // refresh instead of forcing it
    if(openContentChanged && !readerScreen.classList.contains("hidden")){
      toast("이 책이 다른 기기에서 수정됐어요", "새로고침", ()=> openBook(openFileId));
    }
  }catch(e){
    console.warn("sync failed", e);
    setSyncStatus("error", friendlySyncError(e));
    scheduleRetry();
  }finally{
    setSyncInFlight(false);
    // Another pass only for something this one didn't cover: a local
    // change made while it ran, or a library version it never read. The
    // focus and visibility events of a single resume used to buy two full
    // passes back to back.
    const unseenRemote = [...remoteAtsDuringSync].some(at=> at !== readAt && at !== seenCloudAt && at !== lastPublishedAt);
    remoteAtsDuringSync.clear();
    if(syncQueued){
      setSyncQueued(false);
      if(libraryRev !== revAtStart || unseenRemote) scheduleSync(600);
    } else if(unseenRemote) scheduleSync(600);
    if(publishHeldBack) scheduleSync(30000);   // the write it skipped, once things calm down
  }
}
