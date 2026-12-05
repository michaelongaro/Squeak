import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useGetRoomState } from "../context/RoomContext";
import { type IDrawFromSqueakDeck } from "~/types/socket";
import { type IMoveCard } from "../components/Play/Card";
import {
  applyAnimatedGameUpdate,
  sequenceCardPacket,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

interface IUseCardDrawFromSqueakDeck {
  value?: string;
  suit?: string;
  ownerID?: string;
  moveCard: ({
    newPosition,
    flip,
    callbackFunction,
  }: IMoveCard) => void;
}

function useCardDrawFromSqueakDeck({
  value,
  suit,
  ownerID,
  moveCard,
}: IUseCardDrawFromSqueakDeck) {
  const getRoomState = useGetRoomState();

  const animateDraw = useEffectEvent((update: GameUpdate<IDrawFromSqueakDeck>) => {
    const { playerID, indexToDrawTo, newCard } = update.data;

    if (
      suit === undefined ||
      value === undefined ||
      playerID !== ownerID ||
      newCard?.suit !== suit ||
      newCard?.value !== value
    )
      return;

    const { setGameData } = getRoomState();

    const endID = `${playerID}squeakHand${indexToDrawTo}`;

    const endLocation = document
      .getElementById(endID)
      ?.getBoundingClientRect();

    if (endLocation) {
      moveCard({
        newPosition: { x: endLocation.x, y: endLocation.y },
        flip: true,
        callbackFunction: () => {
          setGameData((current) =>
            applyAnimatedGameUpdate(current, update),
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
        animateDraw(sequenceCardPacket("cardDrawnFromSqueakDeck", data));
      }
    }

    socket.on("cardDrawnFromSqueakDeck", handleCardDrawnFromSqueakDeck);

    return () => {
      socket.off("cardDrawnFromSqueakDeck", handleCardDrawnFromSqueakDeck);
    };
  }, [ownerID, suit, value]);
}

export default useCardDrawFromSqueakDeck;
