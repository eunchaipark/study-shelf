import { ArrowRight } from "lucide-react";
import { tr } from "../../lang/index.js";
import { closeAllOverlays } from "../../ui/overlays.js";
import { useApp } from "../../hooks/useApp.js";
import { flowEnds } from "../../reader/flow.js";
import { leaveReader } from "../../reader/navigation.js";
import { flowing, paging } from "../../reader/mode.js";
import { activeChapters, chapterIdx, renderChapter } from "../../reader/reader.js";
import { Button } from "../ui/Button.jsx";

/* What comes after the last line. The text used to just stop, and going on
   meant finding the small arrow at the bottom of the screen: here the next
   chapter is the next thing under the thumb. */
export function ReadEnd(){
  useApp();
  const n = activeChapters.length, next = activeChapters[chapterIdx + 1];
  // the chapters follow one another in 이어서, and pages in 쪽 넘김
  if(!n || paging() || (flowing() && !flowEnds())) return null;
  if(next && !flowing()) return (
    <button type="button" className="next-card" id="nextCard" onClick={()=> renderChapter(chapterIdx + 1)}>
      <span className="next-text"><span className="next-k">{tr("go.nextChapter")}</span><span className="next-title">{next.title}</span></span>
      <ArrowRight className="icon" aria-hidden="true" />
    </button>
  );
  return (
    <div className="end-card">
      <span className="next-k">{tr("end.done")}</span>
      <div className="end-acts">
        {n > 1 && <Button onClick={()=> renderChapter(0)}>{tr("end.again")}</Button>}
        <Button onClick={()=>{ closeAllOverlays(); leaveReader(); }}>{tr("reader.back")}</Button>
      </div>
    </div>
  );
}
