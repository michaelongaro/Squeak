import { useEffect, useEffectEvent } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useRoomStoreFields } from "../context/RoomContext";
import type { IGameMetadata, IPlayerHasLeftRoom } from "~/types/socket";
import useLeaveRoom from "./useLeaveRoom";
import { useRouter } from "next/router";

function usePlayerLeftRoom() {
  const userID = useUserIDContext();
  const { push } = useRouter();

  const { setRoomConfig, setPlayerMetadata, setGameData, connectedToRoom } =
    useRoomStoreFields((state) => ({
      setRoomConfig: state.setRoomConfig,
      setPlayerMetadata: state.setPlayerMetadata,
      setGameData: state.setGameData,
      connectedToRoom: state.connectedToRoom,
    }));

  const leaveRoom = useLeaveRoom({
    routeToNavigateTo: "/",
  });

  const onPlayerLeft = useEffectEvent(
    (data: IPlayerHasLeftRoom & { gameData?: IGameMetadata }) => {
      const {
        roomConfig,
        playerIDsThatLeftMidgame,
        players,
        newHostID,
        playerWhoLeftID,
        playerWasKicked,
      } = data;

      // gets called if current user was kicked from room by host
      if (playerWhoLeftID === userID && playerWasKicked) {
        leaveRoom(true);

        socket.emit("directlyLeaveRoom", roomConfig.code);
        return;
      }

      if (playerWhoLeftID !== userID) {
        setRoomConfig(roomConfig);
        setPlayerMetadata(players);
        if (roomConfig.gameStarted) {
          setGameData((current) => ({
            ...current,
            playerIDsThatLeftMidgame:
              playerIDsThatLeftMidgame ??
              data.gameData?.playerIDsThatLeftMidgame ??
              current.playerIDsThatLeftMidgame,
          }));
        }
      }

      if (newHostID === userID && !roomConfig.gameStarted) {
        void push("/create");
      }
    },
  );

  useEffect(() => {
    if (!connectedToRoom) return;

    socket.on("playerHasLeftRoom", onPlayerLeft);
    return () => {
      socket.off("playerHasLeftRoom", onPlayerLeft);
    };
  }, [connectedToRoom]);
}

export default usePlayerLeftRoom;
