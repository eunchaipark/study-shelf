import { loadScript } from "../core/load.js";
import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";
import { downloadBlob, exportFileAsMarkdown, markdownOf, safeName, stamp } from "./backup.js";

// One book is one .md. Several are one .zip: browsers stop a page that
// starts a row of downloads, and the later books would simply not arrive.
export async function exportBooks(books){
  if(books.length === 1) return exportFileAsMarkdown(books[0]);
  try{
    await loadScript("./vendor/jszip/jszip.min.js");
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
    if(!used.size){ toast(tr("book.noText")); return; }
    downloadBlob("study-shelf-" + stamp() + ".zip", await zip.generateAsync({ type: "blob", compression: "DEFLATE" }));
    if(missing) toast(tr("export.missing", { n: missing }));
  }catch(e){
    console.warn("export failed", e);
    toast(tr("export.failed"));
  }
}
