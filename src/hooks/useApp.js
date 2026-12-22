import { useSyncExternalStore } from "react";
import { getVersion, subscribe } from "../ui/store.js";
// Draws the component again whenever the app's data changes. Read the data
// itself straight from its module.
export function useApp(){ return useSyncExternalStore(subscribe, getVersion); }
