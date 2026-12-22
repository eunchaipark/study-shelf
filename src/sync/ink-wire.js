/* ---- ink wire format ----
   Firestore rejects an array nested directly inside another array, and an
   ink stroke's point list is exactly that: [[x,y],[x,y],...]. That single
   incompatibility used to abort the whole sync — including the library
   document write — for anyone who had ever written a note, which is why
   nothing synced at all. Strokes now travel as one compact JSON string
   with coordinates flattened and rounded to 4 decimals (sub-pixel at any
   realistic page width), which also roughly halves the payload. */
export function encodeStrokes(strokes){
  return JSON.stringify((strokes||[]).map(s=>{
    const p = [];
    for(const pt of (s.points||[])) p.push(Math.round(pt[0]*1e4)/1e4, Math.round(pt[1]*1e4)/1e4);
    const out = { t:s.tool, c:s.color, w:s.width, p };
    if(s.block != null) out.b = s.block;
    return out;
  }));
}
export function decodeStrokes(str){
  let raw;
  try{ raw = JSON.parse(str); }catch(e){ return []; }
  if(!Array.isArray(raw)) return [];
  return raw.map(s=>{
    const pts = [];
    const flat = s.p || [];
    for(let i=0;i+1<flat.length;i+=2) pts.push([flat[i], flat[i+1]]);
    const st = { tool:s.t, color:s.c, width:s.w, points:pts };
    if(s.b != null) st.block = s.b;
    return st;
  });
}
