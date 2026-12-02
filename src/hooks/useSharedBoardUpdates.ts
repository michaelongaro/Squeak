import { useEffect } from "react";
import { socket } from "~/lib/socket";
import type { IBoardPileCleared } from "~/types/socket";
import { useRoomStore } from "../context/RoomContext";
import {
  applyBoardCellUpdate,
  sequenceGameUpdate,
} from "../utils/animatedGameUpdate";

export default function useSharedBoardUpdates() {
  const setGameData = useRoomStore((state) => state.setGameData);

  useEffect(() => {
    function handlePileClear(data: IBoardPileCleared) {
      const { sequence } = sequenceGameUpdate(data);
      setGameData((current) =>
        applyBoardCellUpdate(current, data.currentRound, sequence, data, null),
      );
    }

    socket.on("boardPileCleared", handlePileClear);
    return () => {
      socket.off("boardPileCleared", handlePileClear);
    };
  }, [setGameData]);
}
