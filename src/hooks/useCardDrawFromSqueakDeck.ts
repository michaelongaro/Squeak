import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useRoomContext } from "../context/RoomContext";
import { type IDrawFromSqueakDeck } from "~/types/socket";
import { type IMoveCard } from "../components/Play/Card";
import {
  applyAnimatedGameUpdate,
  sequenceGameUpdate,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

interface IUseCardDrawFromSqueakDeck {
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

function useCardDrawFromSqueakDeck({
  value,
  suit,
  ownerID,
  moveCard,
}: IUseCardDrawFromSqueakDeck) {
  const { setGameData, viewportLabel } = useRoomContext();

  const animateDraw = useEffectEvent((update: GameUpdate<IDrawFromSqueakDeck>) => {
    const {
      playerID,
      cardsInInitialPile,
      cardsInTargetPile,
      indexToDrawTo,
      newCard,
    } = update.data;

    if (
      suit === undefined ||
      value === undefined ||
      playerID !== ownerID ||
      newCard?.suit !== suit ||
      newCard?.value !== value
    )
      return;

    const endID = `${playerID}squeakHand${indexToDrawTo}`;

    const endLocation = document
      .getElementById(endID)
      ?.getBoundingClientRect();

    if (endLocation) {
      const endX = endLocation.x;
      const endY = endLocation.y;

      // pseudo depth doesn't apply to the first card a the pile
      const adjustedCardsInTargetPile =
        cardsInTargetPile === 1 ? 0 : cardsInTargetPile;
      const adjustedCardsInInitialPile =
        cardsInInitialPile === 1 ? 0 : cardsInInitialPile;
      const dynamicMultiplier = viewportLabel.includes("mobile") ? 0.15 : 0.3;

      moveCard({
        newPosition: { x: endX, y: endY },
        pseudoVerticalDepthDifferential:
          (adjustedCardsInTargetPile - adjustedCardsInInitialPile) *
          dynamicMultiplier,
        flip: true,
        rotate: false,
        callbackFunction: () => {
          setGameData((current) =>
            applyAnimatedGameUpdate(current, update, {
              piles: ["squeakDeck"],
              squeakStacks: [indexToDrawTo],
            }),
          );
        },
      });
    }
  });

  useEffect(() => {
    if (!ownerID) return;

    function handleCardDrawnFromSqueakDeck(data: IDrawFromSqueakDeck) {
      if (
        data.playerID === ownerID &&
        data.newCard?.suit === suit &&
        data.newCard?.value === value
      ) {
        animateDraw(sequenceGameUpdate(data));
      }
    }

    socket.on("cardDrawnFromSqueakDeck", handleCardDrawnFromSqueakDeck);

    return () => {
      socket.off("cardDrawnFromSqueakDeck", handleCardDrawnFromSqueakDeck);
    };
  }, [ownerID, suit, value]);
}

export default useCardDrawFromSqueakDeck;
