import { useState, type ComponentProps, type ReactElement } from "react";

import PlayerCustomizationPicker from "~/components/playerIcons/PlayerCustomizationPicker";
import PlayerCustomizationPreview from "~/components/playerIcons/PlayerCustomizationPreview";
import { Drawer, DrawerContent, DrawerTrigger } from "~/components/ui/drawer";

type PlayerCustomizationDrawerProps = Omit<
  ComponentProps<typeof PlayerCustomizationPicker>,
  "forDrawer"
> & { trigger?: ReactElement };

export default function PlayerCustomizationDrawer({
  type,
  trigger,
  ...pickerProps
}: PlayerCustomizationDrawerProps) {
  const [touchPressed, setTouchPressed] = useState(false);
  const label =
    type === "avatar" ? "Customize avatar" : `Customize card ${type}`;

  function releaseTouch() {
    setTouchPressed(false);
  }

  return (
    <Drawer>
      <DrawerTrigger
        aria-label={label}
        className={`transition-[filter,scale] active:scale-97 active:brightness-75 motion-reduce:transition-none ${touchPressed ? "scale-97 brightness-75" : ""}`}
        onPointerDown={(event) => {
          if (event.pointerType === "touch") setTouchPressed(true);
        }}
        onPointerUp={releaseTouch}
        onPointerCancel={releaseTouch}
        onLostPointerCapture={releaseTouch}
        render={
          trigger ?? (
            <button
              type="button"
              className={`hover:brightness-75 ${type === "avatar" ? "pb-1" : ""}`}
            >
              <PlayerCustomizationPreview
                renderedView={type}
                renderDescriptionText={false}
                forCreateAndJoin
              />
            </button>
          )
        }
      />
      <DrawerContent title={label}>
        <div
          data-base-ui-swipe-ignore=""
          className="flex flex-col items-center pb-4"
        >
          <PlayerCustomizationPicker {...pickerProps} type={type} forDrawer />
        </div>
      </DrawerContent>
    </Drawer>
  );
}
