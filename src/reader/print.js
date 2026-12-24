/* ---------------- a book as a PDF ----------------
   Made by the browser's own printing, one of whose printers is "PDF로 저장":
   the words stay words, to be searched and copied, in the faces the page is
   set in, and nothing has to be added to the app for it.

   What is printed is a sheet of its own, laid out beside the app and out of
   sight (styles/print.css): the chapters one under another, with the
   highlights, what was written about a phrase as a note under its chapter, and
   the handwriting drawn anew as lines. A stroke is kept as a share of the
   block it was written on (see ink.js), so it finds its place on paper the way
   it does on another screen. */
import { inApp } from "../app/install.js";
import { setLang } from "../core/dom.js";
import { readFamily } from "../core/state.js";
import { LINE } from "../ink/ink.js";
import { tr } from "../lang/index.js";
import { safeName } from "../library/backup.js";
import { bodyMissing } from "../sync/payloads.js";
import { toast } from "../ui/toast.js";
import { paintHighlights, readerBlocks } from "./highlights.js";
import { headKey, HEADS } from "./links.js";
import { readMarks } from "./marks.js";
import { chapterIdx, chapterOnceRenewed, chaptersOf, fontFor, lineFor, screenClass } from "./reader.js";
import { serifFace } from "./tools.js";

// The column a tablet reads in (.read-inner in responsive.css), a little
// smaller: the lines end at the same words, and what was written on them is
// where it was. The text of a page is PAGE high. All in CSS pixels, 96 to the
// inch, and as in print.css.
const SCALE = .85, WIDTH = 720 * SCALE, SIDE = 6 * SCALE, PAGE = 960;
// 장별 has this much above the text and under it, and the oldest strokes are a
// share of all of it
const ABOVE = 48 * SCALE, BELOW = 96 * SCALE;
const GAP = 36;                 // between two chapters, for what is written over or under them

export const canPrint = typeof window.print === "function" && !inApp;

let sheet = null, printed = null;       // printed: puts back what printing it changed
function dropSheet(){
  if(printed) printed();
  if(sheet) sheet.remove();
  sheet = printed = null;
}

const el = (tag, name, words)=>{ const e = document.createElement(tag); if(name) e.className = name; if(words) e.textContent = words; return e; };
const frame = ()=> new Promise(r=> setTimeout(r, 16));
const atMost = (ms, wait)=> Promise.race([wait, new Promise(r=> setTimeout(r, ms))]);

/* Lays the sheet out. here: only the chapter being read · marks: with what was
   marked and written · said: told how far it is, 0 to 1 · still: whether it is
   wanted. False if there is no text to print, or it is no longer wanted. */
export async function makeSheet(f, how){
  const here = how.here ? await chapterOnceRenewed(chapterIdx) : null, got = await chaptersOf(f);
  if(!how.still()) return false;
  if(!got){ bodyMissing(f); return false; }
  dropSheet();
  const mine = sheet = el("div");
  let made = false;
  try{ return (made = await layOut(mine, f, got, got.chapters[here] ? [here] : [...got.chapters.keys()], how)); }
  finally{ if(!made && sheet === mine) dropSheet(); }
}
async function layOut(mine, f, book, chapters, { marks, said, still }){
  mine.id = "printout";
  mine.dataset.ui = "light";    // black on white, however the app and the book look
  mine.inert = true;
  setLang(mine, book.lang);
  // the type as it is on this device, or on a phone, whose column is half as wide, as on a tablet
  const screen = screenClass() === "phone" ? "tablet" : screenClass();
  mine.style.cssText = `width:${WIDTH}px; --read-size:${fontFor(f.progress, screen) * SCALE}px; --read-line:${lineFor(screen)}`;
  document.body.append(mine);
  const wanted = ()=> still() && sheet === mine;
  if(readFamily !== "sans"){ await atMost(4000, serifFace(book.lang)); if(!wanted()) return false; }

  const pages = [];
  let rested = performance.now(), notes = 0;
  // drawn in pieces: a long book takes seconds, and the window has to answer
  const rest = async (done)=>{
    if(performance.now() - rested < 40) return wanted();
    said(done);
    await frame();
    rested = performance.now();
    return wanted();
  };
  for(const [n, ch] of chapters.entries()){
    const page = el("section", "read-inner");
    page.innerHTML = book.chapters[ch].html;
    for(const d of page.querySelectorAll("details")) d.open = true;
    let strokes = [];
    mine.append(page);
    if(marks && (f.hlChapters || []).includes(ch)){
      const { list } = await readMarks("hl", f, ch);
      paintHighlights(page, list);
      notes = writeNotes(page, list, notes);
    }
    if(marks && (f.inkChapters || []).includes(ch)) strokes = (await readMarks("ink", f, ch)).list;
    pages.push({ page, strokes });
    page.getBoundingClientRect();         // laid out once, which sends for the typefaces it is set in
    page.classList.add("aside");
    if(!(await rest(.5 * (n + 1) / chapters.length))) return false;
  }
  tieLinks(mine);
  await allIn(mine);
  if(!wanted()) return false;
  // with all of it there, what is measured is measured, one chapter at a time
  for(const [n, { page, strokes }] of pages.entries()){
    page.classList.remove("aside");
    fitPictures(page);
    fitWide(page);
    const parts = [...page.querySelectorAll("pre, blockquote, .table-scroll")], small = parts.filter(b=> b.offsetHeight < PAGE * .45);
    drawInk(page, strokes);
    for(const b of small) b.classList.add("whole");
    page.classList.add("aside");
    if(!(await rest(.5 + .5 * (n + 1) / pages.length))) return false;
  }
  said(1);
  return true;
}
/* Hands the sheet over. A computer's browser stands still until its window is
   closed. A phone's goes on at once, and draws the pages when its window asks
   for them, again with every choice made there: the sheet stays until the app
   is touched again. */
export async function printSheet(name){
  // what asked for it is still on its way out, and would stand there half gone
  for(let i = 0; i < 60 && document.querySelector("[role=dialog]"); i++) await frame();
  if(!sheet) return;
  const title = document.title, root = document.documentElement, from = Date.now();
  let came = false, stood = false;
  const coming = ()=>{ came = true; };
  const touched = ()=>{ if(stood || Date.now() - from > 2000) dropSheet(); };
  window.addEventListener("beforeprint", coming);
  for(const how of ["pointerdown", "keydown"]) window.addEventListener(how, touched, true);
  printed = ()=>{
    document.title = title;
    root.classList.remove("printing");
    window.removeEventListener("beforeprint", coming);
    for(const how of ["pointerdown", "keydown"]) window.removeEventListener(how, touched, true);
  };
  document.title = safeName(name);      // what the file will be called
  root.classList.add("printing");
  window.print();
  stood = Date.now() - from > 1000;
  // an app put on a phone's home screen may have no such window at all
  setTimeout(()=>{ if(!came && !stood && !document.hidden) toast(tr("pdf.noWindow")); }, 4000);
}

/* ---- notes ----
   A phrase that was explained has a number after it, and the words are under
   its chapter. One over two paragraphs is kept as two, and is one note. */
function writeNotes(page, list, count){
  const out = el("ol", "print-notes");
  let last = null;
  for(const h of list){
    if(!h.note) continue;
    const parts = page.querySelectorAll(`mark.term[data-term="${CSS.escape(h.id)}"]`), end = parts[parts.length - 1];
    if(!end) continue;
    if(last && last.h.note === h.note && last.h.ts === h.ts && last.h.block === h.block - 1){
      last.end.removeAttribute("data-n");
      last.term.textContent += " " + h.text;
    } else {
      const item = el("li"), term = el("b", "", h.text);
      item.append(el("span", "n", String(++count)), term, " " + h.note);
      out.append(item);
      last = { term };
    }
    end.dataset.n = count;
    Object.assign(last, { h, end });
  }
  if(out.childElementCount) page.after(out);
  return count;
}

/* ---- links ----
   To the web they stay as they are. Those to a place in the text go there on
   the sheet: the page being read has the same names on it. */
function tieLinks(mine){
  const links = mine.querySelectorAll("a[href]"), named = new Map(), heads = new Map();
  if(!links.length) return;
  for(const e of mine.querySelectorAll("[id], [name]")) for(const k of [e.id, e.getAttribute("name")]) if(k && !named.has(k)) named.set(k, e);
  for(const h of mine.querySelectorAll(HEADS)){
    const k = headKey(h.textContent);
    let n = 0;
    while(heads.has(n ? k + "-" + n : k)) n++;
    heads.set(n ? k + "-" + n : k, h);
  }
  let made = 0;
  for(const a of links){
    const to = a.getAttribute("href");
    if(/^(https?:|mailto:|tel:)/i.test(to)) continue;
    let name = to[0] === "#" ? to.slice(1) : "";
    try{ name = decodeURIComponent(name); }catch(e){}
    const again = /^(.+)-(\d+)$/.exec(name);
    const at = name && (named.get(name) || heads.get(headKey(name)) || (again && heads.get(headKey(again[1]) + "-" + again[2])));
    if(!at){ a.removeAttribute("href"); continue; }
    if(!at.dataset.at){ at.dataset.at = "p" + ++made; at.id = "print-" + made; }
    a.href = "#" + at.id;
  }
}

// The pictures and the typefaces the sheet is set in, or as many of them as come.
async function allIn(mine){
  const pictures = [...mine.querySelectorAll("img")].map(im=>{ im.loading = "eager"; return im.complete || new Promise(r=>{ im.onload = im.onerror = r; }); });
  const faces = async ()=>{
    do{ mine.getBoundingClientRect(); await frame(); await document.fonts.ready; }while(document.fonts.status === "loading");
  };
  await atMost(12000, Promise.all([faces(), ...pictures]));
}
// Pictures are as much smaller as the rest of it, and none is higher than a
// page. One that would be is smaller still, and so is what is written on it
// (data-by, in drawInk).
function fitPictures(page){
  const all = [...page.querySelectorAll("img")].filter(im=> im.naturalWidth);
  for(const im of all) im.style.maxWidth = "none";
  const sizes = all.map(im=> [im.offsetWidth * SCALE, im.offsetHeight / im.offsetWidth]);
  all.forEach((im, i)=>{
    const [w, slope] = sizes[i], width = Math.min(w, WIDTH - 2 * SIDE), by = PAGE * .96 / (width * slope);
    im.style.maxWidth = "";
    im.style.width = width * Math.min(1, by) + "px";
    if(by < 1) im.dataset.by = by;
  });
}
// Paper doesn't scroll sideways: a wide table wraps its words, in smaller type
// the wider it is, and what still doesn't fit is made smaller until it does.
function fitWide(page){
  const over = (box)=> box.scrollWidth / box.clientWidth;
  const boxes = new Set(page.querySelectorAll(".table-scroll"));
  for(const k of page.querySelectorAll(".katex")) boxes.add(k.closest(".katex-display, .table-scroll, p, li") || k.parentElement);
  let wide = [...boxes].map(box=> ({ box, by: over(box), size: 1 })).filter(w=> w.by > 1.01);
  for(const w of wide) if(w.box.classList.contains("table-scroll")){
    w.box.classList.add("tight");
    w.size = Math.max(.75, Math.min(1, 1.15 - .15 * w.by));
    w.box.style.fontSize = w.size + "em";
  }
  for(let i = 0; i < 4 && wide.length; i++){
    for(const w of wide) w.by = over(w.box);
    wide = wide.filter(w=> w.by > 1.005);
    for(const w of wide) w.box.style.fontSize = (w.size = Math.max(.3, w.size / w.by * .99)) + "em";
  }
}

/* ---- handwriting ---- */
const NS = "http://www.w3.org/2000/svg";
function draw(tag, attrs, ...kids){
  const e = document.createElementNS(NS, tag);
  for(const k in attrs) e.setAttribute(k, attrs[k]);
  e.append(...kids);
  return e;
}
const px = (v)=> Math.round(v * 100) / 100;
// the same curve as on the screen (tracePath in ink.js)
function pathOf(points){
  const at = (p)=> px(p[0]) + " " + px(p[1]);
  if(points.length === 1) return "M" + at(points[0]) + "l.01 0";
  let d = "M" + at(points[0]);
  for(let i = 1; i < points.length - 1; i++){
    const [a, b] = [points[i], points[i + 1]];
    d += "Q" + at(a) + " " + at([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
  }
  return d + "L" + at(points[points.length - 1]);
}
let masks = 0;
function drawInk(page, strokes){
  const blocks = readerBlocks(page);
  if(!blocks.length) return;
  const boxes = blocks.map(b=>{
    const small = b.matches("[data-by]") ? b : b.querySelector("[data-by]");
    return { top: b.offsetTop, height: Math.max(1, b.offsetHeight), by: small ? +small.dataset.by : 1 };
  }), end = boxes[boxes.length - 1];
  const all = ABOVE + page.offsetHeight + BELOW;
  const lines = [];
  for(const s of strokes){
    if(!s || !Array.isArray(s.points) || !s.points.length) continue;
    const box = s.block == null ? { top: -ABOVE, height: all, by: 1 } : boxes[Math.min(s.block, boxes.length - 1)];
    const points = s.points.map(([x, y])=> [WIDTH * (.5 + (x - .5) * box.by), box.top + y * box.height]);
    const width = (s.width || 4) * SCALE, r = width / 2 + 1, xs = points.map(p=> p[0]), ys = points.map(p=> p[1]);
    const edge = [xs.reduce((a, b)=> Math.min(a, b)) - r, ys.reduce((a, b)=> Math.min(a, b)) - r, xs.reduce((a, b)=> Math.max(a, b)) + r, ys.reduce((a, b)=> Math.max(a, b)) + r];
    let on = s.block == null ? -1 : Math.min(s.block, boxes.length - 1);
    if(on < 0) on = Math.max(0, boxes.findIndex(b=> b.top + b.height > (edge[1] + edge[3]) / 2));
    lines.push({ s, d: pathOf(points), width, edge, on });
  }
  if(!lines.length) return;
  // what an eraser went over is gone from the lines that were there before it
  const cross = (a, b)=> a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const drawn = new Map();        // block -> its lines
  lines.forEach((l, i)=>{
    const { s, d, width, edge: [x, y, x1, y1] } = l;
    if(s.tool === "eraser") return;
    const { cap, alpha } = LINE[s.tool] || LINE.pen, w = x1 - x, h = y1 - y;
    const line = draw("path", { d, fill: "none", stroke: s.color || "#3F3A34", "stroke-width": px(width), "stroke-linecap": cap, "stroke-linejoin": "round", "stroke-opacity": alpha });
    const svg = draw("svg", { class: "ink-line" + (s.tool === "highlighter" ? " wash" : ""), viewBox: [x, y, w, h].map(px).join(" "), width: px(w), height: px(h) }, line);
    const rubbed = lines.slice(i + 1).filter(o=> o.s.tool === "eraser" && cross(l.edge, o.edge));
    if(rubbed.length){
      const id = "ink-mask-" + ++masks, area = { x: px(x), y: px(y), width: px(w), height: px(h) };
      svg.prepend(draw("mask", { id, maskUnits: "userSpaceOnUse", ...area }, draw("rect", { ...area, fill: "#fff" }),
        ...rubbed.map(o=> draw("path", { d: o.d, fill: "none", stroke: "#000", "stroke-width": px(o.width), "stroke-linecap": "round", "stroke-linejoin": "round" }))));
      line.setAttribute("mask", `url(#${id})`);
    }
    if(!drawn.has(l.on)) drawn.set(l.on, []);
    drawn.get(l.on).push({ svg, x, y });
  });
  if(!drawn.size) return;
  // Room for what is written over the first line and under the last, more
  // than there is between two chapters anyway.
  const inked = lines.filter(l=> l.s.tool !== "eraser");
  const over = Math.max(0, -Math.min(...inked.map(l=> l.edge[1])) - (page.previousElementSibling ? GAP : 0));
  const under = Math.max(0, Math.max(...inked.map(l=> l.edge[3])) - end.top - end.height - GAP);
  // Each block goes into a box with its lines, and the two move together to
  // the next page. What is measured is measured before anything is moved.
  const wrap = [...new Set([...drawn.keys(), ...(over ? [0] : []), ...(under ? [blocks.length - 1] : [])])].map(i=>{
    const css = getComputedStyle(blocks[i]);
    return { i, inline: css.display.startsWith("inline"), left: blocks[i].offsetLeft, margin: `${css.marginTop} 0 ${css.marginBottom}` };
  });
  for(const { i, inline, left, margin } of wrap){
    const b = blocks[i], top = i === 0 ? over : 0, room = i === blocks.length - 1 ? under : 0;
    let host = page, at = [0, 0];
    if(!inline){
      host = el("div", "inked" + (boxes[i].height + top + room < PAGE ? " whole" : ""));
      host.style.cssText = `margin:${margin}; padding:${top}px 0 ${room}px`;
      b.replaceWith(host);
      b.style.margin = "0";
      host.append(b);
      at = [left, boxes[i].top - top];
    }
    for(const { svg, x, y } of drawn.get(i) || []){
      svg.style.left = px(x - at[0]) + "px";
      svg.style.top = px(y - at[1]) + "px";
      host.append(svg);
    }
  }
}
