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

interface IUseInitialCardDrawForSqueakStack {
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

function useInitialCardDrawForSqueakStack({
  value,
  suit,
  ownerID,
  moveCard,
}: IUseInitialCardDrawForSqueakStack) {
  const { setGameData, viewportLabel } = useRoomContext();

  const animateDraw = useEffectEvent((update: GameUpdate<IDrawFromSqueakDeck>) => {
    const {
      playerID,
      indexToDrawTo,
      cardsInInitialPile,
      cardsInTargetPile,
      newCard,
    } = update.data;

    if (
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

      // fyi: no need to do the special adjustments for the "pseudoVerticalDepthDifferential"
      // like in all other card movement hooks, since there can never be just one card
      // in the initial pile or the target pile when drawing initial cards for the squeak stack

      const dynamicMultiplier = viewportLabel.includes("mobile") ? 0.15 : 0.3;

      moveCard({
        newPosition: { x: endX, y: endY },
        pseudoVerticalDepthDifferential:
          (cardsInTargetPile - cardsInInitialPile) * dynamicMultiplier,
        flip: true,
        rotate: false,
        callbackFunction: () => {
          setGameData((current) =>
            applyAnimatedGameUpdate(current, update, {
              piles: ["deck"],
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

    socket.on("initialCardDrawnForSqueakStack", handleCardDrawnFromSqueakDeck);

    return () => {
      socket.off(
        "initialCardDrawnForSqueakStack",
        handleCardDrawnFromSqueakDeck,
      );
    };
  }, [ownerID, suit, value]);
}

export default useInitialCardDrawForSqueakStack;
