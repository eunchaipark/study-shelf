// What the menus on the shelf offer. The ⋯ button and a right-click take
// the same list.
import { CheckSquare, Download, FileDown, FolderInput, PencilLine, SquarePen, Trash2 } from "lucide-react";
import { folders } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { moveBooks } from "../../library/actions.js";
import { exportFileAsMarkdown } from "../../library/backup.js";
import { coverFormat, progressWords } from "../../library/covers.js";
import { byName, folderPathLabel } from "../../library/folders.js";
import { canPrint } from "../../reader/print.js";
import { startPicking } from "../../ui/shelf-nav.js";
import { openDialog } from "../../ui/ui-state.js";

export const DAY = new Intl.DateTimeFormat("ko-KR", {month:"short", day:"numeric"});
// what isn't written on the shelf itself
const facts = (f)=> [progressWords(f), (f.chapterCount || 0) + "장", coverFormat(f), DAY.format(new Date(f.updatedTs || 0))].join(" · ");

// current: the folder to tick, when all the books share one
export function folderChoices(onPick, current){
  const at = (id)=> current === undefined ? undefined : (current || null) === id;
  return [
    ...folders.map(fo=> ({ label: folderPathLabel(fo.id), checked: at(fo.id), onSelect: ()=> onPick(fo.id) }))
      .sort((a, b)=> byName(a.label, b.label)),
    { label: "미분류", checked: at(null), onSelect: ()=> onPick(null) },
  ];
}
export function bookMenu(f){
  return [
    { heading: facts(f) },
    { label: "본문 편집", icon: SquarePen, onSelect: ()=> openEditor(f) },
    { label: "이름 바꾸기", icon: PencilLine, hint: "F2", onSelect: ()=> openDialog("renameBook", { id: f.id }) },
    ...(canPrint ? [{ label: "PDF로 저장", icon: FileDown, onSelect: ()=> openDialog("savePdf", { id: f.id }) }] : []),
    { label: "마크다운으로 저장", icon: Download, onSelect: ()=> exportFileAsMarkdown(f) },
    { label: "폴더로 옮기기", icon: FolderInput, items: folderChoices((id)=> moveBooks([f.id], id), f.folderId || null) },
    { label: "여러 권 선택", icon: CheckSquare, onSelect: ()=> startPicking(f.id) },
    "-",
    { label: "삭제", icon: Trash2, hint: "Delete", danger: true, onSelect: ()=> openDialog("deleteBooks", { ids: [f.id] }) },
  ];
}
export function folderMenu(fo){
  return [
    { label: "이름 바꾸기", icon: PencilLine, onSelect: ()=> openDialog("renameFolder", { id: fo.id }) },
    "-",
    { label: "삭제", icon: Trash2, danger: true, onSelect: ()=> openDialog("deleteFolder", { id: fo.id }) },
  ];
}
