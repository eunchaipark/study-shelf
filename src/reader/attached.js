/* Words that are bold with no space around them. By the standard neither of
   "**모델(Model)**과" and "학습**(Training)** 단계" is a bold word: a mark
   between a letter and a sign is the end of something or the beginning, and
   these are on the wrong side. In Korean what follows a word is written onto
   it, so that is how many of them are. The page (chapters.js) and the new
   editor (editor/live/syntax.js) both take them as they are meant, and
   slanted ones with a letter after them. */
const BOLD = /^\*\*(?:[^\s*](?:[^*\n]*?[^\s*])?\*\*|[^*\n]+?\*\*(?=[\p{L}\p{N}]))/u;
const SLANTED = /^\*(?!\s)(?:[^*\n]|\*\*[^\s*][^*\n]*\*\*)+?\*(?=[\p{L}\p{N}])/u, BOTH = /^\*\*\*[^\s*](?:[^*\n]*?[^\s*])?\*\*\*(?!\*)/;
// What is whole may have stars of its own: a link, code, a tag, and a sign that
// is meant as it is. They are covered, letter for letter, as the page's parser
// does it itself.
const WHOLE = /\[[^[\]]*?\]\([^()]*?\)|`[^`]*?`|<[^<>]*?>/g, SIGN = /\\[!-/:-@[-`{-~]/g;
export const covered = (text)=> text.replace(WHOLE, m=> "[" + "a".repeat(m.length - 2) + "]").replace(SIGN, "++");
// After a letter a mark begins words where what follows can: "학습**(Training)**",
// not "10**-3 ~ 10**-5", "p<0.05**, p<0.01**" or "A**+ and B**+", unless letters
// are written onto its end as well ("영하**-3도**로"). Nor where something begins
// after the last mark too, or the first note ends: "A**(n=30), B**(n=28)", "A**(n=30), B**, C".
const PUT = /^[\p{P}$+<=>^`|~]/u, BEGINS = /^(?:[\p{Ps}\p{Pi}#@$&]|~~|(["'])[^\s"'](?:[^"']*[^\s"'])?\1)/u;
const OPEN = /^[\p{Ps}\p{Pi}#@$&]/u, SHUT = /[\p{Pe}\p{Pf}"']$/u, NOTE = /^\([^()]*\)[,;]/;
// text begins with the mark, and is covered; before is the letter in front of
// it ("" for none). { length, n }, n the letters of a mark, or null: then it is
// as the standard says. A mark that ends words before it is not to be asked
// about: the second one of "**이것**, **저것**이" would begin some with a comma.
export function attachedWords(text, before){
  if(before === "*") return null;
  const both = BOTH.exec(text), bold = !both && BOLD.exec(text), m = both || bold || SLANTED.exec(text);
  if(!m) return null;
  const { length } = m[0], k = both ? 3 : bold ? 2 : 1, inside = text.slice(k, length - k), after = text.slice(length, length + 2);
  if(k === 1 && /\s$/.test(inside)) return null;
  if(/\S/.test(before)){
    if(/^\s/.test(inside)) return null;
    const on = /^\p{L}/u.test(after);
    if(PUT.test(inside) && !(BEGINS.test(inside) ? on || SHUT.test(inside) || !(OPEN.test(after) || NOTE.test(inside)) : on && /^\S\S/.test(inside))) return null;
  }
  if(/[\w)\]]/.test(before) && /^[\w(]/.test(after)) return null;      // 2*(3+4)*5
  return { length, n: bold ? 2 : 1 };
}
