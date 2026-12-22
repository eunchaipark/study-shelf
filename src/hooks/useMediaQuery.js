import { useSyncExternalStore } from "react";
export function useMediaQuery(query){
  return useSyncExternalStore((fn)=>{
    const m = window.matchMedia(query);
    m.addEventListener("change", fn);
    return ()=> m.removeEventListener("change", fn);
  }, ()=> window.matchMedia(query).matches);
}
export const usePhone = ()=> useMediaQuery("(max-width:719px)");
export const useMouse = ()=> useMediaQuery("(hover:hover) and (pointer:fine)");
