import { Fragment } from "react";

/* A sentence with something of its own in the middle of it. What stands
   between <b> and </b> is bold; between <a> and </a> it is whatever a makes
   of it, a button for one. */
export function Rich({ text, a }){
  return text.split(/(<([ab])>.*?<\/\2>)/).map((part, i)=>{
    if(i % 3 === 2) return null;           // only the mark's name
    if(i % 3 === 0) return part;
    const words = part.slice(3, -4);
    return part[1] === "b" ? <b key={i}>{words}</b> : <Fragment key={i}>{a(words)}</Fragment>;
  });
}
