/* ---------------- one text, two versions of it ---------------- */
/* Highlights and handwriting are filed under their chapter's position.
   An edit that added or removed a chapter ahead of them — even one line
   above the first heading, which creates a "들어가며" chapter — left every
   mark after it painted onto the wrong chapter. Old chapters are matched
   to new ones by what they contain: the same text, else a title found
   once on each side, else most of their lines carried over. Order is not
   assumed, so two chapters swapped still find each other. */
function chapterLines(t){ return t.split("\n").map(s=> s.trim()).filter(s=> s.length > 3); }
// the share of a's lines that also appear in b
export function linesKept(a, b){
  const la = chapterLines(a);
  if(!la.length) return 0;
  const lb = new Set(chapterLines(b));
  let n = 0;
  for(const l of la) if(lb.has(l)) n++;
  return n / la.length;
}
export function matchChapters(oldChunks, newChunks){
  const map = new Map(), used = new Set();   // old index -> new index
  const take = (i, j)=>{ map.set(i, j); used.add(j); };
  const byText = new Map();
  newChunks.forEach((c, j)=>{ if(!byText.has(c.text)) byText.set(c.text, []); byText.get(c.text).push(j); });
  oldChunks.forEach((c, i)=>{ const js = byText.get(c.text); if(js && js.length) take(i, js.shift()); });
  const count = (list, key)=> list.filter(x=> x.title === key).length;
  // a name the app made up is no heading that says the same
  const name = (c)=> (c.own ? "\n" : "") + c.title;
  const oldLeft = ()=> oldChunks.map((c, i)=> ({ i, title: name(c) })).filter(x=> !map.has(x.i));
  const newLeft = ()=> newChunks.map((c, j)=> ({ j, title: name(c) })).filter(x=> !used.has(x.j));
  const ol = oldLeft(), nl = newLeft();
  for(const o of ol){
    if(count(ol, o.title) !== 1 || count(nl, o.title) !== 1) continue;
    const n = nl.find(x=> x.title === o.title);
    if(!used.has(n.j)) take(o.i, n.j);
  }
  for(const o of oldLeft()){
    let best = -1, bestScore = 0.5;
    for(const n of newLeft()){
      const s = linesKept(oldChunks[o.i].text, newChunks[n.j].text);
      if(s > bestScore){ best = n.j; bestScore = s; }
    }
    if(best >= 0) take(o.i, best);
  }
  return map;
}
