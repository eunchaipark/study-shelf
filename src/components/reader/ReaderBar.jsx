import { ALargeSmall, ArrowLeft, Bookmark, Download, Ellipsis, FileDown, PanelLeft, PencilLine, Search, SquarePen } from "lucide-react";
import { openEditor } from "../../editor/editor.js";
import { useApp } from "../../hooks/useApp.js";
import { useMediaQuery, usePhone } from "../../hooks/useMediaQuery.js";
import { penMode } from "../../ink/ink.js";
import { setPenMode } from "../../ink/tools.js";
import { tr } from "../../lang/index.js";
import { exportFileAsMarkdown } from "../../library/backup.js";
import { bookmarkHere, toggleBookmark } from "../../reader/bookmarks.js";
import { drawerOpen, toggleDrawer } from "../../reader/contents-panel.js";
import { openFind } from "../../reader/find.js";
import { leaveReader, savePdf } from "../../reader/navigation.js";
import { canPrint } from "../../reader/print.js";
import { activeFile } from "../../reader/reader.js";
import { closeAllOverlays } from "../../ui/overlays.js";
import { Button, IconButton } from "../ui/Button.jsx";
import { Menu } from "../ui/Menu.jsx";
import { OpenBooks } from "./OpenBooks.jsx";
import { TypePanel } from "./TypePanel.jsx";

export function ReaderBar(){
  useApp();
  // on a phone the contents and the type settings are in the bar at the
  // bottom; the narrowest have no room for the pen here either
  const phone = usePhone(), tight = useMediaQuery("(max-width:379px)");
  const mark = tr(bookmarkHere ? "bookmark.remove" : "bookmark.add");
  const more = ()=> [
    ...(tight ? [{ label: tr("pen.write"), icon: PencilLine, onSelect: ()=> setPenMode(true) }] : []),
    { label: tr("find.inBook"), icon: Search, hint: "Ctrl+F", onSelect: openFind },
    { label: tr("book.edit"), icon: SquarePen, onSelect: ()=> activeFile && openEditor(activeFile) },
    ...(canPrint ? [{ label: tr("pdf.save"), icon: FileDown, hint: "Ctrl+P", onSelect: savePdf }] : []),
    { label: tr("book.saveMd"), icon: Download, onSelect: ()=> activeFile && exportFileAsMarkdown(activeFile) },
  ];
  return (
    <header className="topbar">
      <Button kind="plain" icon={ArrowLeft} className="back-btn" id="backBtn" aria-label={tr("reader.back")} onClick={()=>{ closeAllOverlays(); leaveReader(); }}><span className="btn-label">{tr("shelf")}</span></Button>
      {!phone && <IconButton icon={PanelLeft} label={tr("find.open")} id="tocBtn" active={drawerOpen()} aria-expanded={drawerOpen()} onClick={toggleDrawer} />}
      <OpenBooks />
      {/* written to directly while the page scrolls */}
      <div className="progress-pct" id="progressPct" />
      <IconButton icon={Bookmark} label={mark} hint={mark + " (B)"} id="bookmarkBtn" className={`bm-btn${bookmarkHere ? " on" : ""}`} aria-pressed={bookmarkHere} onClick={toggleBookmark} />
      {(!tight || penMode) && <IconButton icon={PencilLine} label={penMode ? tr("pen.end") : tr("pen.write")} id="penBtn" active={penMode} aria-pressed={penMode} onClick={()=> setPenMode(!penMode)} />}
      {!phone && <TypePanel trigger={<IconButton icon={ALargeSmall} label={tr("type")} id="settingsBtn" />} />}
      <Menu items={more} trigger={<button type="button" className="icon-btn" id="readerMoreBtn" aria-label={tr("more")}><Ellipsis className="icon" aria-hidden="true" /></button>} />
      <div className="read-progress" aria-hidden="true"><i id="ribbonFill" /></div>
    </header>
  );
}
