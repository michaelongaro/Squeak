import { useEffect } from "react";
import { acceptGameSnapshot } from "../utils/animatedGameUpdate";
import { useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import type { IRoomConfig } from "~/types/room";
import type {
  IGameMetadata,
  IRoomPlayersMetadata,
  IScoreboardMetadata,
} from "~/types/socket";

interface ICurrentRoomMetadata {
  roomConfig: IRoomConfig;
  playerMetadata: IRoomPlayersMetadata;
  gameData: IGameMetadata;
  scoreboardMetadata: IScoreboardMetadata | null;
}

function useGracefullyReconnectToSocket() {
  const userID = useUserIDContext();

  const {
    roomConfig,
    connectedToRoom,
    setRoomConfig,
    setPlayerMetadata,
    setGameData,
    setScoreboardMetadata,
    setShowScoreboard,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    connectedToRoom: state.connectedToRoom,
    setRoomConfig: state.setRoomConfig,
    setPlayerMetadata: state.setPlayerMetadata,
    setGameData: state.setGameData,
    setScoreboardMetadata: state.setScoreboardMetadata,
    setShowScoreboard: state.setShowScoreboard,
  }));

  // by their nature, websocket connections close and reopen
  // on their own accord, so we need to listen for the "connect" event
  // to attempt to reconnect to the user's room (& set the current metadata)
  // if they were connected to a room prior to the websocket connection closing

  useEffect(() => {
    function handleGracefullyReconnectToRoom() {
      if (userID && connectedToRoom && roomConfig.code) {
        socket.emit("attemptToGracefullyReconnectToRoom", {
          roomCode: roomConfig.code,
          userID,
        });
      }
    }

    function handleRedirectToHomepage(userIDBeingRedirected: string) {
      if (userID === userIDBeingRedirected) {
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Reload to clear stale room state after a failed reconnect.
        window.location.href = "/";
      }
    }

    socket.on("connect", handleGracefullyReconnectToRoom);
    socket.on("redirectToHomepage", handleRedirectToHomepage);

    return () => {
      socket.off("connect", handleGracefullyReconnectToRoom);
      socket.off("redirectToHomepage", handleRedirectToHomepage);
    };
  }, [roomConfig.code, connectedToRoom, userID]);

  useEffect(() => {
    function handleCurrentRoomMetadata(data: ICurrentRoomMetadata) {
      setRoomConfig(data.roomConfig);
      setPlayerMetadata(data.playerMetadata);
      setGameData(acceptGameSnapshot(data.gameData));
      const scoreboard = data.scoreboardMetadata ?? null;
      setScoreboardMetadata(scoreboard);
      setShowScoreboard(scoreboard !== null);
    }

    socket.on("currentRoomMetadata", handleCurrentRoomMetadata);

    return () => {
      socket.off("currentRoomMetadata", handleCurrentRoomMetadata);
    };
  }, [
    setRoomConfig,
    setPlayerMetadata,
    setGameData,
    setScoreboardMetadata,
    setShowScoreboard,
  ]);
}

export default useGracefullyReconnectToSocket;
