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
      const file = path.join(outDir, "sw.js");
      const src = fs.readFileSync("public/sw.js", "utf8");
      // the cache is named after the build as well as the version, so a build
      // never writes into the cache a page is being served from
      const build = createHash("sha256").update(made.join()).digest("hex").slice(0, 8);
      const out = src.replaceAll("__VERSION__", version).replaceAll("__BUILD__", build).replace("/* __BUILD_FILES__ */", made.map((f)=> JSON.stringify("./" + f)).join(", "));
      if(/__(VERSION|BUILD|BUILD_FILES)__/.test(out)) throw new Error("sw.js still has a placeholder");
      fs.writeFileSync(file, out);
    },
  };
}

export default defineConfig({
  base: "./",                       // served from /study-shelf/
  plugins: [react(), serviceWorker()],
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: { outDir: "dist", emptyOutDir: true, target: "es2021", chunkSizeWarningLimit: 900 },
});
