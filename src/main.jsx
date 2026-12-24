import { speak } from "./lang/index.js";
import "./styles/index.css";

// The words first: every other module may ask for its own as it is read.
speak().then(()=> import("./start.jsx")).catch((e)=>{ withoutScripts(); throw e; });
