/* ---------------- the way back ----------------
   A tap on the wrong chapter in the contents, a swipe that was meant as a
   scroll: the book remembers only where it is now, and the line that was
   being read was gone. Leaving a chapter part-way offers it back. */
import { readerScreenVisible } from "../app/screens.js";
import { tr } from "../lang/index.js";
import { toast } from "../ui/toast.js";
import { bookmarkBlock, currentAnchor } from "./bookmarks.js";
import { readerBlocks } from "./highlights.js";
import { paging } from "./mode.js";
import { pageCount, pageNo } from "./pages.js";
import { goTo } from "./place.js";
import { chapterFrac, saveSoon } from "./progress.js";
import { activeFile, chapterIdx, openBook, renderChapter } from "./reader.js";

// begun and not finished: neither at its first lines nor at its last
function midway(){
  if(paging()) return pageNo() > 0 && pageNo() < pageCount() - 1;
  const frac = chapterFrac();
  return frac > 0.02 && frac < 0.96;
}
// to a place in the open book: { ch, b, o, t }
export function goToPlace(p){
  if(p.ch !== chapterIdx){ renderChapter(p.ch, { at: p, announce: false }); return; }
  const blocks = readerBlocks(), i = bookmarkBlock(p, blocks);
  if(i >= 0){ goTo(blocks[i], p.o); saveSoon(); }
}
// why: what is said of it where the way back is wanted from anywhere — a link
// in the text was followed, another device had read on.
export function offerWayBack(go, why, back = tr("jump.back")){
  const id = activeFile && activeFile.id, from = chapterIdx, place = why || midway() ? currentAnchor() : null;
  go();
  if(!place || !activeFile || activeFile.id !== id || (chapterIdx === from && !why)) return;
  toast(why || tr("jump.moved"), back, async ()=>{
    if(!activeFile || activeFile.id !== id || !readerScreenVisible()) await openBook(id);
    if(activeFile && activeFile.id === id) goToPlace({ ch: from, ...place });
  }, true);
}
