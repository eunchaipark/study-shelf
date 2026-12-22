import * as Tooltip from "@radix-ui/react-tooltip";
export function TipProvider({ children }){ return <Tooltip.Provider delayDuration={400} skipDelayDuration={200}>{children}</Tooltip.Provider>; }
export function Tip({ label, side = "bottom", children }){
  if(!label) return children;
  return (
    <Tooltip.Root>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="tip" side={side} sideOffset={6} collisionPadding={8}>{label}</Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}
