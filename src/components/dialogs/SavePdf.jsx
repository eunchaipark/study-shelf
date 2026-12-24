import { useRef, useState } from "react";
import { appleTouch } from "../../app/install.js";
import { files } from "../../core/state.js";
import { tr } from "../../lang/index.js";
import { makeSheet, printSheet } from "../../reader/print.js";
import { toast } from "../../ui/toast.js";
import { closeDialog } from "../../ui/ui-state.js";
import { Button } from "../ui/Button.jsx";
import { Dialog } from "../ui/Dialog.jsx";
import { Rich } from "../ui/Rich.jsx";
import { Segmented } from "../ui/Segmented.jsx";

const SCOPES = [{ value: "all", label: tr("pdf.whole") }, { value: "one", label: tr("pdf.chapter") }];
const MARKS = [{ value: "on", label: tr("pdf.with") }, { value: "off", label: tr("pdf.without") }];
const Row = ({ title, value, onChange, options })=> <div className="set-row"><div className="set-label"><b>{title}</b></div><Segmented label={title} value={value} onChange={onChange} options={options} /></div>;

/* reading: the book is open, and one chapter of it can be meant. What is to
   become of the sheet the browser asks in a window of its own, which comes
   when this one has gone. */
export function SavePdf({ id, reading }){
  const f = files.find(x=> x.id === id), wanted = useRef(true);
  const [scope, setScope] = useState("all"), [marks, setMarks] = useState("on"), [done, setDone] = useState(null);
  const stop = ()=>{ wanted.current = false; closeDialog(); };
  const make = async ()=>{
    const from = Date.now();
    setDone(0);
    let made = false;
    try{
      made = await makeSheet(f, {
        here: scope === "one", marks: marks === "on",
        said: (n)=>{ if(Date.now() - from > 300) setDone(n); },      // a short book is there before it could be read
        still: ()=> wanted.current && files.some(x=> x.id === id),
      });
    }catch(e){
      console.warn("no sheet to print", e);
      if(wanted.current) toast(tr("pdf.failed"));
    }
    if(!wanted.current) return;
    closeDialog();
    if(made) printSheet(f.title);
  };
  const some = reading && f.chapterCount > 1, marked = (f.hlChapters || []).length + (f.inkChapters || []).length > 0, busy = done !== null;
  return (
    <Dialog title={tr("pdf.save")} onClose={stop}>
      <p className="modal-name">{f.title}</p>
      {(some || marked) && <div className="set-rows" inert={busy}>
        {some && <Row title={tr("pdf.scope")} value={scope} onChange={setScope} options={SCOPES} />}
        {marked && <Row title={tr("pdf.marks")} value={marks} onChange={setMarks} options={MARKS} />}
      </div>}
      <p className="modal-hint" role="status">{done ? tr("pdf.making", { n: Math.round(done * 100) }) : <Rich text={tr(appleTouch() ? "pdf.nextApple" : "pdf.next")} />}</p>
      <div className="modal-actions">
        <Button onClick={stop}>{tr("cancel")}</Button>
        <Button kind="primary" id="savePdfBtn" disabled={busy} onClick={make}>{tr("create")}</Button>
      </div>
    </Dialog>
  );
}
