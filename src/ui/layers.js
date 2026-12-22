/* Everything floating over a screen — menus, windows, panels — registers
   here while it is open, topmost last, so the phone's back button and
   "close everything" work without knowing what any of them are. */
const layers = [];
let onChange = ()=>{};
export function onLayersChange(fn){ onChange = fn; }
export function addLayer(close){
  const layer = { close };
  layers.push(layer);
  onChange();
  return ()=>{
    const i = layers.indexOf(layer);
    if(i >= 0){ layers.splice(i, 1); onChange(); }
  };
}
export function layersOpen(){ return layers.length > 0; }
export function closeTopLayer(){ const l = layers[layers.length - 1]; if(l) l.close(); }
export function closeLayers(){ for(const l of layers.slice().reverse()) l.close(); }
