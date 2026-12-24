import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The one place the version is written. The page, the service worker and
// the check for a newer deploy all read it from here.
const version = JSON.parse(fs.readFileSync("public/version.json", "utf8")).web;

/* public/sw.js is a template: the build gives it the version and the names
   of the files it made, so what is kept for offline is always exactly what
   the page asks for. */
function serviceWorker(){
  let outDir = "dist";
  return {
    name: "study-shelf-sw",
    apply: "build",
    configResolved(c){ outDir = c.build.outDir; },
    writeBundle(_, bundle){
      const made = Object.keys(bundle).filter((f)=> f !== "index.html" && !f.endsWith(".map"));
      // the new editor is for those who picked it: they fetch it themselves (editor/pane.js)
      const later = made.filter((f)=> /[\\/]editor[\\/]live[\\/]live\.js$/.test(bundle[f].facadeModuleId || ""));
      if(!later.length) throw new Error("the new editor is not a file of its own");
      const file = path.join(outDir, "sw.js");
      const src = fs.readFileSync("public/sw.js", "utf8");
      // the cache is named after the build as well as the version, so a build
      // never writes into the cache a page is being served from
      const build = createHash("sha256").update(made.join()).digest("hex").slice(0, 8);
      const out = src.replaceAll("__VERSION__", version).replaceAll("__BUILD__", build).replace("/* __BUILD_FILES__ */", made.filter((f)=> !later.includes(f)).map((f)=> JSON.stringify("./" + f)).join(", "));
      if(/__(VERSION|BUILD|BUILD_FILES)__/.test(out)) throw new Error("sw.js still has a placeholder");
      fs.writeFileSync(file, out);
    },
  };
}

/* The languages (src/lang). What a file leaves out is said in English; the
   page is told which languages there are, and what each says if the app
   doesn't arrive; and each has a manifest of its own, made from the Korean
   one, for the name and the shortcuts of the installed app. */
function languages(){
  const dir = "src/lang", read = (l)=> JSON.parse(fs.readFileSync(path.join(dir, l + ".json"), "utf8"));
  const all = fs.readdirSync(dir).filter((f)=> f.endsWith(".json")).map((f)=> f.slice(0, -5));
  const words = (l)=> ({ ...read("en"), ...read(l) });
  let building = false;
  return {
    name: "study-shelf-languages",
    enforce: "pre",
    configResolved(c){ building = c.command === "build"; },
    load(id){
      const m = /src[\\/]lang[\\/]([\w-]+)\.json$/.exec(id);
      return m && JSON.stringify(words(m[1]));
    },
    generateBundle(){
      const of = JSON.parse(fs.readFileSync("public/manifest.json", "utf8"));
      for(const l of all){
        if(l === of.lang) continue;
        const w = words(l), [last, note] = of.shortcuts;
        this.emitFile({ type: "asset", fileName: `manifest.${l}.json`, source: JSON.stringify({ ...of, lang: l, description: w["app.about"],
          shortcuts: [{ ...last, name: w.resume }, { ...note, name: w.newNote }] }) });
      }
    },
    transformIndexHtml: {
      order: "post",
      handler(html, { chunk, bundle }){
        const notes = JSON.stringify(Object.fromEntries(all.map((l)=> [l, words(l)["app.failed"]])));
        const out = html.replace('"__BOOT_NOTES__"', notes);
        if(!building) return out;
        // The first script asks for the words, and then for the app itself. Both
        // are sent for at once, the words as soon as it is known in which language.
        const made = (end)=> "./" + Object.values(bundle).find((c)=> c.type === "chunk" && c.facadeModuleId && c.facadeModuleId.replaceAll("\\", "/").endsWith(end)).fileName;
        const files = JSON.stringify(Object.fromEntries(all.map((l)=> [l, made(`/${dir}/${l}.json`)])));
        return { html: out, tags: [
          { tag: "link", attrs: { rel: "modulepreload", crossorigin: true, href: made("/src/start.jsx") }, injectTo: "head" },
          { tag: "script", children: `(function(lang, words){
  words.rel = "modulepreload"; words.crossOrigin = ""; words.href = ${files}[lang];
  document.head.appendChild(words);
  if(lang !== "ko") document.querySelector("link[rel=manifest]").href = "./manifest." + lang + ".json";
})(document.documentElement.lang, document.createElement("link"));`, injectTo: "head" },
        ] };
      },
    },
  };
}

export default defineConfig({
  base: "./",                       // served from /study-shelf/
  plugins: [languages(), react(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2021", chunkSizeWarningLimit: 900 },
});
