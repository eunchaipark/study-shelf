import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { App } from "./App.jsx";
import { boot } from "./app/boot.js";
import "./styles/index.css";

// The page's elements first, then the modules that take hold of them.
const root = createRoot(document.getElementById("app"));
flushSync(()=> root.render(<App />));
boot();
