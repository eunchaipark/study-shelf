import { blocksToMarkdown } from "./blocks.js";
import { userError } from "./convert.js";
import { assignHeadings } from "./headings.js";

/* ---- PDF ----
   A PDF stores positioned pieces of text, not paragraphs; they are put
   back together from where they sit. Lines come from pieces on one
   baseline; paragraphs from lines that follow at the usual spacing and
   run to the margin. The document's own outline, when it has one, marks
   the chapters. Running heads and page numbers repeated on every page are
   dropped. A page with no text layer (a scan) comes in as a picture. */
// a line that opens a new item: its symbol stays (□ ○ - carry meaning in
// Korean reports), but it never joins the line above
export const PDF_BULLET_RE = /^(?:[•●○◦▪■□◆◇►▶▸·∙‣⁃※ㅇ]\s*|-\s+)/;
export async function convertPdf(buf, progress){
  const base = new URL("./vendor/pdfjs/", location.href).href;
  let pdfjs;
  try{ pdfjs = await import(base + "pdf.min.mjs"); }
  catch(e){ throw userError("PDF 도구를 불러오지 못했어요 · 연결을 확인해주세요"); }
  pdfjs.GlobalWorkerOptions.workerSrc = base + "pdf.worker.min.mjs";
  let doc;
  try{
    doc = await pdfjs.getDocument({
      data: new Uint8Array(buf), cMapUrl: base + "cmaps/", cMapPacked: true,
      standardFontDataUrl: base + "standard_fonts/", wasmUrl: base + "wasm/", iccUrl: base + "iccs/",
      isEvalSupported: false, enableXfa: false,
    }).promise;
  }catch(e){
    if(e && e.name === "PasswordException") throw userError("암호가 걸린 PDF는 열 수 없어요");
    throw userError("PDF를 열지 못했어요 · 파일이 손상됐을 수 있어요");
  }
  try{
    const pages = [];
    for(let p = 1; p <= doc.numPages; p++){
      const page = await doc.getPage(p);
      const height = page.getViewport({ scale: 1 }).height;
      const tc = await page.getTextContent();
      pages.push({ lines: pdfLines(tc.items), height });
      page.cleanup();
      if(progress && (p % 5 === 0 || p === doc.numPages)) progress(p, doc.numPages);
    }
    dropRunningLines(pages);
    const outline = await pdfOutline(doc);
    const assets = {};
    const blocks = [];
    let pictures = 0, picturesSkipped = 0;
    const PICTURE_LIMIT = 60;
    let carry = null;   // a paragraph that may continue onto the next page
    for(let i = 0; i < pages.length; i++){
      const pg = pages[i];
      const chars = pg.lines.reduce((n, l)=> n + l.text.replace(/\s/g, "").length, 0);
      const marks = outline ? outline.filter(m=> m.page === i) : [];
      const paras = pdfParagraphs(pg.lines);
      // the document's outline names this page's chapters
      let top = 0;   // where unplaced titles go: the page's top, in order
      for(const m of marks){
        // the heading itself, not a paragraph that merely opens with the
        // same words ("Conclusions drawn by the team: …"), which the
        // title used to replace, sentence and all
        const want = m.title.replace(/\s+/g, "");
        const hit = paras.find(pp=>{
          const t = pp.text.replace(/\s+/g, "");
          if(t.startsWith(want.slice(0, 24))) return t.length <= want.length + Math.max(6, want.length * 0.25);
          return want.length > 4 && t.length >= want.length * 0.5 && want.startsWith(t);
        });
        if(hit){ hit.headingLevel = m.level; hit.text = m.title; top = Math.max(top, paras.indexOf(hit) + 1); continue; }
        // no line of its own: the heading run into its first sentence. The
        // title goes just before that paragraph, which keeps its text, so
        // the chapter starts where it does on the page and not at the top.
        const at = paras.findIndex((pp, k)=> k >= top && !pp.headingLevel && pp.text.replace(/\s+/g, "").startsWith(want.slice(0, 24)));
        const heading = { text: m.title, headingLevel: m.level, size: 0 };
        if(at >= 0){ paras.splice(at, 0, heading); top = at + 1; }
        else paras.splice(top++, 0, heading);
      }
      const page = i + 1;
      if(chars < 15){
        // a scan: the page itself, under any chapter the outline puts here
        carry = null;
        for(const pp of paras.filter(pp=> pp.headingLevel)) blocks.push({ type: "h", level: pp.headingLevel, text: pp.text, page });
        if(pictures < PICTURE_LIMIT){
          const url = await pdfPageImage(doc, page);
          if(url){ const name = "page-" + page + ".jpg"; assets[name] = url; blocks.push({ type: "img", name, page }); pictures++; }
        } else picturesSkipped++;
        continue;
      }
      paras.forEach((pp, k)=>{
        if(pp.headingLevel){ carry = null; blocks.push({ type: "h", level: pp.headingLevel, text: pp.text, page }); return; }
        // the last paragraph of the previous page running on into this one
        if(k === 0 && carry && !pp.bullet && Math.abs(pp.size - carry.size) < Math.max(0.6, carry.size * 0.08)){
          carry.text = joinPdfLines(carry.text, pp.text);
          carry.open = pp.open;
          return;
        }
        blocks.push({ type: "p", text: pp.text, size: pp.size, open: pp.open, page });
      });
      const last = blocks[blocks.length - 1];
      carry = last && last.type === "p" && last.open ? last : null;
    }
    if(outline){
      // the outline has the chapters; type size can still mark sections
      const sized = blocks.filter(b=> b.type === "p");
      assignHeadings(sized);
      for(const b of sized) if(b.type === "h") b.level = 3;
    } else assignHeadings(blocks);
    // with nothing to split on, a long PDF still gets chapters: by pages
    const splits = blocks.filter(b=> b.type === "h" && b.level <= 2).length;
    if(splits < 2 && pages.length > 12) addPageChapters(blocks, pages);
    const notes = [];
    if(pictures) notes.push("글자가 없는 " + pictures + "쪽은 그림으로 넣었어요");
    if(picturesSkipped) notes.push(picturesSkipped + "쪽은 그림이 너무 많아 뺐어요");
    return { text: blocksToMarkdown(blocks), assets, note: notes.join(" · ") };
  }finally{
    try{ await doc.destroy(); }catch(e){}
  }
}
// positioned pieces → lines, in the order the page draws them (for most
// documents that is reading order, columns included)
// Bullets set in Wingdings without a Unicode map arrive as the letters
// that share their codes ("Ÿ" for •), or as private-use characters.
export const WINGDINGS = { "": "•", "": "•", "": "▪", "": "■", "": "❑", "": "➢", "": "✓", "": "◆", "": "❖", "": "→" };
export function pdfGlyphs(s){
  return s.replace(/[-]/g, (c)=> WINGDINGS[c] || "•").replace(/^\s*[Ÿ§](?=\s|$)/, (m)=> m.trim() === "§" ? "▪" : "•");
}
// Pieces go on one line by where they sit: on the same baseline, each to
// the right of the last. The end-of-line hints the text layer gives can't
// be trusted for this — justified text came back one word per line.
export function pdfLines(items){
  const lines = [];
  let cur = null;
  for(const it of items){
    if(typeof it.str !== "string" || !it.str.length) continue;
    // a space is a space, whatever width the font claims for it — some
    // claim many times the letter's, which threw every following letter
    // of a spaced-out title onto a line of its own
    if(!it.str.trim()){ if(cur) cur.space = true; continue; }
    const t = it.transform;
    const size = Math.hypot(t[2], t[3]) || it.height || 10;
    const x = t[4], y = t[5];
    const em = cur ? Math.max(cur.size, size) : size;
    const same = cur && Math.abs(y - cur.y) < em * 0.45 && x > cur.x1 - em * 0.6;
    if(!same){
      cur = { parts: [], size, y, x0: x, x1: x, weight: 0 };
      lines.push(cur);
    } else {
      const gap = x - cur.x1;
      const prevPart = cur.parts[cur.parts.length - 1] || "";
      if(gap > em * 3.5) cur.parts.push("  ·  ");        // a wide gap: a table's next column
      else if((cur.space || gap > em * 0.18) && !/\s$/.test(prevPart) && !/^\s/.test(it.str)) cur.parts.push(" ");
    }
    cur.space = false;
    cur.parts.push(it.str);
    cur.x1 = Math.max(cur.x1, x + (it.width || 0));
    // the line's size is the one most of its text is set in
    const w = it.str.trim().length;
    if(w > cur.weight){ cur.size = size; cur.weight = w; }
  }
  return lines.map(l=> ({ text: pdfGlyphs(l.parts.join("").replace(/\s+/g, " ").trim()), size: l.size, x0: l.x0, x1: l.x1, y: l.y }))
    .filter(l=> l.text);
}
// running heads, footers and page numbers: the same line in the top or
// bottom margin of many pages
export function dropRunningLines(pages){
  const key = (t)=> t.replace(/\d+/g, "#").replace(/\s+/g, "");
  const inMargin = (l, h)=> l.y > h * 0.9 || l.y < h * 0.1;
  const count = new Map();
  for(const pg of pages){
    const seen = new Set();
    for(const l of pg.lines) if(inMargin(l, pg.height)) seen.add(key(l.text));
    for(const k of seen) count.set(k, (count.get(k) || 0) + 1);
  }
  const need = Math.max(3, pages.length * 0.3);
  const pageNo = /^[-–—(\[\s]*(\d+|[ivxlc]+)([\s)\]\-–—]*(\/|of)?\s*\d*)?[\s)\]\-–—]*$/i;
  for(const pg of pages){
    pg.lines = pg.lines.filter(l=> !(inMargin(l, pg.height) && (count.get(key(l.text)) >= need || pageNo.test(l.text))));
  }
}
export function joinPdfLines(a, b){
  if(/[A-Za-z]-$/.test(a) && /^[a-z]/.test(b)) return a.slice(0, -1) + b;   // a word hyphenated across the break
  return a + " " + b;
}
export function pdfParagraphs(lines){
  const out = [];
  if(!lines.length) return out;
  const gaps = [];
  for(let i = 1; i < lines.length; i++){
    const a = lines[i-1], b = lines[i], dy = (a.y - b.y) / b.size;
    if(dy > 0.6 && dy < 4 && Math.abs(a.size - b.size) < 0.6) gaps.push(dy);
  }
  gaps.sort((p, q)=> p - q);
  const lineGap = gaps.length ? gaps[Math.floor(gaps.length / 2)] : 1.4;
  const rights = lines.map(l=> l.x1).sort((p, q)=> p - q);
  const right = rights[Math.floor(rights.length * 0.9)] || 0;
  const NUMBERED = /^(\(?\d{1,3}[.)]|\(?[가-하][.)]|[①-⑳]|제\s*\d+\s*[장절편조])\s*/;
  let para = null;
  for(const l of lines){
    const bullet = PDF_BULLET_RE.test(l.text) && l.text.length > 1;
    const numbered = NUMBERED.test(l.text);
    if(para){
      const p = para.last;
      const dy = (p.y - l.y) / l.size;
      const sameSize = Math.abs(l.size - p.size) < Math.max(0.6, p.size * 0.08);
      const prevShort = p.x1 < right - p.size * 2;
      if(sameSize && dy > 0 && dy < lineGap * 1.45 && !prevShort && !bullet && !numbered){
        para.text = joinPdfLines(para.text, l.text);
        para.last = l;
        para.open = l.x1 >= right - l.size * 2;
        continue;
      }
    }
    para = { text: l.text, size: l.size, last: l, bullet: bullet || numbered, open: l.x1 >= right - l.size * 2 };
    out.push(para);
  }
  return out;
}
// the document's bookmarks: [{ page (0-based), title, level }]
export async function pdfOutline(doc){
  let outline = null;
  try{ outline = await doc.getOutline(); }catch(e){}
  if(!outline || !outline.length) return null;
  const marks = [];
  const walk = async (items, level)=>{
    for(const it of items){
      const title = String(it.title || "").replace(/\s+/g, " ").trim();
      if(title){
        try{
          let dest = it.dest;
          if(typeof dest === "string") dest = await doc.getDestination(dest);
          if(Array.isArray(dest) && dest[0] != null){
            const page = typeof dest[0] === "number" ? dest[0] : await doc.getPageIndex(dest[0]);
            marks.push({ page, title, level });
          }
        }catch(e){}
      }
      if(level < 2 && it.items && it.items.length) await walk(it.items, level + 1);
    }
  };
  await walk(outline, 1);
  return marks.length >= 2 ? marks : null;
}
export async function pdfPageImage(doc, n){
  let canvas = null;
  try{
    const page = await doc.getPage(n);
    const vp1 = page.getViewport({ scale: 1 });
    // a very tall page at full width passed the largest canvas a phone
    // will draw (about 16.7 million pixels on iOS) and came out blank
    const scale = Math.min(2, 1400 / vp1.width, Math.sqrt(16e6 / (vp1.width * vp1.height)));
    const vp = page.getViewport({ scale });
    canvas = document.createElement("canvas");
    canvas.width = Math.ceil(vp.width);
    canvas.height = Math.ceil(vp.height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;
    page.cleanup();
    return canvas.toDataURL("image/jpeg", 0.72);
  }catch(e){
    console.warn("pdf page image failed", n, e);
    return null;
  }finally{
    if(canvas){ canvas.width = canvas.height = 0; }
  }
}
// ten pages to a chapter, named by their pages
export function addPageChapters(blocks, pages){
  const n = pages.length, step = n > 300 ? Math.ceil(n / 30) : 10;
  for(let from = 1; from <= n; from += step){
    const to = Math.min(n, from + step - 1);
    const at = blocks.findIndex(b=> (b.page || 0) >= from);
    if(at < 0) break;
    // where the previous group ran on into this one, the chapter starts at the first block of the group
    blocks.splice(at, 0, { type: "h", level: 2, text: from + "–" + to + "쪽", page: from });
  }
}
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
