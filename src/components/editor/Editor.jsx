import { ArrowLeft, ImagePlus } from "lucide-react";
import { askToCloseEditor } from "../../editor/editor.js";
import { saveEditorFile } from "../../editor/save.js";
import { tr } from "../../lang/index.js";
import { Button, IconButton } from "../ui/Button.jsx";

/* The editor's frame, drawn once: editor/ owns the text, in the one field or
   the other (pane.js), the preview and what the buttons with ids do. */
export function Editor(){
  return (
    <section id="editorScreen" className="screen hidden">
      <header className="topbar">
        <IconButton icon={ArrowLeft} label={tr("close")} id="editorBackBtn" onClick={askToCloseEditor} />
        <input type="text" id="editorTitleInput" className="editor-title-input" placeholder={tr("editor.title")} aria-label={tr("editor.title")} />
        <span className="bar-gap" />
        <Button kind="plain" icon={ImagePlus} id="editorImageBtn" aria-label={tr("editor.addImage")}><span className="btn-label">{tr("editor.image")}</span></Button>
        <input type="file" id="editorImageInput" accept="image/*" multiple className="hidden" aria-hidden="true" tabIndex={-1} />
        <Button id="editorPreviewBtn">{tr("editor.preview")}</Button>
        <Button kind="primary" id="editorSaveBtn" onClick={saveEditorFile}>{tr("save")}</Button>
      </header>
      <div className="editor-body" data-drop={tr("editor.dropImage")}>
        <textarea id="editorTextarea" className="editor-textarea" spellCheck="false" aria-label={tr("editor.body")} placeholder={tr("editor.placeholder")} />
        <div id="editorLive" className="editor-live" />
        <div className="editor-split-handle" id="editorSplitHandle" aria-hidden="true" />
        <div className="read-scroll hidden" id="editorPreviewScroll"><div className="read-inner" id="editorPreviewPane" /></div>
      </div>
    </section>
  );
}
