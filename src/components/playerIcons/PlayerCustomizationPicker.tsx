import { useEffect, useState, type ReactNode } from "react";
import { useRoomStoreFields } from "../../context/RoomContext";
import { useUserIDContext } from "../../context/UserIDContext";
import { socket } from "~/lib/socket";
import {
  type IRoomPlayer,
  type IRoomPlayersMetadata,
  type IUpdatePlayerMetadata,
} from "~/types/socket";
import { avatarPaths } from "../../utils/avatarPaths";
import { deckHueRotations } from "../../utils/deckHueRotations";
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

function CardStyleOption({
  label,
  selected,
  onSelect,
  children,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={selected ? undefined : onSelect}
      className="baseVertFlex group min-w-0 gap-2 rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-darkGreen"
    >
      <span
        aria-hidden="true"
        className={`block rounded-[0.2rem] outline outline-[3px] outline-offset-2 transition-transform group-active:scale-95 ${
          selected
            ? "outline-darkGreen"
            : "outline-transparent group-hover:outline-green-600"
        }`}
      >
        {children}
      </span>
      <span className="text-center text-xs leading-tight">{label}</span>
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
  forSheet?: boolean;
}

function PlayerCustomizationPicker({
  type,
  localPlayerMetadata,
  setLocalPlayerMetadata,
  setLocalPlayerSettings,
  forSheet,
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
  const cardPickerViewport = forSheet
    ? "max-w-full"
    : "max-h-[calc(var(--radix-popover-content-available-height)-1rem)] max-w-[calc(100vw-2rem)]";

  const [hoveredTooltip, setHoveredTooltip] = useState<{
    type: "avatar" | "back";
    index: number;
  } | null>(null);

  const [canHover, setCanHover] = useState(false);

  const [scaledDownElementIndex, setScaledDownElementIndex] =
    useState<number>(-1);

  const [userAvatarIndex, setUserAvatarIndex] = useState<number>(-1);
  const [userDeckIndex, setUserDeckIndex] = useState<number>(-1);

  useEffect(() => {
    if (typeof window === "undefined") return;

    const mediaQuery = window.matchMedia("(hover: hover) and (pointer: fine)");

    const updateCanHover = () => {
      setCanHover(mediaQuery.matches);
    };

    updateCanHover();

    mediaQuery.addEventListener("change", updateCanHover);

    return () => {
      mediaQuery.removeEventListener("change", updateCanHover);
    };
  }, []);

  useEffect(() => {
    if (!canHover) {
      setHoveredTooltip(null);
    }
  }, [canHover]);

  useEffect(() => {
    const userMetadata = playerMetadata[userID];

    if (!userMetadata) return;

    const deckIndex = deckHueRotations.findIndex(
      (hueRotation) => hueRotation === userMetadata.deckHueRotation,
    );

    const avatarIndex = avatarPaths.findIndex(
      (avatarPath) => avatarPath === userMetadata.avatarPath,
    );

    setUserAvatarIndex(avatarIndex);
    setUserDeckIndex(deckIndex);
  }, [playerMetadata, userID]);

  function isTooltipOptionAvailable(
    type: "avatar" | "back",
    index: number,
  ): boolean {
    if (type === "avatar") {
      return (
        index !== userAvatarIndex &&
        Object.values(playerMetadata).every(
          (metadata) => metadata.avatarPath !== avatarPaths[index],
        )
      );
    }

    return (
      index !== userDeckIndex &&
      Object.values(playerMetadata).every(
        (metadata) => metadata.deckHueRotation !== deckHueRotations[index],
      )
    );
  }

  function calculateOutline(type: "avatar" | "back", index: number): string {
    if (
      (type === "avatar" && userAvatarIndex === index) ||
      (type === "back" && userDeckIndex === index)
    ) {
      return "4px solid hsl(120deg 100% 18%)";
    }

    if (!isTooltipOptionAvailable(type, index)) return "4px solid transparent";

    return canHover &&
      hoveredTooltip &&
      hoveredTooltip.type === type &&
      hoveredTooltip.index === index
      ? "4px solid hsl(120deg 100% 40%)"
      : "4px solid transparent";
  }

  function getMetadataOfPlayerByAttribute(
    attribute: string,
    type: "avatar" | "back",
  ): string {
    if (type === "avatar") {
      const playersMetadata = Object.values(playerMetadata);

      const playerWithAttribute = playersMetadata.find(
        (metadata) => metadata.avatarPath === attribute,
      );

      if (!playerWithAttribute) return "";

      return playerWithAttribute.color;
    } else {
      const playersMetadata = Object.values(playerMetadata);

      const playerWithAttribute = playersMetadata.find(
        (metadata) => metadata.color === attribute,
      );

      if (!playerWithAttribute) return "";

      return playerWithAttribute.avatarPath;
    }
  }

  function renderAvatarTooltip() {
    return (
      <div
        className={`size-[20rem] grid-cols-3 grid-rows-3 ${forSheet ? "bg-zinc-200" : ""} grid place-items-center gap-4 rounded-md p-4 transition-all`}
      >
        {avatarPaths.map((avatarPath, index) => (
          <div
            key={`${avatarPath}-${index}`}
            style={{
              outline: calculateOutline("avatar", index),
              cursor: isTooltipOptionAvailable("avatar", index)
                ? "pointer"
                : "auto",
              pointerEvents: isTooltipOptionAvailable("avatar", index)
                ? "auto"
                : "none",
            }}
            className="relative shrink-0 rounded-[50%] outline-offset-4 transition-all"
            onPointerEnter={(e) => {
              if (canHover && e.pointerType === "mouse") {
                setHoveredTooltip({ type: "avatar", index });
                setScaledDownElementIndex(index);
              }
            }}
            onPointerLeave={(e) => {
              if (canHover && e.pointerType === "mouse") {
                setHoveredTooltip(null);
              }

              setScaledDownElementIndex(-1);
            }}
            onPointerCancel={(e) => {
              if (canHover && e.pointerType === "mouse") {
                setHoveredTooltip(null);
              }

              setScaledDownElementIndex(-1);
            }}
            onPointerDown={() => {
              setScaledDownElementIndex(index);
            }}
            onPointerUp={() => {
              setScaledDownElementIndex(-1);
            }}
            onLostPointerCapture={() => {
              setScaledDownElementIndex(-1);
            }}
            onClick={() => {
              // if user is connected to room
              if (connectedToRoom) {
                socket.emit("updatePlayerMetadata", {
                  newPlayerMetadata: {
                    ...playerMetadata[userID],
                    avatarPath,
                  },
                  playerID: userID,
                  roomCode: roomConfig.code,
                } as IUpdatePlayerMetadata);
              }
              // if user is not connected to room
              else {
                updateLocalStoragePlayerMetadata({
                  avatarPath,
                  color: playerMetadata[userID]?.color || "",
                  deckVariant,
                  cardBackVariant:
                    playerMetadata[userID]?.cardBackVariant || "Standard",
                  deckHueRotation: playerMetadata[userID]?.deckHueRotation || 0,
                });

                setPlayerMetadata({
                  ...playerMetadata,
                  [userID]: {
                    ...playerMetadata[userID],
                    avatarPath,
                  } as IRoomPlayer,
                });
              }

              setHoveredTooltip(null);
              setScaledDownElementIndex(-1);
            }}
          >
            <div
              className={`transition-transform ${scaledDownElementIndex === index ? "scale-95" : ""}`}
            >
              <PlayerIcon
                avatarPath={avatarPath}
                borderColor={"transparent"}
                size="4rem"
                transparentBackground
              />
            </div>
            {connectedToRoom &&
              getMetadataOfPlayerByAttribute(avatarPath, "avatar") !==
                playerMetadata[userID]?.color &&
              getMetadataOfPlayerByAttribute(avatarPath, "avatar") !== "" && (
                <div
                  style={{
                    backgroundColor: getMetadataOfPlayerByAttribute(
                      avatarPath,
                      "avatar",
                    ),
                  }}
                  className="absolute bottom-[-0.25rem] right-[-0.25rem] h-4 w-4 rounded-[50%]"
                ></div>
              )}
          </div>
        ))}
      </div>
    );
  }

  function renderCardFrontTooltip() {
    return (
      <div
        className={`min-h-0 w-[22rem] overflow-y-auto overscroll-contain p-3 text-black ${cardPickerViewport}`}
      >
        <div className="grid grid-cols-3 place-items-center gap-y-5">
          {cardFrontVariants.map((variant) => (
            <CardStyleOption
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
            </CardStyleOption>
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
    const backGrid =
      "grid grid-cols-[repeat(3,4rem)] place-items-center justify-around gap-y-4 sm:grid-cols-[repeat(4,4rem)]";
    const backGridLabel =
      "col-span-full w-full text-sm font-medium text-darkGreen";

    return (
      <div
        className={`min-h-0 w-[22rem] space-y-4 overflow-y-auto overscroll-contain p-3 sm:w-[25rem] ${cardPickerViewport}`}
      >
        <div className={backGrid}>
          <div className={backGridLabel}>Pattern</div>
          {cardBackVariants.map((variant) => (
            <CardStyleOption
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
                  } as IUpdatePlayerMetadata);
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
            </CardStyleOption>
          ))}
        </div>

        <div className={backGrid}>
          <div className={backGridLabel}>Color</div>
          {Object.keys(oklchToDeckHueRotations).map((color, index) => (
            <div
              key={`${color}-${index}`}
              style={{
                outline: calculateOutline("back", index),
                cursor: isTooltipOptionAvailable("back", index)
                  ? "pointer"
                  : "auto",
                pointerEvents: isTooltipOptionAvailable("back", index)
                  ? "auto"
                  : "none",
              }}
              className="relative shrink-0 rounded-[1px] outline-offset-2 transition-all"
              onPointerEnter={(e) => {
                if (canHover && e.pointerType === "mouse") {
                  setHoveredTooltip({ type: "back", index });
                  setScaledDownElementIndex(index);
                }
              }}
              onPointerLeave={(e) => {
                if (canHover && e.pointerType === "mouse") {
                  setHoveredTooltip(null);
                }

                setScaledDownElementIndex(-1);
              }}
              onPointerCancel={(e) => {
                if (canHover && e.pointerType === "mouse") {
                  setHoveredTooltip(null);
                }

                setScaledDownElementIndex(-1);
              }}
              onPointerDown={(e) => {
                setScaledDownElementIndex(index);
              }}
              onPointerUp={() => {
                setScaledDownElementIndex(-1);
              }}
              onLostPointerCapture={() => {
                setScaledDownElementIndex(-1);
              }}
              onClick={() => {
                // if user is connected to room
                if (connectedToRoom) {
                  socket.emit("updatePlayerMetadata", {
                    newPlayerMetadata: {
                      ...playerMetadata[userID],
                      deckHueRotation:
                        oklchToDeckHueRotations[
                          color as keyof typeof oklchToDeckHueRotations // seems hacky
                        ],
                      color,
                    },
                    playerID: userID,
                    roomCode: roomConfig.code,
                  } as IUpdatePlayerMetadata);
                }
                // if user is not connected to room
                else {
                  updateLocalStoragePlayerMetadata({
                    avatarPath: playerMetadata[userID]?.avatarPath || "",
                    color,
                    deckVariant,
                    cardBackVariant:
                      playerMetadata[userID]?.cardBackVariant || "Standard",
                    deckHueRotation:
                      oklchToDeckHueRotations[
                        color as keyof typeof oklchToDeckHueRotations
                      ],
                  });

                  setPlayerMetadata({
                    ...playerMetadata,
                    [userID]: {
                      ...playerMetadata[userID],
                      color,
                      deckHueRotation:
                        oklchToDeckHueRotations[
                          color as keyof typeof oklchToDeckHueRotations // seems hacky
                        ],
                    } as IRoomPlayer,
                  });
                }

                // not sure why this reset is necessary only on card back picker instead of
                // avatar/front card pickers. but this just standardizes the behavior
                setHoveredTooltip(null);
                setScaledDownElementIndex(-1);
              }}
            >
              <div
                className={`transition-transform ${
                  scaledDownElementIndex === index ? "scale-95" : ""
                }`}
              >
                <StaticCard
                  suit={"C"}
                  value={"8"}
                  deckVariant={deckVariant}
                  cardBackVariant={selectedCardBackVariant}
                  hueRotation={
                    oklchToDeckHueRotations[
                      color as keyof typeof oklchToDeckHueRotations // seems hacky
                    ]
                  }
                  showCardBack={true}
                  width={64}
                  height={87}
                />
              </div>

              {connectedToRoom &&
                getMetadataOfPlayerByAttribute(color, "back") !==
                  playerMetadata[userID]?.avatarPath &&
                getMetadataOfPlayerByAttribute(color, "back") !== "" && (
                  <div className="absolute bottom-[-0.75rem] right-[-0.75rem] z-[150] h-12 w-12 rounded-[50%] outline outline-[1px] outline-zinc-200">
                    <PlayerIcon
                      avatarPath={getMetadataOfPlayerByAttribute(color, "back")}
                      borderColor={"transparent"}
                      size="3rem"
                    />
                  </div>
                )}
            </div>
          ))}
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
