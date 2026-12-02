import { useState, useEffect } from "react";
import { socket } from "~/lib/socket";
import { useRoomStoreFields } from "../context/RoomContext";
import { type IGameMetadata } from "~/types/socket";
import { useUserIDContext } from "../context/UserIDContext";

function useStartAnotherRoundHandler() {
  const userID = useUserIDContext();

  const {
    roomConfig,
    setGameData,
    setShowScoreboard,
    setShowShufflingCountdown,
    setShowPreFirstDeckDrawPulse,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    setGameData: state.setGameData,
    setShowScoreboard: state.setShowScoreboard,
    setShowShufflingCountdown: state.setShowShufflingCountdown,
    setShowPreFirstDeckDrawPulse: state.setShowPreFirstDeckDrawPulse,
  }));

  const [dataFromBackend, setDataFromBackend] = useState<{
    roomCode: string;
    gameData: IGameMetadata;
  } | null>(null);

  useEffect(() => {
    socket.on("startNewRound", setDataFromBackend);

    return () => {
      socket.off("startNewRound", setDataFromBackend);
    };
  }, []);

  useEffect(() => {
    if (dataFromBackend !== null) {
      setDataFromBackend(null);

      const { gameData, roomCode } = dataFromBackend;

      setGameData(gameData);

      setShowScoreboard(false);

      setTimeout(() => {
        setShowShufflingCountdown(true);

        // only want one "startGame" event to be emitted
        if (roomConfig.hostUserID === userID) {
          socket.emit("startGame", {
            roomCode,
            firstRound: false,
          });
        }

        setShowPreFirstDeckDrawPulse(true);
      }, 200); // waiting for scoreboard dialog to close
    }
  }, [
    dataFromBackend,
    setShowScoreboard,
    setShowShufflingCountdown,
    setGameData,
    roomConfig.hostUserID,
    userID,
    setShowPreFirstDeckDrawPulse,
  ]);
}

export default useStartAnotherRoundHandler;
