import { ChevronDown, Eraser, Redo2, Trash2, Undo2 } from "lucide-react";
import { useApp } from "../../hooks/useApp.js";
import { Presence } from "../../hooks/usePresence.js";
import { inkColor, inkRedoStack, inkSize, inkStrokes, inkTool, inkToolsFolded, penMode, redoLastStroke, undoLastStroke } from "../../ink/ink.js";
import { clearInk, inkFly, pickEraser, pickHighlighter, pickPen, pickSize, setInkFolded, setPenMode, toggleInkFly } from "../../ink/tools.js";
import { Tip } from "../ui/Tip.jsx";

const PENS = [["#3F3A34", "검정 펜"], ["#C97A45", "주황 펜"], ["#7C8FA6", "파랑 펜"], ["#B4574E", "빨강 펜"]];
const MARKERS = [["#F4C84A", "노랑 형광펜"], ["#8FCB8A", "초록 형광펜"], ["#EE9DBB", "분홍 형광펜"], ["#8FB6E3", "파랑 형광펜"]];
const SIZES = [[2.5, "가는 선", 5], [4.5, "보통 선", 9], [8, "굵은 선", 14]];
const Dot = ({ d })=> <span className="dot" style={{ width: d, height: d }} />;
const Current = ()=> <span className={`ink-cur${inkTool === "highlighter" ? " hi" : ""}${inkTool === "eraser" ? " muted" : ""}`} style={{ "--sw": inkColor }} />;

function Act({ icon: Icon, label, className = "", ...rest }){
  return <Tip label={label} side="top"><button type="button" className={`ink-act ${className}`} aria-label={label} {...rest}><Icon className="icon" aria-hidden="true" /></button></Tip>;
}
function Swatch({ tool, color, label, pick }){
  const on = inkTool === tool && inkColor === color;
  return <button type="button" className={`ink-swatch${tool === "highlighter" ? " ink-highlighter" : ""}${on ? " active" : ""}`} style={{ "--sw": color }} aria-label={label} aria-pressed={on} onClick={()=> pick(color)} />;
}
export function InkToolbar(){
  useApp();
  const size = SIZES.find(s=> s[0] === inkSize) || SIZES[1];
  return <>
    <Presence>{penMode && inkToolsFolded && (
      <button type="button" className="ink-pill" id="inkPill" aria-label="필기 도구 펼치기" onClick={()=> setInkFolded(false)}><Current /><ChevronDown className="caret" aria-hidden="true" /></button>
    )}</Presence>
    <Presence>{penMode && !inkToolsFolded && (
    <div className="ink-bar" id="inkPop" role="toolbar" aria-label="필기 도구">
      <Presence>{inkFly === "color" && (
        <div className="ink-fly" role="group" aria-label="펜 색">
          <div className="ink-fly-row">{PENS.map(([c, l])=> <Swatch key={c} tool="pen" color={c} label={l} pick={pickPen} />)}</div>
          <div className="ink-fly-row">{MARKERS.map(([c, l])=> <Swatch key={c} tool="highlighter" color={c} label={l} pick={pickHighlighter} />)}</div>
        </div>
      )}</Presence>
      <Presence>{inkFly === "size" && (
        <div className="ink-fly at-size" role="group" aria-label="선 굵기">
          <div className="ink-fly-row">{SIZES.map(([v, l, d])=> <button type="button" key={v} className={`ink-size-btn${v === inkSize ? " active" : ""}`} aria-label={l} aria-pressed={v === inkSize} onClick={()=> pickSize(v)}><Dot d={d} /></button>)}</div>
        </div>
      )}</Presence>
      <div className="ink-bar-row">
        <button type="button" className={`ink-chip${inkFly === "color" ? " open" : ""}`} aria-label="펜 색" aria-expanded={inkFly === "color"} onClick={()=> toggleInkFly("color")}><Current /><ChevronDown className="caret" aria-hidden="true" /></button>
        <button type="button" className={`ink-chip${inkFly === "size" ? " open" : ""}`} aria-label="선 굵기" aria-expanded={inkFly === "size"} onClick={()=> toggleInkFly("size")}><Dot d={size[2]} /><ChevronDown className="caret" aria-hidden="true" /></button>
        <Act icon={Eraser} label="지우개" className={inkTool === "eraser" ? "picked" : ""} aria-pressed={inkTool === "eraser"} onClick={pickEraser} />
        <span className="ink-sep" aria-hidden="true" />
        <Act icon={Undo2} label="되돌리기" id="inkUndoBtn" disabled={!inkStrokes.length} onClick={undoLastStroke} />
        <Act icon={Redo2} label="다시 하기" id="inkRedoBtn" disabled={!inkRedoStack.length} onClick={redoLastStroke} />
        <Act icon={Trash2} label="이 장의 필기 모두 지우기" id="inkClearBtn" className="danger" disabled={!inkStrokes.length} onClick={clearInk} />
        <span className="ink-sep" aria-hidden="true" />
        <Act icon={ChevronDown} label="도구 접기" id="inkFoldBtn" onClick={()=> setInkFolded(true)} />
        <button type="button" className="ink-act done" id="inkDoneBtn" onClick={()=> setPenMode(false)}>완료</button>
      </div>
    </div>
    )}</Presence>
  </>;
}
