/* Something worth saying once: true the first time it is asked on this
   device, and never again. */
export function firstTime(name){
  try{
    if(localStorage.getItem("hint." + name)) return false;
    localStorage.setItem("hint." + name, "1");
    return true;
  }catch(e){ return false; }
}
