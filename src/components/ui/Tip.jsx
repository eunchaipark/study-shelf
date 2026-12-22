import * as Tooltip from "@radix-ui/react-tooltip";
import { useMouse } from "../../hooks/useMediaQuery.js";
export function TipProvider({ children }){ return <Tooltip.Provider delayDuration={400} skipDelayDuration={200}>{children}</Tooltip.Provider>; }
// For the pointer and the Tab key. A finger has nothing to hover with, and
// focus going back to a button after its menu closed isn't someone asking.
const askedFor = (e)=>{ if(!e.target.matches(":focus-visible")) e.preventDefault(); };
export function Tip({ label, side = "bottom", children }){
  const mouse = useMouse();
  if(!label || !mouse) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild onFocus={askedFor}>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
