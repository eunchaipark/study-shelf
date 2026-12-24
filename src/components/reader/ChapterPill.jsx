import { ALargeSmall, ChevronLeft, ChevronRight, List, X } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { tr } from "../../lang/index.js";
import { drawerOpen, toggleDrawer } from "../../reader/contents-panel.js";
import { endFind, find, stepHit } from "../../reader/find.js";
import { paging } from "../../reader/mode.js";
import { turn } from "../../reader/navigation.js";
import { canTurn, pageCount, pageNo } from "../../reader/pages.js";
import { activeChapters, chapterIdx, readScroll } from "../../reader/reader.js";
import { IconButton } from "../ui/Button.jsx";
import { TypePanel } from "./TypePanel.jsx";

const Step = ({ d, id, label, can, go })=> <button type="button" className="navbtn" id={id} aria-label={label} disabled={!can} onClick={()=> go(d)}>{d < 0 ? <ChevronLeft className="icon" aria-hidden="true" /> : <ChevronRight className="icon" aria-hidden="true" />}</button>;

/* Where you are and the way on. Beside a mouse or on a tablet it is a pill
   over the bottom of the page; on a phone a bar across it, which also has
   the contents and the type settings: all four are under the thumb there,
   where the top of the screen is not. Once a word that was looked for has
   been gone to, the way on is to the next of those. */
export function ChapterPill(){
  useApp();
  const phone = usePhone(), byPage = paging();
  const n = activeChapters.length, c = activeChapters[chapterIdx];
  const back = byPage ? canTurn(-1) : chapterIdx > 0, on = byPage ? canTurn(1) : chapterIdx < n - 1;
  const finding = find.at >= 0;
  const contents = phone && <IconButton icon={List} label={tr("find.open")} id="tocBtn" active={drawerOpen()} aria-expanded={drawerOpen()} onClick={toggleDrawer} />;
  if(finding) return (
    <nav key="find" className={`chapternav${phone ? " across" : ""}`} id="findBar" aria-label={tr("find.move")}>
      {contents}
      <Step d={-1} label={tr("find.prev")} can go={stepHit} />
      <div className="chapter-indicator" role="status"><b>{find.at + 1} / {find.hits.length}{find.more && "+"}</b>{" · " + find.q.trim()}</div>
      <Step d={1} label={tr("find.next")} can go={stepHit} />
      <IconButton icon={X} label={tr("find.end")} className="find-end" onClick={()=>{ endFind(); readScroll.focus({ preventScroll: true }); }} />
    </nav>
  );
  return (
    <nav key="go" className={`chapternav${phone ? " across" : ""}`} aria-label={tr(byPage ? "go.pages" : "go.chapters")}>
      {contents}
      <Step d={-1} id="prevBtn" label={tr(byPage ? "go.prevPage" : "go.prevChapter")} can={back} go={turn} />
      <div className="chapter-indicator" id="chapterIndicator"><b>{byPage ? tr("go.page", { n: pageNo() + 1, all: pageCount() }) : `${chapterIdx + 1} / ${n || 1}`}</b>{c && c.title ? " · " + c.title : ""}</div>
      <Step d={1} id="nextBtn" label={tr(byPage ? "go.nextPage" : "go.nextChapter")} can={on} go={turn} />
      {phone && <TypePanel trigger={<IconButton icon={ALargeSmall} label={tr("type")} id="settingsBtn" />} />}
    </nav>
  );
}
