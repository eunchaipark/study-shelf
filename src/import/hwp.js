import { blocksToMarkdown } from "./blocks.js";
import { userError, loadScriptOnce } from "./convert.js";
import { styleHeadingLevel, assignHeadings } from "./headings.js";
import { boxedLine } from "./pdf.js";

/* ---- 한글 (.hwp) ----
   The older binary format: a compound file (the same container old .doc
   files use) whose BodyText sections are deflated streams of tagged
   records. Text, table structure, type sizes and style names are read;
   pictures and drawn objects are not. */
export const HWP_TAG = { CHAR_SHAPE: 21, STYLE: 26, PARA_HEADER: 66, PARA_TEXT: 67, PARA_CHAR_SHAPE: 68, CTRL_HEADER: 71, LIST_HEADER: 72, TABLE: 77 };
export async function convertHwp(buf){
  // 한글 97 (3.0) files are not compound files at all — they start with
  // the same words in plain text — and the container reader took them
  // for damaged ones
  const lead = new Uint8Array(buf, 0, Math.min(32, buf.byteLength));
  const CFB_MAGIC = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
  if(!CFB_MAGIC.every((v, i)=> lead[i] === v)){
    if(new TextDecoder("latin1").decode(lead).startsWith("HWP Document File")) throw userError("한글 97 같은 아주 오래된 형식은 읽을 수 없어요 · 한글에서 HWPX로 저장해 올려주세요");
    throw userError("한글(hwp) 파일을 열지 못했어요 · 파일이 손상됐을 수 있어요");
  }
  await loadScriptOnce("./vendor/cfb/cfb.min.js");
  let cfb;
  try{ cfb = CFB.read(new Uint8Array(buf), { type: "array" }); }
  catch(e){ throw userError("한글(hwp) 파일을 열지 못했어요 · 파일이 손상됐을 수 있어요"); }
  const stream = (name)=>{
    const i = cfb.FullPaths.findIndex(p=> p.toLowerCase().endsWith("/" + name.toLowerCase()));
    const c = i >= 0 ? cfb.FileIndex[i].content : null;
    return c ? new Uint8Array(c) : null;
  };
  const head = stream("FileHeader");
  if(!head || new TextDecoder("ascii").decode(head.slice(0, 17)) !== "HWP Document File"){
    throw userError("한글 97 같은 아주 오래된 형식은 읽을 수 없어요 · 한글에서 HWPX로 저장해 올려주세요");
  }
  const hv = new DataView(head.buffer, head.byteOffset, head.byteLength);
  const flags = hv.getUint32(36, true);
  if(flags & 2) throw userError("암호가 걸린 한글 문서는 열 수 없어요");
  if(flags & 4) throw userError("배포용 한글 문서는 열 수 없어요 · 한글에서 HWPX로 저장해 올려주세요");
  const compressed = !!(flags & 1);
  // Hancom pads its streams past the end of the deflated data. The
  // browser's own decompressor calls that padding an error and throws
  // away whatever it hadn't handed over yet — a long chapter came out cut
  // at 128KB with no sign anything was missing. fflate stops at the end of
  // the data and ignores what follows.
  await loadScriptOnce("./vendor/fflate/fflate.min.js");
  const inflate = async (data)=>{
    if(!compressed) return data;
    try{ return fflate.inflateSync(data); }
    catch(e){ throw userError("한글(hwp) 파일의 압축을 풀지 못했어요 · 한글에서 HWPX로 저장해 올려주세요"); }
  };
  const records = (data)=>{
    const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const out = [];
    let off = 0;
    while(off + 4 <= data.length){
      const h = dv.getUint32(off, true);
      const tag = h & 0x3ff, level = (h >>> 10) & 0x3ff;
      let size = h >>> 20;
      off += 4;
      if(size === 0xfff){ if(off + 4 > data.length) break; size = dv.getUint32(off, true); off += 4; }
      if(off + size > data.length) break;
      out.push({ tag, level, data: data.subarray(off, off + size) });
      off += size;
    }
    return out;
  };
  const u16 = (d, o)=> o + 2 <= d.length ? d[o] | (d[o+1] << 8) : 0;
  const u32 = (d, o)=> o + 4 <= d.length ? (d[o] | (d[o+1] << 8) | (d[o+2] << 16) | (d[o+3] << 24)) >>> 0 : 0;
  const wstr = (d, o, n)=> { let s = ""; for(let i = 0; i < n; i++) s += String.fromCharCode(u16(d, o + i*2)); return s; };
  // DocInfo: type sizes (1/100 pt) and boldness per character shape, and style names
  const charShapes = [], styles = [];
  const docInfo = stream("DocInfo");
  if(docInfo){
    for(const r of records(await inflate(docInfo))){
      if(r.tag === HWP_TAG.CHAR_SHAPE) charShapes.push({ size: (u32(r.data, 42) | 0) / 100, bold: !!(u32(r.data, 46) & 2) });
      else if(r.tag === HWP_TAG.STYLE){
        const n1 = u16(r.data, 0), name = wstr(r.data, 2, n1);
        const n2 = u16(r.data, 2 + n1*2), eng = wstr(r.data, 4 + n1*2, n2);
        styles.push([name, eng]);
      }
    }
  }
  // a paragraph's text, with control characters taken out
  const paraText = (d)=>{
    let s = "";
    for(let i = 0; i + 1 < d.length; ){
      const c = u16(d, i);
      if(c < 32){
        if(c === 10) s += "\n";
        else if(c === 9) s += " ";
        else if(c === 24) s += "-";
        else if(c === 30 || c === 31) s += " ";
        // the rest carry seven more code units of their own
        i += [0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31].includes(c) ? 2 : 16;
        continue;
      }
      s += String.fromCharCode(c);
      i += 2;
    }
    return s;
  };
  // records → a tree, each under the nearest record one level up
  const tree = (recs)=>{
    const root = { children: [] }, stack = [root];
    for(const r of recs){
      const node = { tag: r.tag, data: r.data, children: [] };
      while(stack.length - 1 > r.level) stack.pop();
      (stack[stack.length - 1] || root).children.push(node);
      stack.length = r.level + 1;
      stack[r.level + 1] = node;
    }
    return root;
  };
  const readPara = (node)=>{
    const textRec = node.children.find(c=> c.tag === HWP_TAG.PARA_TEXT);
    const text = textRec ? paraText(textRec.data) : "";
    const styleId = node.data[10];
    const st = styles[styleId] || [];
    // the character shape that covers most of the text
    const shapeRec = node.children.find(c=> c.tag === HWP_TAG.PARA_CHAR_SHAPE);
    let size = 0, bold = false;
    if(shapeRec){
      const d = shapeRec.data, len = text.length, runs = [];
      for(let o = 0; o + 8 <= d.length; o += 8) runs.push([u32(d, o), u32(d, o + 4)]);
      let most = -1;
      runs.forEach(([pos, id], k)=>{
        const n = (k + 1 < runs.length ? runs[k+1][0] : len) - pos;
        const cs = charShapes[id];
        if(cs && n > most){ most = n; size = cs.size; bold = cs.bold; }
      });
    }
    const tables = node.children.filter(c=> c.tag === HWP_TAG.CTRL_HEADER && ctrlId(c.data) === "tbl ");
    return { text: text.replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").trim(), size, bold, styleLevel: styleHeadingLevel(st[0]) || styleHeadingLevel(st[1]), tables };
  };
  const ctrlId = (d)=> String.fromCharCode(d[3] || 32, d[2] || 32, d[1] || 32, d[0] || 32);
  // A table's caption ("<표 3.1-18> …") is a list of its own, ahead of the
  // TABLE record; read as a cell, it took the caption's width (8504) for
  // a column span and pushed the header row off the side. The cells come
  // after the TABLE record, which says how many rows and columns there are.
  const readTable = (ctrl, depth)=>{
    const cells = [];
    const caption = { parts: [], size: 0, below: false };
    let cell = null, nRows = 0, nCols = 0, seenTable = false;
    for(const c of ctrl.children){
      if(c.tag === HWP_TAG.TABLE){
        seenTable = true;
        nRows = u16(c.data, 4); nCols = u16(c.data, 6);
        cell = null;
      } else if(c.tag === HWP_TAG.LIST_HEADER){
        const d = c.data;
        if(!seenTable){
          // the caption's side: 0 left, 1 right, 2 top, 3 bottom
          caption.below = (u32(d, 8) & 3) === 3;
          cell = caption;
          continue;
        }
        cell = { col: u16(d, 8), row: u16(d, 10), colspan: u16(d, 12) || 1, rowspan: u16(d, 14) || 1, parts: [], size: 0 };
        if(nRows && nCols){
          if(cell.row >= nRows || cell.col >= nCols){ cell = null; continue; }
          cell.colspan = Math.min(cell.colspan, nCols - cell.col);
          cell.rowspan = Math.min(cell.rowspan, nRows - cell.row);
        }
        cells.push(cell);
      } else if(c.tag === HWP_TAG.PARA_HEADER && cell){
        const r = readPara(c);
        if(r.text) cell.parts.push({ text: r.text });
        if(r.size > cell.size) cell.size = r.size;
        for(const t of r.tables){
          if(depth >= 3) continue;
          const inner = readTable(t, depth + 1);
          if(inner.caption && !inner.caption.below) cell.parts.push({ text: inner.caption.text });
          for(const row of inner){
            const line = row.map(x=> x.parts.map(p=> p.text).join(" ")).filter(Boolean).join(" · ");
            if(line) cell.parts.push({ text: line });
          }
          if(inner.caption && inner.caption.below) cell.parts.push({ text: inner.caption.text });
        }
      }
    }
    const rows = [];
    for(const c of cells.sort((a, b)=> a.row - b.row || a.col - b.col)){
      (rows[c.row] = rows[c.row] || []).push(c);
    }
    const out = rows.filter(Boolean);
    const capText = caption.parts.filter(p=> p.text).map(p=> p.text).join("\n").trim();
    if(capText) out.caption = { text: capText, size: caption.size, below: caption.below };
    return out;
  };
  const blocks = [];
  for(let s = 0; s < 1000; s++){
    const data = stream("BodyText/Section" + s);
    if(!data) break;
    const root = tree(records(await inflate(data)));
    for(const node of root.children){
      if(node.tag !== HWP_TAG.PARA_HEADER) continue;
      const r = readPara(node);
      if(r.text) blocks.push({ type: "p", text: r.text, size: r.size, bold: r.bold, styleLevel: r.styleLevel });
      for(const t of r.tables){
        const rows = readTable(t, 0);
        const cap = rows.caption ? { type: "p", text: rows.caption.text, size: rows.caption.size } : null;
        if(cap && !rows.caption.below) blocks.push(cap);
        const box = boxedLine(rows);
        if(box){ if(box.text) blocks.push(box); }
        else if(rows.flat().length) blocks.push({ type: "table", rows });
        if(cap && rows.caption.below) blocks.push(cap);
      }
    }
  }
  if(!blocks.length) throw userError("한글(hwp) 파일에서 글자를 찾지 못했어요 · 한글에서 HWPX로 저장해 올려주세요");
  assignHeadings(blocks);
  return { text: blocksToMarkdown(blocks), assets: {}, note: "hwp는 글자와 표만 가져왔어요" };
}
