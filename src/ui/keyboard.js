/* The on-screen keyboard lies over the lower part of the page without
   changing its size. How much it covers is kept in --keyboard, so a window
   can stand in the middle of what is left, and a sheet on top of it. */
export function initKeyboard(){
  const seen = window.visualViewport;
  if(!seen) return;
  let was = 0;
  const measure = ()=>{
    // pinched larger, less of the page is seen too; and a browser's own bars
    // coming and going are a few dozen pixels, never a keyboard
    const gap = seen.scale > 1.01 ? 0 : Math.round(window.innerHeight - seen.height - seen.offsetTop);
    const now = gap > 100 ? gap : 0;
    if(now === was) return;
    was = now;
    document.documentElement.style.setProperty("--keyboard", now + "px");
  };
  seen.addEventListener("resize", measure);
  seen.addEventListener("scroll", measure);
}
