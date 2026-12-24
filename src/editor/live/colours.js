/* The colours of code, by the same highlighter as on the page: [[from, to,
   class], …] in a block of it. The language is the one it says it is in; one
   that says none is only guessed at while nobody is writing in it. */
const made = new Map();
function coloursOf(text, lang, guess){
  const key = lang + "\n" + text;
  if(!made.has(key)){
    if(!lang && !guess) return [];
    if(made.size > 60) made.clear();
    made.set(key, spansOf((lang ? hljs.highlight(text, { language: lang, ignoreIllegals: true }) : hljs.highlightAuto(text)).value));
  }
  return made.get(key);
}
// its answer is html: the spans in it, by where they are in the text
function spansOf(html){
  const out = [], open = [];
  let at = 0;
  for(const [tag, cls] of html.matchAll(/<span class="([^"]*)">|<\/span>|&[#\w]+;|[^<&]+/g)){
    if(cls !== undefined) open.push([at, cls]);
    else if(tag === "</span>"){ const [from, c] = open.pop(); if(at > from) out.push([from, at, c]); }
    else at += tag[0] === "&" ? 1 : tag.length;
  }
  return out;
}
export function codeColours(state, node, writing){
  if(typeof hljs === "undefined") return [];
  const info = node.getChild("CodeInfo"), said = info ? state.sliceDoc(info.from, info.to).trim().split(/[\s{,]/)[0].toLowerCase() : "";
  const lang = said && hljs.getLanguage(said) ? said : "";
  if(said && !lang) return [];
  // in a list its lines are pieces of the text, without what they are moved in by
  const parts = node.getChildren("CodeText"), text = parts.map(p=> state.sliceDoc(p.from, p.to)).join("");
  if(!text || text.length > 20000) return [];
  const spans = coloursOf(text, lang, !writing);
  if(parts.length === 1) return spans.map(([a, b, c])=> [parts[0].from + a, parts[0].from + b, c]);
  const out = [];
  let start = 0;
  for(const p of parts){
    const len = p.to - p.from;
    for(const [a, b, c] of spans) if(b > start && a < start + len) out.push([p.from + Math.max(0, a - start), p.from + Math.min(len, b - start), c]);
    start += len;
  }
  return out;
}
