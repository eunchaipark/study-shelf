import { escapeHtml } from "../core/text.js";

// A table that is one row of a few short cells — a boxed title, a
// numbered question, a callout — is layout, not data. It reads as one
// paragraph, and can be a heading. Returns null for a real table.
export function boxedLine(rows){
  const cells = rows.flat();
  if(rows.length !== 1 || !cells.length || cells.length > 3) return null;
  if(!cells.every(c=> (c.parts || []).every(p=> p.text != null))) return null;
  // a label in a cell of its own, spaced out ("참 고"), is one word — only
  // a short one standing whole: the text beside it is left as written
  const texts = cells.map(c=> c.parts.map(p=> p.text).join("\n").trim()).filter(Boolean)
    .map((t, k)=> k === 0 && cells.length > 1 && /^[가-힣](?: [가-힣]){1,3}$/.test(t) ? t.replace(/ /g, "") : t);
  const text = texts.join(cells.length > 1 ? " " : "\n");
  if(cells.length > 1 && (texts.some(t=> t.length > 80 || t.includes("\n")) || text.length > 120)) return null;
  return { type: "p", text, size: Math.max(0, ...cells.map(c=> c.size || 0)), boxed: true };
}

/* ---- writing blocks out as markdown ---- */
// Plain text that must stay plain once it is read as markdown: markup
// characters are escaped, and "$" becomes an entity so the math step
// never takes a price for a formula.
// "*" is an entity too: an escaped "\*" still pairs up in the step that
// fixes Korean emphasis, and "주석 *1) … *2)" came out as a literal "<em>".
// A web or mail address is left as typed, so it still links — escaped,
// "a_b" showed its backslashes and "user_name@…" lost its first half.
// An address runs to the next space, as the reader's link-finder takes it
// (escaping part of it put visible backslashes into the link). Inside it
// only "*" and "$" become entities, which a link reads back as they were:
// raw, a "*" there paired up with one after it as emphasis. A mail address
// starts with a letter or digit ("_admin_@…" is emphasis to markdown).
const MD_ADDRESS_RE = /((?:https?:\/\/|www\.)[^\s<>"]+|[A-Za-z0-9][A-Za-z0-9._%+-]*@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/;
function mdPlain(s){
  return String(s).split(MD_ADDRESS_RE).map((part, i)=>{
    const kept = part.replace(/&(?=#?[a-zA-Z0-9]+;)/g, "&amp;");
    if(i % 2) return kept.replace(/\$/g, "&#36;").replace(/\*/g, "&#42;");
    return kept
      .replace(/\\/g, "\\\\")
      .replace(/([`_\[\]<>|~])/g, "\\$1")
      .replace(/\$/g, "&#36;")
      .replace(/\*/g, "&#42;");
  }).join("");
}
// Line breaks typed to fit the original page's width would break a phone's
// line in odd places ("…등본에" / "등재되어…"); they join back into the
// flow. One before a bullet or a number starts an item, and stays.
const ITEM_START = /^\s*([•·○◦▪■□◆◇※ㅇ*-]|\d{1,3}[.)]|[가-하][.)]|\(\d{1,3}\)|\([가-하]\)|[①-⑳])/;
function softBreaks(s){
  // a bare "\r" is a line break too: left in, two of them were a blank
  // line to markdown, which cut a table off in the middle of a cell
  const lines = String(s).split(/\r\n?|\n/).map(l=> l.trim()).filter(Boolean);
  const out = [];
  for(const l of lines){
    if(out.length && !ITEM_START.test(l)) out[out.length - 1] += " " + l;
    else out.push(l);
  }
  return out;
}
function mdParagraph(s){
  return softBreaks(s).map(line=> mdPlain(line).replace(/^([#>+=-])/, "\\$1").replace(/^(\d+)([.)])(\s)/, "$1\\$2$3"))
    .filter(Boolean).join("  \n");
}
// inside a raw HTML block markdown does nothing, but the math and the
// emphasis steps still read the text — so those characters are entities
function htmlCellText(s){
  return softBreaks(s).map(l=> escapeHtml(l).replace(/\$/g, "&#36;").replace(/\*/g, "&#42;")).join("<br>");
}
function tableHtml(rows){
  const body = rows.map(row=> "<tr>" + row.map(c=>{
    const span = (c.colspan > 1 ? ' colspan="' + c.colspan + '"' : "") + (c.rowspan > 1 ? ' rowspan="' + c.rowspan + '"' : "");
    const inner = (c.parts || []).map(p=> p.img ? '<img src="' + escapeHtml(p.img) + '" alt="">' : htmlCellText(p.text)).join("<br>");
    return "<td" + span + ">" + inner + "</td>";
  }).join("") + "</tr>").join("");
  return '<table class="doc-table"><tbody>' + body + "</tbody></table>";
}
// Titles letter-spaced by hand ("제 1 장 개 요", "목 차") read as words
// again: a run of single syllables standing apart is one word.
// Only a title spaced out all the way: "물 및 토양" and "1.1 왜 이 일을"
// are words that happen to be one syllable, and stay as they are.
const TITLE_NUMBER_RE = /^((?:제\d+[장절편부권]|[ⅠⅡⅢⅣⅤⅥⅦⅧⅨⅩ]\.?|[IVX]{1,4}\.|\d{1,2}(?:\.\d{1,2})*\.?|[가-하]\.|\(\d{1,3}\)|\([가-하]\)|[▣□■●○◎◆◇◈※▶►])\s*)?([【\[〈《<(]?)\s*(.*?)\s*([】\]〉》>)]?)$/;
// Joined only when the spaced syllables are the whole title ("목 차",
// "참 고"), or three or more ending it — a name on a cover page,
// "대표이사 최 동 식". In the middle ("이 중 한 곳 이상") they are words.
function despaceTitle(t){
  t = t.replace(/제\s*(\d+)\s*([장절편부권])(?=\s|$)/g, "제$1$2");
  const m = TITLE_NUMBER_RE.exec(t);
  if(m && /^[가-힣](?:\s+(?:·\s+)?[가-힣])+$/.test(m[3])) return (m[1] || "") + m[2] + m[3].replace(/[\s·]+/g, "") + m[4];
  return t.replace(/(^|\s)((?:[가-힣] ){2,}[가-힣])$/, (s, pre, run)=> pre + run.replace(/ /g, ""));
}
export function blocksToMarkdown(blocks){
  const out = [];
  for(const b of blocks){
    if(b.type === "h"){
      const t = despaceTitle(b.text.replace(/\s+/g, " ").trim());
      // a "#" ending the line would read as the heading's closing marks
      if(t) out.push("#".repeat(Math.min(3, Math.max(1, b.level))) + " " + mdPlain(t).replace(/(^|\s)#(#*)$/, "$1\\#$2"));
    } else if(b.type === "p"){
      const t = mdParagraph(b.text);
      if(t) out.push(b.bold && t.length <= 120 && !t.includes("\n") ? "**" + t + "**" : t);
    } else if(b.type === "li"){
      const t = mdPlain(b.text.replace(/\s+/g, " ").trim());
      if(t) out.push("- " + t);
    } else if(b.type === "table"){
      if(b.rows.some(r=> r.some(c=> (c.parts || []).length))) out.push(tableHtml(b.rows));
    } else if(b.type === "img"){
      out.push("![](" + b.name + ")");
    }
  }
  // list items stay together; everything else is its own block
  let md = "";
  out.forEach((s, i)=>{
    if(i) md += (s.startsWith("- ") && out[i-1].startsWith("- ")) ? "\n" : "\n\n";
    md += s;
  });
  return md.trim() + "\n";
}
