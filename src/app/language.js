import { local } from "../core/local.js";
import { saveProgress } from "../reader/progress.js";

/* The language picked in 설정, for this device alone; "" is the device's
   own (index.html). The page is loaded again in it, and 설정 opened again,
   so a wrong one is put right where it was picked. */
export const pickedLanguage = ()=> local.get("lang") || "";
export async function pickLanguage(l){
  if(l === pickedLanguage()) return;
  local.set("lang", l);
  try{ await saveProgress(true); }catch(e){}
  location.replace("./?open=settings");
}
