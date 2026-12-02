import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useRoomStoreFields } from "../context/RoomContext";
import { type IGameCardUpdate } from "~/types/socket";
import { useUserIDContext } from "~/context/UserIDContext";
import {
  applyAnimatedGameUpdate,
  sequenceCardPacket,
  type GameUpdate,
} from "../utils/animatedGameUpdate";

function useResetDeckFromCardDraw() {
  const userID = useUserIDContext();
  const { setOtherPlayerIDsDrawingFromDeck, setGameData } = useRoomStoreFields(
    (state) => ({
      setOtherPlayerIDsDrawingFromDeck: state.setOtherPlayerIDsDrawingFromDeck,
      setGameData: state.setGameData,
    }),
  );

  const animateReset = useEffectEvent((update: GameUpdate<IGameCardUpdate>) => {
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
        applyAnimatedGameUpdate(current, update),
      );
      playersHandContainer.classList.remove("handResetAnimating");
    }, 150);
  });

  useEffect(() => {
    const handleReset = (data: IGameCardUpdate) =>
      animateReset(sequenceCardPacket("resetDeckFromCardDraw", data));
    socket.on("resetDeckFromCardDraw", handleReset);

    return () => {
      socket.off("resetDeckFromCardDraw", handleReset);
    };
  }, []);
}

export default useResetDeckFromCardDraw;
