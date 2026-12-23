/* What makes a page of a book's text: the markdown parser, the cleaner that
   goes over what it made, and the code colouring; KaTeX and the type code is
   set in only for a text that has formulas or code. They are half of all the
   script there is, and the shelf needs none of it: read when it is up, or by
   the first book opened. */
import { loadScript, loadStyle } from "../core/load.js";

const quietly = (...loads)=> Promise.all(loads).catch(()=>{});     // the page can do without
export async function pageTools(text = ""){
  const page = ["marked", "purify", "highlight"].map(name=> loadScript("./vendor/" + name + ".min.js"));
  if(text.includes("`")) quietly(loadStyle("https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&display=swap"));
  if(text.includes("$")) page.push(quietly(loadScript("./vendor/katex/katex.min.js"), loadStyle("./vendor/katex/katex.min.css")));
  await Promise.all(page);
}
// 명조: for a page set in it, and for the button that offers it
export const serifFace = ()=> quietly(loadStyle("https://fonts.googleapis.com/css2?family=Noto+Serif+KR:wght@400;500;600;700&display=swap"));
