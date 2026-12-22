import { useEffect, useRef } from "react";
import { addLayer } from "../ui/layers.js";
// While `open`, the phone's back button closes this before anything under it.
export function useLayer(open, close){
  const fn = useRef(close);
  fn.current = close;
  useEffect(()=> open ? addLayer(()=> fn.current()) : undefined, [open]);
}
