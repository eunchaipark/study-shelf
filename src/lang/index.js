/* The words on the screens: one file to a language, named after it ("en",
   "zh-Hans"). A file more is a language more, and nothing else has to know
   of it; what it leaves out is filled in from en.json by the build.
   Which one it is was settled in index.html, before the first paint. Picking
   another in 설정 loads the page again, so a text may be asked for once, as
   its module is read, and kept. */
const files = import.meta.glob("./*.json", { import: "default" });
export const LANGS = Object.keys(files).map((f)=> f.slice(2, -5));
export const LANG = document.documentElement.lang || "en";
// the device's own kind of it, for dates and the order of names (some give one no Intl takes)
const known = (l)=>{ try{ return Intl.getCanonicalLocales(l).length > 0; }catch(e){ return false; } };
export const LOCALE = (navigator.languages || []).find((l)=> l.split("-")[0] === LANG.split("-")[0] && known(l)) || LANG;
const forms = new Intl.PluralRules(LANG);
let words = {};

// before anything else of the app is loaded (main.jsx)
export async function speak(){ words = await files["./" + LANG + ".json"](); }

/* A text by its name. {n} and the like in it are filled in from vals; one
   that is worded differently for one and for many has a form for each, and n
   says which. */
export function tr(key, vals = {}){
  let text = words[key];
  if(text && typeof text === "object") text = text[forms.select(vals.n)] || text.other;
  return text === undefined ? key : text.replace(/\{(\w+)\}/g, (hole, name)=> name in vals ? vals[name] : hole);
}
