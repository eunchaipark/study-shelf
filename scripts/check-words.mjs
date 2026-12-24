// The languages in src/lang against each other and against the code.
//   npm run check
// en.json is the measure: what another file leaves out is said in English.
// Stops at a text the code asks for that isn't there, one nothing asks for,
// one that lost or gained a {hole} or a link, a plural form its language doesn't have,
// and words written into the code instead of the files.
import fs from "node:fs";
import path from "node:path";
import { parseSync } from "vite";

const dir = "src/lang", wrong = [], notes = [];
const words = Object.fromEntries(fs.readdirSync(dir).filter((f)=> f.endsWith(".json")).map((f)=> {
  const raw = fs.readFileSync(path.join(dir, f), "utf8"), said = JSON.parse(raw);
  const names = [...raw.matchAll(/^  "([^"]+)":/gm)].map((m)=> m[1]);
  names.filter((k, i)=> names.indexOf(k) !== i).forEach((k)=> wrong.push(`${f}: "${k}" is there twice`));
  return [f.slice(0, -5), said];
}));
const en = words.en, holes = (text)=> [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m)=> m[1]))].sort().join();
const whole = (said)=> typeof said === "string" ? said : said.other || "";
const links = (text)=> text.split("<a>").length - 1, open = (text)=> /<\/?[ab]>/.test(text.replace(/<([ab])>[^<]*<\/\1>/g, ""));

for(const [lang, said] of Object.entries(words)){
  const file = lang + ".json", forms = new Intl.PluralRules(lang).resolvedOptions().pluralCategories;
  if(Intl.getCanonicalLocales(lang)[0] !== lang) wrong.push(`${file}: the name should be ${Intl.getCanonicalLocales(lang)[0]}.json`);
  const left = Object.keys(en).filter((k)=> !(k in said));
  if(left.length) notes.push(`${file}: ${left.length} of ${Object.keys(en).length} texts are said in English: ${left.slice(0, 8).join(", ")}${left.length > 8 ? " …" : ""}`);
  for(const [key, text] of Object.entries(said)){
    if(!(key in en)){ wrong.push(`${file}: "${key}" is not in en.json`); continue; }
    if(typeof text === "object"){
      if(!text.other) wrong.push(`${file}: "${key}" has no "other"`);
      Object.keys(text).filter((f)=> !forms.includes(f)).forEach((f)=> wrong.push(`${file}: "${key}" has "${f}", which ${lang} doesn't use (${forms.join(", ")})`));
    }
    if(holes(whole(text)) !== holes(whole(en[key]))) wrong.push(`${file}: "${key}" has {${holes(whole(text))}}, en.json {${holes(whole(en[key]))}}`);
    if(links(whole(text)) !== links(whole(en[key])) || open(whole(text))) wrong.push(`${file}: "${key}" lost a <b> or an <a>, or the end of one`);
    if(!whole(text).trim()) wrong.push(`${file}: "${key}" is empty`);
  }
}

/* The code: every text is asked for by its whole name, tr("…"), so that a
   name can be looked for. */
const walk = (d)=> fs.readdirSync(d, { withFileTypes: true }).flatMap((e)=> e.isDirectory() ? walk(path.join(d, e.name)) : /\.jsx?$/.test(e.name) ? [path.join(d, e.name)] : []);
const named = new Set(), own = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
// what these look for in other people's documents is no text of the app's, nor
// is what an earlier version kept (reader/progress.js); and one letter alone is
// a key of a Korean keyboard
const ofDocuments = ["src/import/"], kept = ["들어가며"];
for(const file of [...walk("src"), "vite.config.js"]){
  const code = fs.readFileSync(file, "utf8"), { program, errors } = parseSync(file, code), rel = file.replaceAll("\\", "/");
  if(errors.length){ wrong.push(`${rel}: ${errors[0].message}`); continue; }
  const at = (n)=> `${rel}:${code.slice(0, n.start).split("\n").length}`;
  const strings = (n)=> !n ? [] : n.type === "Literal" ? [n] : n.type === "ConditionalExpression" ? [...strings(n.consequent), ...strings(n.alternate)] : n.type === "LogicalExpression" ? [...strings(n.left), ...strings(n.right)] : [];
  (function look(n){
    if(!n || typeof n !== "object") return;
    if(Array.isArray(n)) return n.forEach(look);
    if(n.type === "CallExpression" && n.callee.type === "Identifier" && n.callee.name === "tr")
      strings(n.arguments[0]).filter((s)=> !(s.value in en)).forEach((s)=> wrong.push(`${at(s)}: "${s.value}" is not in en.json`));
    const text = n.type === "Literal" && typeof n.value === "string" ? n.value : n.type === "JSXText" ? n.value : n.type === "TemplateElement" ? n.value.cooked : "";
    if(text in en) named.add(text);
    if(text.length > 1 && own.test(text) && !kept.includes(text) && !ofDocuments.some((d)=> rel.startsWith(d))) wrong.push(`${at(n)}: "${text.trim().slice(0, 40)}" belongs in src/lang`);
    for(const k in n) if(k !== "type") look(n[k]);
  })(program.body);
}
Object.keys(en).filter((k)=> !named.has(k)).forEach((k)=> wrong.push(`en.json: nothing asks for "${k}"`));

notes.forEach((n)=> console.log("  " + n));
wrong.forEach((w)=> console.error("✗ " + w));
console.log(wrong.length ? `${wrong.length} to put right` : `${Object.keys(words).join(", ")}: ${Object.keys(en).length} texts each, all in order`);
process.exit(wrong.length ? 1 : 0);
