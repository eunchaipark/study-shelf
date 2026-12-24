/* Markdown the way the reader takes it (reader/chapters.js): GitHub's kind,
   with formulas, and with words that are bold up to the letters after them
   (reader/attached.js). */
import { Language, defineLanguageFacet, languageDataProp } from "@codemirror/language";
import { Parser, TreeFragment } from "@lezer/common";
import { GFM, InlineContext, parser } from "@lezer/markdown";
import { attachedWords, covered } from "../../reader/attached.js";

// On the page formulas are taken out before anything else is looked at. No
// words are so long that all of a very long paragraph has to be gone through.
const FAR = 2000, { linkStart } = InlineContext;
const bare = (text)=> covered(text.replace(/\$\$[^$\n]+?\$\$|\$(?!\s)[^$\n]*?[^\s$]\$(?!\d)/g, m=> "x".repeat(m.length)));
// what comes after a place, no further than the end of the link it is in
function restOf(cx, pos){
  const text = bare(cx.slice(pos, Math.min(cx.end, pos + FAR)));
  return cx.findOpeningDelimiter(linkStart) === null ? text : text.replace(/^((?:[^[\]]|\[[^[\]]*\])*)\]\([^]*/, "$1");
}
// is there a mark in what is before one that waits for its end
const waiting = (text, n)=> (n > 1 ? /\*\*\S/ : /\*\S/).test(text.replace(n > 1 ? /\*\*[^*\n]+?\*\*/g : /\*\*|\*[^*\n]+?\*/g, "x"));
const Attached = {
  parseInline: [{
    name: "Attached", before: "Emphasis",
    parse(cx, next, pos){
      if(next !== 42) return -1;
      const before = cx.slice(Math.max(cx.offset, pos - 1), pos), m = attachedWords(restOf(cx, pos), before);
      if(!m || (before.trim() && waiting(bare(cx.slice(Math.max(cx.offset, pos - FAR), pos)), m.n))) return -1;
      const { n } = m, to = pos + m.length;
      return cx.addElement(cx.elt(n > 1 ? "StrongEmphasis" : "Emphasis", pos, to, [
        cx.elt("EmphasisMark", pos, pos + n),
        ...cx.parser.parseInline(cx.slice(pos + n, to - n), pos + n),
        cx.elt("EmphasisMark", to - n, to),
      ]));
    },
  }],
};

// "[[1]](https://…)": brackets in the words of a link are words. By themselves
// they are taken for a link, as what they lead to may be said elsewhere, and
// there can't be one in another.
const Brackets = {
  parseInline: [{
    name: "Brackets", before: "LinkEnd",
    parse(cx, next, pos){
      const inner = next === 93 ? cx.findOpeningDelimiter(linkStart) : null;
      let outer = inner === null ? -1 : inner - 1;
      while(outer >= 0 && cx.getDelimiterAt(outer)?.type !== linkStart) outer--;
      if(outer < 0 || !/^\](?![(\[])(?:[^[\]\\]|\\.|\[[^[\]]*\])*\]\(\S/.test(cx.slice(pos, Math.min(cx.end, pos + FAR)))) return -1;
      for(const el of cx.takeContent(inner)) cx.addElement(el);
      return pos + 1;
    },
  }],
};

const starts = (line)=> line.text.startsWith("$$", line.pos);
const Formulas = {
  defineNodes: [{ name: "MathBlock", block: true }, { name: "MathOpen", block: true }, "InlineMath"],
  parseInline: [{
    name: "InlineMath", before: "Escape",
    parse(cx, next, pos){
      if(next !== 36) return -1;
      const rest = cx.slice(pos, cx.end), m = /^\$\$[^$\n]+?\$\$/.exec(rest) || /^\$(?!\s)[^$\n]*?[^\s$]\$(?!\d)/.exec(rest);
      return m ? cx.addElement(cx.elt("InlineMath", pos, pos + m[0].length)) : -1;
    },
  }],
  // On lines of its own. One that isn't closed yet ends with the paragraph
  // (MathOpen), or all the text after it would be part of it.
  parseBlock: [{
    name: "MathBlock", before: "FencedCode",
    endLeaf: (cx, line)=> starts(line) && !/\S/.test(line.text.slice(line.pos + 2).replace(/^[^$]+\$\$/, "")),
    parse(cx, line){
      if(!starts(line)) return false;
      const from = cx.lineStart + line.pos, first = line.text.slice(line.pos + 2).trimEnd();
      let shut = /^[^$]+\$\$$/.test(first);
      if(!shut && first.includes("$$")) return false;        // words after it: part of a paragraph
      while(cx.nextLine() && !shut && line.depth >= cx.depth && /\S/.test(line.text)) shut = line.text.trimEnd().endsWith("$$");
      cx.addElement(cx.elt(shut ? "MathBlock" : "MathOpen", from, cx.prevLineEnd()));
      return true;
    },
  }],
};

// As the text changes, what is after the change is taken over from the tree
// before. From the start of a line on that was the wrong thing to do: with a
// space less before it there may be another block in it. So that line is read again.
class Rereading extends Parser {
  constructor(inner){ super(); this.inner = inner; }
  createParse(input, fragments, ranges){
    const later = (f)=> f.openStart && f.from < f.to ? new TreeFragment(f.from + 1, f.to, f.tree, f.offset, true, f.openEnd) : f;
    return this.inner.createParse(input, fragments.map(later), ranges);
  }
}

const data = defineLanguageFacet({ commentTokens: { block: { open: "<!--", close: "-->" } } });
export const markdown = new Language(data, new Rereading(parser.configure([GFM, Formulas, Attached, Brackets, { props: [languageDataProp.add({ Document: data })] }])), [], "markdown");
