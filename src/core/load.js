/* Scripts and style sheets fetched when something first needs them, once
   each. One that fails is forgotten, so that the next need tries again. */
const loads = new Map();
function once(url, make){
  if(!loads.has(url)) loads.set(url, new Promise((resolve, reject)=>{
    const el = make();
    el.onload = ()=> resolve();
    el.onerror = ()=>{ loads.delete(url); el.remove(); reject(new Error("not loaded: " + url)); };
    document.head.appendChild(el);
  }));
  return loads.get(url);
}
export const loadScript = (src)=> once(src, ()=> Object.assign(document.createElement("script"), { src, async: true }));
// asked for in CORS mode, or the service worker could not keep it (see sw.js)
export const loadStyle = (href)=> once(href, ()=> Object.assign(document.createElement("link"), { rel: "stylesheet", href, crossOrigin: "anonymous" }));

export const whenIdle = (fn)=> window.requestIdleCallback ? requestIdleCallback(fn, { timeout: 2000 }) : setTimeout(fn, 300);
