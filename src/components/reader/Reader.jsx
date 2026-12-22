import { ChapterPill } from "./ChapterPill.jsx";
import { Contents } from "./Contents.jsx";
import { InkToolbar } from "./InkToolbar.jsx";
import { ReaderBar } from "./ReaderBar.jsx";
/* The reader's frame. This component never draws again: the section, the
   drawer, the page (#readInner) and its scroll box are handed over to
   reader/ and ink/, which fill and move them directly. What sits in the
   frame — bar, contents, chapter controls, pen tools — draws itself. */
export function Reader(){
  return (
    <section id="readerScreen" className="screen hidden" data-theme="light">
      <ReaderBar />
      <div className="reader-body" id="readerBody">
        <div className="drawer" id="drawer">
          <Contents />
          <div className="drawer-resize-handle" id="drawerResizeHandle" aria-hidden="true" />
        </div>
        <div className="reader-main">
          <div className="read-scroll" id="readScroll"><div className="read-inner" id="readInner" /></div>
          <ChapterPill />
          <InkToolbar />
          <div className="chapter-flash" id="chapterFlash" aria-live="polite" />
        </div>
      </div>
    </section>
  );
}
