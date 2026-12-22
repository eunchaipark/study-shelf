import { ALargeSmall, ChevronLeft, ChevronRight, List } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { drawerOpen, toggleDrawer } from "../../reader/contents-panel.js";
import { paging } from "../../reader/mode.js";
import { turn } from "../../reader/navigation.js";
import { canTurn, pageCount, pageNo } from "../../reader/pages.js";
import { activeChapters, chapterIdx } from "../../reader/reader.js";
import { IconButton } from "../ui/Button.jsx";
import { TypePanel } from "./TypePanel.jsx";

/* Where you are and the way on. Beside a mouse or on a tablet it is a pill
   over the bottom of the page; on a phone a bar across it, which also has
   the contents and the type settings: all four are under the thumb there,
   where the top of the screen is not. */
export function ChapterPill(){
  useApp();
  const phone = usePhone(), byPage = paging();
  const n = activeChapters.length, c = activeChapters[chapterIdx];
  const back = byPage ? canTurn(-1) : chapterIdx > 0, on = byPage ? canTurn(1) : chapterIdx < n - 1;
  const unit = byPage ? "쪽" : "장";
  return (
    <nav className={`chapternav${phone ? " across" : ""}`} aria-label={`${unit} 이동`}>
      {phone && <IconButton icon={List} label="목차와 책갈피" id="tocBtn" active={drawerOpen()} aria-expanded={drawerOpen()} onClick={toggleDrawer} />}
      <button type="button" className="navbtn" id="prevBtn" aria-label={`이전 ${unit}`} disabled={!back} onClick={()=> turn(-1)}><ChevronLeft className="icon" aria-hidden="true" /></button>
      <div className="chapter-indicator" id="chapterIndicator"><b>{byPage ? `${pageNo() + 1} / ${pageCount()}쪽` : `${chapterIdx + 1} / ${n || 1}`}</b>{c && c.title ? " · " + c.title : ""}</div>
      <button type="button" className="navbtn" id="nextBtn" aria-label={`다음 ${unit}`} disabled={!on} onClick={()=> turn(1)}><ChevronRight className="icon" aria-hidden="true" /></button>
      {phone && <TypePanel trigger={<IconButton icon={ALargeSmall} label="글자와 읽기 방식" id="settingsBtn" />} />}
    </nav>
  );
}
