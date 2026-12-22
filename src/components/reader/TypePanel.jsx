import * as D from "@radix-ui/react-dialog";
import * as P from "@radix-ui/react-popover";
import { Minus, Plus } from "lucide-react";
import { customBg, customText, readFamily, turnMotion } from "../../core/state.js";
import { useLayer } from "../../hooks/useLayer.js";
import { usePhone } from "../../hooks/useMediaQuery.js";
import { fontSize, lineFor, theme } from "../../reader/reader.js";
import { READ_SIZE_MAX, READ_SIZE_MIN, chooseCustom, chooseFamily, chooseLine, chooseTheme, chooseTurn, stepFont } from "../../reader/type.js";
import { closeSettings, openSettings } from "../../ui/overlays.js";
import { ui } from "../../ui/ui-state.js";
import { Segmented } from "../ui/Segmented.jsx";
import { Shield } from "../ui/Shield.jsx";

const opt = (...rows)=> rows.map(([value, label, extra])=> ({ value, label, ...extra }));
const notOutside = (e)=> e.preventDefault();   // the sheet's own backdrop closes it
const Group = ({ title, children })=> <div className="pop-group"><h5>{title}</h5>{children}</div>;

function Controls(){
  return <>
    <Group title="글자 크기">
      <div className="seg font-row">
        <button type="button" id="fontMinus" aria-label="글자 작게" disabled={fontSize <= READ_SIZE_MIN} onClick={()=> stepFont(-1)}><Minus className="icon" aria-hidden="true" /></button>
        <span className="val" id="fontVal" aria-live="polite">{fontSize}px</span>
        <button type="button" id="fontPlus" aria-label="글자 크게" disabled={fontSize >= READ_SIZE_MAX} onClick={()=> stepFont(1)}><Plus className="icon" aria-hidden="true" /></button>
      </div>
    </Group>
    <Group title="줄 간격"><Segmented label="줄 간격" value={String(lineFor())} onChange={(v)=> chooseLine(Number(v))} options={opt(["1.55", "좁게"], ["1.85", "보통"], ["2.2", "넓게"])} /></Group>
    <Group title="서체"><Segmented label="서체" value={readFamily} onChange={chooseFamily} options={opt(["sans", "고딕", { className: "sans" }], ["serif", "명조", { className: "serif" }], ["maru", "마루부리", { className: "maru" }])} /></Group>
    <Group title="페이지 전환"><Segmented label="페이지 전환" value={turnMotion || "normal"} onChange={chooseTurn} options={opt(["off", "끄기"], ["normal", "보통"], ["slow", "느리게"])} /></Group>
    <Group title="배경">
      <Segmented label="배경" className="theme-row" value={theme} onChange={chooseTheme} options={opt(["light", "밝게", { dot: "#faf9f6" }], ["sepia", "세피아", { dot: "#f1e6d3" }], ["night", "야간", { dot: "#131418" }], ["custom", "직접", { dot: customBg }])} />
      {theme === "custom" && (
        <div className="custom-theme-row">
          <label className="color-pick-label">배경 <input type="color" value={customBg} onChange={(e)=> chooseCustom({ bg: e.target.value })} /></label>
          <label className="color-pick-label">글자 <input type="color" value={customText} onChange={(e)=> chooseCustom({ text: e.target.value })} /></label>
        </div>
      )}
    </Group>
  </>;
}
/* 글자와 배경: beside its button on a wide screen, a sheet on a phone.
   Neither dims the page — what is being changed is what is behind it. */
export function TypePanel({ trigger }){
  const phone = usePhone(), open = ui.typeOpen;
  const change = (v)=> v ? openSettings() : closeSettings();
  useLayer(open, closeSettings);
  if(phone) return (
    <D.Root open={open} onOpenChange={change}>
      <D.Trigger asChild>{trigger}</D.Trigger>
      <D.Portal>
        <D.Overlay className="scrim clear" onClick={closeSettings} />
        <D.Content className="pop sheet" id="settingsPop" aria-describedby={undefined} onPointerDownOutside={notOutside} onInteractOutside={notOutside}>
          <D.Title className="sr-only">글자와 배경</D.Title><Controls />
        </D.Content>
      </D.Portal>
    </D.Root>
  );
  return <>
    {open && <Shield onClose={closeSettings} />}
    <P.Root open={open} onOpenChange={change}>
      <P.Trigger asChild>{trigger}</P.Trigger>
      <P.Portal><P.Content className="pop" id="settingsPop" align="end" sideOffset={8} collisionPadding={8} aria-label="글자와 배경"><Controls /></P.Content></P.Portal>
    </P.Root>
  </>;
}
