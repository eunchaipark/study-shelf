/* How a book is read on this device: a chapter at a time (장별), the whole
   book in one scroll (이어서), or a screenful at a time (쪽 넘김). Kept on
   the device and not synced: a phone is scrolled with a thumb, a tablet is
   turned like a book, and one shouldn't decide for the other. */
import { local } from "../core/local.js";
import { tr } from "../lang/index.js";

export const MODES = [
  { value: "chapter", label: tr("mode.chapter"), note: tr("mode.chapterNote") },
  { value: "scroll", label: tr("mode.scroll"), note: tr("mode.scrollNote") },
  { value: "page", label: tr("mode.page"), note: tr("mode.pageNote"), mouseNote: tr("mode.pageMouse") },
];
const KEY = "reader.mode";
let mode = local.get(KEY);
if(!MODES.some(m=> m.value === mode)) mode = "chapter";

export function readMode(){ return mode; }
export const paging = ()=> mode === "page";
export const flowing = ()=> mode === "scroll";
export function storeMode(m){
  mode = m;
  local.set(KEY, m);
}
