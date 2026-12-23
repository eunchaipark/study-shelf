import { ALargeSmall, ChevronLeft, ChevronRight, List, X } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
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
  const unit = byPage ? "쪽" : "장", finding = find.at >= 0;
  const contents = phone && <IconButton icon={List} label="목차와 찾기" id="tocBtn" active={drawerOpen()} aria-expanded={drawerOpen()} onClick={toggleDrawer} />;
  if(finding) return (
    <nav key="find" className={`chapternav${phone ? " across" : ""}`} id="findBar" aria-label="찾은 곳 이동">
      {contents}
      <Step d={-1} label="이전에 찾은 곳" can go={stepHit} />
      <div className="chapter-indicator" role="status"><b>{find.at + 1} / {find.hits.length}{find.more && "+"}</b>{" · " + find.q.trim()}</div>
      <Step d={1} label="다음에 찾은 곳" can go={stepHit} />
      <IconButton icon={X} label="찾기 끝내기" className="find-end" onClick={()=>{ endFind(); readScroll.focus({ preventScroll: true }); }} />
    </nav>
  );
  return (
    <nav key="go" className={`chapternav${phone ? " across" : ""}`} aria-label={`${unit} 이동`}>
      {contents}
      <Step d={-1} id="prevBtn" label={`이전 ${unit}`} can={back} go={turn} />
      <div className="chapter-indicator" id="chapterIndicator"><b>{byPage ? `${pageNo() + 1} / ${pageCount()}쪽` : `${chapterIdx + 1} / ${n || 1}`}</b>{c && c.title ? " · " + c.title : ""}</div>
      <Step d={1} id="nextBtn" label={`다음 ${unit}`} can={on} go={turn} />
      {phone && <TypePanel trigger={<IconButton icon={ALargeSmall} label="글자와 읽기 방식" id="settingsBtn" />} />}
    </nav>
  );
}
