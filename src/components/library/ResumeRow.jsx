import { libView, searchQuery, sortMode } from "../../core/state.js";
import { tr } from "../../lang/index.js";
import { progressWords } from "../../library/covers.js";
import { bookPct, latest, readingNow } from "../../library/view.js";
import { openBook } from "../../reader/reader.js";
import { Progress } from "./BookCard.jsx";
import { Cover } from "./Cover.jsx";
import { isFilter } from "./ShelfHead.jsx";

/* The way back into the book being read, when that isn't the first cover on
   the shelf anyway: in another order, or behind books that have just been
   added. The last one read on a phone, and up to three where they fit side
   by side (library.css). Where 읽는 중 and 다 읽음 are under it, it stays for
   those too, and while books are being picked it stays out of reach: taking
   it away moved everything up under the finger. */
export function ResumeRow({ layout, inert }){
  if(searchQuery.trim() || !(layout === "side" ? libView === "all" : isFilter(libView))) return null;
  const list = readingNow().slice(0, 3);
  if(!list.length || (sortMode === "recent" && latest() === list[0])) return null;
  return (
    <section className="resume-sec" id="resumeSec" aria-labelledby="resumeTitle" inert={inert}>
      <h2 className="sec-label" id="resumeTitle">{tr("resume")}</h2>
      <div className="resume-row" id="resumeRow">
        {list.map(f=> (
          <button type="button" key={f.id} className="resume-card" aria-label={tr("resume.book", { title: f.title, state: progressWords(f) })} onClick={()=> openBook(f.id)}>
            <Cover f={f} />
            <span className="resume-info"><span className="resume-title">{f.title}</span><Progress value={bookPct(f)} /></span>
          </button>
        ))}
      </div>
    </section>
  );
}
