import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useRoomContext } from "../context/RoomContext";
import { type IDrawFromDeck } from "~/types/socket";
import { type IMoveCard } from "../components/Play/Card";
import { useUserIDContext } from "~/context/UserIDContext";
import {
  applyAnimatedGameUpdate,
  sequenceGameUpdate,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

interface IUseCardDrawFromDeck {
  value?: string;
  suit?: string;
  ownerID?: string;
  moveCard: ({
    newPosition,
    flip,
    rotate,
    callbackFunction,
  }: IMoveCard) => void;
}

function useCardDrawFromDeck({
  value,
  suit,
  ownerID,
  moveCard,
}: IUseCardDrawFromDeck) {
  const userID = useUserIDContext();

  const {
    setGameData,
    setOtherPlayerIDsDrawingFromDeck,
    setCurrentPlayerIsDrawingFromDeck,
    fallbackPlayerIsDrawingFromDeckTimerIdRef,
    viewportLabel,
    showPreFirstDeckDrawPulse,
    setShowPreFirstDeckDrawPulse,
  } = useRoomContext();

  const animateDraw = useEffectEvent((update: GameUpdate<IDrawFromDeck>) => {
    const {
      cardBeingAnimated, // whatever card will be showing as top card of player's hand
      cardsInInitialPile,
      cardsInTargetPile,
      playerID,
    } = update.data;

    if (
      suit === undefined ||
      value === undefined ||
      ownerID !== playerID ||
      cardBeingAnimated?.value !== value ||
      cardBeingAnimated?.suit !== suit
    )
      return;

    // simulates another player drawing from their deck. This shows the little
    // "press down" animation on the deck for w/e other player is drawing from their deck
    if (ownerID !== userID) {
      setOtherPlayerIDsDrawingFromDeck((prev) => {
        return [...prev, playerID];
      });

      setTimeout(() => {
        setOtherPlayerIDsDrawingFromDeck((currentIDs) =>
          currentIDs.filter((id) => id !== ownerID),
        );
      }, 150);
    }

    const endID = `${ownerID}hand`;

    const endLocation = document
      .getElementById(endID)
      ?.getBoundingClientRect();

    // pseudo depth doesn't apply to the first card in the pile
    const adjustedCardsInTargetPile =
      cardsInTargetPile === 1 ? 0 : cardsInTargetPile;
    const adjustedCardsInInitialPile =
      cardsInInitialPile === 1 ? 0 : cardsInInitialPile;
    const dynamicMultiplier = viewportLabel.includes("mobile") ? 0.15 : 0.3;

    if (endLocation) {
      moveCard({
        newPosition: { x: endLocation.x, y: endLocation.y },
        pseudoVerticalDepthDifferential:
          (adjustedCardsInTargetPile - adjustedCardsInInitialPile) *
          dynamicMultiplier,
        flip: true,
        rotate: false,
        callbackFunction: () => {
          if (ownerID === userID) {
            setCurrentPlayerIsDrawingFromDeck(false);
            clearTimeout(fallbackPlayerIsDrawingFromDeckTimerIdRef.current);

            if (showPreFirstDeckDrawPulse) {
              setShowPreFirstDeckDrawPulse(false);
            }
          }

          setGameData((current) =>
            applyAnimatedGameUpdate(current, update, {
              piles: ["deck", "hand"],
            }),
          );
        },
      });
    }
  });

  useEffect(() => {
    if (!ownerID) return;

    const handleEvent = (data: IDrawFromDeck) => {
      if (
        data.playerID === ownerID &&
        data.cardBeingAnimated?.value === value &&
        data.cardBeingAnimated?.suit === suit
      ) {
        animateDraw(sequenceGameUpdate(data));
      }
    };
    socket.on("playerDrawnFromDeck", handleEvent);

    return () => {
      socket.off("playerDrawnFromDeck", handleEvent);
    };
  }, [ownerID, value, suit]);
}

export default useCardDrawFromDeck;
