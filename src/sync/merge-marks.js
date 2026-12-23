/* ---------------- two devices' marks in one chapter ----------------
   Both have changed the chapter's list since they last agreed. What either
   has put in stays, what either has taken out is gone, and a highlight
   rewritten on one side is as it was rewritten there: on both, as it was
   last. Taken out on one side and rewritten on the other, it stays. */
import { encodeStrokes } from "./ink-wire.js";
import { stableStr } from "./merge.js";

const same = (a, b)=> stableStr(a) === stableStr(b);
const byPlace = (a, b)=> a.block - b.block || a.start - b.start;

/* A stroke has no name of its own: it is known by what was drawn. Those from
   before strokes were pinned to their paragraph have been pinned since by
   whichever device opened the chapter first, each to where it saw them. Only
   how they run from side to side is still the same then. */
const drawn = (s)=> encodeStrokes([s]);
const across = (s)=> JSON.stringify([s.tool, s.color, s.width, (s.points || []).map(p=> Math.round(p[0]*1e4)/1e4)]);

// { name: mark }, in their order. The same one twice has two names.
function named(list, nameOf){
  const out = new Map(), times = new Map();
  for(const m of list){
    const name = nameOf(m), n = times.get(name) || 0;
    times.set(name, n + 1);
    out.set(n ? name + "#" + n : name, m);
  }
  return out;
}

/* was:  the list as both had it, null if that isn't known any more
   sent: a version of ours the cloud may have had since, or null
   Answers with a new list, or with theirs itself where ours adds nothing to
   it. Neither list is changed. */
export function mergeMarks(kind, was, sent, ours, theirs){
  const ink = kind === "ink", whole = (l)=> l && l.filter(m=> m && typeof m === "object");
  const lists = [was, sent, ours, theirs].map(whole);
  let nameOf = (h)=> h.id || stableStr(h);
  if(ink){
    const loose = new Set(lists.flatMap(l=> l || []).filter(s=> s.block == null).map(across));
    nameOf = (s)=>{ const a = loose.size && across(s); return a && loose.has(a) ? a : drawn(s); };
  }
  const [before, between, mine, up] = lists.map(l=> l && named(l, nameOf));
  const asIn = (list, name, m)=> list.has(name) && (ink || same(list.get(name), m));
  // as we had it once: whoever changed it, or took it out, did so after that
  const known = (name, m)=> [before, between].some(l=> l && asIn(l, name, m));
  // as we have had it all along
  const settled = (name, m)=> !!before && asIn(before, name, m) && (!between || asIn(between, name, m));
  const pick = (name, o, t)=>{
    if(ink) return t.block == null && o.block != null ? o : t;
    if(same(o, t)) return t;
    if(known(name, t)) return o;
    if(settled(name, o)) return t;
    return (o.ts || 0) > (t.ts || 0) || ((o.ts || 0) === (t.ts || 0) && stableStr(o) > stableStr(t)) ? o : t;
  };

  // theirs, without what was taken out here
  const kept = [...up].filter(([name, t])=> mine.has(name) || !known(name, t)).map(([name, t])=> mine.has(name) ? [name, pick(name, mine.get(name), t)] : [name, t]);
  // ours that they don't have, without what was taken out there; and the same
  // words marked the same way on both only once
  const look = (h)=> stableStr({ ...h, id: "", ts: 0 }), theirOwn = new Set(ink ? [] : kept.filter(([name])=> !mine.has(name)).map(([, t])=> look(t)));
  const isNew = (name, o)=> !up.has(name) && !settled(name, o) && !(theirOwn.size && theirOwn.has(look(o)));
  const added = [...mine].filter(([name, o])=> isNew(name, o));
  if(!added.length && kept.length === theirs.length && kept.every(([, m], i)=> m === theirs[i])) return theirs;
  if(!ink) return [...kept, ...added].map(([, m])=> m).sort(byPlace);

  // An eraser takes off what is under it by then, so the order counts: each of
  // ours stays behind the stroke it was behind. Theirs that we hadn't seen
  // come after our last eraser there, and what we wrote then on top of them.
  const behind = new Map(), out = [];
  let at = "", rest = [];
  for(const [name, o] of mine){
    if(up.has(name)) at = name;
    else if(isNew(name, o)) behind.set(at, (behind.get(at) || []).concat(o));
  }
  const follow = (name)=>{
    const l = behind.get(name) || [], n = l.reduce((k, s, i)=> s.tool === "eraser" ? i + 1 : k, 0);
    out.push(...l.slice(0, n));
    rest = l.slice(n);
  };
  follow("");
  for(const [name, t] of kept){
    if(!mine.has(name)){ out.push(t); continue; }
    out.push(...rest, t);
    follow(name);
  }
  return out.concat(rest);
}
