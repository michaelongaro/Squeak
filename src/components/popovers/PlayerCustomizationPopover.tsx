import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import PlayerCustomizationPicker from "../playerIcons/PlayerCustomizationPicker";
import PlayerCustomizationPreview from "../playerIcons/PlayerCustomizationPreview";
import { type IRoomPlayersMetadata } from "~/types/socket";
import { type ILocalPlayerSettings } from "../dialogs/SettingsAndStats/UserSettingsAndStatisticsDialog";

interface IPlayerCustomizationPopover {
  type: "avatar" | "front" | "back";
  localPlayerMetadata?: IRoomPlayersMetadata;
  setLocalPlayerMetadata?: React.Dispatch<
    React.SetStateAction<IRoomPlayersMetadata>
  >;
  setLocalPlayerSettings?: React.Dispatch<
    React.SetStateAction<ILocalPlayerSettings>
  >;
}

function PlayerCustomizationPopover({
  type,
  localPlayerMetadata,
  setLocalPlayerMetadata,
  setLocalPlayerSettings,
}: IPlayerCustomizationPopover) {
  const label = type === "avatar" ? "Customize avatar" : `Customize card ${type}`;

  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        className={`transition-[filter,scale] hover:brightness-75 active:scale-97 motion-reduce:transition-none ${type === "avatar" ? "pb-1" : ""}`}
      >
        <PlayerCustomizationPreview
          renderedView={type}
          renderDescriptionText={false}
          localPlayerMetadata={localPlayerMetadata}
          forCreateAndJoin
        />
      </PopoverTrigger>
      <PopoverContent aria-label={label} className={type === "back" ? "p-0" : undefined}>
        <PlayerCustomizationPicker
          type={type}
          localPlayerMetadata={localPlayerMetadata}
          setLocalPlayerMetadata={setLocalPlayerMetadata}
          setLocalPlayerSettings={setLocalPlayerSettings}
        />
      </PopoverContent>
    </Popover>
  );
}

export default PlayerCustomizationPopover;
