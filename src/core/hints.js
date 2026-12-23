import { local } from "./local.js";

export const wasTold = (name)=> !!local.get("hint." + name);
/* Something worth saying once: true the first time it is asked on this
   device, and never again — nor where that can't be remembered. */
export function firstTime(name){
  if(wasTold(name)) return false;
  local.set("hint." + name, "1");
  return wasTold(name);
}
