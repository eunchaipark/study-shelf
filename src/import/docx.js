import { tr } from "../lang/index.js";
import { loadTool } from "./convert.js";

/* ---- Word (.docx) ---- */
export async function convertDocx(buf){
  await loadTool("./vendor/mammoth/mammoth.browser.min.js");
  await loadTool("./vendor/turndown/turndown.js");
  await loadTool("./vendor/turndown/turndown-plugin-gfm.js");
  const assets = {};
  let n = 0, skipped = 0;
  const result = await mammoth.convertToHtml({ arrayBuffer: buf }, {
    // Korean Word names its built-in styles in Korean
    styleMap: [
      "p[style-name='제목 1'] => h1:fresh", "p[style-name='제목 2'] => h2:fresh", "p[style-name='제목 3'] => h3:fresh",
      "p[style-name='제목'] => h1:fresh", "p[style-name='Title'] => h1:fresh", "p[style-name='부제'] => h2:fresh", "p[style-name='Subtitle'] => h2:fresh",
    ],
    convertImage: mammoth.images.imgElement(async (image)=>{
      const type = image.contentType || "";
      // EMF/WMF drawings exist only in Office; a browser can't show them
      if(!/^image\/(png|jpe?g|gif|webp|svg\+xml|bmp)$/i.test(type)){ skipped++; return { src: "" }; }
      const b64 = await image.read("base64");
      const ext = type.split("/")[1].replace("jpeg", "jpg").replace("svg+xml", "svg");
      const name = "image-" + (++n) + "." + ext;
      assets[name] = "data:" + type + ";base64," + b64;
      return { src: name, alt: image.altText || "" };
    }),
  });
  const td = new TurndownService({ headingStyle: "atx", codeBlockStyle: "fenced", bulletListMarker: "-", emDelimiter: "*" });
  // Word tables hold paragraphs, lists and pictures in their cells, which a
  // markdown table can't — written as one they fell apart. They stay HTML.
  td.use([turndownPluginGfm.strikethrough, turndownPluginGfm.taskListItems]);
  td.addRule("docTable", {
    filter: "table",
    // a "*" in one cell and another in the next paired up as emphasis
    // across the cell border, and both vanished
    replacement: (content, node)=> "\n\n" + node.outerHTML.replace(/^<table\b/i, '<table class="doc-table"').replace(/\n+/g, " ").replace(/\*/g, "&#42;") + "\n\n",
  });
  td.addRule("noEmptyImages", { filter: (node)=> node.nodeName === "IMG" && !node.getAttribute("src"), replacement: ()=> "" });
  // headings deeper than 3 read as bold lines; they would not split chapters anyway
  td.addRule("deepHeadings", { filter: ["h4", "h5", "h6"], replacement: (content)=> content.trim() ? "\n\n**" + content.trim() + "**\n\n" : "" });
  let text = td.turndown(result.value || "");
  // a price is not a formula; and a typed "*", which turndown writes as
  // "\*", is an entity, since "\*" still pairs up as emphasis when a
  // letter follows ("/tmp/\*.log /var/\*log")
  text = text.replace(/\$/g, "&#36;").replace(/\\([\s\S])/g, (m, c)=> c === "*" ? "&#42;" : m);
  return { text, assets, note: skipped ? tr("convert.picturesOut", { n: skipped }) : "" };
}
