import { ChevronRight } from "lucide-react";
import { useRef, useState } from "react";
import { FaPaintRoller } from "react-icons/fa";

import PlayerCustomizationPreview from "~/components/playerIcons/PlayerCustomizationPreview";
import { Button } from "~/components/ui/button";
import { Drawer, DrawerContent, DrawerTrigger } from "~/components/ui/drawer";
import {
  CustomizationDrawerPane,
  customizationLabels,
  type CustomizationView,
} from "./CustomizationDrawerPane";

const views = ["avatar", "front", "back"] as const;

export default function PlayerCustomizationDrawer() {
  const [view, setView] = useState<CustomizationView>();
  const returnFocusTo = useRef<CustomizationView | undefined>(undefined);

  return (
    <Drawer
      onOpenChange={(open) => {
        if (open) setView(undefined);
      }}
    >
      <DrawerTrigger
        render={<Button variant="secondary" className="gap-2 !px-4" />}
      >
        Customize
        <FaPaintRoller aria-hidden="true" className="size-4" />
      </DrawerTrigger>
      <DrawerContent title="Customize your experience">
        {view ? (
          <CustomizationDrawerPane
            type={view}
            onBack={() => {
              returnFocusTo.current = view;
              setView(undefined);
            }}
          />
        ) : (
          <div className="grid gap-2 px-4 pb-5">
            {views.map((option) => (
              <button
                key={option}
                ref={(button) => {
                  if (button && returnFocusTo.current === option) {
                    returnFocusTo.current = undefined;
                    button.focus({ preventScroll: true });
                  }
                }}
                type="button"
                className="grid min-h-20 w-full grid-cols-[3.5rem_1fr_auto] items-center gap-3 rounded-xl border border-zinc-200 px-3 py-2 text-left font-medium hover:border-darkGreen/40 focus-visible:outline-2 focus-visible:outline-darkGreen"
                onClick={() => setView(option)}
              >
                <div aria-hidden="true" className="flex justify-center">
                  <PlayerCustomizationPreview
                    renderedView={option}
                    renderDescriptionText={false}
                    transparentAvatarBackground
                  />
                </div>
                {customizationLabels[option]}
                <ChevronRight
                  aria-hidden="true"
                  className="size-4 text-darkGreen/60"
                />
              </button>
            ))}
          </div>
        )}
      </DrawerContent>
    </Drawer>
  );
}
