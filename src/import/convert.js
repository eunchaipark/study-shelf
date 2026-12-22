import { convertDocx } from "./docx.js";
import { convertHwp } from "./hwp.js";
import { convertHwpx } from "./hwpx.js";
import { convertPdf } from "./pdf.js";

/* ---------------- other formats: Word, PDF, 한글 ------------------------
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
export const DOC_EXT_RE = /\.(docx|pdf|hwpx|hwp)$/i;
export function userError(msg){ const e = new Error(msg); e.userMessage = msg; return e; }
export const scriptLoads = new Map();
export function loadScriptOnce(src){
  if(!scriptLoads.has(src)){
    scriptLoads.set(src, new Promise((resolve, reject)=>{
      const s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.onload = ()=> resolve();
      // forgotten on failure, so the next upload tries again
      s.onerror = ()=>{ scriptLoads.delete(src); s.remove(); reject(userError("변환 도구를 불러오지 못했어요 · 연결을 확인해주세요")); };
      document.head.appendChild(s);
    }));
  }
  return scriptLoads.get(src);
}
export async function convertDocument(file, progress){
  const ext = (file.name.match(/\.([^.]+)$/) || [])[1].toLowerCase();
  const buf = await file.arrayBuffer();
  if(ext === "docx") return convertDocx(buf);
  if(ext === "pdf") return convertPdf(buf, progress);
  if(ext === "hwpx") return convertHwpx(buf);
  if(ext === "hwp") return convertHwp(buf);
  throw userError("이 형식은 아직 읽을 수 없어요");
}
