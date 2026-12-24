/* What makes a page of a book's text: the markdown parser, the cleaner that
   goes over what it made, and the code colouring; KaTeX and the type code is
   set in only for a text that has formulas or code. They are half of all the
   script there is, and the shelf needs none of it: read when it is up, or by
   the first book opened. */
import { loadScript, loadStyle } from "../core/load.js";
import { LANG } from "../lang/index.js";

const quietly = (...loads)=> Promise.all(loads).catch(()=>{});     // the page can do without
export async function pageTools(text = ""){
  const page = ["marked", "purify", "highlight"].map(name=> loadScript("./vendor/" + name + ".min.js"));
  if(text.includes("`")) quietly(loadStyle("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&display=swap"));
  if(text.includes("$")) page.push(quietly(loadScript("./vendor/katex/katex.min.js"), loadStyle("./vendor/katex/katex.min.css")));
  await Promise.all(page);
}
// The face with serifs (명조, 明朝, 宋体) for a text in that language, or in that
// of the screens: for a page set in it, and for the button that offers it.
const SERIF = { ja: "JP", "zh-Hans": "SC", "zh-Hant": "TC" };
export const serifFace = (lang)=> quietly(loadStyle(`https://fonts.googleapis.com/css2?family=Noto+Serif+${SERIF[lang ?? LANG] || "KR"}:wght@400;500;600;700&display=swap`));
