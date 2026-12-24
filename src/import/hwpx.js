import { tr } from "../lang/index.js";
import { blocksToMarkdown, boxedLine } from "./blocks.js";
import { userError, loadTool } from "./convert.js";
import { styleHeadingLevel, assignHeadings } from "./headings.js";

/* ---- 한글 (.hwpx) ----
   A zip of XML (OWPML): sections of paragraphs made of runs of text, with
   tables and pictures inside runs. Character sizes and style names come
   from the header, and decide the headings. */
export async function convertHwpx(buf){
  await loadTool("./vendor/jszip/jszip.min.js");
  let zip;
  try{ zip = await JSZip.loadAsync(buf); }
  catch(e){ throw userError(tr("hwp.broken", { kind: "hwpx" })); }
  const xml = async (path)=>{
    const f = zip.file(path);
    if(!f) return null;
    const doc = new DOMParser().parseFromString(await f.async("string"), "application/xml");
    return doc.getElementsByTagName("parsererror").length ? null : doc;
  };
  const els = (root, name)=> root ? Array.from(root.getElementsByTagNameNS("*", name)) : [];
  const kids = (el, name)=> el ? Array.from(el.children).filter(c=> c.localName === name) : [];
  const hpf = await xml("Contents/content.hpf");
  const items = new Map();
  for(const it of els(hpf, "item")) items.set(it.getAttribute("id"), { href: it.getAttribute("href"), type: it.getAttribute("media-type") });
  let sections = els(hpf, "itemref").map(r=> items.get(r.getAttribute("idref"))).filter(it=> it && /section\d*\.xml$/i.test(it.href)).map(it=> it.href);
  if(!sections.length){
    sections = Object.keys(zip.files).filter(n=> /^Contents\/section\d+\.xml$/i.test(n))
      .sort((a, b)=> parseInt(a.replace(/\D/g, ""), 10) - parseInt(b.replace(/\D/g, ""), 10));
  }
  if(!sections.length) throw userError(tr("hwpx.noBody"));
  const header = await xml("Contents/header.xml");
  const charSize = new Map(), charBold = new Map(), styleName = new Map();
  for(const c of els(header, "charPr")){
    charSize.set(c.getAttribute("id"), (parseInt(c.getAttribute("height"), 10) || 1000) / 100);
    charBold.set(c.getAttribute("id"), els(c, "bold").length > 0);
  }
  for(const s of els(header, "style")) styleName.set(s.getAttribute("id"), [s.getAttribute("name"), s.getAttribute("engName")]);
  const assets = {};
  const picture = async (pic)=>{
    const img = els(pic, "img")[0];
    const ref = img && img.getAttribute("binaryItemIDRef");
    const it = ref && items.get(ref);
    // by its exact name: "image1" is not "image10.png"
    const path = it ? it.href : (ref ? Object.keys(zip.files).find(n=> n === "BinData/" + ref || n.startsWith("BinData/" + ref + ".")) : null);
    const f = path && zip.file(path);
    if(!f) return null;
    const type = (it && it.type) || ("image/" + (path.split(".").pop() || "png").toLowerCase().replace("jpg", "jpeg"));
    if(!/^image\/(png|jpe?g|gif|bmp|webp|svg\+xml)$/i.test(type)) return null;
    const name = path.split("/").pop();
    if(!assets[name]) assets[name] = "data:" + type + ";base64," + await f.async("base64");
    return name;
  };
  // a run's text, with its line breaks and tabs
  const runText = (t)=>{
    let s = "";
    for(const n of t.childNodes){
      if(n.nodeType === 3) s += n.nodeValue;
      else if(n.nodeType === 1){
        const k = n.localName;
        if(k === "lineBreak") s += "\n";
        else if(k === "tab" || k === "fwSpace" || k === "nbSpace") s += " ";
        else if(k === "hyphen") s += "-";
        else s += n.textContent || "";
      }
    }
    return s;
  };
  // one paragraph: its text, and the tables and pictures anchored in it
  const readPara = (p)=>{
    let text = "";
    const sizes = new Map();
    let boldChars = 0, chars = 0;
    const objects = [];
    for(const run of kids(p, "run")){
      const cid = run.getAttribute("charPrIDRef");
      for(const node of run.children){
        const k = node.localName;
        if(k === "t"){
          const s = runText(node);
          text += s;
          const n = s.replace(/\s/g, "").length;
          if(n){
            const sz = charSize.get(cid) || 10;
            sizes.set(sz, (sizes.get(sz) || 0) + n);
            chars += n;
            if(charBold.get(cid)) boldChars += n;
          }
        } else if(k === "tbl" || k === "pic") objects.push(node);
        else if(k === "container" || k === "ctrl"){
          for(const o of node.getElementsByTagNameNS("*", "pic")) objects.push(o);
        }
      }
    }
    let size = 0, most = -1;
    for(const [sz, n] of sizes) if(n > most){ most = n; size = sz; }
    const sn = styleName.get(p.getAttribute("styleIDRef")) || [];
    const level = styleHeadingLevel(sn[0]) || styleHeadingLevel(sn[1]);
    return { text: text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(), size, bold: chars > 0 && boldChars >= chars * 0.8, styleLevel: level, objects };
  };
  const readTable = async (tbl, depth)=>{
    const rows = [];
    for(const tr of kids(tbl, "tr")){
      const row = [];
      for(const tc of kids(tr, "tc")){
        const span = kids(tc, "cellSpan")[0];
        const cell = { parts: [], colspan: parseInt(span && span.getAttribute("colSpan"), 10) || 1, rowspan: parseInt(span && span.getAttribute("rowSpan"), 10) || 1, size: 0 };
        for(const sub of kids(tc, "subList")){
          for(const p of kids(sub, "p")){
            const r = readPara(p);
            if(r.text) cell.parts.push({ text: r.text });
            if(r.size > cell.size) cell.size = r.size;
            for(const o of r.objects){
              const cap = captionOf(o);
              if(cap && !cap.below) cell.parts.push({ text: cap.text });
              if(o.localName === "pic"){ const name = await picture(o); if(name) cell.parts.push({ img: name }); }
              else if(depth < 3){
                // a table inside a cell is flattened into the cell's lines
                const inner = await readTable(o, depth + 1);
                for(const ir of inner) cell.parts.push({ text: ir.map(c=> c.parts.filter(x=> x.text).map(x=> x.text).join(" ")).filter(Boolean).join(" · ") });
              }
              if(cap && cap.below) cell.parts.push({ text: cap.text });
            }
          }
        }
        row.push(cell);
      }
      rows.push(row);
    }
    return rows;
  };
  // a table's or a picture's caption, and whether it sits below it
  const captionOf = (o)=>{
    const cap = kids(o, "caption")[0];
    if(!cap) return null;
    const parts = [];
    let size = 0;
    for(const sub of kids(cap, "subList")) for(const p of kids(sub, "p")){
      const r = readPara(p);
      if(r.text) parts.push(r.text);
      if(r.size > size) size = r.size;
    }
    const text = parts.join("\n").trim();
    return text ? { type: "p", text, size, below: /^BOTTOM$/i.test(cap.getAttribute("side") || "") } : null;
  };
  const blocks = [];
  const emitPara = async (p)=>{
    const r = readPara(p);
    if(r.text) blocks.push({ type: "p", text: r.text, size: r.size, bold: r.bold, styleLevel: r.styleLevel });
    for(const o of r.objects){
      const cap = captionOf(o);
      if(cap && !cap.below) blocks.push({ type: "p", text: cap.text, size: cap.size });
      if(o.localName === "pic"){ const name = await picture(o); if(name) blocks.push({ type: "img", name }); }
      else {
        const rows = await readTable(o, 0);
        const box = boxedLine(rows);
        if(box){ if(box.text) blocks.push(box); }
        else blocks.push({ type: "table", rows });
      }
      if(cap && cap.below) blocks.push({ type: "p", text: cap.text, size: cap.size });
    }
  };
  let unread = 0;
  for(const path of sections){
    const doc = await xml(path);
    if(!doc){ unread++; continue; }
    for(const p of kids(doc.documentElement, "p")) await emitPara(p);
  }
  assignHeadings(blocks);
  return { text: blocksToMarkdown(blocks), assets, note: unread ? tr("convert.unread") : "" };
}
