import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useGetRoomState } from "../context/RoomContext";
import { type ICardDropAccepted } from "~/types/socket";
import { type IMoveCard } from "../components/Play/Card";
import {
  applyAnimatedGameUpdate,
  sequenceCardPacket,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

interface IUseCardDropApproved {
  value?: string;
  suit?: string;
  ownerID?: string;
  userID: string | null;
  rotation: number;
  moveCard: ({
    newPosition,
    flip,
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
  const getRoomState = useGetRoomState();

  const animateDrop = useEffectEvent((update: GameUpdate<ICardDropAccepted>) => {
    const {
      cardsInInitialPile,
      cardsInTargetPile,
      startingCardMetadata,
      endID,
      squeakEndCoords,
      playerID,
    } = update.data;

    if (playerID !== ownerID) return;

    const { setGameData, setSqueakStackDragAlterations, viewportLabel } =
      getRoomState();

    const { originSqueakStackIdx, destinationSqueakStackIdx } =
      startingCardMetadata;
    const squeakStacks = [
      originSqueakStackIdx,
      destinationSqueakStackIdx,
    ].filter((index) => index !== undefined);
    const commitDrop = () => {
      setGameData((current) =>
        applyAnimatedGameUpdate(current, update),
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
                  lengthOfTargetStack: lengthOfTargetStack ?? 0,
                  squeakStackIdx: originSqueakStackIdx,
                  indexWithinStartStack: indexWithinStartStack ?? 0,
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

    // pseudo depth doesn't apply to the first card a the pile
    const adjustedCardsInTargetPile =
      cardsInTargetPile === 1 ? 0 : cardsInTargetPile;
    const adjustedCardsInInitialPile =
      cardsInInitialPile === 1 ? 0 : cardsInInitialPile;
    const dynamicMultiplier = viewportLabel.includes("mobile") ? 0.15 : 0.3;

    moveCard({
      newPosition: { x: endX, y: endY },
      pseudoVerticalDepthDifferential:
        viewportLabel !== "desktop" && ownerID !== userID
          ? 0
          : (adjustedCardsInTargetPile - adjustedCardsInInitialPile) *
            dynamicMultiplier,
      flip: false,
      callbackFunction: () => {
        if (squeakStacks.length > 0) {
          setSqueakStackDragAlterations((prev) => ({
            ...prev,
            [ownerID]: {
              squeakStackDepthAlterations: [0, 0, 0, 0],
            },
          }));
        }
        commitDrop();
      },
    });
  });

  useEffect(() => {
    if (!ownerID) return;

    const handleEvent = (data: ICardDropAccepted) => {
      if (
        data.playerID === ownerID &&
        !data.boardEndLocation &&
        data.card?.value === value &&
        data.card?.suit === suit
      ) {
        animateDrop(sequenceCardPacket("cardDropApproved", data));
      }
    };
    socket.on("cardDropApproved", handleEvent);

    return () => {
      socket.off("cardDropApproved", handleEvent);
    };
  }, [ownerID, value, suit]);
}

export default useCardDropApproved;
