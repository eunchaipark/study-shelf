import { files, libraryReady, persistFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { cleanTitle, labelTitle, genId } from "../core/text.js";
import { DOC_EXT_RE, convertDocument } from "./convert.js";
import { newBookFolderId } from "../library/folders.js";
import { chapterChunks } from "../reader/chapters.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

export function readFileAsDataURL(file){
  return new Promise((resolve, reject)=>{
    const r = new FileReader();
    r.onload = ()=> resolve(r.result);
    r.onerror = ()=> reject(r.error);
    r.readAsDataURL(file);
  });
}
export const IMAGE_EXT_RE = /\.(png|jpe?g|gif|webp|svg)$/i;
// A drop/pick can contain one or more .md files plus the images they
// reference by relative path (no folder upload, so images just ride along
// in the same batch) — collect the images first, then thread them through
// to each .md file so <img src="local.png"> can resolve to a data: URL.
export async function handleFileBatch(fileList){
  const mdFiles = fileList.filter(f=> /\.(md|markdown)$/i.test(f.name));
  const docFiles = fileList.filter(f=> DOC_EXT_RE.test(f.name));
  const assetFiles = fileList.filter(f=> IMAGE_EXT_RE.test(f.name));
  if(mdFiles.length===0 && docFiles.length===0){
    if(fileList.length) toast(assetFiles.length
      ? "이미지는 마크다운 파일과 함께 올려주세요"
      : "마크다운, 워드(docx), PDF, 한글(hwpx·hwp) 파일을 서재에 추가할 수 있어요");
    return;
  }
  let assetMap = {};
  if(assetFiles.length && mdFiles.length){
    for(const af of assetFiles){
      try{ assetMap[af.name] = await readFileAsDataURL(af); }catch(e){}
    }
  }
  for(const mf of mdFiles) await handleFile(mf, assetMap);
  for(const df of docFiles) await handleDocument(df);
}
export function handleFile(file, assetMap){
  if(!file) return Promise.resolve();
  if(!/\.(md|markdown)$/i.test(file.name) && file.type !== "text/markdown" && file.type !== "text/plain") return Promise.resolve();
  return new Promise((resolve)=>{
    const reader = new FileReader();
    reader.onload = async (e)=>{
      try{
        await libraryReady;
        const text = decodeText(e.target.result);
        const title = labelTitle(cleanTitle(firstH1(text))) || labelTitle(file.name.replace(/\.(md|markdown)$/i,"")) || "제목 없음";
        await addBook(file.name, title, text, assetMap);
      }finally{ resolve(); }
    };
    // without this the promise never settles and every file queued behind
    // this one is dropped too
    reader.onerror = ()=>{ toast("\""+file.name+"\" 파일을 읽지 못했어요"); resolve(); };
    reader.readAsArrayBuffer(file);
  });
}
// Puts a book on the shelf: text, the pictures it names, and its record.
// Returns whether it got there.
export async function addBook(fileName, title, text, assetMap){
  const id = genId();
  const chapters = chapterChunks(text, title); // count-only; images resolved at read time
  // a book whose text could not be stored must not go on the shelf: it
  // could never be opened, and every sync would fail trying to upload it
  try{ await S.put("file-content:"+id, text); }
  catch(err){ toast("\""+fileName+"\"을 저장하지 못했어요 · 기기 저장 공간을 확인해주세요"); return false; }
  if(assetMap && Object.keys(assetMap).length){
    const used = {};
    Object.keys(assetMap).forEach(name=>{ if(mdRefersTo(text, name)) used[name] = assetMap[name]; });
    if(Object.keys(used).length){ try{ await S.put("assets:"+id, used); }catch(err){} }
  }
  const now = Date.now();
  files.push({
    id, name: fileName, title,
    folderId: newBookFolderId(),
    chapterCount: chapters.length,
    createdTs: now,
    updatedTs: now,
    contentTs: now,
    // no theme of its own yet, so it opens in the one that suits the
    // screen (night on a dark one) rather than always a white page
    progress: {chapterIdx:0, pct:0}
  });
  await persistFiles();
  renderAll();
  return true;
}
// Word, PDF and 한글 files are turned into a book here, once, at upload.
export async function handleDocument(file){
  await libraryReady;
  const label = "\"" + file.name + "\"";
  toast(label + " 변환 중…");
  let out;
  try{
    out = await convertDocument(file, (done, total)=> toast(label + " 변환 중… " + done + " / " + total + "쪽"));
  }catch(e){
    console.warn("convert failed", file.name, e);
    toast(e && e.userMessage ? e.userMessage : label + "을 변환하지 못했어요");
    return;
  }
  if(!out || !out.text.trim()){ toast(label + "에서 읽을 수 있는 글자를 찾지 못했어요"); return; }
  // The file's name is its title — unless the name itself arrived broken
  // (a zip made on a Korean PC and opened elsewhere turns 한글 into "���"):
  // then the document's first heading names it instead.
  let title = labelTitle(file.name.replace(/\.[^.]+$/, ""));
  if(!title || /�/.test(title)) title = labelTitle(cleanTitle(firstH1(out.text))) || labelTitle(title.replace(/�+/g, "")) || "제목 없음";
  if(await addBook(file.name, title, out.text, out.assets)){
    toast(label + "을 서재에 추가했어요" + (out.note ? " · " + out.note : ""));
  }
}
// Notes saved by older Windows tools are often CP949 rather than UTF-8,
// and read as UTF-8 every Korean character came out as "�". A byte-order
// mark decides first (Notepad's "Unicode" is UTF-16); then UTF-8, strictly;
// and CP949 only when UTF-8 fails nearly everywhere there is non-ASCII
// text — one stray byte in a UTF-8 note is one "�", not a CP949 file.
export function decodeText(buf){
  const b = new Uint8Array(buf);
  if(b[0] === 0xFF && b[1] === 0xFE) return new TextDecoder("utf-16le").decode(buf);
  if(b[0] === 0xFE && b[1] === 0xFF) return new TextDecoder("utf-16be").decode(buf);
  try{ return new TextDecoder("utf-8", { fatal: true }).decode(buf); }catch(e){}
  const loose = new TextDecoder("utf-8").decode(buf);
  let nonAscii = 0;
  for(let i = 0; i < b.length; i++) if(b[i] >= 0x80) nonAscii++;
  const broken = (loose.match(/�/g) || []).length;
  if(broken >= Math.max(2, nonAscii * 0.3)){
    try{ return new TextDecoder("euc-kr").decode(buf); }catch(e){}
  }
  return loose;
}
// The book's title: its first "# " heading outside a code block. A plain
// pattern match also found "# install deps" inside a shell snippet, and
// let a lone "#" take the next line as the title.
export function firstH1(text){
  let fence = null;
  for(const line of text.split("\n")){
    const m = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if(m){
      if(!fence) fence = m[1];
      else if(m[1][0] === fence[0] && m[1].length >= fence.length) fence = null;
      continue;
    }
    if(fence) continue;
    const h = line.match(/^#[ \t]+(.*\S)/);
    if(h) return h[1];
  }
  return "";
}
// Whether the markdown names this picture, either as typed or
// percent-encoded: Obsidian writes "Pasted image 1.png" as
// "Pasted%20image%201.png", and the reader already decodes that when it
// looks the picture up — but the picture had been thrown away at upload.
export function mdRefersTo(text, name){
  if(text.includes(name)) return true;
  try{ return text.includes(encodeURI(name)) || text.includes(encodeURIComponent(name)); }
  catch(e){ return false; }
}
