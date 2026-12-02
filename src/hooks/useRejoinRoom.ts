import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useRoomContext } from "../context/RoomContext";
import type { IPlayerHasRejoinedRoom, IRejoinData } from "~/types/socket";
import { acceptGameSnapshot } from "../utils/animatedGameUpdate";

function useRejoinRoom() {
  const userID = useUserIDContext();
  const {
    roomConfig,
    setRoomConfig,
    setPlayerMetadata,
    setGameData,
    setConnectedToRoom,
    setShowScoreboard,
    setScoreboardMetadata,
  } = useRoomContext();

  const receiveSnapshot = useEffectEvent((data: IRejoinData) => {
    if (data.userID !== userID) return;
    setRoomConfig(data.roomConfig);
    setPlayerMetadata(data.players);
    setGameData(acceptGameSnapshot(data.gameData));
    setScoreboardMetadata(data.scoreboardMetadata);
    setShowScoreboard(data.scoreboardMetadata !== null);
    setConnectedToRoom(true);
  });

  const updatePresence = useEffectEvent((data: IPlayerHasRejoinedRoom) => {
    if (data.roomConfig.code !== roomConfig.code) return;
    setRoomConfig(data.roomConfig);
    setGameData((current) => ({
      ...current,
      playerIDsThatLeftMidgame: data.playerIDsThatLeftMidgame,
    }));
  });

  useEffect(() => {
    socket.on("rejoinData", receiveSnapshot);
    socket.on("playerHasRejoinedRoom", updatePresence);
    return () => {
      socket.off("rejoinData", receiveSnapshot);
      socket.off("playerHasRejoinedRoom", updatePresence);
    };
  }, []);
}

export default useRejoinRoom;
