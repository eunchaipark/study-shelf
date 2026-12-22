import { ALargeSmall, ArrowLeft, Bookmark, Download, Ellipsis, Highlighter, PanelLeft, PencilLine, SquarePen } from "lucide-react";
import { openEditor } from "../../editor/editor.js";
import { useApp } from "../../hooks/useApp.js";
import { useMediaQuery, usePhone } from "../../hooks/useMediaQuery.js";
import { penMode } from "../../ink/ink.js";
import { setPenMode } from "../../ink/tools.js";
import { exportFileAsMarkdown } from "../../library/backup.js";
import { bookmarkHere, toggleBookmark } from "../../reader/bookmarks.js";
import { drawerOpen, toggleDrawer } from "../../reader/contents-panel.js";
import { leaveReader } from "../../reader/navigation.js";
import { activeFile } from "../../reader/reader.js";
import { closeAllOverlays } from "../../ui/overlays.js";
import { openDialog } from "../../ui/ui-state.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { OpenBooks } from "./OpenBooks.jsx";
import { TypePanel } from "./TypePanel.jsx";

export function ReaderBar(){
  useApp();
  // on a phone the contents and the type settings are in the bar at the
  // bottom; the narrowest have no room for the pen here either
  const phone = usePhone(), tight = useMediaQuery("(max-width:379px)");
  const more = ()=> [
    ...(tight ? [{ label: "펜으로 쓰기", icon: PencilLine, onSelect: ()=> setPenMode(true) }] : []),
    { label: "본문 편집", icon: SquarePen, onSelect: ()=> activeFile && openEditor(activeFile) },
    { label: "이 책의 하이라이트", icon: Highlighter, onSelect: ()=> activeFile && openDialog("bookHighlights", { id: activeFile.id }) },
    { label: "마크다운으로 저장", icon: Download, onSelect: ()=> activeFile && exportFileAsMarkdown(activeFile) },
  ];
  return (
    <header className="topbar">
      <Button kind="plain" icon={ArrowLeft} className="back-btn" id="backBtn" aria-label="서재로" onClick={()=>{ closeAllOverlays(); leaveReader(); }}><span className="btn-label">서재</span></Button>
      {!phone && <IconButton icon={PanelLeft} label="목차와 책갈피" id="tocBtn" active={drawerOpen()} aria-expanded={drawerOpen()} onClick={toggleDrawer} />}
      <OpenBooks />
      {/* written to directly while the page scrolls */}
      <div className="progress-pct" id="progressPct" />
      <IconButton icon={Bookmark} label={bookmarkHere ? "책갈피 빼기" : "책갈피 꽂기"} hint={bookmarkHere ? "책갈피 빼기 (B)" : "책갈피 꽂기 (B)"} id="bookmarkBtn" className={`bm-btn${bookmarkHere ? " on" : ""}`} aria-pressed={bookmarkHere} onClick={toggleBookmark} />
      {(!tight || penMode) && <IconButton icon={PencilLine} label={penMode ? "펜 끝내기" : "펜으로 쓰기"} id="penBtn" active={penMode} aria-pressed={penMode} onClick={()=> setPenMode(!penMode)} />}
      {!phone && <TypePanel trigger={<IconButton icon={ALargeSmall} label="글자와 읽기 방식" id="settingsBtn" />} />}
      <Menu items={more} trigger={<button type="button" className="icon-btn" id="readerMoreBtn" aria-label="더 보기"><Ellipsis className="icon" aria-hidden="true" /></button>} />
      <div className="read-progress" aria-hidden="true"><i id="ribbonFill" /></div>
    </header>
  );
}
