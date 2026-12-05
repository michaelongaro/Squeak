import { type ComponentProps, type ReactElement } from "react";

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
  const label =
    type === "avatar" ? "Customize avatar" : `Customize card ${type}`;

  return (
    <Drawer>
      <DrawerTrigger
        aria-label={label}
        render={
          trigger ?? (
            <button
              type="button"
              className={`transition-[filter] hover:brightness-75 ${type === "avatar" ? "pb-1" : ""}`}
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
