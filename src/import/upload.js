import { bookData, readBook } from "../core/books.js";
import { later } from "../core/clock.js";
import { picturesIn } from "../core/pictures.js";
import { files, keepFiles, libraryReady, setFiles } from "../core/state.js";
import { S } from "../core/storage.js";
import { cleanTitle, labelTitle, genId } from "../core/text.js";
import { editorOpen } from "../editor/editor.js";
import { tr } from "../lang/index.js";
import { DOC_EXT_RE, convertDocument } from "./convert.js";
import { decodeText } from "./text.js";
import { newBookFolderId } from "../library/folders.js";
import { chapterChunks } from "../reader/chapters.js";
import { openBook } from "../reader/reader.js";
import { fileContentTs } from "../sync/merge.js";
import { renderAll } from "../ui/store.js";
import { toast } from "../ui/toast.js";

// What was shared with the app, opened with it or let go over an open book was
// meant to be read: one book opens at once, though not over a note that is
// being written.
export async function takeIn(list, left){
  const ids = await handleFileBatch(list, left);
  if(ids.length === 1 && !editorOpen()) openBook(ids[0]);
}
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
// Answers with the books they became. left: takes the files that aren't on the
// shelf now but may well be another time (no room, no connection).
export async function handleFileBatch(fileList, left = []){
  const mdFiles = fileList.filter(f=> /\.(md|markdown)$/i.test(f.name));
  const docFiles = fileList.filter(f=> DOC_EXT_RE.test(f.name));
  const assetFiles = fileList.filter(f=> IMAGE_EXT_RE.test(f.name));
  if(mdFiles.length===0 && docFiles.length===0){
    if(fileList.length) toast(assetFiles.length
      ? tr("upload.imagesAlone")
      : tr("upload.kinds"));
    return [];
  }
  let assetMap = {};
  if(assetFiles.length && mdFiles.length){
    for(const af of assetFiles){
      try{ assetMap[af.name] = await readFileAsDataURL(af); }catch(e){}
    }
  }
  const made = [];
  for(const mf of mdFiles) made.push(await handleFile(mf, assetMap, left));
  if(left.length) left.push(...assetFiles);
  for(const df of docFiles) made.push(await handleDocument(df, left));
  return made.filter(Boolean);
}
function handleFile(file, assetMap, left){
  return new Promise((resolve)=>{
    const reader = new FileReader();
    let id = null;
    reader.onload = async (e)=>{
      try{
        await libraryReady;
        const text = decodeText(e.target.result);
        const title = labelTitle(cleanTitle(firstH1(text))) || labelTitle(file.name.replace(/\.(md|markdown)$/i,"")) || tr("untitled");
        const book = await addBook(file.name, title, text, assetMap);
        id = book.id;
        if(!id) left.push(file);
        else if(!book.had && editorOpen()) toast(tr("upload.added", { name: file.name }));      // nobody sees it arrive
      }finally{ resolve(id); }
    };
    // without this the promise never settles and every file queued behind
    // this one is dropped too
    reader.onerror = ()=>{ toast(tr("upload.notRead", { name: file.name })); resolve(null); };
    reader.readAsArrayBuffer(file);
  });
}
// Puts a book on the shelf: text, the pictures it names, and its record.
// { id } of it, had: true if it was there already; no id if there is no room.
async function addBook(fileName, title, text, assetMap){
  const pics = picturesIn(text, assetMap), noRoom = ()=>{ toast(tr("upload.noRoom", { name: fileName })); return {}; };
  // the same file, unchanged, is the same book
  for(const f of files) if(f.name === fileName && await S.get("file-content:"+f.id) === text){
    let added;
    try{ added = pics && await addPictures(f, pics); }catch(e){ return noRoom(); }
    const go = editorOpen() ? [] : [tr("open"), ()=> openBook(f.id), true];
    toast(added ? tr("upload.picturesIn") : tr("upload.had"), ...go);
    return { id: f.id, had: true };
  }
  const now = Date.now(), rec = {
    id: genId(), name: fileName, title,
    folderId: newBookFolderId(),
    chapterCount: chapterChunks(text, title).length,
    createdTs: now,
    updatedTs: now,
    contentTs: now,
    // no theme of its own yet, so it opens in the one that suits the
    // screen (night on a dark one) rather than always a white page
    progress: {chapterIdx:0, pct:0}
  };
  // a book that could not be stored must not stay on the shelf: it could
  // never be opened, and every sync would fail trying to upload it
  files.push(rec);
  try{ await keepFiles(bookData(rec.id, text, pics)); }
  catch(e){ setFiles(files.filter(x=> x !== rec)); return noRoom(); }
  renderAll();
  return { id: rec.id };
}
// The text was taken in without its pictures, and comes again with them.
async function addPictures(f, pics){
  for(;;){
    const { pics: had, at } = await readBook(f);
    if(!Object.keys(pics).some(k=> had[k] !== pics[k])) return false;
    if(fileContentTs(f) !== at) continue;
    const { contentTs, updatedTs } = f, now = later(Math.max(at, updatedTs || 0));
    f.contentTs = f.updatedTs = now;
    try{ await keepFiles({ ["assets:"+f.id]: { ...had, ...pics } }); }
    catch(e){
      if(f.contentTs === now) f.contentTs = contentTs;
      if(f.updatedTs === now) f.updatedTs = updatedTs;
      throw e;
    }
    return true;
  }
}
// Word, PDF and 한글 files are turned into a book here, once, at upload.
async function handleDocument(file, left){
  await libraryReady;
  const name = file.name;
  toast(tr("upload.converting", { name }));
  let out;
  try{
    out = await convertDocument(file, (done, total)=> toast(tr("upload.convertingPages", { name, n: done, all: total })));
  }catch(e){
    console.warn("convert failed", file.name, e);
    if((e && e.again) || !navigator.onLine) left.push(file);
    toast(e && e.userMessage ? e.userMessage : tr("upload.notConverted", { name }));
    return;
  }
  if(!out || !out.text.trim()){ toast(tr("upload.noText", { name })); return; }
  // The file's name is its title — unless the name itself arrived broken
  // (a zip made on a Korean PC and opened elsewhere turns 한글 into "���"):
  // then the document's first heading names it instead.
  let title = labelTitle(file.name.replace(/\.[^.]+$/, ""));
  if(!title || /�/.test(title)) title = labelTitle(cleanTitle(firstH1(out.text))) || labelTitle(title.replace(/�+/g, "")) || tr("untitled");
  const { id, had } = await addBook(file.name, title, out.text, out.assets);
  if(!id) left.push(file);
  else if(!had) toast(tr("upload.added", { name }) + (out.note ? " · " + out.note : ""));
  return id;
}
// The book's title: its first "# " heading outside a code block. A plain
// pattern match also found "# install deps" inside a shell snippet, and
// let a lone "#" take the next line as the title.
function firstH1(text){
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
