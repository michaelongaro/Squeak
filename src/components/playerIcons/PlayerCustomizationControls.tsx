import PlayerCustomizationDrawer from "~/components/drawers/PlayerCustomizationDrawer";
import PlayerCustomizationPopover from "~/components/popovers/PlayerCustomizationPopover";
import { useRoomStore } from "~/context/RoomContext";

const customizationOptions = [
  { type: "avatar", label: "Avatar" },
  { type: "front", label: "Front" },
  { type: "back", label: "Back" },
] as const;

export default function PlayerCustomizationControls() {
  const isMobile = useRoomStore((state) =>
    state.viewportLabel.includes("mobile"),
  );
  const CustomizationTrigger = isMobile
    ? PlayerCustomizationDrawer
    : PlayerCustomizationPopover;

  return (
    <div className="baseFlex gap-12 text-lightGreen">
      {customizationOptions.map(({ type, label }) => (
        <div key={type} className="baseVertFlex gap-2">
          <CustomizationTrigger type={type} />
          <p className={type === "avatar" ? "mt-[0.3rem]" : undefined}>
            {label}
          </p>
        </div>
      ))}
    </div>
  );
}
