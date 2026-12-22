import { loadScriptOnce } from "../import/convert.js";
import { toast } from "../ui/toast.js";
import { downloadBlob, exportFileAsMarkdown, markdownOf, safeName, stamp } from "./backup.js";

// One book is one .md. Several are one .zip: browsers stop a page that
// starts a row of downloads, and the later books would simply not arrive.
export async function exportBooks(books){
  if(books.length === 1) return exportFileAsMarkdown(books[0]);
  try{
    await loadScriptOnce("./vendor/jszip/jszip.min.js");
    const zip = new JSZip(), used = new Set();
    let missing = 0;
    for(const f of books){
      const text = await markdownOf(f);
      if(text == null){ missing++; continue; }
      const base = safeName(f.title);
      let name = base, n = 2;
      while(used.has(name.toLowerCase())) name = base + " (" + n++ + ")";
      used.add(name.toLowerCase());
      zip.file(name + ".md", text);
    }
    if(!used.size){ toast("본문을 찾을 수 없어요"); return; }
    downloadBlob("study-shelf-" + stamp() + ".zip", await zip.generateAsync({ type: "blob", compression: "DEFLATE" }));
    if(missing) toast(missing + "권은 본문이 아직 없어서 빠졌어요");
  }catch(e){
    console.warn("export failed", e);
    toast("저장하지 못했어요. 다시 시도해 주세요");
  }
}
