import { useState, useEffect } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useGetRoomState, useRoomStoreFields } from "../context/RoomContext";
import type { ICurrentRoomMetadata, IMoveBackToLobby } from "~/types/socket";
import { useRouter } from "next/router";

function useReturnToRoomHandler() {
  const userID = useUserIDContext();
  const { push } = useRouter();
  const getRoomState = useGetRoomState();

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
    function handleRejoinedLobby(snapshot: ICurrentRoomMetadata) {
      if (
        snapshot.roomConfig.code === getRoomState().roomConfig.code &&
        !snapshot.roomConfig.gameStarted
      ) {
        setDataFromBackend({
          roomConfig: snapshot.roomConfig,
          players: snapshot.playerMetadata,
          gameData: snapshot.gameData,
        });
      }
    }

    socket.on("moveBackToLobby", setDataFromBackend);
    socket.on("currentRoomMetadata", handleRejoinedLobby);

    return () => {
      socket.off("moveBackToLobby", setDataFromBackend);
      socket.off("currentRoomMetadata", handleRejoinedLobby);
    };
  }, [getRoomState]);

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
