import { useState, useEffect } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useRoomStoreFields } from "../context/RoomContext";
import { type IMoveBackToLobby } from "~/types/socket";
import { useRouter } from "next/router";

function useReturnToRoomHandler() {
  const userID = useUserIDContext();
  const { push } = useRouter();

  const { roomConfig, setRoomConfig, setPlayerMetadata, setGameData } =
    useRoomStoreFields((state) => ({
      roomConfig: state.roomConfig,
      setRoomConfig: state.setRoomConfig,
      setPlayerMetadata: state.setPlayerMetadata,
      setGameData: state.setGameData,
    }));

  const [dataFromBackend, setDataFromBackend] =
    useState<IMoveBackToLobby | null>(null);

  useEffect(() => {
    socket.on("moveBackToLobby", setDataFromBackend);

    return () => {
      socket.off("moveBackToLobby", setDataFromBackend);
    };
  }, []);

  useEffect(() => {
    if (dataFromBackend !== null) {
      setDataFromBackend(null);

      const { roomConfig: newRoomConfig, players, gameData } = dataFromBackend;

      setRoomConfig(newRoomConfig);
      setPlayerMetadata(players);
      setGameData(gameData);

      if (userID === newRoomConfig.hostUserID) {
        push("/create");
      } else {
        push(`/join/${newRoomConfig.code}`);
      }
    }
  }, [
    dataFromBackend,
    push,
    roomConfig.hostUserID,
    userID,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
  ]);
}

export default useReturnToRoomHandler;
