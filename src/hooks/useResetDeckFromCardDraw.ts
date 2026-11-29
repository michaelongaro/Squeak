import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useRoomContext } from "../context/RoomContext";
import { type IDrawFromDeck } from "~/types/socket";
import { useUserIDContext } from "~/context/UserIDContext";
import {
  applyAnimatedGameUpdate,
  sequenceGameUpdate,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

function useResetDeckFromCardDraw() {
  const userID = useUserIDContext();
  const { setOtherPlayerIDsDrawingFromDeck, setGameData } = useRoomContext();

  const animateReset = useEffectEvent((update: GameUpdate<IDrawFromDeck>) => {
    const { playerID } = update.data;

    // maybe do this below:
    if (playerID !== userID) {
      setOtherPlayerIDsDrawingFromDeck((prev) => [...prev, playerID]);

      setTimeout(() => {
        setOtherPlayerIDsDrawingFromDeck((currentIDs) =>
          currentIDs.filter((id) => id !== playerID),
        );
      }, 75);
    }

    const playersHandContainer = document.getElementById(`${playerID}hand`);

    if (!playersHandContainer) return;

    playersHandContainer.classList.add("handResetAnimating");

    setTimeout(() => {
      setGameData((current) =>
        applyAnimatedGameUpdate(current, update, { piles: ["deck", "hand"] }),
      );
      playersHandContainer.classList.remove("handResetAnimating");
    }, 150);
  });

  useEffect(() => {
    const handleReset = (data: IDrawFromDeck) =>
      animateReset(sequenceGameUpdate(data));
    socket.on("resetDeckFromCardDraw", handleReset);

    return () => {
      socket.off("resetDeckFromCardDraw", handleReset);
    };
  }, []);
}

export default useResetDeckFromCardDraw;
