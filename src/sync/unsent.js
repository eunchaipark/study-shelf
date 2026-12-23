/* ---------------- marks the cloud hasn't had yet ----------------
   A chapter's marks are one list, and the cloud holds one version of it.
   Where two devices have each changed theirs, a mark that is in one and not in
   the other is either new or was taken out, and only the list as it was when
   they last agreed can tell which. So the first change made to a list that is
   as the cloud has it keeps that list as well ("was:"), and what it was made
   on is noted here for as long as it hasn't been sent:

     key of the list -> [from, to, left]    made on version `from`, `to` by now

   A note counts only while `to` is the clock of the list: one that came from
   elsewhere since is not this device's change. Without a note a list is as
   the cloud last had it.

   A version that was on its way up as the app was closed, or the connection
   broke, may have arrived or not: `left` is the last one that was sent off.
   Changed after that, it is kept too ("sent:"): what the cloud has of it is
   this device's own, not something new. Whether it has arrived is written on
   what is there now, whoever sent that: the last version of each device's that
   went into it (by, see goneInto).

   The notes, the lists they speak of and the shelf's record are written
   together (see storeFiles). */
import { local } from "../core/local.js";
import { inHand, S } from "../core/storage.js";
import { genId } from "../core/text.js";

export let unsent = {};
export const setUnsent = (v)=>{ unsent = v && typeof v === "object" && !Array.isArray(v) ? v : {}; };
export const spent = new Set();       // kept lists that nobody asks for any more, to go with the next write

const WAS = "was:", SENT = "sent:";
export const keptKeys = (key)=> [WAS + key, SENT + key];

// The version a list with unsent changes was made on; null if it has none.
export function madeOn(key, at){
  const e = unsent[key];
  return Array.isArray(e) && e[1] === at ? e[0] : null;
}
// Notes something else of a list, and keeps, or lets go of, what belongs to
// it. Answers with the way back.
function note(key, entry, lists){
  const had = unsent[key], held = Object.keys(lists).map(p=> [p + key, inHand.get(p + key), spent.has(p + key)]);
  if(entry) unsent[key] = entry; else delete unsent[key];
  for(const p of Object.keys(lists)){
    if(lists[p]){ inHand.set(p + key, lists[p]); spent.delete(p + key); }
    else { inHand.delete(p + key); spent.add(p + key); }
  }
  return ()=>{
    if(had) unsent[key] = had; else delete unsent[key];
    for(const [k, list, gone] of held){
      if(list) inHand.set(k, list); else inHand.delete(k);
      if(gone) spent.add(k); else spent.delete(k);
    }
  };
}
// Changed here: `list`, as it was under the clock `was`, is version `at` now.
export function changedHere(key, was, list, at){
  if(!local.get("libraryOwner")) return ()=>{};      // there is no cloud to be different from (see claimLibraryFor)
  if(madeOn(key, was) === null) return note(key, [was, at, 0], { [WAS]: { at: was, list } });
  const [from, , left] = unsent[key];
  return note(key, [from, at, left], left === was ? { [SENT]: { at: was, list } } : {});
}
// Put together with version `ver` of the cloud, which is `list`.
export function joinedWith(key, ver, list, at){
  return note(key, [ver, at, 0], { [WAS]: { at: ver, list }, [SENT]: null });
}
// As the cloud has it, or as if it were.
export function nothingUnsent(key){
  return unsent[key] ? note(key, null, { [WAS]: null, [SENT]: null }) : ()=>{};
}
// Version `at`, which was `list`, is about to be sent off; `now` is what it
// has been changed to since. Answers whether there is anything to store first.
export function leaving(key, at, list, now){
  const from = madeOn(key, now);
  if(from === null) return false;
  note(key, [from, now, at], now === at ? {} : { [SENT]: { at, list } });
  return true;
}
// Version `at`, which was `list`, is in the cloud. It may have been changed
// again since: that is made on this one, then.
export function arrived(key, at, list, now){
  if(madeOn(key, now) === null) return;
  if(now === at) nothingUnsent(key);
  else note(key, [at, now, 0], { [WAS]: { at, list }, [SENT]: null });
}
// What the cloud can hold of a list with unsent changes without anybody else
// having had a hand in it: { was, sent }, each { at, list } or null.
export async function heldInCommon(key, from, at){
  const [was, sent] = await Promise.all(keptKeys(key).map(k=> S.read(k)));
  return {
    was: was && was.at === from && Array.isArray(was.list) ? was : null,
    sent: sent && sent.at > from && sent.at < at && Array.isArray(sent.list) ? sent : null,
  };
}
/* { device: version }: whose changes a version in the cloud is made of. Every
   new one is made on the one before it, and takes over what that says. */
let me = "";
const thisDevice = ()=>{
  if(!me){ me = local.get("deviceId") || genId(); local.set("deviceId", me); }
  return me;
};
const DEVICES = 20;         // the latest: one that keeps nothing is another device every time
export const signed = (by, at)=> Object.fromEntries([[thisDevice(), at], ...Object.entries(by || {}).filter(([d])=> d !== thisDevice()).sort((a, b)=> b[1] - a[1])].slice(0, DEVICES));
// the last version made here that has gone into it; undefined if it doesn't say
export const goneInto = (by)=> by && typeof by === "object" ? by[thisDevice()] : undefined;
// A book is gone, or (without one) the library is somebody else's now.
export function forgetUnsent(id){
  for(const key of Object.keys(unsent)) if(id === undefined || key.split(":")[1] === id) nothingUnsent(key);
}
