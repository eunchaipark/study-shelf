/* How a book is read on this device: a chapter at a time (장별), the whole
   book in one scroll (이어서), or a screenful at a time (쪽 넘김). Kept on
   the device and not synced: a phone is scrolled with a thumb, a tablet is
   turned like a book, and one shouldn't decide for the other. */
export const MODES = [
  { value: "chapter", label: "장별", note: "한 장씩 내려 읽고, 옆으로 밀어 다음 장으로 가요" },
  { value: "scroll", label: "이어서", note: "장이 끊기지 않게 책 전체를 쭉 내려 읽어요" },
  { value: "page", label: "쪽 넘김", note: "화면에 맞춰 한 쪽씩, 양옆을 누르거나 밀어서 넘겨요", mouseNote: "화면에 맞춰 한 쪽씩, 방향키나 휠로 넘겨요" },
];
const KEY = "reader.mode";
let mode = "chapter";
try{ const m = localStorage.getItem(KEY); if(MODES.some(x=> x.value === m)) mode = m; }catch(e){}

export function readMode(){ return mode; }
export const paging = ()=> mode === "page";
export const flowing = ()=> mode === "scroll";
export function storeMode(m){
  mode = m;
  try{ localStorage.setItem(KEY, m); }catch(e){}
}
