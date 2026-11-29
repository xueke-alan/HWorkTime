import { createContext } from "react";
import type { BtnDefaults } from "./btn-types";

export const BtnContext = createContext<BtnDefaults>({});
