import { createContext } from "react";

/** External scope (such as an account generation) that invalidates table row motion snapshots. */
export const TableMotionScopeContext = createContext<string | number>("default");
