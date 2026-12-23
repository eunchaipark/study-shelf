import { files, persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { holdMarks, markClock, markKey } from "../reader/marks.js";
import { writeChunked, cloudMissing, readChunked, deleteChunked } from "./chunks.js";
import { syncNow } from "./engine.js";
import { encodeStrokes, decodeStrokes } from "./ink-wire.js";
import { fileContentTs } from "./merge.js";
import { fb } from "./state.js";
import { toast } from "../ui/toast.js";

/* ---- per-file payload transfer -------------------------------------- */
// the version written on what the cloud holds, if it says
const docVersion = (got)=> typeof got.meta.updatedAt === "number" ? got.meta.updatedAt : null;
// A book's pictures, summed up: names, sizes and the tail of each data
// URL, hashed. Enough to tell whether they need sending again.
function assetsSig(assets){
  const keys = assets ? Object.keys(assets).sort() : [];
  if(!keys.length) return "";
  const s = keys.map(k=> k + ":" + String(assets[k]).length + ":" + String(assets[k]).slice(-24)).join("|");
  let h = 0x811c9dc5;
  for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + "." + keys.length;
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
  if(text == null) throw new Error("이 기기에 본문 없음");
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
  ink: { to: encodeStrokes, from: decodeStrokes, none: "클라우드에 필기 없음" },
  hl: { to: (list)=> JSON.stringify(list || []), from: (raw)=> raw, none: "클라우드에 하이라이트 없음" },
};
export async function pushMarks({ kind, rec, idx, ts }, uid){
  const list = await S.read(markKey(kind, rec, idx), []);
  await writeChunked(uid, kind, rec.id+"_"+idx, PACK[kind].to(list), { updatedAt: ts });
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
  return { ver: ver != null ? ver : ts, list: PACK[kind].from(raw) };
}
/* Puts in place what came down for a book: a text, lists of marks (marks: the
   jobs they were fetched for, with { ver, list }), all of it or none. false if
   any of that was changed here meanwhile, or the book deleted: what is here is
   the newer then. The clocks move first, in the same moment as it is asked:
   whoever reads or changes one of these from here on waits for what is being
   written, and builds on it. */
async function putInPlace(f, marks, text){
  if(!files.includes(f) || (text && fileContentTs(f) !== text.lts) || marks.some(m=> markClock(m.kind, f, m.idx) !== m.lts)) return false;
  const putBack = holdMarks(f, marks.map(m=> ({ ...m, at: m.ver })));
  if(text) f.contentTs = text.ver;
  try{ await S.putAll({ ...(text && text.vals), ...Object.fromEntries(marks.map(m=> [markKey(m.kind, f, m.idx), m.list])) }); }
  catch(e){
    putBack();
    if(text && f.contentTs === text.ver) f.contentTs = text.lts;
    throw e;
  }
  return true;
}
// { ver } once stored; { ver, stale } when ours are as new; { ver, superseded }
// when the chapter was marked here, or the book deleted, while it came down.
export async function pullMarks(job, uid){
  const got = await fetchMarks(job, uid);
  if(got.stale || await putInPlace(job.rec, [{ ...job, ...got }])) return got;
  return { ver: got.ver, superseded: true };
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
   newer than ours, or { ver, superseded } when the book was edited, marked or
   deleted here while the download ran. Nothing is written in either case. */
export async function pullContentFromCloud(uid, f, claim, localTs, marks){
  const got = await readChunked(uid, "content", f.id);
  if(!got || got.text == null) throw cloudMissing("클라우드에 본문 없음");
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
      owed = e instanceof SyntaxError ? cloudMissing("사진 조각이 맞지 않음") : e;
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
  if(!(await putInPlace(f, marks.filter(m=> m.got && !m.got.stale).map(m=> ({ ...m, ...m.got })), news ? { ver: now, lts: localTs, vals } : null))) return { ver: said, superseded: true };
  if(sig !== null && ver != null && !owed) cloudAssetsSig.set(f.id, { sig, ver });
  return { ver: said, news, owed };
}
// A book on the shelf whose text isn't on this device. Whatever its clock
// said, it now says "nothing here", so the next sync fetches the body.
// Only on a definite "not stored" — a failed read could hide a body with
// unsynced edits, and resetting the clock would let the cloud overwrite it.
export async function bodyMissing(f){
  const signedIn = !!(fb && fb.currentUser);
  toast(signedIn ? "아직 내려받지 못한 책이에요 · 동기화를 기다려주세요" : "이 책의 본문을 찾을 수 없어요");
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
