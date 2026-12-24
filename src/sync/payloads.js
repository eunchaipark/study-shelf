import { later } from "../core/clock.js";
import { files, persistFiles, storeFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { tr } from "../lang/index.js";
import { holdMarks, markClock, markKey, readMarks } from "../reader/marks.js";
import { writeChunked, replaceChunked, cloudMissing, readChunked, deleteChunked, hashOf } from "./chunks.js";
import { syncNow } from "./engine.js";
import { encodeStrokes, decodeStrokes } from "./ink-wire.js";
import { mergeMarks } from "./merge-marks.js";
import { fileContentTs } from "./merge.js";
import { fb } from "./state.js";
import { arrived, goneInto, heldInCommon, leaving, madeOn, signed, spent } from "./unsent.js";
import { toast } from "../ui/toast.js";

/* ---- per-file payload transfer -------------------------------------- */
// the version written on what the cloud holds, if it says
const docVersion = (got)=> typeof got.meta.updatedAt === "number" ? got.meta.updatedAt : null;
// A book's pictures, summed up: names, sizes and the tail of each data
// URL, hashed. Enough to tell whether they need sending again.
function assetsSig(assets){
  const keys = assets ? Object.keys(assets).sort() : [];
  if(!keys.length) return "";
  return hashOf(keys.map(k=> k + ":" + String(assets[k]).length + ":" + String(assets[k]).slice(-24)).join("|")) + "." + keys.length;
}
// id -> { sig, ver }: the pictures the cloud held alongside body version
// ver, as last seen here. Trusted only while the cloud's body is still
// that version — another device replacing the pictures moves the body on.
export const cloudAssetsSig = new Map();
function knownCloudSig(id, cloudVer){
  const k = cloudAssetsSig.get(id);
  return k && k.ver === cloudVer ? k.sig : null;
}
// The body is labelled with the version the sync decided to send (ts),
// not whatever the record says by the time the write happens: an edit
// saved mid-upload would otherwise stamp its new version on the old text.
export async function pushContentToCloud(uid, f, ts, cloudVer){
  const text = await S.get("file-content:"+f.id);
  // returning quietly here counted as an upload, and the cloud then
  // advertised a body it was never sent
  if(text == null) throw new Error(tr("sync.noTextHere"));
  // Images live in their own IndexedDB entry. They go up only when they
  // changed: fixing one typo used to send every picture in the book again,
  // and the other device then downloaded them all over again. They go
  // first, so a body that names them never arrives ahead of them.
  const assets = await S.read("assets:"+f.id);
  const sig = assetsSig(assets);
  const known = knownCloudSig(f.id, cloudVer);
  const meta = { updatedAt: ts };
  if(sig){
    if(known !== sig) await writeChunked(uid, "assets", f.id, JSON.stringify(assets), { updatedAt: ts, sig });
    meta.assetsSig = sig;
  } else if(known !== null){
    // No pictures here — which may only mean they never reached this
    // device. Whatever the cloud holds stays, and the body says so.
    // Claiming "none" made every other device delete its own copy, the
    // only one there was.
    meta.assetsSig = known;
  }
  await writeChunked(uid, "content", f.id, text, meta);
  if(meta.assetsSig !== undefined) cloudAssetsSig.set(f.id, { sig: meta.assetsSig, ver: ts });
}
/* ---- a chapter's marks: handwriting ("ink") and highlights ("hl") ---- */
const PACK = {
  ink: { to: encodeStrokes, from: decodeStrokes, none: tr("sync.noInk") },
  hl: { to: (list)=> JSON.stringify(list || []), from: (raw)=> raw, none: tr("sync.noHighlights") },
};
/* A job is one chapter's list: { kind, rec, idx }, with ts, the version the
   library claims the cloud has of it, and lts, the last one this device had
   in common with it, or the one that is here.

   Sends the list that is here, under the clock it has, in place of the version
   it was made on. If the cloud has another one by now, that is fetched and the
   two are put together first (job.took: something came in with it). Answers
   with the version the cloud has then. */
const TRIES = 5;
export async function pushMarks(job, uid){
  const { kind, rec, idx } = job, key = markKey(kind, rec, idx);
  let unreadable = null;
  for(let i = 0; i < TRIES && files.includes(rec); i++){
    const { list, at } = await readMarks(kind, rec, idx), from = madeOn(key, at), known = from === null ? at : from, now = ()=> markClock(kind, rec, idx);
    const { sent } = from === null ? {} : await heldInCommon(key, from, at);
    let there = 0;
    const newer = await replaceChunked(uid, kind, rec.id+"_"+idx, PACK[kind].to(list), async (d)=>{
      let by = null;
      if(d){
        there = typeof d.updatedAt === "number" ? d.updatedAt : job.ts;
        // the very list that this device sent under that number? (two devices
        // can give the same one to different lists)
        const mine = goneInto(d.by) === there, here = there === at && (mine || from === null), before = !!sent && mine && there === sent.at;
        if(here && !job.again) return "there";
        if(!here && !before && there > known && there !== unreadable) return "newer";
        if(before) arrived(key, there, sent.list, now());
        if(there >= known && there !== unreadable) by = d.by;
      }
      if(leaving(key, at, list, now())) await storeFiles({}).catch(()=>{});
      return { updatedAt: at, by: signed(by, at) };
    }) === "newer";
    if(!newer){
      arrived(key, at, list, now());
      return at;
    }
    let got;
    try{ got = await fetchMarks({ ...job, lts: known }, uid); }
    catch(e){
      if(!e.cloudMissing) throw e;
      unreadable = there;       // nobody can make anything of it: ours goes there
      continue;
    }
    if(got.stale) continue;
    const put = await putInPlace(rec, [{ ...job, ...got }]);
    if(put && put.length) job.took = true;
    if(now() === got.ver) return got.ver;
  }
  throw new Error(tr("sync.racing"));
}
// The version a chapter's marks really are is the one written on their
// document, not the library's claim. Labelled with the claim, marks uploaded
// just before a failed library write arrived wearing an older version than
// their own — both devices then showed equal clocks over different marks,
// and nothing ever moved again. A list that can't be made out counts as
// missing, and is sent again by the device that has it: taken for an empty
// one, the next mark made here would have been the only one everywhere.
async function fetchMarks({ kind, rec, idx, ts, lts }, uid){
  const got = await readChunked(uid, kind, rec.id+"_"+idx);
  if(!got || got.text == null) throw cloudMissing(PACK[kind].none);
  const ver = docVersion(got);
  if(ver != null && ver <= lts) return { ver, stale: true };
  let raw = null;
  try{ raw = JSON.parse(got.text); }catch(e){}
  if(!Array.isArray(raw)) throw cloudMissing(PACK[kind].none);
  return { ver: ver != null ? ver : ts, list: PACK[kind].from(raw), by: got.meta.by };
}
/* What a list that came down for a chapter comes to with the one that is here:
   itself, if nothing was changed here that the cloud hasn't had, or the two
   put together, which is a version of its own and has to go up. null if there
   is nothing new in it. here: the clock this holds for. */
async function broughtTogether(f, { kind, idx, ver, list: theirs, by }){
  const { list, at } = await readMarks(kind, f, idx), key = markKey(kind, f, idx), from = madeOn(key, at);
  if(ver <= (from === null ? at : from)) return null;
  const had = goneInto(by);        // ours may have got there without this device hearing of it
  let next = theirs;
  if(from !== null && had !== at){
    const { was, sent } = await heldInCommon(key, from, at);
    next = sent && sent.at === had ? mergeMarks(kind, sent.list, null, list, theirs)
      : mergeMarks(kind, was && was.list, had <= from ? null : sent && sent.list, list, theirs);
  }
  // Under its own number only where that is a new one here: whoever holds a
  // list goes by it, and two can't be told apart under the same.
  const asItIs = next === theirs && (ver > at || had === at);
  return { kind, idx, here: at, ...(asItIs ? { list: theirs, at: ver } : { list: next, at: later(Math.max(at, ver)), ver, theirs }) };
}
/* Puts in place what came down for a book: a text, lists of marks (marks: the
   jobs they were fetched for, with { ver, list }), all of it or none. Answers
   with the lists that are other ones now; or null if the text was changed here
   meanwhile, or the book deleted: what is here is the newer then. The clocks
   move first, in the same moment as it is asked: whoever reads or changes one
   of these from here on waits for what is being written, and builds on it. */
async function putInPlace(f, marks, text){
  for(;;){
    const lists = (await Promise.all(marks.map(m=> broughtTogether(f, m)))).filter(Boolean);
    if(!files.includes(f) || (text && fileContentTs(f) !== text.lts)) return null;
    if(lists.some(m=> markClock(m.kind, f, m.idx) !== m.here)) continue;       // marked here meanwhile: with that, then
    if(!lists.length && !text) return lists;
    const putBack = holdMarks(f, lists);
    if(text) f.contentTs = text.ver;
    const vals = { ...(text && text.vals), ...Object.fromEntries(lists.map(m=> [markKey(m.kind, f, m.idx), m.list])) };
    // a list of our own making is stored with its clock, and with what it was
    // made from; one that takes the place of such a list, without that
    try{ await (spent.size || lists.some(m=> m.theirs) ? storeFiles(vals) : S.putAll(vals)); }
    catch(e){
      putBack();
      if(text && f.contentTs === text.ver) f.contentTs = text.lts;
      throw e;
    }
    return lists;
  }
}
// { ver } once it is in place; { ver, stale } when ours are as new.
export async function pullMarks(job, uid){
  const got = await fetchMarks(job, uid), put = !got.stale && await putInPlace(job.rec, [{ ...job, ...got }]);
  if(put && put.length) job.took = true;
  return got;
}
// a few at a time
async function each(list, fn){
  const left = list.slice(), next = async ()=>{ while(left.length) await fn(left.shift()); };
  await Promise.all([1, 2, 3, 4].map(next));
}
/* A book's text, and with it every list of marks that is newer in the cloud
   (marks: their jobs). Marks are filed under the chapters of a text: with the
   new one here and its marks still on their way, one made in between was
   filed over them, and they were gone everywhere.
   The library record only *claims* a version; the content document says
   which one it really holds. Going by the claim is how a missing body
   looked present, and how an older body could arrive wearing a newer
   version's timestamp. Answers { ver, news, owed }, the version actually
   received, whether its text was new here and what kept its pictures from
   coming along, and each job with its own answer (got; null if there is
   nothing to be had) — or { ver, stale } when what the cloud really has is no
   newer than ours, or { ver, superseded } when the book was edited or deleted
   here while the download ran. Nothing is written in either case. */
export async function pullContentFromCloud(uid, f, claim, localTs, marks){
  const got = await readChunked(uid, "content", f.id);
  if(!got || got.text == null) throw cloudMissing(tr("sync.noText"));
  const ver = docVersion(got);
  if(ver != null && ver <= localTs) return { ver, stale: true };
  // Pictures only when the body says they differ from ours. A body from
  // before signatures, or from a device that had none to describe, says
  // nothing, and they are read as they always were. Pictures here are
  // never deleted on another device's word: one that lacks them may
  // simply never have received them.
  const sig = typeof got.meta.assetsSig === "string" && got.meta.assetsSig ? got.meta.assetsSig : null;
  const vals = { ["file-content:"+f.id]: got.text };
  let owed = null;
  if(sig === null || sig !== assetsSig(await S.read("assets:"+f.id))){
    try{
      // a file may legitimately have no images, so a missing assets doc
      // is not a failure
      const pics = await readChunked(uid, "assets", f.id), all = pics && pics.text != null && JSON.parse(pics.text);
      if(all && typeof all === "object" && Object.keys(all).length) vals["assets:"+f.id] = all;
    }catch(e){
      owed = e instanceof SyntaxError ? cloudMissing(tr("sync.badPictures")) : e;
      if(!owed.cloudMissing && !owed.halfWay) throw e;
      // sent by a device that had none, it doesn't promise any
      if(sig === null && owed.cloudMissing) owed = null;
    }
  }
  await each(marks, async (m)=>{
    try{ m.got = await fetchMarks(m, uid); }
    catch(e){ if(!e.cloudMissing) throw e; m.got = null; }
  });
  // Half of them up there, or in pieces that don't fit: the book can be read
  // without, but this isn't the whole of that version yet. Its clock says so,
  // and it is asked for again.
  const said = ver != null ? ver : claim, now = said - (owed ? 1 : 0), news = now !== localTs;
  const put = await putInPlace(f, marks.filter(m=> m.got && !m.got.stale).map(m=> ({ ...m, ...m.got })), news ? { ver: now, lts: localTs, vals } : null);
  if(!put) return { ver: said, superseded: true };
  for(const m of marks) m.took = put.some(x=> x.kind === m.kind && x.idx === m.idx);
  if(sig !== null && ver != null && !owed) cloudAssetsSig.set(f.id, { sig, ver });
  return { ver: said, news, owed };
}
// A book on the shelf whose text isn't on this device. Whatever its clock
// said, it now says "nothing here", so the next sync fetches the body.
// Only on a definite "not stored" — a failed read could hide a body with
// unsynced edits, and resetting the clock would let the cloud overwrite it.
export async function bodyMissing(f){
  const signedIn = !!(fb && fb.currentUser);
  toast(signedIn ? tr("book.notYet") : tr("book.noTextHere"));
  if(fileContentTs(f) !== 0 && (await S.has("file-content:"+f.id)) === false){
    f.contentTs = 0;
    await persistFiles();
  }
  if(signedIn) syncNow();
}
// The book's documents go after its tombstone is in place: by then no
// device will try to fetch them, so a delete that stops half-way leaves
// only unread leftovers rather than a book that can't be opened.
export async function deleteCloudPayloads(uid, id, tomb){
  await deleteChunked(uid, "content", id);
  await deleteChunked(uid, "assets", id);
  for(const idx of (tomb.ink || [])) await deleteChunked(uid, "ink", id+"_"+idx);
  for(const idx of (tomb.hl || [])) await deleteChunked(uid, "hl", id+"_"+idx);
}
