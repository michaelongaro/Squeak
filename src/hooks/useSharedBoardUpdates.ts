import { useEffect } from "react";
import { socket } from "~/lib/socket";
import type { IBoardPileCleared, ICardDropAccepted } from "~/types/socket";
import { VISIBLE_OPPONENT_SEATS } from "~/types/room";
import { useUserIDContext } from "~/context/UserIDContext";
import { useRoomContext } from "../context/RoomContext";
import {
  applyBoardCellUpdate,
  sequenceCardPacket,
  sequenceGameUpdate,
} from "../utils/animatedGameUpdate";

export default function useSharedBoardUpdates() {
  const userID = useUserIDContext();
  const { setGameData } = useRoomContext();

  useEffect(() => {
    function handlePileClear(data: IBoardPileCleared) {
      const { sequence } = sequenceGameUpdate(data);
      setGameData((current) =>
        applyBoardCellUpdate(current, data.currentRound, sequence, data, null),
      );
    }

    function handleOffscreenPlay(data: ICardDropAccepted) {
      const {
        sequence,
        data: { boardEndLocation, card, currentRound, playerID },
      } = sequenceCardPacket("cardDropApproved", data);
      if (!boardEndLocation || playerID === userID) return;
      setGameData((current) => {
        const opponents = Object.keys(current.players ?? {}).filter(
          (id) => id !== userID,
        );
        // Rendered opponents still commit their moves through their card animations.
        if (opponents.indexOf(playerID) < VISIBLE_OPPONENT_SEATS)
          return current;
        return applyBoardCellUpdate(
          current,
          currentRound,
          sequence,
          boardEndLocation,
          card,
        );
      });
    }

    socket.on("boardPileCleared", handlePileClear);
    socket.on("cardDropApproved", handleOffscreenPlay);
    return () => {
      socket.off("boardPileCleared", handlePileClear);
      socket.off("cardDropApproved", handleOffscreenPlay);
    };
  }, [setGameData, userID]);
}
