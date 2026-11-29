import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useRoomContext } from "../context/RoomContext";
import { type ICardDropProposal } from "~/types/socket";
import { type IMoveCard } from "../components/Play/Card";
import {
  applyAnimatedGameUpdate,
  sequenceGameUpdate,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

interface ICardDropAccepted extends Pick<
  ICardDropProposal,
  | "card"
  | "playerID"
  | "gameData"
  | "cardsInInitialPile"
  | "cardsInTargetPile"
  | "boardEndLocation"
> {
  startingCardMetadata: {
    originSqueakStackIdx?: number; // if undefined -> origin is hand
    destinationSqueakStackIdx?: number; // if undefined -> destination is board
    lengthOfStartStack: number; // will just be 1 for a single card
    lengthOfTargetStack: number;
    indexWithinStartStack: number;
  };
  squeakEndCoords?: {
    offsetHeight: number;
  };
  endID: string; // have this here or on main interface?
}

interface IUseCardDropApproved {
  value?: string;
  suit?: string;
  ownerID?: string;
  userID: string | null;
  rotation: number;
  moveCard: ({
    newPosition,
    flip,
    rotate,
    callbackFunction,
  }: IMoveCard) => void;
}

function useCardDropApproved({
  value,
  suit,
  ownerID,
  userID,
  rotation,
  moveCard,
}: IUseCardDropApproved) {
  const {
    audioContext,
    masterVolumeGainNode,
    successfulMoveBuffer,
    otherPlayerCardMoveBuffer,
    setGameData,
    setProposedCardBoxShadow,
    setSqueakStackDragAlterations,
    viewportLabel,
  } = useRoomContext();

  const animateDrop = useEffectEvent((update: GameUpdate<ICardDropAccepted>) => {
    const {
      card,
      cardsInInitialPile,
      cardsInTargetPile,
      startingCardMetadata,
      endID,
      squeakEndCoords,
      playerID,
      boardEndLocation,
    } = update.data;

    if (playerID !== ownerID) return;

    const { originSqueakStackIdx, destinationSqueakStackIdx } =
      startingCardMetadata;
    const squeakStacks = [
      originSqueakStackIdx,
      destinationSqueakStackIdx,
    ].filter((index) => index !== undefined);
    const commitDrop = () => {
      setGameData((current) =>
        applyAnimatedGameUpdate(current, update, {
          piles: originSqueakStackIdx === undefined ? ["hand"] : [],
          squeakStacks,
          boardEndLocation,
        }),
      );
    };

    const target =
      document.getElementById(endID) ??
      (destinationSqueakStackIdx === undefined
        ? null
        : document.getElementById(
            `${playerID}squeakHand${destinationSqueakStackIdx}`,
          ));
    if (!target) {
      commitDrop();
      return;
    }
    const endLocation = target.getBoundingClientRect();
    const isBoardPlay = boardEndLocation !== undefined;
    const isLocalPlay = playerID === userID;

    if (audioContext && masterVolumeGainNode && isBoardPlay) {
      const source = audioContext.createBufferSource();
      source.buffer =
        userID === ownerID ? successfulMoveBuffer : otherPlayerCardMoveBuffer;

      if (userID !== ownerID) {
        // randomize pitch just for variety's sake
        source.detune.value = Math.random() * 400 - 200;
      }

      source.connect(masterVolumeGainNode);
      source.start();
    }

    if (squeakStacks.length > 0) {
      const {
        lengthOfStartStack,
        lengthOfTargetStack,
        indexWithinStartStack,
      } = startingCardMetadata;
      const depthAlterations = [0, 0, 0, 0];
      if (originSqueakStackIdx !== undefined) {
        depthAlterations[originSqueakStackIdx] = -lengthOfStartStack;
      }
      if (destinationSqueakStackIdx !== undefined) {
        depthAlterations[destinationSqueakStackIdx] = lengthOfStartStack;
      }
      setSqueakStackDragAlterations((prev) => ({
        ...prev,
        [ownerID]: {
          squeakStackDepthAlterations: depthAlterations,
          draggedStack:
            originSqueakStackIdx !== undefined &&
            destinationSqueakStackIdx !== undefined
              ? {
                  length: lengthOfStartStack,
                  lengthOfTargetStack,
                  squeakStackIdx: originSqueakStackIdx,
                  indexWithinStartStack,
                }
              : undefined,
        },
      }));
    }

    let endX = endLocation.x;
    let endY = endLocation.y;

    if (squeakEndCoords?.offsetHeight) {
      if (rotation === 0) {
        endY += squeakEndCoords.offsetHeight;
      } else if (rotation === 90) {
        endX -= squeakEndCoords.offsetHeight;
      } else if (rotation === 180) {
        endY -= squeakEndCoords.offsetHeight;
      } else if (rotation === 270) {
        endX += squeakEndCoords.offsetHeight;
      }
    }

    // offsets to account for rotation being around the center of the card
    // (I couldn't figure out how to natively solve this with transform-origin tricks)
    const scaledOffset = getScaledOffset(viewportLabel);

    if (isBoardPlay) {
      if (rotation === 90) {
        endX -= scaledOffset;
        endY += scaledOffset;
      } else if (rotation === 270) {
        endX -= scaledOffset;
        endY += scaledOffset;
      }
    }

    // pseudo depth doesn't apply to the first card a the pile
    const adjustedCardsInTargetPile =
      cardsInTargetPile === 1 ? 0 : cardsInTargetPile;
    const adjustedCardsInInitialPile =
      cardsInInitialPile === 1 ? 0 : cardsInInitialPile;
    const dynamicMultiplier = viewportLabel.includes("mobile") ? 0.15 : 0.3;

    const highlight =
      isBoardPlay && isLocalPlay
        ? {
            id: endID,
            boxShadowValue: "0px 0px 4px 3px hsl(120, 100%, 86%)",
            durationMs: 375,
          }
        : null;

    moveCard({
      newPosition: { x: endX, y: endY },
      pseudoVerticalDepthDifferential:
        viewportLabel !== "desktop" && ownerID !== userID
          ? 0
          : (adjustedCardsInTargetPile - adjustedCardsInInitialPile) *
            dynamicMultiplier,
      flip: false,
      rotate: isBoardPlay,
      callbackFunction: () => {
        if (isBoardPlay && isLocalPlay) {
          const greenBackground = document.getElementById(
            `${endID}PlusOneBackground`,
          );
          const plusOne = document.getElementById(`${endID}PlusOne`);

          if (greenBackground && plusOne) {
            greenBackground.classList.remove(
              "plusOneBackground",
              "kingScaleDown",
            );
            plusOne.classList.remove("springPlusOne");

            // Restart the scoring effect for another local play on this cell.
            void greenBackground.offsetWidth;
            greenBackground.classList.add("plusOneBackground");
            if (card.value === "K") {
              greenBackground.classList.add("kingScaleDown");
            }
            plusOne.classList.add("springPlusOne");
          }
        }

        if (squeakStacks.length > 0) {
          setSqueakStackDragAlterations((prev) => ({
            ...prev,
            [ownerID]: {
              squeakStackDepthAlterations: [0, 0, 0, 0],
            },
          }));
        }
        commitDrop();
        if (highlight) {
          setProposedCardBoxShadow((current) =>
            current === highlight ? null : current,
          );
        }
      },
    });

    if (highlight) {
      setProposedCardBoxShadow(highlight);
    }
  });

  useEffect(() => {
    if (!ownerID) return;

    const handleEvent = (data: ICardDropAccepted) => {
      if (
        data.playerID === ownerID &&
        data.card?.value === value &&
        data.card?.suit === suit
      ) {
        animateDrop(sequenceGameUpdate(data));
      }
    };
    socket.on("cardDropApproved", handleEvent);

    return () => {
      socket.off("cardDropApproved", handleEvent);
    };
  }, [ownerID, value, suit]);
}

export default useCardDropApproved;

function getScaledOffset(
  viewportLabel: "mobile" | "mobileLarge" | "tablet" | "desktop",
) {
  switch (viewportLabel) {
    case "mobile":
      return 7.46;
    case "mobileLarge":
      return 8.05;
    case "tablet":
      return 8.51;
    case "desktop":
    default:
      return 10;
  }
}
