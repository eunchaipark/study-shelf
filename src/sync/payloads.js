import { files, persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { hlTsMap } from "../reader/highlights.js";
import { writeChunked, cloudMissing, readChunked, deleteChunked } from "./chunks.js";
import { syncNow } from "./engine.js";
import { encodeStrokes, decodeStrokes } from "./ink-wire.js";
import { fileContentTs, inkTsMap } from "./merge.js";
import { fb } from "./state.js";
import { toast } from "../ui/toast.js";

/* ---- per-file payload transfer -------------------------------------- */
// A book's pictures, summed up: names, sizes and the tail of each data
// URL, hashed. Enough to tell whether they need sending again.
export function assetsSig(assets){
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
export function knownCloudSig(id, cloudVer){
  const k = cloudAssetsSig.get(id);
  return k && k.ver === cloudVer ? k.sig : null;
}
// The body is labelled with the version the sync decided to send (ts),
// not whatever the record says by the time the write happens: an edit
// saved mid-upload would otherwise stamp its new version on the old text.
export async function pushContentToCloud(uid, f, ts, cloudVer){
  const text = await S.getText("file-content:"+f.id);
  // returning quietly here counted as an upload, and the cloud then
  // advertised a body it was never sent
  if(text == null) throw new Error("이 기기에 본문 없음");
  // Images live in their own IndexedDB entry. They go up only when they
  // changed: fixing one typo used to send every picture in the book again,
  // and the other device then downloaded them all over again. They go
  // first, so a body that names them never arrives ahead of them.
  const assets = await S.getJSON("assets:"+f.id, null);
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
// The library record only *claims* a version; the content document says
// which one it really holds. Going by the claim is how a missing body
// looked present, and how an older body could arrive wearing a newer
// version's timestamp. Returns { ver, text } — the version actually
// received — or { ver, stale } when what the cloud really has is no
// newer than ours, or { ver, superseded } when the book was edited or
// deleted here while the download ran. Nothing is written in either case.
export async function pullContentFromCloud(uid, f, localTs){
  const got = await readChunked(uid, "content", f.id);
  if(!got || got.text == null) throw cloudMissing("클라우드에 본문 없음");
  const ver = typeof got.meta.updatedAt === "number" ? got.meta.updatedAt : null;
  if(ver != null && ver <= localTs) return { ver, stale: true };
  // Pictures only when the body says they differ from ours. A body from
  // before signatures, or from a device that had none to describe, says
  // nothing, and they are read as they always were. Pictures here are
  // never deleted on another device's word: one that lacks them may
  // simply never have received them.
  const sig = typeof got.meta.assetsSig === "string" && got.meta.assetsSig ? got.meta.assetsSig : null;
  let assets;   // undefined: keep ours · object: take these
  if(sig === null || sig !== assetsSig(await S.getJSON("assets:"+f.id, null))){
    // a file may legitimately have no images, so a missing assets doc
    // is not a failure
    const gotAssets = await readChunked(uid, "assets", f.id);
    if(gotAssets && gotAssets.text != null){ try{ assets = JSON.parse(gotAssets.text); }catch(e){} }
  }
  // checked after the network, right before writing: a save made here in
  // the meantime is newer than what arrived, and a deleted book stays so
  if(!files.includes(f) || fileContentTs(f) !== localTs) return { ver, superseded: true };
  await S.put("file-content:"+f.id, got.text);
  if(assets && typeof assets === "object" && Object.keys(assets).length) await S.put("assets:"+f.id, assets);
  if(sig !== null && ver != null) cloudAssetsSig.set(f.id, { sig, ver });
  return { ver, text: got.text };
}
export async function pushHlToCloud(uid, f, idx, ts){
  const hl = await S.getJSON("hl:"+f.id+":"+idx, []);
  await writeChunked(uid, "hl", f.id+"_"+idx, JSON.stringify(hl || []), { updatedAt: ts });
}
// The mark pulls answer the way the body pull does: the version a
// chapter's marks really are is the one written on their document, not
// the library's claim. Labelled with the claim, marks uploaded just
// before a failed library write arrived wearing an older version than
// their own — both devices then showed equal clocks over different marks,
// and nothing ever moved again. { ver, n } once stored; { ver, stale }
// when ours are as new; { ver, superseded } when the chapter was marked
// here (or the book deleted) while the download ran.
export function docVersion(got){ return typeof got.meta.updatedAt === "number" ? got.meta.updatedAt : null; }
export async function pullHlFromCloud(uid, f, idx, localTs){
  const got = await readChunked(uid, "hl", f.id+"_"+idx);
  if(!got || got.text == null) throw cloudMissing("클라우드에 하이라이트 없음");
  const ver = docVersion(got);
  if(ver != null && ver <= localTs) return { ver, stale: true };
  let list = [];
  try{ list = JSON.parse(got.text) || []; }catch(e){ list = []; }
  if(!files.includes(f) || (hlTsMap(f)[idx] || 0) !== localTs) return { ver, superseded: true };
  await S.put("hl:"+f.id+":"+idx, list);
  return { ver, n: list.length };
}
export async function pushInkToCloud(uid, f, idx, ts){
  const strokes = await S.getJSON("ink:"+f.id+":"+idx, []);
  await writeChunked(uid, "ink", f.id+"_"+idx, encodeStrokes(strokes), { updatedAt: ts });
}
export async function pullInkFromCloud(uid, f, idx, localTs){
  const got = await readChunked(uid, "ink", f.id+"_"+idx);
  if(!got || got.text == null) throw cloudMissing("클라우드에 필기 없음");
  const ver = docVersion(got);
  if(ver != null && ver <= localTs) return { ver, stale: true };
  const strokes = decodeStrokes(got.text);
  if(!files.includes(f) || (inkTsMap(f)[idx] || 0) !== localTs) return { ver, superseded: true };
  await S.put("ink:"+f.id+":"+idx, strokes);
  return { ver, n: strokes.length };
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
