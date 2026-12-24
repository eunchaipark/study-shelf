import { loadScript } from "../core/load.js";
import { tr } from "../lang/index.js";
import { convertDocx } from "./docx.js";
import { convertHwp } from "./hwp.js";
import { convertHwpx } from "./hwpx.js";
import { convertPdf } from "./pdf.js";
import { convertText } from "./text.js";

/* ---------------- other formats: Word, PDF, 한글, plain text -------------
   Every format becomes what the shelf already knows — markdown text and a
   map of pictures — at the moment it is uploaded. Chapters, highlights,
   ink, search, export and sync then work on it exactly as on a .md file,
   with nothing new for sync to carry. The converters are large and rarely
   needed, so each one is fetched the first time it is used.

   The formats share one intermediate shape, a list of blocks:
     { type:"p", text, size, bold, styleLevel }   a paragraph
     { type:"li", text }                          a bulleted line
     { type:"h", level, text }                    a heading (1–3)
     { type:"table", rows:[[{ parts, colspan, rowspan }]] }
     { type:"img", name }                         a picture in the assets map
   and one writer turns that into markdown. */
export const DOC_EXT_RE = /\.(docx|pdf|hwpx|hwp|txt)$/i;
export function userError(msg){ const e = new Error(msg); e.userMessage = msg; return e; }
// what reads the format couldn't be fetched: nothing is wrong with the file
export const noTool = ()=> Object.assign(userError(tr("convert.noTool")), { again: true });
export const loadTool = (src)=> loadScript(src).catch(()=>{ throw noTool(); });
export async function convertDocument(file, progress){
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1].toLowerCase();
  const buf = await file.arrayBuffer();
  if(ext === "docx") return convertDocx(buf);
  if(ext === "pdf") return convertPdf(buf, progress);
  if(ext === "hwpx") return convertHwpx(buf);
  if(ext === "hwp") return convertHwp(buf);
  if(ext === "txt") return convertText(buf);
  throw userError(tr("convert.unknown"));
}
