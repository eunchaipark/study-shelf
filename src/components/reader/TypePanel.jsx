import * as D from "@radix-ui/react-dialog";
import * as P from "@radix-ui/react-popover";
import { Minus, Plus } from "lucide-react";
import { customBg, customText, readFamily } from "../../core/state.js";
import { useEffect, useRef } from "react";
import { useLayer } from "../../hooks/useLayer.js";
import { useMouse, usePhone } from "../../hooks/useMediaQuery.js";
import { MODES, readMode } from "../../reader/mode.js";
import { fontSize, lineFor, theme } from "../../reader/reader.js";
import { serifFace } from "../../reader/tools.js";
import { READ_SIZE_MAX, READ_SIZE_MIN, chooseCustom, chooseFamily, chooseLine, chooseMode, chooseTheme, stepFont } from "../../reader/type.js";
import { closeSettings, openSettings } from "../../ui/overlays.js";
import { afterMotion, still } from "../../ui/motion.js";
import { ui } from "../../ui/ui-state.js";
import { Grip } from "../ui/Grip.jsx";
import { Grow } from "../ui/Grow.jsx";
import { Segmented } from "../ui/Segmented.jsx";
import { Shield } from "../ui/Shield.jsx";

const opt = (...rows)=> rows.map(([value, label, extra])=> ({ value, label, ...extra }));
const notOutside = (e)=> e.preventDefault();   // the sheet's own backdrop closes it
const Group = ({ title, children })=> <div className="pop-group"><h5>{title}</h5>{children}</div>;

// chosen here, the two colours come in below everything else: into view with
// them, once the panel has grown to hold them (it starts to within a frame)
function useIntoView(on){
  const el = useRef(null), was = useRef(on);
  useEffect(()=>{
    let wanted = on && !was.current;
    was.current = on;
    if(wanted) requestAnimationFrame(()=> requestAnimationFrame(()=>{
      if(wanted) afterMotion(el.current.closest(".grow"), ()=>{ if(wanted) el.current.scrollIntoView({ block: "nearest", behavior: still() ? "auto" : "smooth" }); });
    }));
    return ()=>{ wanted = false; };
  }, [on]);
  return el;
}
function Controls(){
  const mouse = useMouse(), mode = MODES.find(m=> m.value === readMode()), colours = useIntoView(theme === "custom");
  useEffect(()=>{ serifFace(); }, []);     // the button for it is set in it
  return <Grow className="pop-groups">
    <Group title="읽기 방식">
      <Segmented label="읽기 방식" value={mode.value} onChange={chooseMode} options={MODES} />
      <p className="pop-note">{(mouse && mode.mouseNote) || mode.note}</p>
    </Group>
    <Group title="글자 크기">
      <div className="seg font-row">
        <button type="button" id="fontMinus" aria-label="글자 작게" disabled={fontSize <= READ_SIZE_MIN} onClick={()=> stepFont(-1)}><Minus className="icon" aria-hidden="true" /></button>
        <span className="val" id="fontVal" aria-live="polite">{fontSize}px</span>
        <button type="button" id="fontPlus" aria-label="글자 크게" disabled={fontSize >= READ_SIZE_MAX} onClick={()=> stepFont(1)}><Plus className="icon" aria-hidden="true" /></button>
      </div>
    </Group>
    <Group title="줄 간격"><Segmented label="줄 간격" value={String(lineFor())} onChange={(v)=> chooseLine(Number(v))} options={opt(["1.55", "좁게"], ["1.85", "보통"], ["2.2", "넓게"])} /></Group>
    <Group title="서체"><Segmented label="서체" value={readFamily} onChange={chooseFamily} options={opt(["sans", "고딕", { className: "sans" }], ["serif", "명조", { className: "serif" }], ["maru", "마루부리", { className: "maru" }])} /></Group>
    <Group title="배경">
      <Segmented label="배경" className="theme-row" value={theme} onChange={chooseTheme} options={opt(["light", "밝게", { dot: "#faf9f6" }], ["sepia", "세피아", { dot: "#f1e6d3" }], ["night", "야간", { dot: "#131418" }], ["custom", "직접", { dot: customBg }])} />
      {theme === "custom" && (
        <div className="custom-theme-row" ref={colours}>
          <label className="color-pick-label">배경 <input type="color" value={customBg} onChange={(e)=> chooseCustom({ bg: e.target.value })} /></label>
          <label className="color-pick-label">글자 <input type="color" value={customText} onChange={(e)=> chooseCustom({ text: e.target.value })} /></label>
        </div>
      )}
    </Group>
  </Grow>;
}
/* How the book is read and set: beside its button on a wide screen, a sheet on a phone.
   Neither dims the page — what is being changed is what is behind it. */
export function TypePanel({ trigger }){
  const phone = usePhone(), open = ui.typeOpen;
  const change = (v)=> v ? openSettings() : closeSettings();
  useLayer(open, closeSettings);
  if(phone) return (
    <D.Root open={open} onOpenChange={change}>
      <D.Trigger asChild aria-controls={open ? "settingsPop" : undefined}>{trigger}</D.Trigger>
      <D.Portal>
        <D.Overlay className="scrim clear" onClick={closeSettings} />
        <D.Content className="pop sheet" id="settingsPop" aria-describedby={undefined} onPointerDownOutside={notOutside} onInteractOutside={notOutside}>
          <Grip onClose={closeSettings} /><D.Title className="sr-only">글자와 읽기 방식</D.Title><Controls />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return <>
    {open && <Shield onClose={closeSettings} />}
    <P.Root open={open} onOpenChange={change}>
      <P.Trigger asChild aria-controls={open ? "settingsPop" : undefined}>{trigger}</P.Trigger>
      <P.Portal><P.Content className="pop" id="settingsPop" align="end" sideOffset={8} collisionPadding={8} aria-label="글자와 읽기 방식"><Controls /></P.Content></P.Portal>
    </P.Root>
  </>;
}
