import { Folder, Highlighter, LibraryBig, Plus, Settings, SquarePen, Upload } from "lucide-react";
import { libView, searchQuery } from "../../core/state.js";
import { openEditor } from "../../editor/editor.js";
import { tr } from "../../lang/index.js";
import { pickFiles } from "../../ui/files.js";
import { showShelf } from "../../ui/shelf-nav.js";
import { openDialog, ui } from "../../ui/ui-state.js";
import { Menu } from "../ui/Menu.jsx";
import { PickPlaces } from "./SelectionBar.jsx";

/* The places to go, one tap each, where the whole sidebar doesn't fit: along
   the bottom of a phone, under the thumb, and in a strip down the side of a
   tablet. Tapping the one already open goes back to its top. */
const PLACES = [
  { id: "placeShelf", label: tr("shelf"), icon: LibraryBig, views: ["all", "reading", "done"], go: ()=> showShelf("all") },
  { id: "placeFolders", label: tr("folders"), icon: Folder, views: ["browse", "uncategorized"], go: ()=> showShelf("browse") },
  { id: "placeMarks", label: tr("highlights"), icon: Highlighter, views: ["highlights"], go: ()=> showShelf("highlights") },
];
function Place({ id, icon: Icon, label, active, onClick }){
  return (
    <button type="button" id={id} className={`place${active ? " active" : ""}`} aria-current={active ? "page" : undefined} onClick={onClick}>
      <Icon className="icon" aria-hidden="true" /><span>{label}</span>
    </button>
  );
}
export function Places(){
  return PLACES.map(({ id, label, icon, views, go })=> <Place key={id} id={id} label={label} icon={icon} active={!searchQuery.trim() && views.includes(libView)} onClick={go} />);
}
export function SettingsPlace(){ return <Place id="placeSettings" label={tr("settings")} icon={Settings} onClick={()=> openDialog("settings")} />; }

export function PhoneBar(){
  const [shelf, folders, marks] = Places();
  if(ui.picking) return <div className="phone-bar" id="phoneBar" role="toolbar" aria-label={tr("select.picked")}><div className="bar-set" key="picks"><PickPlaces /></div></div>;
  return (
    <nav className="phone-bar" id="phoneBar" aria-label={tr("shelf.menu")}><div className="bar-set" key="places">
      {shelf}
      {folders}
      <Menu side="top" align="center" items={[{ label: tr("upload"), icon: Upload, onSelect: pickFiles }, { label: tr("newNote"), icon: SquarePen, onSelect: ()=> openEditor(null) }]}
        trigger={<button type="button" className="place add" id="addBtn" aria-label={tr("shelf.add")}><span className="add-mark"><Plus className="icon" aria-hidden="true" /></span></button>} />
      {marks}
      <SettingsPlace />
    </div></nav>
  );
}
