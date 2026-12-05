import { createContext } from "react";
import type { Drawer } from "@base-ui/react/drawer";

export const SettingsDrawerContext = createContext<Drawer.Handle<unknown> | null>(
  null,
);
