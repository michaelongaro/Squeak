import { useState, type ReactNode } from "react";
import { useRoomStoreFields } from "../../context/RoomContext";
import { useUserIDContext } from "../../context/UserIDContext";
import { socket } from "~/lib/socket";
import { cn } from "~/lib/utils";
import type { IRoomPlayer, IRoomPlayersMetadata } from "~/types/socket";
import { avatarPaths } from "../../utils/avatarPaths";
import { oklchToDeckHueRotations } from "../../utils/oklchToDeckHueRotations";
import { type ILocalPlayerSettings } from "../dialogs/SettingsAndStats/UserSettingsAndStatisticsDialog";
import PlayerIcon from "./PlayerIcon";
import { updateLocalStoragePlayerMetadata } from "~/utils/updateLocalStoragePlayerMetadata";
import StaticCard from "~/components/Play/StaticCard";
import { HiOutlineExternalLink } from "react-icons/hi";
import {
  cardBackVariants,
  cardFrontVariants,
} from "~/utils/playerMetadataDefaults";

type CardBackHueRotation =
  (typeof oklchToDeckHueRotations)[keyof typeof oklchToDeckHueRotations];

const cardBackColorNames: Record<CardBackHueRotation, string> = {
  0: "Green",
  60: "Teal",
  95: "Blue",
  145: "Purple",
  198: "Pink",
  232: "Red",
  259: "Orange",
  300: "Gold",
};

function PickerOption({
  label,
  accessibleLabel,
  selected,
  disabled,
  onSelect,
  children,
  previewClassName,
  badge,
}: {
  label: string;
  accessibleLabel?: string;
  selected: boolean;
  disabled?: boolean;
  onSelect: () => void;
  children: ReactNode;
  previewClassName?: string;
  badge?: ReactNode;
}) {
  const [pressed, setPressed] = useState(false);
  const releasePress = () => setPressed(false);

  return (
    <button
      type="button"
      aria-label={accessibleLabel}
      aria-pressed={selected}
      disabled={disabled}
      onPointerDown={(event) => {
        if (event.button === 0) setPressed(true);
      }}
      onPointerUp={releasePress}
      onPointerLeave={releasePress}
      onPointerCancel={releasePress}
      onLostPointerCapture={releasePress}
      onClick={selected ? undefined : onSelect}
      className="baseVertFlex group min-w-0 gap-2 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-darkGreen enabled:cursor-pointer"
    >
      <div
        aria-hidden="true"
        className={cn(
          "relative rounded-[0.2rem] outline-3 outline-offset-2 transition-[outline-color]",
          selected
            ? "outline-darkGreen"
            : "outline-transparent group-enabled:group-hover:outline-darkGreen",
          previewClassName,
        )}
      >
        <div className={`transition-transform ${pressed ? "scale-95" : ""}`}>
          {children}
        </div>
        {badge}
      </div>
      <span className="text-center text-xs leading-tight text-black">
        {label}
      </span>
    </button>
  );
}

interface IPlayerCustomizationPicker {
  type: "avatar" | "back" | "front";
  localPlayerMetadata?: IRoomPlayersMetadata;
  setLocalPlayerMetadata?: React.Dispatch<
    React.SetStateAction<IRoomPlayersMetadata>
  >;
  setLocalPlayerSettings?: React.Dispatch<
    React.SetStateAction<ILocalPlayerSettings>
  >;
  forDrawer?: boolean;
}

function PlayerCustomizationPicker({
  type,
  localPlayerMetadata,
  setLocalPlayerMetadata,
  setLocalPlayerSettings,
  forDrawer,
}: IPlayerCustomizationPicker) {
  const userID = useUserIDContext();

  const {
    playerMetadata: storePlayerMetadata,
    setPlayerMetadata: storeSetPlayerMetadata,
    connectedToRoom: storeConnectedToRoom,
    roomConfig,
    deckVariant,
    setDeckVariant,
  } = useRoomStoreFields((state) => ({
    playerMetadata: state.playerMetadata,
    setPlayerMetadata: state.setPlayerMetadata,
    connectedToRoom: state.connectedToRoom,
    roomConfig: state.roomConfig,
    deckVariant: state.deckVariant,
    setDeckVariant: state.setDeckVariant,
  }));

  // dynamic values depending on if parent is being used in <Settings /> or not
  const playerMetadata = localPlayerMetadata ?? storePlayerMetadata;
  const setPlayerMetadata = setLocalPlayerMetadata ?? storeSetPlayerMetadata;
  const connectedToRoom = localPlayerMetadata ? false : storeConnectedToRoom;
  const cardPickerViewport = forDrawer
    ? "max-w-full"
    : type === "back"
      ? "max-h-[var(--available-height)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain"
      : "max-h-[calc(var(--available-height)-1rem)] max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain";

  function renderAvatarTooltip() {
    const players = Object.values(playerMetadata);

    return (
      <div
        className="grid w-[20rem] max-w-full grid-cols-3 place-items-center gap-x-2 gap-y-5 px-3 py-4"
      >
        {avatarPaths.map((avatarPath) => {
          const name =
            avatarPath.split("/").at(-1)?.replace(".svg", "") || "avatar";
          const label = name.charAt(0).toUpperCase() + name.slice(1);
          const selected = playerMetadata[userID]?.avatarPath === avatarPath;
          const owner = players.find(
            (player) => player.avatarPath === avatarPath,
          );

          return (
            <PickerOption
              key={avatarPath}
              label={label}
              previewClassName="rounded-full outline-4 outline-offset-4"
              selected={selected}
              disabled={Boolean(owner && !selected)}
              badge={
                connectedToRoom && !selected && owner?.color ? (
                  <div
                    style={{ backgroundColor: owner.color }}
                    className="absolute -right-1 -bottom-1 size-4 rounded-full"
                  />
                ) : undefined
              }
              onSelect={() => {
                if (connectedToRoom) {
                  socket.emit("updatePlayerMetadata", {
                    newPlayerMetadata: {
                      ...playerMetadata[userID],
                      avatarPath,
                    },
                    playerID: userID,
                    roomCode: roomConfig.code,
                  });
                } else {
                  updateLocalStoragePlayerMetadata({
                    avatarPath,
                    color: playerMetadata[userID]?.color || "",
                    deckVariant,
                    cardBackVariant:
                      playerMetadata[userID]?.cardBackVariant || "Standard",
                    deckHueRotation:
                      playerMetadata[userID]?.deckHueRotation || 0,
                  });

                  setPlayerMetadata({
                    ...playerMetadata,
                    [userID]: {
                      ...playerMetadata[userID],
                      avatarPath,
                    } as IRoomPlayer,
                  });
                }
              }}
            >
              <PlayerIcon
                avatarPath={avatarPath}
                borderColor="transparent"
                size="4rem"
                transparentBackground
              />
            </PickerOption>
          );
        })}
      </div>
    );
  }

  function renderCardFrontTooltip() {
    return (
      <div
        className={`w-[22rem] p-3 text-black ${cardPickerViewport}`}
      >
        <div className="grid grid-cols-3 place-items-center gap-y-5">
          {cardFrontVariants.map((variant) => (
            <PickerOption
              key={variant}
              label={variant === "Antique" ? "Antique*" : variant}
              selected={deckVariant === variant}
              onSelect={() => {
                updateLocalStoragePlayerMetadata({
                  avatarPath: playerMetadata[userID]?.avatarPath || "",
                  color: playerMetadata[userID]?.color || "",
                  deckVariant: variant,
                  cardBackVariant:
                    playerMetadata[userID]?.cardBackVariant || "Standard",
                  deckHueRotation: playerMetadata[userID]?.deckHueRotation || 0,
                });

                setDeckVariant(variant);
                setLocalPlayerSettings?.((localPlayerSettings) => ({
                  ...localPlayerSettings,
                  deckVariant: variant,
                }));
              }}
            >
              <StaticCard
                suit="C"
                value="8"
                deckVariant={variant}
                width={64}
                height={87}
              />
            </PickerOption>
          ))}
        </div>

        <div className="baseFlex mt-4 gap-1.5 text-sm">
          * Made by
          <a
            href="https://jackiestudenski.portfolio.site/"
            target="_blank"
            rel="noreferrer"
            className="baseFlex gap-1 text-darkGreen underline underline-offset-4"
          >
            Jackie Studenski
            <HiOutlineExternalLink className="size-4 text-darkGreen" />
          </a>
        </div>
      </div>
    );
  }

  function renderDeckTooltip() {
    const selectedCardBackVariant =
      playerMetadata[userID]?.cardBackVariant || "Standard";
    const players = Object.values(playerMetadata);
    const backGrid = `grid grid-cols-[repeat(3,4rem)] place-items-center gap-y-4 sm:grid-cols-[repeat(4,4rem)] ${forDrawer ? "justify-around" : "justify-between"}`;
    const backGridLabel =
      "col-span-full w-full text-sm font-medium text-black";

    return (
      <div
        className={`space-y-4 ${forDrawer ? "w-[22rem] p-3 sm:w-[25rem]" : "w-[23rem] p-5 sm:w-[26rem]"} ${cardPickerViewport}`}
      >
        <div className={backGrid}>
          <div className={backGridLabel}>Pattern</div>
          {cardBackVariants.map((variant) => (
            <PickerOption
              key={variant}
              label={variant}
              selected={selectedCardBackVariant === variant}
              onSelect={() => {
                // if user is connected to room
                if (connectedToRoom) {
                  socket.emit("updatePlayerMetadata", {
                    newPlayerMetadata: {
                      ...playerMetadata[userID],
                      cardBackVariant: variant,
                    },
                    playerID: userID,
                    roomCode: roomConfig.code,
                  });
                }
                // if user is not connected to room
                else {
                  updateLocalStoragePlayerMetadata({
                    avatarPath: playerMetadata[userID]?.avatarPath || "",
                    color: playerMetadata[userID]?.color || "",
                    deckVariant,
                    cardBackVariant: variant,
                    deckHueRotation:
                      playerMetadata[userID]?.deckHueRotation || 0,
                  });

                  setPlayerMetadata({
                    ...playerMetadata,
                    [userID]: {
                      ...playerMetadata[userID],
                      cardBackVariant: variant,
                    } as IRoomPlayer,
                  });
                }
              }}
            >
              <StaticCard
                suit="C"
                value="8"
                deckVariant={deckVariant}
                cardBackVariant={variant}
                hueRotation={playerMetadata[userID]?.deckHueRotation || 0}
                showCardBack
                width={64}
                height={87}
              />
            </PickerOption>
          ))}
        </div>

        <div className={backGrid}>
          <div className={backGridLabel}>Color</div>
          {Object.entries(oklchToDeckHueRotations).map(
            ([color, deckHueRotation]) => {
              const label = cardBackColorNames[deckHueRotation];
              const selected =
                playerMetadata[userID]?.deckHueRotation === deckHueRotation;
              const taken = players.some(
                (player) => player.deckHueRotation === deckHueRotation,
              );
              const owner = players.find((player) => player.color === color);
              const ownerAvatar = owner?.avatarPath;

              return (
                <PickerOption
                  key={color}
                  label={label}
                  accessibleLabel={`${label} card back`}
                  selected={selected}
                  disabled={taken && !selected}
                  badge={
                    connectedToRoom &&
                    ownerAvatar &&
                    ownerAvatar !== playerMetadata[userID]?.avatarPath ? (
                      <div className="absolute -right-3 -bottom-3 z-[150] size-12 rounded-full outline outline-zinc-200">
                        <PlayerIcon
                          avatarPath={ownerAvatar}
                          borderColor="transparent"
                          size="3rem"
                        />
                      </div>
                    ) : undefined
                  }
                  onSelect={() => {
                    if (connectedToRoom) {
                      socket.emit("updatePlayerMetadata", {
                        newPlayerMetadata: {
                          ...playerMetadata[userID],
                          color,
                          deckHueRotation,
                        },
                        playerID: userID,
                        roomCode: roomConfig.code,
                      });
                    } else {
                      updateLocalStoragePlayerMetadata({
                        avatarPath: playerMetadata[userID]?.avatarPath || "",
                        color,
                        deckVariant,
                        cardBackVariant: selectedCardBackVariant,
                        deckHueRotation,
                      });

                      setPlayerMetadata({
                        ...playerMetadata,
                        [userID]: {
                          ...playerMetadata[userID],
                          color,
                          deckHueRotation,
                        } as IRoomPlayer,
                      });
                    }
                  }}
                >
                  <StaticCard
                    suit="C"
                    value="8"
                    deckVariant={deckVariant}
                    cardBackVariant={selectedCardBackVariant}
                    hueRotation={deckHueRotation}
                    showCardBack
                    width={64}
                    height={87}
                  />
                </PickerOption>
              );
            },
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      {userID && type === "avatar" && renderAvatarTooltip()}
      {userID && type === "front" && renderCardFrontTooltip()}
      {userID && type === "back" && renderDeckTooltip()}
    </>
  );
}

export default PlayerCustomizationPicker;
