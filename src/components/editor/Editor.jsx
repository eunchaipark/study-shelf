import { ArrowLeft, ImagePlus } from "lucide-react";
import { askToCloseEditor } from "../../editor/editor.js";
import { saveEditorFile } from "../../editor/save.js";
import { Button } from "../ui/Button.jsx";
import { IconButton } from "../ui/Button.jsx";
/* The editor's frame, drawn once: editor/ owns the text, the preview and
   what the buttons with ids do. */
export function Editor(){
  return (
    <section id="editorScreen" className="screen hidden">
      <header className="topbar">
        <IconButton icon={ArrowLeft} label="닫기" id="editorBackBtn" onClick={askToCloseEditor} />
        <input type="text" id="editorTitleInput" className="editor-title-input" placeholder="제목" aria-label="제목" />
        <span className="bar-gap" />
        <Button kind="plain" icon={ImagePlus} id="editorImageBtn" aria-label="이미지 넣기"><span className="btn-label">이미지</span></Button>
        <input type="file" id="editorImageInput" accept="image/*" multiple className="hidden" aria-hidden="true" tabIndex={-1} />
        <Button id="editorPreviewBtn">미리보기</Button>
        <Button kind="primary" id="editorSaveBtn" onClick={saveEditorFile}>저장</Button>
      </header>
      <div className="editor-body">
        <textarea id="editorTextarea" className="editor-textarea" spellCheck="false" aria-label="본문" placeholder={"# 제목\n\n여기에 마크다운으로 작성하세요..."} />
        <div className="editor-split-handle" id="editorSplitHandle" aria-hidden="true" />
        <div className="read-scroll hidden" id="editorPreviewScroll"><div className="read-inner" id="editorPreviewPane" /></div>
      </div>
    </section>
  );
}
