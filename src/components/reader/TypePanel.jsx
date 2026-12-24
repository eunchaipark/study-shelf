import * as D from "@radix-ui/react-dialog";
import * as P from "@radix-ui/react-popover";
import { Minus, Plus } from "lucide-react";
import { customBg, customText, readFamily } from "../../core/state.js";
import { useEffect, useRef } from "react";
import { useLayer } from "../../hooks/useLayer.js";
import { useMouse, usePhone } from "../../hooks/useMediaQuery.js";
import { LANG, tr } from "../../lang/index.js";
import { MODES, readMode } from "../../reader/mode.js";
import { activeLang, fontSize, lineFor, theme } from "../../reader/reader.js";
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
  useEffect(()=>{ serifFace(LANG); }, []);     // the button for it is set in it
  // 마루 부리 has the letters of Korean, and of Latin
  const maru = [LANG, activeLang, readFamily].some(x=> x === "ko" || x === "maru");
  return <Grow className="pop-groups">
    <Group title={tr("type.mode")}>
      <Segmented label={tr("type.mode")} value={mode.value} onChange={chooseMode} options={MODES} />
      <p className="pop-note">{(mouse && mode.mouseNote) || mode.note}</p>
    </Group>
    <Group title={tr("type.size")}>
      <div className="seg font-row">
        <button type="button" id="fontMinus" aria-label={tr("type.smaller")} disabled={fontSize <= READ_SIZE_MIN} onClick={()=> stepFont(-1)}><Minus className="icon" aria-hidden="true" /></button>
        <span className="val" id="fontVal" aria-live="polite">{fontSize}px</span>
        <button type="button" id="fontPlus" aria-label={tr("type.larger")} disabled={fontSize >= READ_SIZE_MAX} onClick={()=> stepFont(1)}><Plus className="icon" aria-hidden="true" /></button>
      </div>
    </Group>
    <Group title={tr("type.spacing")}><Segmented label={tr("type.spacing")} value={String(lineFor())} onChange={(v)=> chooseLine(Number(v))} options={opt(["1.55", tr("spacing.tight")], ["1.85", tr("spacing.normal")], ["2.2", tr("spacing.wide")])} /></Group>
    <Group title={tr("type.face")}><Segmented label={tr("type.face")} value={readFamily} onChange={chooseFamily} options={opt(["sans", tr("face.sans"), { className: "sans" }], ["serif", tr("face.serif"), { className: "serif" }], ...(maru ? [["maru", tr("face.maru"), { className: "maru" }]] : []))} /></Group>
    <Group title={tr("type.background")}>
      <Segmented label={tr("type.background")} className="theme-row" value={theme} onChange={chooseTheme} options={opt(["light", tr("background.light"), { dot: "#faf9f6" }], ["sepia", tr("background.sepia"), { dot: "#f1e6d3" }], ["night", tr("background.night"), { dot: "#131418" }], ["custom", tr("background.custom"), { dot: customBg }])} />
      {theme === "custom" && (
        <div className="custom-theme-row" ref={colours}>
          <label className="color-pick-label">{tr("type.background")} <input type="color" value={customBg} onChange={(e)=> chooseCustom({ bg: e.target.value })} /></label>
          <label className="color-pick-label">{tr("type.text")} <input type="color" value={customText} onChange={(e)=> chooseCustom({ text: e.target.value })} /></label>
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
          <Grip onClose={closeSettings} /><D.Title className="sr-only">{tr("type")}</D.Title><Controls />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return <>
    {open && <Shield onClose={closeSettings} />}
    <P.Root open={open} onOpenChange={change}>
      <P.Trigger asChild aria-controls={open ? "settingsPop" : undefined}>{trigger}</P.Trigger>
      <P.Portal><P.Content className="pop" id="settingsPop" align="end" sideOffset={8} collisionPadding={8} aria-label={tr("type")}><Controls /></P.Content></P.Portal>
    </P.Root>
  </>;
}
