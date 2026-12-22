import { useSyncExternalStore } from "react";
import { PHONE, shelfLayout, WIDE } from "../ui/ui-state.js";
export function useMediaQuery(query){
  return useSyncExternalStore((fn)=>{
    const m = window.matchMedia(query);
    m.addEventListener("change", fn);
    return ()=> m.removeEventListener("change", fn);
  }, ()=> window.matchMedia(query).matches);
}
export const usePhone = ()=> useMediaQuery(PHONE);
export const useMouse = ()=> useMediaQuery("(hover:hover) and (pointer:fine)");
// draws again as the window crosses the widths the layout turns on
export function useShelfLayout(){ usePhone(); useMediaQuery(WIDE); return shelfLayout(); }
