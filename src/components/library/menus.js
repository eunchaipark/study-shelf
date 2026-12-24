// What the menus on the shelf offer. The ⋯ button and a right-click take
// the same list.
import { CheckSquare, Download, FileDown, FolderInput, PencilLine, SquarePen, Trash2 } from "lucide-react";
import { folders } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { LOCALE, tr } from "../../lang/index.js";
import { moveBooks } from "../../library/actions.js";
import { exportFileAsMarkdown } from "../../library/backup.js";
import { coverFormat, progressWords } from "../../library/covers.js";
import { byName, folderPathLabel } from "../../library/folders.js";
import { canPrint } from "../../reader/print.js";
import { startPicking } from "../../ui/shelf-nav.js";
import { openDialog } from "../../ui/ui-state.js";

export const DAY = new Intl.DateTimeFormat(LOCALE, {month:"short", day:"numeric"});
// what isn't written on the shelf itself
const facts = (f)=> [progressWords(f), tr("book.chapters", { n: f.chapterCount || 0 }), coverFormat(f), DAY.format(new Date(f.updatedTs || 0))].join(" · ");

// current: the folder to tick, when all the books share one
export function folderChoices(onPick, current){
  const at = (id)=> current === undefined ? undefined : (current || null) === id;
  return [
    ...folders.map(fo=> ({ label: folderPathLabel(fo.id), checked: at(fo.id), onSelect: ()=> onPick(fo.id) }))
      .sort((a, b)=> byName(a.label, b.label)),
    { label: tr("uncategorized"), checked: at(null), onSelect: ()=> onPick(null) },
  ];
}
export function bookMenu(f){
  return [
    { heading: facts(f) },
    { label: tr("book.edit"), icon: SquarePen, onSelect: ()=> openEditor(f) },
    { label: tr("rename"), icon: PencilLine, hint: "F2", onSelect: ()=> openDialog("renameBook", { id: f.id }) },
    ...(canPrint ? [{ label: tr("pdf.save"), icon: FileDown, onSelect: ()=> openDialog("savePdf", { id: f.id }) }] : []),
    { label: tr("book.saveMd"), icon: Download, onSelect: ()=> exportFileAsMarkdown(f) },
    { label: tr("book.move"), icon: FolderInput, items: folderChoices((id)=> moveBooks([f.id], id), f.folderId || null) },
    { label: tr("select.many"), icon: CheckSquare, onSelect: ()=> startPicking(f.id) },
    "-",
    { label: tr("delete"), icon: Trash2, hint: "Delete", danger: true, onSelect: ()=> openDialog("deleteBooks", { ids: [f.id] }) },
  ];
}
export function folderMenu(fo){
  return [
    { label: tr("rename"), icon: PencilLine, onSelect: ()=> openDialog("renameFolder", { id: fo.id }) },
    "-",
    { label: tr("delete"), icon: Trash2, danger: true, onSelect: ()=> openDialog("deleteFolder", { id: fo.id }) },
  ];
}
